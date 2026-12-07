import type { StateConfig } from "./types";

/**
 * Alabama coastal stub — public ArcGIS publishes Zone A/B/C as separate layers,
 * which does not fit the single-layer arcgis-point adapter yet. Keep disabled
 * until a combined polygon layer or multi-layer query adapter exists.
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
    label: "Alabama evacuation (pending multi-layer adapter)",
    note: "ArcGIS Evacuation_Zones exposes Zone A/B/C as separate layers — wire multi-layer query before enabling.",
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
    "Disabled: AL zone layers are split (A/B/C) and need a multi-layer query adapter.",
    "National FEMA/USGS/OpenFEMA FIPS 01 ready when enabled.",
  ],
};
