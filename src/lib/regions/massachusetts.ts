import type { StateConfig } from "./types";

/**
 * Massachusetts Know Your Zone — MassGIS / MEMA Hurricane Evacuation Zones 2017.
 * Public FeatureServer; Zone A/B (+ Boston/Cambridge Zone C). Fields: ZONE, TOWN.
 */
export const massachusetts: StateConfig = {
  code: "MA",
  name: "Massachusetts",
  enabled: true,
  bbox: {
    minLng: -73.51,
    minLat: 41.24,
    maxLng: -69.93,
    maxLat: 42.89,
  },
  geocodeBias: {
    defaultStateHint: "MA",
    mapboxBbox: "-73.51,41.24,-69.93,42.89",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Massachusetts Hurricane Evacuation Zones (MassGIS / MEMA 2017)",
    url: "https://services1.arcgis.com/hGdibHYSPO59RG1h/arcgis/rest/services/Hurricane_Evacuation_Zones/FeatureServer/0/query",
    fields: {
      level: "ZONE",
      countyName: "TOWN",
    },
  },
  surge: {
    kind: "from-evacuation",
    label: "Massachusetts surge via evacuation zone proxy",
    note: "Uses MassGIS/MEMA Know Your Zone polygons as planning context — not a forecast.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "25",
  },
  coverageNotes: [
    "Northeast deepen: MA MassGIS Hurricane Evacuation Zones 2017 + national FEMA/USGS/OpenFEMA.",
    "Coastal towns populate Zone A/B (Boston/Cambridge may return C); inland often empty (expected).",
    "Boston Assessing FY26 assessor already live — local evac completes full parity for MA.",
  ],
};
