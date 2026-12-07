import type { StateConfig } from "./types";

/**
 * New York coastal hurricane evacuation — NYC OEM zones 1–6 (exclude X),
 * Nassau 2024, and Suffolk HES polygons. Upstate correctly returns no hit.
 */
export const newYork: StateConfig = {
  code: "NY",
  name: "New York",
  enabled: true,
  bbox: {
    minLng: -79.76,
    minLat: 40.5,
    maxLng: -71.86,
    maxLat: 45.01,
  },
  geocodeBias: {
    defaultStateHint: "NY",
    mapboxBbox: "-79.76,40.5,-71.86,45.01",
  },
  evacuation: {
    kind: "arcgis-layered",
    label: "New York coastal hurricane evacuation (NYC / Nassau / Suffolk)",
    layers: [
      {
        // NYC OEM zones 1–6; Zone X (= not an evacuation zone) skipped in lookupLayered
        url: "https://services5.arcgis.com/GfwWNkhOj9bNBqoJ/arcgis/rest/services/NYC_Hurricane_Evacuation_Zone/FeatureServer/0/query",
        level: "1",
        fields: { level: "HURRICANE_EVACUATION_ZONE" },
      },
      {
        url: "https://services2.arcgis.com/IyWyHrbMCpt7AL8E/arcgis/rest/services/Nassau_EvacuationZones_2024/FeatureServer/0/query",
        level: "1",
        fields: { level: "EvacZone" },
      },
      {
        url: "https://services.arcgis.com/XG15cJAlne2vxtgt/arcgis/rest/services/Hurricane_Evacuation_Zones_Suffolk/FeatureServer/0/query",
        level: "A",
        fields: { level: "zone" },
      },
    ],
  },
  surge: {
    kind: "from-evacuation",
    label: "New York surge via coastal evacuation zone proxy",
    note: "Uses NYC OEM / Nassau / Suffolk hurricane evacuation polygons as planning context — not a forecast.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "36",
  },
  coverageNotes: [
    "Northeast deepen: NYC Hurricane Evacuation Zones + Nassau 2024 + Suffolk HES + national FEMA/USGS/OpenFEMA.",
    "Upstate / inland NY correctly returns no coastal evacuation polygon; NRI + NFHL carry diligence.",
    "NYC PLUTO assessor already live — local coastal evac completes full parity for NY.",
  ],
};
