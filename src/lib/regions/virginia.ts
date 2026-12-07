import type { StateConfig } from "./types";

/**
 * Virginia Know Your Zone — VDEM 2020 hurricane evacuation polygons.
 * Fields: Zone, Locality.
 */
export const virginia: StateConfig = {
  code: "VA",
  name: "Virginia",
  enabled: true,
  bbox: {
    minLng: -83.68,
    minLat: 36.54,
    maxLng: -75.24,
    maxLat: 39.47,
  },
  geocodeBias: {
    defaultStateHint: "VA",
    mapboxBbox: "-83.68,36.54,-75.24,39.47",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Virginia Hurricane Evacuation Zones (2020)",
    url: "https://services3.arcgis.com/qVupYidwzMKkDQzr/arcgis/rest/services/Virginia_Evacuation_Zones_2020/FeatureServer/0/query",
    fields: {
      level: "Zone",
      countyName: "Locality",
    },
  },
  surge: {
    kind: "from-evacuation",
    label: "Virginia surge via evacuation zone proxy",
    note: "Uses VDEM 2020 Know Your Zone polygons as planning context.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "51",
  },
  coverageNotes: [
    "Phase coastal wave: VA VDEM 2020 evacuation polygons + national FEMA/USGS/OpenFEMA.",
    "Tidewater / coastal localities populate Zone; inland often empty (expected).",
  ],
};
