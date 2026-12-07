import type { StateConfig } from "./types";

/**
 * Washington — West Coast / Seattle wave. Washington Geological Survey Tsunami
 * Hazard Area polygons (public FeatureServer). Inland points correctly miss;
 * NRI + NFHL still apply. Educational planning context only.
 */
export const washington: StateConfig = {
  code: "WA",
  name: "Washington",
  enabled: true,
  bbox: {
    minLng: -124.79,
    minLat: 45.54,
    maxLng: -116.92,
    maxLat: 49.0,
  },
  geocodeBias: {
    defaultStateHint: "WA",
    mapboxBbox: "-124.79,45.54,-116.92,49.0",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Washington Tsunami Hazard Area (WGS / DNR)",
    url: "https://gis.dnr.wa.gov/site3/rest/services/Geology/Tsunami_Hazard/FeatureServer/36/query",
    fields: {
      level: "TSUNAMI_SCENARIO_NAME",
    },
  },
  surge: {
    kind: "from-evacuation",
    label: "Washington tsunami via WGS hazard-area context",
    note: "Tsunami Hazard Area reflects published regional inundation studies — not a forecast or disclosure product.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "53",
  },
  coverageNotes: [
    "Phase 14 West Coast: WA enabled with public WGS Tsunami Hazard Area polygons + FEMA NFHL/USGS/OpenFEMA FIPS 53 + NRI.",
    "Coastal / Puget Sound study extents may hit waterfront metros; inland (e.g. Spokane) correctly returns no local polygon.",
    "REET-aware closing polish still queued; paid parcel APIs deferred indefinitely.",
  ],
};
