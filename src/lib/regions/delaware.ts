import type { StateConfig } from "./types";

/**
 * Delaware Know Your Zone — public Flood Hazard Evacuation Zones FeatureServer
 * (DE_EvacuationZone). Fields: Zone (A–D), County_Zon.
 */
export const delaware: StateConfig = {
  code: "DE",
  name: "Delaware",
  enabled: true,
  bbox: {
    minLng: -75.79,
    minLat: 38.45,
    maxLng: -74.98,
    maxLat: 39.84,
  },
  geocodeBias: {
    defaultStateHint: "DE",
    mapboxBbox: "-75.79,38.45,-74.98,39.84",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Delaware Evacuation Zones (Know Your Zone)",
    url: "https://services1.arcgis.com/PlCPCPzGOwulHUHo/arcgis/rest/services/Map/FeatureServer/0/query",
    fields: {
      level: "Zone",
      countyName: "County_Zon",
    },
  },
  surge: {
    kind: "from-evacuation",
    label: "Delaware surge via evacuation zone proxy",
    note: "Uses Delaware Know Your Zone polygons as planning context — not a forecast.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "10",
  },
  coverageNotes: [
    "Northeast deepen: DE Flood Hazard Evacuation Zones FeatureServer + national FEMA/USGS/OpenFEMA.",
    "Coastal Sussex/Kent populate Zone A–D; inland Dover often empty (expected).",
    "Kent County TOTALASSESSMENT assessor already live — local evac completes full parity for DE.",
  ],
};
