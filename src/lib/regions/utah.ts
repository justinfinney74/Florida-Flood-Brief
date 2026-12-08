import type { StateConfig } from "./types";

/**
 * Utah — Davis County, Draper City, and Unified Fire Authority (Salt Lake
 * County) community evacuation-zone polygons. Provo / Utah County correctly
 * return none until a public Utah County layer exists. Assessor: Salt Lake
 * County TOTAL_MKT_VALUE already live in parcel-tax.ts.
 */
export const utah: StateConfig = {
  code: "UT",
  name: "Utah",
  enabled: true,
  bbox: {
    minLng: -114.05,
    minLat: 36.99,
    maxLng: -109.04,
    maxLat: 42.0,
  },
  geocodeBias: {
    defaultStateHint: "UT",
    mapboxBbox: "-114.05,36.99,-109.04,42.0",
  },
  evacuation: {
    kind: "arcgis-layered",
    label: "Utah evacuation zones (Davis / Draper / UFA Salt Lake)",
    layers: [
      {
        url: "https://services6.arcgis.com/W7fIAiDi3rPwiWYN/arcgis/rest/services/EvacuationZones_view/FeatureServer/5/query",
        level: "Davis County Evacuation Zone",
        fields: { level: "NAME", countyName: "spillmancitycode" },
      },
      {
        url: "https://services2.arcgis.com/nAPVXppTJAHM40Se/arcgis/rest/services/DC_Emergency_Areas/FeatureServer/11/query",
        level: "Draper City Emergency Area",
        fields: { level: "AreaName", countyName: "District" },
      },
      {
        url: "https://services2.arcgis.com/EaEIzTgSTIYutToR/arcgis/rest/services/Evacuation_Zones/FeatureServer/0/query",
        level: "UFA Salt Lake Evacuation Zone",
        fields: { level: "Name", countyName: "Jurisdiction" },
      },
    ],
  },
  surge: {
    kind: "none",
    label: "Utah surge (not applicable)",
    note: "No coastal surge product; county/city evacuation polygons are wildfire/emergency planning context.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "49",
  },
  coverageNotes: [
    "29-state gap: UT Davis County + Draper emergency areas + UFA Salt Lake County zones + national FEMA/USGS/OpenFEMA.",
    "Provo / Utah County correctly return none (UFA jurisdictions are Salt Lake County only). Dam inundation layers are not used as community evacuation zones.",
    "Assessor: Salt Lake County TOTAL_MKT_VALUE already live.",
  ],
};
