import type { StateConfig } from "./types";

/**
 * Arizona DEMA statewide Emergency Evacuation Zones (Ready-Set-Go planning).
 * Public Arizona_Evacuation_Zones FeatureServer — ZoneName + County.
 * Status (None/Set/Go) is operational order state, not zone identity — do not
 * map Status as the level field (None would be rejected as unusable).
 * Assessor: Maricopa County Assessor FCV already live in parcel-tax.ts.
 */
export const arizona: StateConfig = {
  code: "AZ",
  name: "Arizona",
  enabled: true,
  bbox: {
    minLng: -114.82,
    minLat: 31.33,
    maxLng: -109.04,
    maxLat: 37.0,
  },
  geocodeBias: {
    defaultStateHint: "AZ",
    mapboxBbox: "-114.82,31.33,-109.04,37.0",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Arizona DEMA Emergency Evacuation Zones",
    url: "https://services6.arcgis.com/l7uujk4hHifqabRB/arcgis/rest/services/Arizona_Evacuation_Zones/FeatureServer/0/query",
    fields: {
      level: "ZoneName",
      countyName: "County",
    },
  },
  surge: {
    kind: "none",
    label: "Arizona surge (not applicable)",
    note: "No coastal surge product; DEMA evacuation polygons are statewide emergency planning context (Ready-Set-Go).",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "04",
  },
  coverageNotes: [
    "29-state gap: AZ DEMA statewide Emergency Evacuation Zones (ZoneName) + national FEMA/USGS/OpenFEMA.",
    "Zones cover incorporated places, CDPs, parks, and planning units; Status Set/Go is operational — ZoneName is the planning identity.",
    "Assessor: Maricopa County Assessor FCV_CUR already live.",
  ],
};
