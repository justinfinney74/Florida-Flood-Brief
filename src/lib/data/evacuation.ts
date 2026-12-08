import { resolveStateForPoint } from "../regions";
import type { EvacuationAdapterConfig } from "../regions/types";
import type { EvacuationData, SourceResult } from "../types";
import { queryArcGisPoint, readAttr } from "./arcgis";

function pickAdapter(
  lat: number,
  lng: number,
  countyHint: string | null,
  preferredState?: string | null,
): { adapter: EvacuationAdapterConfig; stateCode: string } | null {
  const state = resolveStateForPoint(lat, lng, preferredState);
  if (!state) return null;

  if (state.countyEvacuationOverrides && countyHint) {
    const tip = countyHint.toUpperCase();
    for (const override of Object.values(state.countyEvacuationOverrides)) {
      if (override.matchCountyNames.some((n) => tip.includes(n.toUpperCase()))) {
        return { adapter: override, stateCode: state.code };
      }
    }
  }

  return { adapter: state.evacuation, stateCode: state.code };
}

export async function lookupEvacuationZone(
  lat: number,
  lng: number,
  opts?: { countyHint?: string | null; preferredState?: string | null },
): Promise<SourceResult<EvacuationData>> {
  const preferred = opts?.preferredState ?? null;
  const picked = pickAdapter(lat, lng, opts?.countyHint ?? null, preferred);
  if (!picked) {
    return {
      status: "skipped",
      source: "Evacuation zones",
      note: "Point is outside enabled state markets.",
    };
  }

  const { adapter } = picked;
  if (adapter.kind === "none") {
    // Documented-none / federal-only: disclose as unavailable (not "skipped")
    // so soft-preview sourceNotes and report sections surface the note.
    return {
      status: "unavailable",
      source: adapter.label,
      note:
        adapter.note ||
        "No official public local evacuation-zone polygons are published for this market.",
    };
  }

  if (adapter.kind === "arcgis-layered") {
    return lookupLayered(adapter, lat, lng);
  }

  try {
    let attrs = await queryArcGisPoint<Record<string, unknown>>(adapter.url, lat, lng);

    // If statewide layer returned a county name, optionally upgrade to county override
    if (attrs && !opts?.countyHint) {
      const countyFromLayer = readAttr(attrs, adapter.fields.countyName);
      if (typeof countyFromLayer === "string") {
        const upgraded = pickAdapter(lat, lng, countyFromLayer, preferred);
        if (
          upgraded &&
          upgraded.adapter.kind === "arcgis-point" &&
          upgraded.adapter.url !== adapter.url
        ) {
          const countyAttrs = await queryArcGisPoint<Record<string, unknown>>(
            upgraded.adapter.url,
            lat,
            lng,
          );
          if (countyAttrs) {
            attrs = countyAttrs;
            const level = readAttr(countyAttrs, upgraded.adapter.fields.level);
            if (level != null) {
              return mapEvacMaybeResolveDcRoute(upgraded.adapter, countyAttrs);
            }
          }
        }
      }
    }

    if (!attrs) {
      return {
        status: "unavailable",
        source: adapter.label,
        note: "No evacuation polygon at this point (common for inland addresses).",
      };
    }
    return mapEvacMaybeResolveDcRoute(adapter, attrs);
  } catch (e) {
    return {
      status: "unavailable",
      source: adapter.label,
      note: e instanceof Error ? e.message : "Request failed",
    };
  }
}

function isUsableEvacLevel(level: string): boolean {
  const t = level.trim().toUpperCase();
  // NYC Zone X / empty placeholders are not evacuation zones.
  // Maine filters EVACZONE N at the query URL (A/B/C only). Do not reject
  // bare "N" here — Cooper Nuclear EPZ (NE) uses letter N as a real subzone.
  return (
    t.length > 0 &&
    t !== "X" &&
    t !== "NONE" &&
    t !== "N/A" &&
    t !== "NA" &&
    t !== "NOT AN EVACUATION ZONE"
  );
}

