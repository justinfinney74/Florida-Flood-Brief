import type { BBox, StateConfig } from "./types";

/**
 * Federal-only market factory — FEMA NFHL + USGS EPQS + OpenFEMA claims;
 * evacuation/surge = none until local polygons land. Used to cover the
 * remaining of all 56 markets (50 + DC + PR/GU/VI/AS/MP) without waiting.
 */

type FederalSpec = {
  code: string;
  name: string;
  stateFips: string;
  bbox: BBox;
  note?: string;
};

function federalOnly(spec: FederalSpec): StateConfig {
  return {
    code: spec.code,
    name: spec.name,
    enabled: true,
    bbox: spec.bbox,
    geocodeBias: {
      defaultStateHint: spec.code,
      mapboxBbox: `${spec.bbox.minLng},${spec.bbox.minLat},${spec.bbox.maxLng},${spec.bbox.maxLat}`,
    },
    evacuation: {
      kind: "none",
      label: `${spec.name} evacuation (federal-only pass)`,
      note:
        spec.note ||
        "No local evacuation polygon adapter yet — flood/elevation/claims still run via national FEMA/USGS/OpenFEMA.",
    },
    surge: {
      kind: "none",
      label: `${spec.name} surge (pending local adapter)`,
      note: "Enable with county/territory evacuation or surge polygons when available.",
    },
    claims: {
      kind: "openfema-nfip",
      stateFips: spec.stateFips,
    },
    coverageNotes: [
      `Federal + NRI multi-hazard for ${spec.code}: FEMA NFHL + USGS EPQS + OpenFEMA FIPS ${spec.stateFips} + census-tract hazard bands.`,
      spec.note ||
        "Local evacuation/surge polygons not wired — inland markets emphasize riverine flood, tornado, hail, heat, wildfire, and winter via NRI + NFHL.",
      "Closing costs, utilities, and HOI use state educational profiles where configured (Phase 24 inland deepen); else national defaults.",
    ],
  };
}

