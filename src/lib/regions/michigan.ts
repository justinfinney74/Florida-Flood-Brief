import type { StateConfig } from "./types";

/**
 * Michigan — MSP SEOC nuclear 10-mile EPZ sector polygons for Cook, Fermi,
 * and Palisades (Protective Action / evacuation planning). Metro Detroit
 * and inland points outside EPZs correctly return none. Assessor: Detroit /
 * Wayne parcels already live in parcel-tax.ts.
 */
export const michigan: StateConfig = {
  code: "MI",
  name: "Michigan",
  enabled: true,
  bbox: {
    minLng: -90.42,
    minLat: 41.7,
    maxLng: -82.41,
    maxLat: 48.31,
  },
  geocodeBias: {
    defaultStateHint: "MI",
    mapboxBbox: "-90.42,41.7,-82.41,48.31",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Michigan MSP SEOC nuclear EPZ sectors (Cook / Fermi / Palisades)",
    url: "https://services5.arcgis.com/ZqUZ99cjRiEOyN05/arcgis/rest/services/EPZ/FeatureServer/0/query?where=EXCLUDE%3D%27N%27",
    fields: {
      /** Plant name is the clearest single-field label; ZONE/SECTOR remain on the feature for disclosure. */
      level: "Plant",
      countyName: "SECTOR",
    },
  },
  surge: {
    kind: "none",
    label: "Michigan surge (Great Lakes — no tropical surge product)",
    note: "MSP EPZ polygons are nuclear protective-action planning context, not coastal surge.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "26",
  },
  coverageNotes: [
    "29-state gap: MI MSP SEOC 10-mile EPZ sectors (ZONE + Plant/SECTOR) for Cook, Fermi, Palisades + national FEMA/USGS/OpenFEMA.",
    "Detroit / Grand Rapids / inland points outside plant EPZs correctly return none. EXCLUDE=N filter applied.",
    "Assessor: Detroit/Wayne public parcels already live.",
  ],
};
