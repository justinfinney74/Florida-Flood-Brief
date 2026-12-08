import type { StateConfig } from "./types";

/**
 * New Hampshire — Seabrook Nuclear protective-action sectors (public).
 * Manchester / Concord correctly return none outside the EPZ. Assessor:
 * Manchester TotalValuation already live in parcel-tax.ts. Hurricane
 * letter zones remain unpublished; nuclear EPZ sectors are the local layer.
 */
export const newHampshire: StateConfig = {
  code: "NH",
  name: "New Hampshire",
  enabled: true,
  bbox: {
    minLng: -72.56,
    minLat: 42.7,
    maxLng: -70.7,
    maxLat: 45.31,
  },
  geocodeBias: {
    defaultStateHint: "NH",
    mapboxBbox: "-72.56,42.7,-70.7,45.31",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "New Hampshire Seabrook Nuclear protective-action sectors",
    url: "https://services1.arcgis.com/TXaY625xGc0yvAuQ/arcgis/rest/services/Protective_Action_Sectors/FeatureServer/0/query",
    fields: {
      /** Letter sector A–G; ACTION is operational status — not used as level. */
      level: "ZONE",
      countyName: "Name",
    },
  },
  surge: {
    kind: "none",
    label: "New Hampshire surge (coastal — no tropical surge product wired)",
    note: "Seabrook protective-action sectors are nuclear planning context; hurricane letter zones remain unpublished.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "33",
  },
  coverageNotes: [
    "Remaining-16 revisit: NH Seabrook protective-action sectors (ZONE) + national FEMA/USGS/OpenFEMA.",
    "Manchester / Concord correctly return none outside the Seabrook EPZ. Hurricane letter zones still unpublished — not invented.",
    "Assessor: Manchester TotalValuation already live.",
  ],
};
