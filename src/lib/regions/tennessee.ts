import type { StateConfig } from "./types";

/**
 * Tennessee — TEMA nuclear / DOE protective-action sector polygons for
 * Sequoyah (SQN), Watts Bar (WBN), and Oak Ridge Reservation (ORR).
 * Nashville / Memphis / Knoxville correctly return none. Assessor: Metro
 * Nashville/Davidson already live in parcel-tax.ts.
 */
export const tennessee: StateConfig = {
  code: "TN",
  name: "Tennessee",
  enabled: true,
  bbox: {
    minLng: -90.31,
    minLat: 34.98,
    maxLng: -81.65,
    maxLat: 36.68,
  },
  geocodeBias: {
    defaultStateHint: "TN",
    mapboxBbox: "-90.31,34.98,-81.65,36.68",
  },
  evacuation: {
    kind: "arcgis-layered",
    label: "Tennessee TEMA EPZ / ORR sectors (Sequoyah / Watts Bar / Oak Ridge)",
    layers: [
      {
        url: "https://services1.arcgis.com/kILp9lqGUeOhnDbI/arcgis/rest/services/SQN_Sectors_view/FeatureServer/0/query",
        level: "Sequoyah Nuclear EPZ Sector",
        fields: { level: "GEO_ID", countyName: "Site1" },
      },
      {
        url: "https://services1.arcgis.com/kILp9lqGUeOhnDbI/arcgis/rest/services/WBN_Sectors_view/FeatureServer/0/query",
        level: "Watts Bar Nuclear EPZ Sector",
        fields: { level: "GEO_ID", countyName: "Site1" },
      },
      {
        url: "https://services1.arcgis.com/kILp9lqGUeOhnDbI/arcgis/rest/services/ORR_Sectors_view/FeatureServer/0/query",
        level: "Oak Ridge Reservation Sector",
        fields: { level: "SEC_NAME" },
      },
    ],
  },
  surge: {
    kind: "none",
    label: "Tennessee surge (inland — no tropical surge product)",
    note: "TEMA EPZ / ORR sectors are nuclear / DOE protective-action planning context, not coastal surge.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "47",
  },
  coverageNotes: [
    "29-state gap: TN TEMA SQN + WBN nuclear EPZ sectors + ORR DOE sectors + national FEMA/USGS/OpenFEMA.",
    "Nashville / Memphis / Knoxville correctly return none outside plant / ORR EPZs. BFN route-sign points are not used as zones.",
    "Assessor: Metro Nashville/Davidson public parcels already live.",
  ],
};
