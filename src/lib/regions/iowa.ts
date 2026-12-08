import type { StateConfig } from "./types";

/**
 * Iowa — HSEMD REP nuclear EPZ subareas (DAEC / QCNS / FCNS) hosted on
 * ArcGIS Online with valid TLS. Des Moines correctly returns none.
 * Assessor: Polk AssessedTotalValue already live in parcel-tax.ts.
 * Do not use eoc.iowa.gov (TLS verify failure / no SSL bypass).
 * Status is operational WebEOC state — not used as zone level.
 */
export const iowa: StateConfig = {
  code: "IA",
  name: "Iowa",
  enabled: true,
  bbox: {
    minLng: -96.64,
    minLat: 40.38,
    maxLng: -90.14,
    maxLat: 43.5,
  },
  geocodeBias: {
    defaultStateHint: "IA",
    mapboxBbox: "-96.64,40.38,-90.14,43.5",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Iowa HSEMD nuclear EPZ subareas (DAEC / QCNS / FCNS)",
    url: "https://services6.arcgis.com/NOS68nRymSXYpPkz/arcgis/rest/services/subareas/FeatureServer/0/query",
    fields: {
      level: "Subarea",
      countyName: "Facility",
    },
  },
  surge: {
    kind: "none",
    label: "Iowa surge (not applicable)",
    note: "HSEMD REP subareas are nuclear protective-action planning context, not coastal surge.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "19",
  },
  coverageNotes: [
    "Remaining-14 deepen: IA HSEMD AGO-hosted REP subareas (Facility+Subarea) + Polk assessor + national FEMA/USGS/OpenFEMA.",
    "Palo / Cedar Rapids / Center Point resolve DAEC subareas; Des Moines returns none. eoc.iowa.gov MapServer skipped (TLS CERT_VERIFY_FAILED; no bypass). Status field is operational — not zone level.",
  ],
};
