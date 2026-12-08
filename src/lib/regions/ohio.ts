import type { StateConfig } from "./types";

/**
 * Ohio — Davis-Besse Nuclear EPZ protective-action subareas (public
 * FeatureServer). Columbus / Cleveland / Cincinnati correctly return none.
 * Assessor: Franklin County Auditor already live in parcel-tax.ts.
 */
export const ohio: StateConfig = {
  code: "OH",
  name: "Ohio",
  enabled: true,
  bbox: {
    minLng: -84.82,
    minLat: 38.4,
    maxLng: -80.52,
    maxLat: 41.98,
  },
  geocodeBias: {
    defaultStateHint: "OH",
    mapboxBbox: "-84.82,38.4,-80.52,41.98",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Ohio Davis-Besse Nuclear EPZ subareas",
    url: "https://services6.arcgis.com/4cXwZ2lQx7yfKV9b/arcgis/rest/services/Davis_Besse_EPZ_Subareas_2019/FeatureServer/0/query",
    fields: {
      level: "Name",
      countyName: "Desciption",
    },
  },
  surge: {
    kind: "none",
    label: "Ohio surge (Great Lakes — no tropical surge product)",
    note: "Davis-Besse EPZ subareas are nuclear protective-action planning context, not coastal surge.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "39",
  },
  coverageNotes: [
    "29-state gap: OH Davis-Besse Nuclear EPZ subareas (Name/ZONE) + national FEMA/USGS/OpenFEMA.",
    "Columbus / Cleveland / Cincinnati correctly return none outside the Davis-Besse EPZ. Perry plant public layers are EIA blast rings only — not used.",
    "Assessor: Franklin County Auditor TOTVALUEBASE already live.",
  ],
};
