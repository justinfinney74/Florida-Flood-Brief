import type { StateConfig } from "./types";

/**
 * Texas Phase 2 — coastal pilot adapter prepared (Harris County / Galveston Bay
 * Hurricane Evac Zones). Kept disabled until we either narrow the market bbox
 * to that coastal corridor or find a statewide evacuation layer.
 */
export const texas: StateConfig = {
  code: "TX",
  name: "Texas",
  enabled: false,
  bbox: {
    minLng: -106.65,
    minLat: 25.84,
    maxLng: -93.51,
    maxLat: 36.5,
  },
  geocodeBias: {
    defaultStateHint: "TX",
    mapboxBbox: "-106.65,25.84,-93.51,36.5",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Harris County Hurricane Evac Zones (coastal pilot — Matagorda to Galveston)",
    url: "https://www.gis.hctx.net/arcgis/rest/services/Emer_Response/HurricaneEvacZones/MapServer/0/query",
    fields: {
      level: "Zone",
      countyName: "County",
    },
  },
  surge: {
    kind: "from-evacuation",
    label: "Texas surge via evacuation zone proxy",
    note: "No separate TX surge FeatureServer wired yet; derive narrative from coastal evac zone when enabled.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "48",
  },
  coverageNotes: [
    "Disabled: statewide TX enablement needs a full-state or multi-county evac stack (pilot layer covers Houston/Galveston coastal corridor only).",
    "Verified 2026-12-06: point query at Galveston returns Zone e.g. Zip-Zone Coastal.",
    "OpenFEMA claims FIPS 48 and national FEMA/USGS paths are ready when enabled.",
  ],
};
