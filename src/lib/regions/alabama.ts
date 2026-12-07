import type { StateConfig } from "./types";

/**
 * Alabama coastal — enabled with official Mobile County hurricane evacuation
 * Zone 1–4 polygons (AL GSA / CMP Natural Hazards). Baldwin County Zone 1–5
 * polygons are JPG/Hub-only (no verified public FeatureServer). FEMA Region 4
 * has no public R4_HES_Boundaries twin of LA's R6 service, so Baldwin falls
 * back to the AEMA county footprint as a disclosed coastal study-area context
 * (same pattern as LA parish HES study areas ≠ timed phase zones).
 */
export const alabama: StateConfig = {
  code: "AL",
  name: "Alabama",
  enabled: true,
  bbox: {
    minLng: -88.47,
    minLat: 30.14,
    maxLng: -84.89,
    maxLat: 35.01,
  },
  geocodeBias: {
    defaultStateHint: "AL",
    mapboxBbox: "-88.47,30.14,-84.89,35.01",
  },
  evacuation: {
    kind: "arcgis-layered",
    label:
      "Alabama coastal evacuation (Mobile Zone 1–4 + Baldwin study-area fallback)",
    layers: [
      {
        url: "https://map.gsa.state.al.us/arcgis/rest/services/CMP/Natural_Hazards/MapServer/6/query",
        level: "Mobile",
        fields: { level: "NAME" },
      },
      {
        // where=NAME='Baldwin' keeps inland non-Baldwin counties from matching
        url: "https://services5.arcgis.com/Z9xwByitYQVMAR7n/arcgis/rest/services/Activation_Map/FeatureServer/0/query?where=NAME%3D%27Baldwin%27",
        level: "Baldwin coastal study area",
      },
    ],
  },
  surge: {
    kind: "from-evacuation",
    label: "Alabama surge via evacuation / study-area context",
    note: "Uses Mobile Zone 1–4 polygons or Baldwin county study-area footprint as planning context.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "01",
  },
  coverageNotes: [
    "Phase 13a: AL enabled — Census state-code routing + FEMA NFHL/USGS/OpenFEMA FIPS 01.",
    "Mobile County: official AL GSA CMP Natural_Hazards 'Mobile hurricane evacuation zones' (NAME Zone 1–4).",
    "Baldwin County: Zone 1–5 letter polygons not in a verified public FeatureServer (county JPG/map only). Fallback = AEMA Activation_Map Baldwin footprint as study-area context with disclosure.",
    "FEMA Region 4 has no public R4_HES_Boundaries FeatureServer (unlike R6 for LA); ALMS A/B/C layers remain Mississippi-only.",
    "Inland Alabama outside Mobile zones / Baldwin footprint correctly returns no evacuation polygon.",
  ],
};
