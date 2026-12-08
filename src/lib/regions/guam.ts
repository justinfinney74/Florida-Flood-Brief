import type { StateConfig } from "./types";

/**
 * Guam tsunami evacuation — GovGuamGIS Tsunami_Evacuation_Map_WFL1 layer 6
 * (Tsunami Evacuation Zone). Coastal hit returns fixed level; inland none.
 * Parcel26 assessor already live in parcel-tax.ts.
 */
export const guam: StateConfig = {
  code: "GU",
  name: "Guam",
  enabled: true,
  bbox: {
    minLng: 144.61,
    minLat: 13.23,
    maxLng: 144.96,
    maxLat: 13.65,
  },
  geocodeBias: {
    defaultStateHint: "GU",
    mapboxBbox: "144.61,13.23,144.96,13.65",
  },
  evacuation: {
    kind: "arcgis-layered",
    label: "Guam tsunami evacuation zones (GovGuamGIS)",
    layers: [
      {
        url: "https://services2.arcgis.com/FPJlJZYRsD8OhCWA/arcgis/rest/services/Tsunami_Evacuation_Map_WFL1/FeatureServer/6/query",
        level: "Tsunami Evacuation Zone",
      },
    ],
  },
  surge: {
    kind: "from-evacuation",
    label: "Guam tsunami via evacuation-zone context",
    note: "Tsunami Evacuation Zone is planning context — not a forecast. Typhoon response is typically shelter-in-place; no public typhoon letter-zone polygons found.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "66",
  },
  coverageNotes: [
    "Territory deepen: GU GovGuamGIS Tsunami Evacuation Zone + national FEMA/USGS/OpenFEMA.",
    "Assessor: DLM Parcel26 Total_Assessed_Value / Total_Appraised_Value live.",
    "No public typhoon letter-zone FeatureServer found — GHS OCD publishes village route PDFs only.",
  ],
};
