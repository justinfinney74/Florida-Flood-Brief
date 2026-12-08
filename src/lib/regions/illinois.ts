import type { StateConfig } from "./types";

/**
 * Illinois — IEMA Quad Cities + Clinton Nuclear EPZ protective-action
 * subareas (public ADDUCI FeatureServers). Chicago / Springfield correctly
 * return none. Assessor: DuPage County FCVTOTAL (Cook GIS remains blocked).
 */
export const illinois: StateConfig = {
  code: "IL",
  name: "Illinois",
  enabled: true,
  bbox: {
    minLng: -91.51,
    minLat: 36.97,
    maxLng: -87.02,
    maxLat: 42.51,
  },
  geocodeBias: {
    defaultStateHint: "IL",
    mapboxBbox: "-91.51,36.97,-87.02,42.51",
  },
  evacuation: {
    kind: "arcgis-layered",
    label: "Illinois IEMA nuclear EPZ subareas (Quad Cities / Clinton)",
    layers: [
      {
        url: "https://services2.arcgis.com/QUAsjBqieHEMNnZW/arcgis/rest/services/QuadCities_FEMA_ADDUCI_UPDATE/FeatureServer/99/query",
        level: "Quad Cities Nuclear EPZ SubArea",
        fields: { level: "SubArea" },
      },
      {
        url: "https://services2.arcgis.com/QUAsjBqieHEMNnZW/arcgis/rest/services/Clinton_FEMA_ADDUCI_UPDATE/FeatureServer/49/query",
        level: "Clinton Nuclear EPZ SubArea",
        fields: { level: "SubArea" },
      },
    ],
  },
  surge: {
    kind: "none",
    label: "Illinois surge (inland — no tropical surge product)",
    note: "IEMA EPZ subareas are nuclear protective-action planning context, not coastal surge.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "17",
  },
  coverageNotes: [
    "Remaining-16 revisit: IL IEMA Quad Cities + Clinton SubArea_ALL + DuPage FCVTOTAL assessor + national FEMA/USGS/OpenFEMA.",
    "Chicago / Springfield correctly return none outside plant EPZs. DuPage incident notices and route-only layers are not used as planning zones. Cook assessor GIS remains timeout-blocked — DuPage is the flagship.",
  ],
};
