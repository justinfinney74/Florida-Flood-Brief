import type { StateConfig } from "./types";

/**
 * Pennsylvania — PEMA Nuclear EPZ sector polygons (2025–26 update) for
 * Limerick (LGS), Peach Bottom (PBAPS), Beaver Valley (BVPS), Susquehanna
 * (SSES), and Columbiana/CCEC. Philadelphia / Pittsburgh correctly return
 * none. Assessor: Philadelphia OPA + Allegheny already live in parcel-tax.ts.
 */
export const pennsylvania: StateConfig = {
  code: "PA",
  name: "Pennsylvania",
  enabled: true,
  bbox: {
    minLng: -80.52,
    minLat: 39.72,
    maxLng: -74.69,
    maxLat: 42.27,
  },
  geocodeBias: {
    defaultStateHint: "PA",
    mapboxBbox: "-80.52,39.72,-74.69,42.27",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Pennsylvania PEMA nuclear EPZ sectors",
    url: "https://services2.arcgis.com/xtuWQvb2YQnp0z3F/arcgis/rest/services/Nuclear_EPZ_Sectors_Update_25_26/FeatureServer/0/query",
    fields: {
      /** Plant code (LGS / PBAPS / BVPS / SSES / CCEC) is the clearest label; Designatio is the sector letter. */
      level: "Name",
      countyName: "Designatio",
    },
  },
  surge: {
    kind: "none",
    label: "Pennsylvania surge (inland — no tropical surge product)",
    note: "PEMA EPZ sectors are nuclear protective-action planning context, not coastal surge.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "42",
  },
  coverageNotes: [
    "29-state gap: PA PEMA Nuclear EPZ sectors (Name plant + Designatio sector) + national FEMA/USGS/OpenFEMA.",
    "Philadelphia / Pittsburgh / inland points outside plant EPZs correctly return none. PEMA evacuation routes are line geometry — not used as zones.",
    "Assessor: Philadelphia OPA + Allegheny open parcels already live.",
  ],
};