async function lookupLayered(
  adapter: Extract<EvacuationAdapterConfig, { kind: "arcgis-layered" }>,
  lat: number,
  lng: number,
): Promise<SourceResult<EvacuationData>> {
  let lastError: string | null = null;
  for (const layer of adapter.layers) {
    try {
      const attrs = await queryArcGisPoint<Record<string, unknown>>(layer.url, lat, lng);
      if (!attrs) continue;
      const levelField = layer.fields?.level;
      const fromAttr = levelField ? readAttr(attrs, levelField) : null;
      const level = fromAttr != null ? String(fromAttr) : layer.level;
      // NYC OEM publishes Zone X (= not an evacuation zone); skip and try next layer.
      if (!isUsableEvacLevel(level)) continue;
      return {
        status: "ok",
        source: adapter.label,
        data: {
          level: level.trim(),
          stormCategory: null,
          windVelocityMph: null,
          surgeHeightFt: null,
        },
      };
    } catch (e) {
      lastError = e instanceof Error ? e.message : "Request failed";
      continue;
    }
  }
  return {
    status: "unavailable",
    source: adapter.label,
    note:
      lastError && lastError.length > 0
        ? `No evacuation polygon at this point across configured zone layers (${lastError}).`
        : "No evacuation polygon at this point across configured zone layers.",
  };
}

const DC_REGIONAL_EVAC_ROUTES_URL =
  "https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Public_Safety_WebMercator/MapServer/8/query";

async function resolveDcEvacRouteName(evacId: string | number): Promise<string | null> {
  const id = String(evacId).trim();
  if (!/^\d+$/.test(id)) return null;
  const url = new URL(DC_REGIONAL_EVAC_ROUTES_URL);
  url.searchParams.set("where", `EVAC_ID=${id}`);
  url.searchParams.set("outFields", "NAME,EVAC_ID");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "1");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const name = readAttr(json.features?.[0]?.attributes, "NAME");
  return name != null ? String(name).trim() : null;
}

function mapEvac(
  adapter: Extract<EvacuationAdapterConfig, { kind: "arcgis-point" }>,
  attrs: Record<string, unknown>,
): SourceResult<EvacuationData> {
  const level = readAttr(attrs, adapter.fields.level);
  if (level == null) {
    return {
      status: "unavailable",
      source: adapter.label,
      note: "Evacuation attributes missing on feature.",
    };
  }
  if (!isUsableEvacLevel(String(level))) {
    return {
      status: "unavailable",
      source: adapter.label,
      note: "Point falls outside designated evacuation zones for this layer.",
    };
  }
  const storm = readAttr(attrs, adapter.fields.stormCategory);
  const wind = readAttr(attrs, adapter.fields.windVelocityMph);
  const surge = readAttr(attrs, adapter.fields.surgeHeightFt);
  return {
    status: "ok",
    source: adapter.label,
    data: {
      level: String(level),
      stormCategory: storm != null ? String(storm) : null,
      windVelocityMph: typeof wind === "number" ? wind : wind != null ? Number(wind) : null,
      surgeHeightFt: typeof surge === "number" ? surge : surge != null ? Number(surge) : null,
    },
  };
}

async function mapEvacMaybeResolveDcRoute(
  adapter: Extract<EvacuationAdapterConfig, { kind: "arcgis-point" }>,
  attrs: Record<string, unknown>,
): Promise<SourceResult<EvacuationData>> {
  const mapped = mapEvac(adapter, attrs);
  if (mapped.status !== "ok" || !mapped.data) return mapped;
  // DC block groups expose EVAC_ID2; resolve to the named HSEMA regional route.
  if (adapter.url.includes("Evacuation_Route_Map") && adapter.fields.level === "EVAC_ID2") {
    const routeName = await resolveDcEvacRouteName(mapped.data.level);
    if (routeName) {
      mapped.data.level = routeName;
    }
  }
  return mapped;
}
