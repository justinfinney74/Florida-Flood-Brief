import type { StateConfig } from "./types";

/**
 * Arkansas — ANO (Arkansas Nuclear One) evacuation / protective-action
 * zones from ADH public FeatureServer. Little Rock correctly returns none.
 * Assessor: statewide CAMP already live in parcel-tax.ts.
 */
export const arkansas: StateConfig = {
  code: "AR",
  name: "Arkansas",
  enabled: true,
  bbox: {
    minLng: -94.62,
    minLat: 33.0,
    maxLng: -89.64,
    maxLat: 36.5,
  },
  geocodeBias: {
    defaultStateHint: "AR",
    mapboxBbox: "-94.62,33.0,-89.64,36.5",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Arkansas ANO nuclear EPZ evacuation zones (ADH)",
    url: "https://services5.arcgis.com/vlhGQkz6fSnofVMD/arcgis/rest/services/ANO_EVACUATION_ZONES/FeatureServer/30/query",
    fields: {
      level: "ZONE",
      countyName: "CLASS",
    },
  },
  surge: {
    kind: "none",
    label: "Arkansas surge (not applicable)",
    note: "ANO EPZ zones are nuclear protective-action planning context, not coastal surge.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "05",
  },
  coverageNotes: [
    "Remaining-14 deepen: AR ADH ANO_EVACUATION_ZONES (ZONE) + statewide CAMP assessor + national FEMA/USGS/OpenFEMA.",
    "Russellville / London correctly resolve ANO letter zones; Little Rock returns none outside the EPZ. Fallout-shelter point layers are not used as planning zones.",
  ],
};
