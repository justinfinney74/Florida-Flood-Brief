import type { StateConfig } from "./types";

/**
 * Wisconsin — WEM SEOC Point Beach Nuclear EPZ protective-action subareas
 * (BLOCK labels). Milwaukee / Madison / Manitowoc correctly return none
 * outside the EPZ. Assessor: Milwaukee County parcels already live in
 * parcel-tax.ts.
 */
export const wisconsin: StateConfig = {
  code: "WI",
  name: "Wisconsin",
  enabled: true,
  bbox: {
    minLng: -92.89,
    minLat: 42.49,
    maxLng: -86.25,
    maxLat: 47.31,
  },
  geocodeBias: {
    defaultStateHint: "WI",
    mapboxBbox: "-92.89,42.49,-86.25,47.31",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Wisconsin WEM Point Beach Nuclear EPZ subareas",
    url: "https://services2.arcgis.com/m4ifbfJVkN6lFRO3/arcgis/rest/services/Sub_Areas_and_Total_Population/FeatureServer/0/query",
    fields: {
      level: "BLOCK",
    },
  },
  surge: {
    kind: "none",
    label: "Wisconsin surge (Great Lakes — no tropical surge product)",
    note: "Point Beach EPZ subareas are nuclear protective-action planning context, not coastal surge.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "55",
  },
  coverageNotes: [
    "29-state gap: WI WEM SEOC Point Beach Nuclear EPZ subareas (BLOCK) + national FEMA/USGS/OpenFEMA.",
    "Milwaukee / Madison / Manitowoc correctly return none outside the Point Beach EPZ. PB evacuation routes are line geometry — not used as zones. Operational Affected status on evacuated-subareas layer is not used as level.",
    "Assessor: Milwaukee County public parcels already live.",
  ],
};
