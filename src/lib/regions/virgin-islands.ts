import type { StateConfig } from "./types";

/**
 * US Virgin Islands tsunami impact / evacuation polygons — public USVI_Layers
 * FeatureServer layer 6 (USVI_Tsunami). Coastal hit returns fixed level; inland
 * none. VITEMA hurricane doctrine is shelter-in-place; no public hurricane
 * letter-zone FeatureServer found. CaptureCAMA assessor already live.
 */
export const virginIslands: StateConfig = {
  code: "VI",
  name: "U.S. Virgin Islands",
  enabled: true,
  bbox: {
    minLng: -65.09,
    minLat: 17.67,
    maxLng: -64.56,
    maxLat: 18.42,
  },
  geocodeBias: {
    defaultStateHint: "VI",
    mapboxBbox: "-65.09,17.67,-64.56,18.42",
  },
  evacuation: {
    kind: "arcgis-layered",
    label: "USVI tsunami impact / evacuation zones",
    layers: [
      {
        url: "https://services3.arcgis.com/9nfxWATFamVUTTGb/arcgis/rest/services/USVI_Layers/FeatureServer/6/query",
        level: "Tsunami Impact Zone",
      },
    ],
  },
  surge: {
    kind: "from-evacuation",
    label: "USVI tsunami via impact-zone context",
    note: "Tsunami Impact Zone is planning context — not a forecast. VITEMA hurricane guidance is primarily shelter-in-place.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "78",
  },
  coverageNotes: [
    "Territory deepen: VI USVI_Tsunami (layer 6) impact/evac polygons + national FEMA/USGS/OpenFEMA.",
    "Assessor: CaptureCAMA USVI10212021 TotalValue live.",
    "No public VITEMA hurricane letter-zone FeatureServer — shelter-in-place is the published doctrine.",
  ],
};
