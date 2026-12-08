import type { StateConfig } from "./types";

/**
 * Missouri — Callaway Nuclear Station protective-action / EPZ subareas
 * (Missouri EMGIS Enriched_Callaway_Subareas_2019). Kansas City / St. Louis
 * correctly return none. Assessor: Jackson County Ascend already live.
 */
export const missouri: StateConfig = {
  code: "MO",
  name: "Missouri",
  enabled: true,
  bbox: {
    minLng: -95.77,
    minLat: 35.99,
    maxLng: -89.1,
    maxLat: 40.61,
  },
  geocodeBias: {
    defaultStateHint: "MO",
    mapboxBbox: "-95.77,35.99,-89.1,40.61",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Missouri Callaway Nuclear EPZ subareas (SEMA / EMGIS)",
    url: "https://services2.arcgis.com/jWXb6JPWtBjOCalT/arcgis/rest/services/Enriched_Callaway_Subareas_2019/FeatureServer/0/query",
    fields: {
      level: "subarea",
    },
  },
  surge: {
    kind: "none",
    label: "Missouri surge (not applicable)",
    note: "Callaway EPZ subareas are nuclear protective-action planning context, not coastal surge.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "29",
  },
  coverageNotes: [
    "29-state gap: MO Callaway Nuclear EPZ subareas (subarea) via Missouri EMGIS + national FEMA/USGS/OpenFEMA.",
    "Kansas City / St. Louis correctly return no local-evac hit (outside Callaway EPZ).",
    "Assessor: Jackson County Ascend parcels already live.",
  ],
};
