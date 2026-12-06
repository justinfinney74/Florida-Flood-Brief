import type { FloodZoneData, SourceResult } from "../types";

const NFHL =
  "https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28/query";

export async function lookupFloodZone(
  lat: number,
  lng: number,
): Promise<SourceResult<FloodZoneData>> {
  const url = new URL(NFHL);
  url.searchParams.set("geometry", `${lng},${lat}`);
  url.searchParams.set("geometryType", "esriGeometryPoint");
  url.searchParams.set("inSR", "4326");
  url.searchParams.set("spatialRel", "esriSpatialRelIntersects");
  url.searchParams.set("outFields", "FLD_ZONE,ZONE_SUBTY,SFHA_TF,STATIC_BFE");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("f", "json");

  try {
    const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
    if (!res.ok) {
      return {
        status: "unavailable",
        source: "FEMA NFHL (public ArcGIS)",
        note: `HTTP ${res.status}`,
      };
    }
    const json = (await res.json()) as {
      features?: Array<{
        attributes: {
          FLD_ZONE?: string;
          ZONE_SUBTY?: string;
          SFHA_TF?: string;
          STATIC_BFE?: number;
        };
      }>;
    };
    const attrs = json.features?.[0]?.attributes;
    if (!attrs?.FLD_ZONE) {
      return {
        status: "unavailable",
        source: "FEMA NFHL (public ArcGIS)",
        note: "No flood hazard polygon returned for this point.",
      };
    }
    const bfe = attrs.STATIC_BFE;
    return {
      status: "ok",
      source: "FEMA National Flood Hazard Layer (NFHL) MapServer layer 28",
      data: {
        fldZone: attrs.FLD_ZONE,
        zoneSubtype: attrs.ZONE_SUBTY && attrs.ZONE_SUBTY !== "Null" ? attrs.ZONE_SUBTY : null,
        sfha: attrs.SFHA_TF === "T",
        staticBfe: bfe != null && bfe > -9000 ? bfe : null,
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source: "FEMA NFHL (public ArcGIS)",
      note: e instanceof Error ? e.message : "Request failed",
    };
  }
}
