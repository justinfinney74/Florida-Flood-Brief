import type { StateConfig } from "./types";

/**
 * Louisiana Phase 2 stub — registered but disabled until evacuation/surge
 * layers are wired. Same pattern as Texas.
 */
export const louisiana: StateConfig = {
  code: "LA",
  name: "Louisiana",
  enabled: false,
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
    kind: "none",
    label: "Louisiana evacuation (pending)",
    note: "Wire parish/coastal evacuation layers before enabling LA.",
  },
  surge: {
    kind: "none",
    label: "Louisiana surge (pending)",
    note: "Coastal surge planning layers TBD — enable with evacuation.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "22",
  },
  coverageNotes: [
    "Disabled stub for multi-state registry — do not enable until evac + surge adapters exist.",
    "OpenFEMA claims FIPS 22 and national FEMA/USGS paths are ready when enabled.",
  ],
};
