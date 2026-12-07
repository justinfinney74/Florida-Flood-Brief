import type { StateConfig } from "./types";

/**
 * New Jersey Hurricane Evacuation Study zones (2020) — public FEMA/NJOEM
 * HES FeatureServer. Zone values are county-scoped labels (e.g. Atlantic-B).
 */
export const newJersey: StateConfig = {
  code: "NJ",
  name: "New Jersey",
  enabled: true,
  bbox: {
    minLng: -75.56,
    minLat: 38.93,
    maxLng: -73.89,
    maxLat: 41.36,
  },
  geocodeBias: {
    defaultStateHint: "NJ",
    mapboxBbox: "-75.56,38.93,-73.89,41.36",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "New Jersey Hurricane Evacuation Zones (HES 2020)",
    url: "https://services.arcgis.com/XG15cJAlne2vxtgt/arcgis/rest/services/HES_Hurricane_Evacuation_Zones_NJ_2020/FeatureServer/0/query",
    fields: {
      level: "Zone_Label",
    },
  },
  surge: {
    kind: "from-evacuation",
    label: "New Jersey surge via HES evacuation zone proxy",
    note: "Uses NJHES 2020 county-scoped zone polygons as planning context — not a forecast.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "34",
  },
  coverageNotes: [
    "Northeast deepen: NJ HES_Hurricane_Evacuation_Zones_NJ_2020 + national FEMA/USGS/OpenFEMA.",
    "Zones are county-letter labels (e.g. Atlantic-B, Monmouth-D); some counties extend inland by design.",
    "NJ MOD-IV composite assessor already live — local evac completes full parity for NJ.",
  ],
};
