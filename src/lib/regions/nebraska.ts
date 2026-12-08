import type { StateConfig } from "./types";

/**
 * Nebraska — Cooper Nuclear Station EPZ letter zones (MOSEMA public
 * FeatureServer, layer epz_cooper_Dissolve2). Omaha / Lincoln correctly
 * return none. Assessor: Douglas County TOTAL_VALU already live.
 * Ring-buffer distances on layer 0 are not used.
 */
export const nebraska: StateConfig = {
  code: "NE",
  name: "Nebraska",
  enabled: true,
  bbox: {
    minLng: -104.05,
    minLat: 39.99,
    maxLng: -95.31,
    maxLat: 43.0,
  },
  geocodeBias: {
    defaultStateHint: "NE",
    mapboxBbox: "-104.05,39.99,-95.31,43.0",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Nebraska Cooper Nuclear EPZ letter zones (MOSEMA)",
    url: "https://services2.arcgis.com/jWXb6JPWtBjOCalT/arcgis/rest/services/Cooper_Nuclear_Station_EPZ_WFL1/FeatureServer/2/query",
    fields: {
      level: "zone",
    },
  },
  surge: {
    kind: "none",
    label: "Nebraska surge (not applicable)",
    note: "Cooper EPZ letter zones are nuclear protective-action planning context, not coastal surge.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "31",
  },
  coverageNotes: [
    "Remaining-15 deepen: NE Cooper Nuclear EPZ letter zones (MOSEMA epz_cooper_Dissolve2) + Douglas TOTAL_VALU assessor + national FEMA/USGS/OpenFEMA.",
    "Nemaha / Brownville correctly resolve letter zones; Omaha / Lincoln return none outside the EPZ. Multi-ring distance buffers (layer 0) and MO-only sector join (layer 1) are not used.",
  ],
};
