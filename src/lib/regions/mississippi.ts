import type { StateConfig } from "./types";

/**
 * Mississippi coastal — ALMS Evacuation_Zones FeatureServer publishes Zone A/B/C
 * as separate layers; use arcgis-layered (priority A→B→C).
 */
export const mississippi: StateConfig = {
  code: "MS",
  name: "Mississippi",
  enabled: true,
  bbox: {
    minLng: -91.66,
    minLat: 30.17,
    maxLng: -88.1,
    maxLat: 35.0,
  },
  geocodeBias: {
    defaultStateHint: "MS",
    mapboxBbox: "-91.66,30.17,-88.1,35.0",
  },
  evacuation: {
    kind: "arcgis-layered",
    label: "ALMS Hurricane Evacuation Zones (A/B/C layers)",
    layers: [
      {
        url: "https://services1.arcgis.com/HMvCOUg20YqJBIY9/arcgis/rest/services/Evacuation_Zones/FeatureServer/4/query",
        level: "A",
        fields: { level: "Zone" },
      },
      {
        url: "https://services1.arcgis.com/HMvCOUg20YqJBIY9/arcgis/rest/services/Evacuation_Zones/FeatureServer/5/query",
        level: "B",
        fields: { level: "Zone" },
      },
      {
        url: "https://services1.arcgis.com/HMvCOUg20YqJBIY9/arcgis/rest/services/Evacuation_Zones/FeatureServer/6/query",
        level: "C",
        fields: { level: "Zone" },
      },
    ],
  },
  surge: {
    kind: "from-evacuation",
    label: "Mississippi surge via evacuation zone proxy",
    note: "Uses ALMS A/B/C evacuation layers as planning context.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "28",
  },
  coverageNotes: [
    "Phase 13: MS enabled via multi-layer ALMS Evacuation_Zones (query A then B then C).",
    "Coastal hits verified near Biloxi/Gulfport; inland often empty (expected).",
    "National FEMA/USGS/OpenFEMA FIPS 28 apply.",
  ],
};
