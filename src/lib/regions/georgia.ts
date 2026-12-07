import type { StateConfig } from "./types";

/**
 * Georgia coastal / hurricane evacuation zones (statewide polygon service).
 * Layer 11: Evacuation_Zones_08212023 — fields County, Zone.
 */
export const georgia: StateConfig = {
  code: "GA",
  name: "Georgia",
  enabled: true,
  bbox: {
    minLng: -85.61,
    minLat: 30.36,
    maxLng: -80.84,
    maxLat: 35.0,
  },
  geocodeBias: {
    defaultStateHint: "GA",
    mapboxBbox: "-85.61,30.36,-80.84,35.0",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Georgia Hurricane Evacuation Zones",
    url: "https://services1.arcgis.com/2iUE8l8JKrP2tygQ/ArcGIS/rest/services/Georgia_Hurricane_Evacuation_Zones/FeatureServer/11/query",
    fields: {
      level: "Zone",
      countyName: "County",
    },
  },
  surge: {
    kind: "from-evacuation",
    label: "Georgia surge via evacuation zone proxy",
    note: "Uses GEMA evacuation polygons as planning context until a dedicated surge layer is wired.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "13",
  },
  coverageNotes: [
    "Phase coastal wave: GA evacuation polygons (Zone field) + national FEMA/USGS/OpenFEMA.",
    "Inland points may return no evacuation zone (expected).",
  ],
};
