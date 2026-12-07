import type { StateConfig } from "./types";

/**
 * Mississippi coastal stub — researched GGNS / MEMA hub layers did not return
 * usable lettered zone hits for sample coastal points in this wave.
 */
export const mississippi: StateConfig = {
  code: "MS",
  name: "Mississippi",
  enabled: false,
  bbox: {
    minLng: -91.66,
    minLat: 30.17,
    maxLng: -88.1,
    maxLat: 35.0,
  },
  geocodeBias: {
    defaultStateHint: "MS",
    mapboxBbox: "-91.66,30.17,-88.1,35.0",
  },
  evacuation: {
    kind: "none",
    label: "Mississippi evacuation (pending)",
    note: "Need a verified MEMA/coastal polygon FeatureServer with lettered zones before enabling.",
  },
  surge: {
    kind: "none",
    label: "Mississippi surge (pending)",
    note: "Enable with evacuation adapter.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "28",
  },
  coverageNotes: [
    "Disabled pending verified coastal evacuation polygon service.",
    "National FEMA/USGS/OpenFEMA FIPS 28 ready when enabled.",
  ],
};
