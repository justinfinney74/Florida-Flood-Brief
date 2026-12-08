import { resolveStateForPoint } from "../regions";
import type { EvacuationData, SourceResult } from "../types";
import { queryArcGisPoint, readAttr } from "./arcgis";

export async function lookupStormSurge(
  lat: number,
  lng: number,
  evacuation: SourceResult<EvacuationData>,
  preferredState?: string | null,
): Promise<SourceResult<{ summary: string; categoryHint: string | null }>> {
  const state = resolveStateForPoint(lat, lng, preferredState);
  if (!state) {
    return {
      status: "skipped",
      source: "Storm surge",
      note: "Outside enabled markets.",
    };
  }

  const cfg = state.surge;
  if (cfg.kind === "none") {
    return {
      status: "unavailable",
      source: cfg.label,
      note:
        cfg.note ||
        "No local surge product for this market — educational flood and hazard context still apply.",
    };
  }
  if (cfg.kind === "from-evacuation") {
    return fromEvac(evacuation, cfg.label, cfg.note);
  }

  try {
    const attrs = await queryArcGisPoint<Record<string, unknown>>(cfg.url, lat, lng);
    const cat = readAttr(attrs, cfg.fields.category);
    if (cat == null) {
      return fromEvac(
        evacuation,
        cfg.label,
        "No statewide surge polygon at this point; fell back to evacuation context.",
      );
    }
    const county = readAttr(attrs, cfg.fields.countyName);
    return {
      status: "ok",
      source: cfg.label,
      data: {
        categoryHint: String(cat),
        summary: `Florida storm-surge planning layer indicates Category ${cat} exposure${
          county ? ` in ${county}` : ""
        }. This is a planning envelope from Regional Evacuation Studies — not a forecast for a specific storm. NOAA SLOSH GeoTIFFs are not queried live in Phase 1.`,
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source: cfg.label,
      note: e instanceof Error ? e.message : "Request failed",
    };
  }
}

function fromEvac(
  evacuation: SourceResult<EvacuationData>,
  source: string,
  extraNote?: string,
): SourceResult<{ summary: string; categoryHint: string | null }> {
  if (evacuation.status !== "ok" || !evacuation.data) {
    return {
      status: "unavailable",
      source,
      note:
        extraNote ??
        "NOAA National Storm Surge Risk Maps are GeoTIFFs without a public point API in Phase 1.",
    };
  }
  const d = evacuation.data;
  return {
    status: "ok",
    source,
    data: {
      categoryHint: d.stormCategory,
      summary: `Evacuation Level ${d.level} planning context${
        d.stormCategory ? ` (Category ${d.stormCategory})` : ""
      }${d.surgeHeightFt != null ? `, surge heights up to ~${d.surgeHeightFt} ft` : ""}. ${
        extraNote ?? ""
      }`.trim(),
    },
  };
}
