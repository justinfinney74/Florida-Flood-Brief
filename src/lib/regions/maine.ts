import type { StateConfig } from "./types";

/**
 * Maine Know Your Zone — MEMA / USACE Hurricane Evacuation Zones.
 * Public Hurricane_Evacuation_Zones_RoutesJoin (EVACZONE A/B/C; N = not a zone).
 * Assessor: Maine GeoLibrary Organized Towns ADB already live in parcel-tax.ts.
 */
export const maine: StateConfig = {
  code: "ME",
  name: "Maine",
  enabled: true,
  bbox: {
    minLng: -71.08,
    minLat: 43.06,
    maxLng: -66.95,
    maxLat: 47.46,
  },
  geocodeBias: {
    defaultStateHint: "ME",
    mapboxBbox: "-71.08,43.06,-66.95,47.46",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Maine Hurricane Evacuation Zones (MEMA Know Your Zone)",
    url: "https://services1.arcgis.com/RbMX0mRVOFNTdLzd/arcgis/rest/services/Hurricane_Evacuation_Zones_RoutesJoin/FeatureServer/0/query?where=EVACZONE%20IN%20(%27A%27%2C%27B%27%2C%27C%27)",
    fields: {
      level: "EVACZONE",
      countyName: "TOWN",
    },
  },
  surge: {
    kind: "from-evacuation",
    label: "Maine surge via evacuation-zone context",
    note: "Uses MEMA/USACE Know Your Zone polygons as planning context — not a forecast.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "23",
  },
  coverageNotes: [
    "Northeast deepen: ME MEMA Hurricane Evacuation Zones (A/B/C) + national FEMA/USGS/OpenFEMA.",
    "Coastal / estuarine towns may return A/B/C; EVACZONE N filtered out as not-a-zone.",
    "Assessor: Maine GeoLibrary Organized Towns ADB (LAND_VAL+BLDG_VAL) already live.",
  ],
};