/** Approximate bboxes — routing prefers Census state/territory code over bbox. */
const SPECS: FederalSpec[] = [
  { code: "AK", name: "Alaska", stateFips: "02", bbox: { minLng: -179.15, minLat: 51.21, maxLng: -129.98, maxLat: 71.39 } },
  { code: "AZ", name: "Arizona", stateFips: "04", bbox: { minLng: -114.82, minLat: 31.33, maxLng: -109.04, maxLat: 37.0 }, note: "Phase 24 Wave C: heat/monsoon/wildfire; Maricopa Assessor public parcels live." },
  { code: "AR", name: "Arkansas", stateFips: "05", bbox: { minLng: -94.62, minLat: 33.0, maxLng: -89.64, maxLat: 36.5 }, note: "Phase 24 Wave B: severe wx + riverine; HOI/closing/utilities profiles; no local evac polygons." },
  // CA moved to california.ts (Tsunami Hazard Area adapter) — keep out of federal-only spread
  { code: "CO", name: "Colorado", stateFips: "08", bbox: { minLng: -109.06, minLat: 36.99, maxLng: -102.04, maxLat: 41.0 }, note: "Phase 24 Wave C: hail/wildfire WUI; HOI/closing/utilities profiles; Denver ODC parcels live." },
  { code: "CT", name: "Connecticut", stateFips: "09", bbox: { minLng: -73.73, minLat: 40.99, maxLng: -71.79, maxLat: 42.05 } },
  { code: "DE", name: "Delaware", stateFips: "10", bbox: { minLng: -75.79, minLat: 38.45, maxLng: -74.98, maxLat: 39.84 } },
  { code: "DC", name: "District of Columbia", stateFips: "11", bbox: { minLng: -77.12, minLat: 38.79, maxLng: -76.91, maxLat: 38.99 } },
  { code: "HI", name: "Hawaii", stateFips: "15", bbox: { minLng: -178.33, minLat: 18.91, maxLng: -154.81, maxLat: 28.4 }, note: "Tsunami/coastal adapters queued; federal flood layers apply where mapped." },
  { code: "ID", name: "Idaho", stateFips: "16", bbox: { minLng: -117.24, minLat: 41.99, maxLng: -111.04, maxLat: 49.0 }, note: "Phase 24 Wave C: wildfire WUI / winter; HOI/closing/utilities profiles." },
  { code: "IL", name: "Illinois", stateFips: "17", bbox: { minLng: -91.51, minLat: 36.97, maxLng: -87.02, maxLat: 42.51 } },
  { code: "IN", name: "Indiana", stateFips: "18", bbox: { minLng: -88.1, minLat: 37.77, maxLng: -84.78, maxLat: 41.76 } },
  { code: "IA", name: "Iowa", stateFips: "19", bbox: { minLng: -96.64, minLat: 40.38, maxLng: -90.14, maxLat: 43.5 } },
  { code: "KS", name: "Kansas", stateFips: "20", bbox: { minLng: -102.05, minLat: 36.99, maxLng: -94.59, maxLat: 40.0 }, note: "Phase 24 Wave B: hail/tornado belt; HOI/closing/utilities profiles; no local evac polygons." },
  { code: "KY", name: "Kentucky", stateFips: "21", bbox: { minLng: -89.57, minLat: 36.5, maxLng: -81.96, maxLat: 39.15 }, note: "Phase 24 Wave B: Ohio River / severe wx; HOI/closing/utilities profiles; no local evac polygons." },
  { code: "ME", name: "Maine", stateFips: "23", bbox: { minLng: -71.08, minLat: 43.06, maxLng: -66.95, maxLat: 47.46 } },
  { code: "MA", name: "Massachusetts", stateFips: "25", bbox: { minLng: -73.51, minLat: 41.24, maxLng: -69.93, maxLat: 42.89 } },
  { code: "MI", name: "Michigan", stateFips: "26", bbox: { minLng: -90.42, minLat: 41.7, maxLng: -82.41, maxLat: 48.31 } },
  { code: "MN", name: "Minnesota", stateFips: "27", bbox: { minLng: -97.24, minLat: 43.5, maxLng: -89.49, maxLat: 49.38 } },
  { code: "MO", name: "Missouri", stateFips: "29", bbox: { minLng: -95.77, minLat: 35.99, maxLng: -89.1, maxLat: 40.61 } },
  { code: "MT", name: "Montana", stateFips: "30", bbox: { minLng: -116.05, minLat: 44.36, maxLng: -104.04, maxLat: 49.0 }, note: "Phase 24 Wave C: wildfire WUI / winter; HOI/closing/utilities profiles." },
  { code: "NE", name: "Nebraska", stateFips: "31", bbox: { minLng: -104.05, minLat: 39.99, maxLng: -95.31, maxLat: 43.0 }, note: "Phase 24 Wave B: Plains hail/convective; HOI/closing/utilities profiles; no local evac polygons." },
  { code: "NV", name: "Nevada", stateFips: "32", bbox: { minLng: -120.01, minLat: 35.0, maxLng: -114.04, maxLat: 42.0 }, note: "Phase 24 Wave C: desert heat/wildfire; HOI/closing/utilities profiles; Clark GISMO APN/acres live." },
  { code: "NH", name: "New Hampshire", stateFips: "33", bbox: { minLng: -72.56, minLat: 42.7, maxLng: -70.7, maxLat: 45.31 } },
  { code: "NJ", name: "New Jersey", stateFips: "34", bbox: { minLng: -75.56, minLat: 38.93, maxLng: -73.89, maxLat: 41.36 } },
  { code: "NM", name: "New Mexico", stateFips: "35", bbox: { minLng: -109.05, minLat: 31.33, maxLng: -103.0, maxLat: 37.0 }, note: "Phase 24 Wave C: wildfire/hail/drought; HOI/closing/utilities profiles." },
  { code: "NY", name: "New York", stateFips: "36", bbox: { minLng: -79.76, minLat: 40.5, maxLng: -71.86, maxLat: 45.01 }, note: "Phase 24 Wave D inland: winter/riverine profiles; NYC/LI coastal customs differ." },
  { code: "ND", name: "North Dakota", stateFips: "38", bbox: { minLng: -104.05, minLat: 45.94, maxLng: -96.55, maxLat: 49.0 }, note: "Phase 24 Wave E: Plains winter/hail; HOI/closing/utilities profiles." },
  { code: "OH", name: "Ohio", stateFips: "39", bbox: { minLng: -84.82, minLat: 38.4, maxLng: -80.52, maxLat: 41.98 } },
  { code: "OK", name: "Oklahoma", stateFips: "40", bbox: { minLng: -103.0, minLat: 33.62, maxLng: -94.43, maxLat: 37.0 }, note: "Phase 24 Wave B: Tornado Alley; Oklahoma County TaxParcelsPublics_view (AGO) live — gis/maps.oklahomacounty.org DNS dead." },
  // OR moved to oregon.ts (DOGAMI tsunami evacuation) — keep out of federal-only spread
  { code: "PA", name: "Pennsylvania", stateFips: "42", bbox: { minLng: -80.52, minLat: 39.72, maxLng: -74.69, maxLat: 42.27 }, note: "Phase 24 Wave D: riverine/winter; Philadelphia OPA public parcels live." },
  { code: "RI", name: "Rhode Island", stateFips: "44", bbox: { minLng: -71.86, minLat: 41.15, maxLng: -71.12, maxLat: 42.02 } },
  { code: "SD", name: "South Dakota", stateFips: "46", bbox: { minLng: -104.06, minLat: 42.48, maxLng: -96.44, maxLat: 45.95 }, note: "Phase 24 Wave E: Plains hail/winter; HOI/closing/utilities profiles." },
  { code: "TN", name: "Tennessee", stateFips: "47", bbox: { minLng: -90.31, minLat: 34.98, maxLng: -81.65, maxLat: 36.68 }, note: "Phase 24 Wave B: Dixie Alley; Metro Nashville/Davidson public parcel adapter live." },
  { code: "UT", name: "Utah", stateFips: "49", bbox: { minLng: -114.05, minLat: 36.99, maxLng: -109.04, maxLat: 42.0 }, note: "Phase 24 Wave C: Wasatch seismic/wildfire; HOI/closing/utilities profiles." },
  { code: "VT", name: "Vermont", stateFips: "50", bbox: { minLng: -73.44, minLat: 42.73, maxLng: -71.46, maxLat: 45.02 } },
  // WA moved to washington.ts (WGS tsunami hazard) — keep out of federal-only spread
  { code: "WV", name: "West Virginia", stateFips: "54", bbox: { minLng: -82.64, minLat: 37.2, maxLng: -77.72, maxLat: 40.64 }, note: "Phase 24 Wave D: Appalachian riverine/winter; HOI/closing/utilities profiles." },
  { code: "WI", name: "Wisconsin", stateFips: "55", bbox: { minLng: -92.89, minLat: 42.49, maxLng: -86.81, maxLat: 47.08 } },
  { code: "WY", name: "Wyoming", stateFips: "56", bbox: { minLng: -111.06, minLat: 40.99, maxLng: -104.05, maxLat: 45.01 }, note: "Phase 24 Wave E: high plains winter/wildfire fringe; HOI/closing/utilities profiles." },
  // Five territories — same full-treatment backlog; federal flood where NFHL exists
  { code: "PR", name: "Puerto Rico", stateFips: "72", bbox: { minLng: -67.95, minLat: 17.88, maxLng: -65.22, maxLat: 18.52 }, note: "Territory: federal-only first pass; hurricane evac/assessor adapters queued." },
  { code: "GU", name: "Guam", stateFips: "66", bbox: { minLng: 144.61, minLat: 13.23, maxLng: 144.96, maxLat: 13.65 }, note: "Territory: typhoon/coastal adapters queued; no permanent skip." },
  { code: "VI", name: "U.S. Virgin Islands", stateFips: "78", bbox: { minLng: -65.09, minLat: 17.67, maxLng: -64.56, maxLat: 18.42 }, note: "Territory: hurricane evac adapters queued." },
  { code: "AS", name: "American Samoa", stateFips: "60", bbox: { minLng: -171.09, minLat: -14.55, maxLng: -169.42, maxLat: -14.16 }, note: "Territory: local adapters queued; federal layers where available." },
  { code: "MP", name: "Northern Mariana Islands", stateFips: "69", bbox: { minLng: 145.13, minLat: 14.11, maxLng: 145.83, maxLat: 20.55 }, note: "Territory: typhoon adapters queued; no permanent skip." },
];

export const federalOnlyStates: Record<string, StateConfig> = Object.fromEntries(
  SPECS.map((s) => [s.code, federalOnly(s)]),
);

export const federalOnlyCodes = SPECS.map((s) => s.code);
