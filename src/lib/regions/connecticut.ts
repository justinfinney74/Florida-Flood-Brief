import type { StateConfig } from "./types";

/**
 * Connecticut hurricane evacuation zones (USACE / DEMHS / DEEP 2014).
 * Public FeatureServer; Zone A/B. Filter out blank Zone polygons in the layer.
 */
export const connecticut: StateConfig = {
  code: "CT",
  name: "Connecticut",
  enabled: true,
  bbox: {
    minLng: -73.73,
    minLat: 40.98,
    maxLng: -71.79,
    maxLat: 42.05,
  },
  geocodeBias: {
    defaultStateHint: "CT",
    mapboxBbox: "-73.73,40.98,-71.79,42.05",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Connecticut Hurricane Evacuation Zones (DEMHS / DEEP 2014)",
    // Exclude blank Zone features that appear in the published layer.
    url: "https://services1.arcgis.com/FjPcSmEFuDYlIdKC/arcgis/rest/services/Hurricane_Evacuation_Zones_2014/FeatureServer/0/query?where=Zone%20IN%20(%27A%27%2C%27B%27)",
    fields: {
      level: "Zone",
      countyName: "COUNTY",
      stormCategory: "Category",
    },
  },
  surge: {
    kind: "from-evacuation",
    label: "Connecticut surge via evacuation zone proxy",
    note: "Uses CT DEMHS/DEEP 2014 Know Your Zone polygons as planning context — not a forecast.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "09",
  },
  coverageNotes: [
    "Northeast deepen: CT Hurricane_Evacuation_Zones_2014 + national FEMA/USGS/OpenFEMA.",
    "Coastal Fairfield/New Haven/New London populate Zone A/B; inland often empty (expected).",
    "CT statewide CAMA 2025 assessor already live — local evac completes full parity for CT.",
  ],
};
