import type { StateConfig } from "./types";

/** Florida Phase 1 — all 67 counties via statewide layers + optional county overrides. */
export const florida: StateConfig = {
  code: "FL",
  name: "Florida",
  enabled: true,
  bbox: {
    minLng: -87.65,
    minLat: 24.3,
    maxLng: -79.85,
    maxLat: 31.05,
  },
  geocodeBias: {
    defaultStateHint: "FL",
    mapboxBbox: "-87.65,24.3,-79.85,31.05",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Florida Know Your Zone (KYZ_Evac_20240702_Enrich)",
    url: "https://services.arcgis.com/3wFbqsFPLeKqOlIK/arcgis/rest/services/KYZ_Evac_20240702_Enrich/FeatureServer/28/query",
    fields: {
      level: "EZone",
      countyName: "County_Nam",
      emWeb: "EM_Web",
    },
  },
  countyEvacuationOverrides: {
    sarasota: {
      kind: "arcgis-point",
      label: "Sarasota County StormEvacuationZone",
      matchCountyNames: ["SARASOTA"],
      url: "https://ags3.scgov.net/server/rest/services/Hosted/StormEvacuationZone/FeatureServer/0/query",
      fields: {
        level: "evacuationzone",
        stormCategory: "stormcategory",
        windVelocityMph: "windvelocity",
        surgeHeightFt: "surgeheight",
      },
    },
  },
  surge: {
    kind: "arcgis-point",
    label: "Florida Storm Surge Zones (planning)",
    url: "https://services.arcgis.com/3wFbqsFPLeKqOlIK/arcgis/rest/services/Storm_Surge_Zones_FeatureLayer/FeatureServer/0/query",
    fields: {
      category: "CAT",
      countyName: "COUNTY",
    },
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "12",
  },
  coverageNotes: [
    "FEMA NFHL + USGS EPQS cover all Florida counties.",
    "Evacuation uses statewide Know Your Zone; inland points may return no zone (expected).",
    "Sarasota County uses a higher-detail county layer when the point resolves there.",
    "NOAA SLOSH GeoTIFFs are not queried live; surge uses FL planning layers + evac proxy.",
  ],
};
