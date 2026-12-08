import type { StateConfig } from "./types";

/**
 * Idaho — Boise County structured evacuation zones (public FeatureServer
 * mirror of county emergency-management planning polygons: GV/HSB/LOW/etc.).
 * Ada County / Boise metro correctly return none until a public metro layer
 * appears. Assessor: Ada County TOTALVALUE already live in parcel-tax.ts.
 */
export const idaho: StateConfig = {
  code: "ID",
  name: "Idaho",
  enabled: true,
  bbox: {
    minLng: -117.24,
    minLat: 41.99,
    maxLng: -111.04,
    maxLat: 49.0,
  },
  geocodeBias: {
    defaultStateHint: "ID",
    mapboxBbox: "-117.24,41.99,-111.04,49.0",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Idaho Boise County evacuation zones",
    url: "https://services3.arcgis.com/5dR74OZF27kwYZJF/arcgis/rest/services/ID_Boise_Evacuation_Zones/FeatureServer/0/query",
    fields: {
      level: "Zone",
    },
  },
  surge: {
    kind: "none",
    label: "Idaho surge (not applicable)",
    note: "No coastal surge product; Boise County evacuation polygons are wildfire/emergency planning context.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "16",
  },
  coverageNotes: [
    "29-state gap: ID Boise County structured evacuation zones (Zone) + national FEMA/USGS/OpenFEMA.",
    "Ada County / City of Boise correctly return no local-evac hit until a public metro layer appears (Ada promotes Genasys Protect app; no open FeatureServer found).",
    "Assessor: Ada County TOTALVALUE already live.",
  ],
};
