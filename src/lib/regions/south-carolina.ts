import type { StateConfig } from "./types";

/** South Carolina Phase 2 stub — disabled until coastal evacuation/surge layers exist. */
export const southCarolina: StateConfig = {
  code: "SC",
  name: "South Carolina",
  enabled: false,
  bbox: {
    minLng: -83.35,
    minLat: 32.03,
    maxLng: -78.54,
    maxLat: 35.22,
  },
  geocodeBias: {
    defaultStateHint: "SC",
    mapboxBbox: "-83.35,32.03,-78.54,35.22",
  },
  evacuation: {
    kind: "none",
    label: "South Carolina evacuation (pending)",
    note: "Wire coastal evacuation layers before enabling SC.",
  },
  surge: {
    kind: "none",
    label: "South Carolina surge (pending)",
    note: "Coastal surge planning layers TBD — enable with evacuation.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "45",
  },
  coverageNotes: [
    "Disabled stub — enable only after evacuation + surge adapters are configured.",
    "OpenFEMA claims FIPS 45 ready when enabled.",
  ],
};
