import type { StateConfig } from "./types";

/**
 * District of Columbia — HSEMA does not publish lettered surge/evac zones.
 * DCGIS_APPS Evacuation_Route_Map layer 2 assigns census block groups to a
 * numbered regional evacuation route (EVAC_ID2 → Public Safety Routes NAME).
 * Disclosed as route-assignment polygons, not invented buffers of route lines.
 */
export const districtOfColumbia: StateConfig = {
  code: "DC",
  name: "District of Columbia",
  enabled: true,
  bbox: {
    minLng: -77.12,
    minLat: 38.79,
    maxLng: -76.91,
    maxLat: 38.99,
  },
  geocodeBias: {
    defaultStateHint: "DC",
    mapboxBbox: "-77.12,38.79,-76.91,38.99",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "DC HSEMA evacuation route (census block group)",
    url: "https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_APPS/Evacuation_Route_Map/MapServer/2/query",
    fields: {
      level: "EVAC_ID2",
    },
  },
  surge: {
    kind: "from-evacuation",
    label: "DC via HSEMA route assignment",
    note: "Block-group → numbered regional evacuation route (HSEMA/DCGIS). Not a hurricane surge letter zone.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "11",
  },
  coverageNotes: [
    "DC deepen: HSEMA/DCGIS Evacuation Route Block Group polygons (route assignment by census block group).",
    "Do not buffer Regional Evacuation Routes polylines into fake zones — block-group layer is the published polygon product.",
    "OTR Owner Polygons (NEWTOTAL) assessor already live — local route-assignment polygons complete full parity with disclosure.",
  ],
};
