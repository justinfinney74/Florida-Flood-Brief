import type { StateConfig } from "./types";

/**
 * Alabama coastal stub — the public ALMS Evacuation_Zones A/B/C service that
 * works for Mississippi coastal points did not return hits for Mobile / Gulf
 * Shores samples. Keep disabled until a verified Alabama polygon service exists.
 */
export const alabama: StateConfig = {
  code: "AL",
  name: "Alabama",
  enabled: false,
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
    kind: "none",
    label: "Alabama evacuation (pending verified AL polygon service)",
    note: "ALMS A/B/C layers cover MS coast in testing; Mobile/Gulf Shores samples returned no hits. Need an Alabama-specific polygon service before enabling.",
  },
  surge: {
    kind: "none",
    label: "Alabama surge (pending)",
    note: "Enable with evacuation adapter.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "01",
  },
  coverageNotes: [
    "Blocked/disabled: no verified AL coastal polygon hits on ALMS layers (MS works).",
    "National FEMA/USGS/OpenFEMA FIPS 01 ready when an AL layer is wired.",
  ],
};