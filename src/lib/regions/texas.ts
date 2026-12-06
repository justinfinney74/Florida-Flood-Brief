import type { StateConfig } from "./types";

/**
 * Texas Phase 2 stub — registered but disabled until evacuation/surge layers
 * are wired. FEMA/USGS/premium already work nationwide once enabled.
 */
export const texas: StateConfig = {
  code: "TX",
  name: "Texas",
  enabled: false,
  bbox: {
    minLng: -106.65,
    minLat: 25.84,
    maxLng: -93.51,
    maxLat: 36.5,
  },
  geocodeBias: {
    defaultStateHint: "TX",
    mapboxBbox: "-106.65,25.84,-93.51,36.5",
  },
  evacuation: {
    kind: "none",
    label: "Texas evacuation (pending)",
    note: "Wire county/coastal evacuation layers before enabling TX.",
  },
  surge: {
    kind: "none",
    label: "Texas surge (pending)",
    note: "Coastal surge planning layers TBD — enable with evacuation.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "48",
  },
  coverageNotes: [
    "Disabled stub for multi-state registry — do not enable until evac + surge adapters exist.",
    "OpenFEMA claims FIPS 48 and national FEMA/USGS paths are ready when enabled.",
  ],
};
