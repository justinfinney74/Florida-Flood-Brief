import type { StateConfig } from "./types";

/**
 * Wyoming — Washakie County community evacuation zones (washEM). Cheyenne /
 * Casper correctly return none until additional county layers exist.
 * Assessor: Wyoming DOR parcels already live in parcel-tax.ts.
 */
export const wyoming: StateConfig = {
  code: "WY",
  name: "Wyoming",
  enabled: true,
  bbox: {
    minLng: -111.06,
    minLat: 40.99,
    maxLng: -104.05,
    maxLat: 45.01,
  },
  geocodeBias: {
    defaultStateHint: "WY",
    mapboxBbox: "-111.06,40.99,-104.05,45.01",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Wyoming Washakie County evacuation zones",
    url: "https://services8.arcgis.com/E5zw9WgzWyNQSbfF/arcgis/rest/services/Washakie_Evacuation_Zones_view/FeatureServer/0/query",
    fields: {
      /** Zone labels WC1…WC36; ReadSetGo is operational status — not used as level. */
      level: "Label",
    },
  },
  surge: {
    kind: "none",
    label: "Wyoming surge (not applicable)",
    note: "No coastal surge product; Washakie evacuation polygons are wildfire/emergency planning context.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "56",
  },
  coverageNotes: [
    "29-state gap: WY Washakie County washEM evacuation zones (Label) + national FEMA/USGS/OpenFEMA.",
    "Cheyenne / Casper correctly return none until additional public county layers appear. ReadSetGo operational status is not used as zone level.",
    "Assessor: Wyoming DOR parcels already live.",
  ],
};
