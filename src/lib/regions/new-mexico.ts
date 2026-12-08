import type { StateConfig } from "./types";

/**
 * New Mexico — City of Santa Fe OEM Know Your Zone wildfire evacuation
 * polygons (zoneid + zonename). Albuquerque / Las Cruces correctly return
 * none. Assessor: Bernalillo already live in parcel-tax.ts.
 * Route-only Hyde Park / Wilderness Gate layers are not used as zones.
 */
export const newMexico: StateConfig = {
  code: "NM",
  name: "New Mexico",
  enabled: true,
  bbox: {
    minLng: -109.05,
    minLat: 31.33,
    maxLng: -103.0,
    maxLat: 37.0,
  },
  geocodeBias: {
    defaultStateHint: "NM",
    mapboxBbox: "-109.05,31.33,-103.0,37.0",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "New Mexico Santa Fe Know Your Zone wildfire evacuation (OEM)",
    url: "https://services7.arcgis.com/p0Gk2nDbPs7KEqSZ/arcgis/rest/services/NoticesAndEvacuations_KnowYourZone_f7fcd3da0f8c47eb9fd63f8c2397e9e0/FeatureServer/0/query",
    fields: {
      level: "zoneid",
      countyName: "zonename",
    },
  },
  surge: {
    kind: "none",
    label: "New Mexico surge (inland — no tropical surge product)",
    note: "Santa Fe Know Your Zone polygons are wildfire planning context, not coastal surge.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "35",
  },
  coverageNotes: [
    "Full-parity deepen: NM Santa Fe OEM Know Your Zone (zoneid/zonename) + Bernalillo assessor + national FEMA/USGS/OpenFEMA.",
    "Santa Fe WUI neighborhoods resolve lettered zones; Albuquerque / Las Cruces return none until a public metro layer appears. Hyde Park route lines and 2006 WUI hazard analysis are not used as planning zones.",
  ],
};
