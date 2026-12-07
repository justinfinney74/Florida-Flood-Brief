import type { StateConfig } from "./types";

/**
 * Louisiana coastal — enabled with FEMA Region 6 Hurricane Evacuation Study
 * (HES) parish study-area polygons. Louisiana public GIS publishes routes and
 * parish HES footprints; Phase I/II/III letter polygons are not in a verified
 * open FeatureServer yet (PDF/Hub only). Disclose study-area ≠ timed phase zone.
 */
export const louisiana: StateConfig = {
  code: "LA",
  name: "Louisiana",
  enabled: true,
  bbox: {
    minLng: -94.04,
    minLat: 28.93,
    maxLng: -88.82,
    maxLat: 33.02,
  },
  geocodeBias: {
    defaultStateHint: "LA",
    mapboxBbox: "-94.04,28.93,-88.82,33.02",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "FEMA R6 Hurricane Evacuation Study boundaries (LA coastal parishes)",
    url: "https://services.arcgis.com/XG15cJAlne2vxtgt/arcgis/rest/services/R6_HES_Boundaries/FeatureServer/45/query",
    fields: {
      level: "HES_Bndry",
      countyName: "NAMELSAD10",
    },
  },
  surge: {
    kind: "from-evacuation",
    label: "Louisiana surge via HES study-area context",
    note: "Uses R6 HES parish footprint as planning context until Phase I/II/III polygons are public.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "22",
  },
  coverageNotes: [
    "Phase 13c: LA enabled — Census state-code routing + FEMA NFHL/USGS/OpenFEMA FIPS 22.",
    "Evacuation adapter: FEMA R6_HES_Boundaries (parish study areas e.g. Southeast LA / Southwest LA), not timed Phase I–III letter zones.",
    "Phase I/II/III polygons remain queued when a verified public FeatureServer appears (GOHSEP PDF/Hub only as of 2026-12-07).",
    "Inland addresses outside HES footprints correctly return no evacuation polygon.",
  ],
};
