import type { StateConfig } from "./types";

/** North Carolina Phase 2 stub — disabled until coastal evacuation/surge layers exist. */
export const northCarolina: StateConfig = {
  code: "NC",
  name: "North Carolina",
  enabled: false,
  bbox: {
    minLng: -84.32,
    minLat: 33.84,
    maxLng: -75.46,
    maxLat: 36.59,
  },
  geocodeBias: {
    defaultStateHint: "NC",
    mapboxBbox: "-84.32,33.84,-75.46,36.59",
  },
  evacuation: {
    kind: "none",
    label: "North Carolina evacuation (pending)",
    note: "Wire coastal evacuation layers before enabling NC.",
  },
  surge: {
    kind: "none",
    label: "North Carolina surge (pending)",
    note: "Coastal surge planning layers TBD — enable with evacuation.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "37",
  },
  coverageNotes: [
    "Disabled stub — enable only after evacuation + surge adapters are configured.",
    "OpenFEMA claims FIPS 37 ready when enabled.",
  ],
};
