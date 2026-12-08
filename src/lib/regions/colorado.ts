import type { StateConfig } from "./types";

/**
 * Colorado — flagship local evacuation polygons from El Paso (Genasys /
 * Colorado Springs), Gilpin County, and San Juan County. Wildfire/emergency
 * planning zones; Denver metro correctly returns none until a public metro
 * layer exists. Assessor: Denver ODC parcels already live in parcel-tax.ts.
 */
export const colorado: StateConfig = {
  code: "CO",
  name: "Colorado",
  enabled: true,
  bbox: {
    minLng: -109.06,
    minLat: 36.99,
    maxLng: -102.04,
    maxLat: 41.0,
  },
  geocodeBias: {
    defaultStateHint: "CO",
    mapboxBbox: "-109.06,36.99,-102.04,41.0",
  },
  evacuation: {
    kind: "arcgis-layered",
    label: "Colorado county evacuation zones (El Paso / Gilpin / San Juan)",
    layers: [
      {
        url: "https://services3.arcgis.com/4RbSpZqACDsi1hHk/arcgis/rest/services/Evacuation_Zones/FeatureServer/0/query",
        level: "El Paso County Evacuation Zone",
        fields: { level: "zone_id", countyName: "county_abb" },
      },
      {
        url: "https://gis.gilpincounty.org/server/rest/services/Hosted/Evacuation_Zones_of_Gilpin_County_Colorado/FeatureServer/0/query",
        level: "Gilpin County Evacuation Zone",
        fields: { level: "zone_name", countyName: "county" },
      },
      {
        url: "https://services9.arcgis.com/wkH46IqOhYntFxVp/arcgis/rest/services/SJC_EvacZones2026/FeatureServer/274/query",
        level: "San Juan County Evacuation Zone",
        fields: { level: "ZoneLabel", countyName: "County" },
      },
    ],
  },
  surge: {
    kind: "none",
    label: "Colorado surge (not applicable)",
    note: "No coastal surge product; county evacuation polygons are wildfire/emergency planning context.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "08",
  },
  coverageNotes: [
    "29-state gap: CO El Paso Genasys zones + Gilpin + San Juan County evacuation polygons + national FEMA/USGS/OpenFEMA.",
    "Denver metro correctly returns no local-evac hit until a public metro layer appears (Boulder layers are incident/live feeds, not planning zones).",
    "Assessor: Denver ODC parcels already live.",
  ],
};
