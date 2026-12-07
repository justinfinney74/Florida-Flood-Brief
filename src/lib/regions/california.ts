import type { StateConfig } from "./types";

/**
 * California — West Coast wave. Statewide routing; local coastal adapter is
 * CGS/Cal OES Tsunami Hazard Area polygons (public GIS). Inland CA correctly
 * misses tsunami polygons; NRI + NFHL still apply. Not for real-estate
 * disclosure — educational evacuation planning context only.
 */
export const california: StateConfig = {
  code: "CA",
  name: "California",
  enabled: true,
  bbox: {
    minLng: -124.48,
    minLat: 32.53,
    maxLng: -114.13,
    maxLat: 42.01,
  },
  geocodeBias: {
    defaultStateHint: "CA",
    mapboxBbox: "-124.48,32.53,-114.13,42.01",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "California Tsunami Hazard Area (CGS / Cal OES)",
    // Only "Yes" polygons — layer also contains Outside Hazard Area features
    url: "https://gis.conservation.ca.gov/server/rest/services/CGS/IW_Tsunami_Hazard_Area/FeatureServer/0/query?where=Evacuate%20LIKE%20%27Yes%25%27",
    fields: {
      level: "Evacuate",
      countyName: "County",
    },
  },
  surge: {
    kind: "from-evacuation",
    label: "California tsunami / coastal surge via hazard-area context",
    note: "Tsunami Hazard Area is an evacuation-planning envelope — not a forecast or disclosure product.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "06",
  },
  coverageNotes: [
    "Phase 14 West Coast: CA enabled with public CGS Tsunami Hazard Area polygons + FEMA NFHL/USGS/OpenFEMA FIPS 06 + NRI.",
    "Evacuate field filtered to Yes* only; Outside Hazard Area points return no local polygon (expected).",
    "Wildfire / EQ deepen via NRI for now; paid parcel APIs deferred indefinitely.",
  ],
};
