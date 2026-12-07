import type { StateConfig } from "./types";

/**
 * Maryland Know Your Zone — MDEM evacuation polygons (2019–2026 service).
 * Level field is Zone_1; locality in COUNTY.
 */
export const maryland: StateConfig = {
  code: "MD",
  name: "Maryland",
  enabled: true,
  bbox: {
    minLng: -79.49,
    minLat: 37.91,
    maxLng: -75.05,
    maxLat: 39.73,
  },
  geocodeBias: {
    defaultStateHint: "MD",
    mapboxBbox: "-79.49,37.91,-75.05,39.73",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Maryland Evacuation Zones (MDEM Know Your Zone)",
    url: "https://services.arcgis.com/njFNhDsUCentVYJW/arcgis/rest/services/Evacuation_Zones_2019_ServiceHidden/FeatureServer/0/query",
    fields: {
      level: "Zone_1",
      countyName: "COUNTY",
      emWeb: "Local_EM_W",
    },
  },
  surge: {
    kind: "from-evacuation",
    label: "Maryland surge via evacuation zone proxy",
    note: "Uses MDEM Know Your Zone polygons as planning context.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "24",
  },
  coverageNotes: [
    "Phase coastal wave: MD MDEM evacuation polygons (Zone_1) + national FEMA/USGS/OpenFEMA.",
    "Bay / ocean counties populate zones; inland often empty (expected).",
  ],
};
