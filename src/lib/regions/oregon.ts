import type { StateConfig } from "./types";

/**
 * Oregon — West Coast wave. DOGAMI OTGC-1 Tsunami Evacuation Zones (public
 * MapServer). Inland points correctly miss evacuation polygons; NRI + NFHL
 * still apply. Educational planning context only — not a disclosure product.
 */
export const oregon: StateConfig = {
  code: "OR",
  name: "Oregon",
  enabled: true,
  bbox: {
    minLng: -124.57,
    minLat: 41.99,
    maxLng: -116.46,
    maxLat: 46.29,
  },
  geocodeBias: {
    defaultStateHint: "OR",
    mapboxBbox: "-124.57,41.99,-116.46,46.29",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Oregon Tsunami Evacuation Zones (DOGAMI OTGC-1)",
    // Exclude Outside Hazard Area polygons — keep Local/Distant evacuation zones
    url: "https://gis.dogami.oregon.gov/arcgis/rest/services/Public/OTGC1/MapServer/12/query?where=Tsunami_Region%20LIKE%20%27%25Evacuation%20Zone%25%27",
    fields: {
      level: "Tsunami_Region",
    },
  },
  surge: {
    kind: "from-evacuation",
    label: "Oregon tsunami via DOGAMI evacuation-zone context",
    note: "Local/Distant Tsunami Evacuation Zone is Cascadia/Aleutian planning context — not a forecast.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "41",
  },
  coverageNotes: [
    "Phase 14 West Coast: OR enabled with public DOGAMI OTGC-1 tsunami evacuation polygons + FEMA NFHL/USGS/OpenFEMA FIPS 41 + NRI.",
    "Filtered to Tsunami_Region LIKE %Evacuation Zone% (Local + Distant); Outside Hazard Area returns no local hit.",
    "Wildfire deepen via NRI for now; paid parcel APIs deferred indefinitely.",
  ],
};
