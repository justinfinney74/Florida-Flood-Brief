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
  // AK moved to alaska.ts (KPB tsunami evac + Anchorage assessor) — keep out of federal-only spread
  // AZ moved to arizona.ts (DEMA Emergency Evacuation Zones) — keep out of federal-only spread
  { code: "AR", name: "Arkansas", stateFips: "05", bbox: { minLng: -94.62, minLat: 33.0, maxLng: -89.64, maxLat: 36.5 }, note: "Assessor CAMP live; local-evac documented-none (no public ADEM/GeoStor/county zone polygons). Do not invent from NFHL/dam inundation/shelters." },
  // CA moved to california.ts (Tsunami Hazard Area adapter) — keep out of federal-only spread
  // CO moved to colorado.ts (El Paso / Gilpin / San Juan evacuation) — keep out of federal-only spread
  // CT moved to connecticut.ts (DEMHS/DEEP hurricane evacuation 2014) — keep out of federal-only spread
  // DE moved to delaware.ts (Know Your Zone evacuation) — keep out of federal-only spread
  // DC moved to district-of-columbia.ts (HSEMA block-group → route assignment) — keep out of federal-only spread
  // HI moved to hawaii.ts (State GIS tsunami evacuation) — keep out of federal-only spread
  // ID moved to idaho.ts (Boise County evacuation zones) — keep out of federal-only spread
  { code: "IA", name: "Iowa", stateFips: "19", bbox: { minLng: -96.64, minLat: 40.38, maxLng: -90.14, maxLat: 43.5 }, note: "Assessor Polk live; local-evac documented-none (Polk EOC = shelters/sirens/NFHL only; Boone hazmat buffers ≠ community zones). Do not invent." },
  { code: "IL", name: "Illinois", stateFips: "17", bbox: { minLng: -91.51, minLat: 36.97, maxLng: -87.02, maxLat: 42.51 }, note: "Local-evac documented-none; Cook assessor GIS still timeout-blocked. Do not invent." },
  { code: "IN", name: "Indiana", stateFips: "18", bbox: { minLng: -88.1, minLat: 37.77, maxLng: -84.78, maxLat: 41.76 }, note: "Assessor Marion live; local-evac documented-none (no public Indy/IDHS zone polygons). Do not invent." },
  { code: "KS", name: "Kansas", stateFips: "20", bbox: { minLng: -102.05, minLat: 36.99, maxLng: -94.59, maxLat: 40.0 }, note: "Assessor Shawnee live; local-evac documented-none (no KDEM/county community zone FeatureServer). Do not invent." },
  { code: "KY", name: "Kentucky", stateFips: "21", bbox: { minLng: -89.57, minLat: 36.5, maxLng: -81.96, maxLat: 39.15 }, note: "Assessor Boone PVA live; local-evac documented-none (EPA Applegate Superfund ≠ community zones). Do not invent." },
  // ME moved to maine.ts (MEMA Know Your Zone hurricane evacuation) — keep out of federal-only spread
  // MA moved to massachusetts.ts (MassGIS / MEMA hurricane evacuation) — keep out of federal-only spread
  // MI moved to michigan.ts (MSP SEOC nuclear EPZ sectors) — keep out of federal-only spread
  // MN moved to minnesota.ts (Arrowhead county evacuation polygons) — keep out of federal-only spread
  // MO moved to missouri.ts (Callaway Nuclear EPZ subareas) — keep out of federal-only spread
  { code: "MT", name: "Montana", stateFips: "30", bbox: { minLng: -116.05, minLat: 44.36, maxLng: -104.04, maxLat: 49.0 }, note: "Assessor DNRC live; local-evac documented-none (routes/incident only). Do not invent." },
  { code: "NE", name: "Nebraska", stateFips: "31", bbox: { minLng: -104.05, minLat: 39.99, maxLng: -95.31, maxLat: 43.0 }, note: "Assessor Douglas live; local-evac documented-none (Cooper EPZ letter wedges only / no subarea FeatureServer). Do not invent." },
  { code: "NV", name: "Nevada", stateFips: "32", bbox: { minLng: -120.01, minLat: 35.0, maxLng: -114.04, maxLat: 42.0 }, note: "Assessor Clark live; local-evac documented-none (Nevada County CA Genasys false positives only). Do not invent." },
  { code: "NH", name: "New Hampshire", stateFips: "33", bbox: { minLng: -72.56, minLat: 42.7, maxLng: -70.7, maxLat: 45.31 }, note: "On hold: assessor Manchester live; hurricane letter-zone local-evac documented-none — do not continue NH audit this wave." },
  // NJ moved to new-jersey.ts (HES 2020 hurricane evacuation) — keep out of federal-only spread
  { code: "NM", name: "New Mexico", stateFips: "35", bbox: { minLng: -109.05, minLat: 31.33, maxLng: -103.0, maxLat: 37.0 }, note: "Assessor Bernalillo live; local-evac documented-none (Los Alamos routes; Bernalillo CWPP communities ≠ zones). Do not invent." },
  // NY moved to new-york.ts (NYC/Nassau/Suffolk hurricane evacuation) — keep out of federal-only spread
  { code: "ND", name: "North Dakota", stateFips: "38", bbox: { minLng: -104.05, minLat: 45.94, maxLng: -96.55, maxLat: 49.0 }, note: "Assessor Fargo live; local-evac documented-none (Cass County MN false positive only). Do not invent." },
  // OH moved to ohio.ts (Davis-Besse Nuclear EPZ subareas) — keep out of federal-only spread
  { code: "OK", name: "Oklahoma", stateFips: "40", bbox: { minLng: -103.0, minLat: 33.62, maxLng: -94.43, maxLat: 37.0 }, note: "Phase 24 Wave B: Tornado Alley; Oklahoma County TaxParcelsPublics_view (AGO) live — gis/maps.oklahomacounty.org DNS dead." },
  // OR moved to oregon.ts (DOGAMI tsunami evacuation) — keep out of federal-only spread
  { code: "PA", name: "Pennsylvania", stateFips: "42", bbox: { minLng: -80.52, minLat: 39.72, maxLng: -74.69, maxLat: 42.27 }, note: "Phase 24 Wave D: riverine/winter; Philadelphia OPA public parcels live." },
  // RI moved to rhode-island.ts (RIEMA hurricane evacuation) — keep out of federal-only spread
  { code: "SD", name: "South Dakota", stateFips: "46", bbox: { minLng: -104.06, minLat: 42.48, maxLng: -96.44, maxLat: 45.95 }, note: "Phase 24 Wave E: Plains hail/winter; HOI/closing/utilities profiles." },
  { code: "TN", name: "Tennessee", stateFips: "47", bbox: { minLng: -90.31, minLat: 34.98, maxLng: -81.65, maxLat: 36.68 }, note: "Phase 24 Wave B: Dixie Alley; Metro Nashville/Davidson public parcel adapter live." },
  { code: "UT", name: "Utah", stateFips: "49", bbox: { minLng: -114.05, minLat: 36.99, maxLng: -109.04, maxLat: 42.0 }, note: "Phase 24 Wave C: Wasatch seismic/wildfire; HOI/closing/utilities profiles." },
  { code: "VT", name: "Vermont", stateFips: "50", bbox: { minLng: -73.44, minLat: 42.73, maxLng: -71.46, maxLat: 45.02 } },
  // WA moved to washington.ts (WGS tsunami hazard) — keep out of federal-only spread
  { code: "WV", name: "West Virginia", stateFips: "54", bbox: { minLng: -82.64, minLat: 37.2, maxLng: -77.72, maxLat: 40.64 }, note: "Phase 24 Wave D: Appalachian riverine/winter; HOI/closing/utilities profiles." },
  { code: "WI", name: "Wisconsin", stateFips: "55", bbox: { minLng: -92.89, minLat: 42.49, maxLng: -86.81, maxLat: 47.08 } },
  { code: "WY", name: "Wyoming", stateFips: "56", bbox: { minLng: -111.06, minLat: 40.99, maxLng: -104.05, maxLat: 45.01 }, note: "Phase 24 Wave E: high plains winter/wildfire fringe; HOI/closing/utilities profiles." },
  // Five territories — same full-treatment backlog; federal flood where NFHL exists
  // PR moved to puerto-rico.ts (tsunami desalojo polygons) — keep out of federal-only spread

  // GU moved to guam.ts (GovGuamGIS tsunami evacuation) — keep out of federal-only spread
  // VI moved to virgin-islands.ts (USVI_Tsunami impact zones) — keep out of federal-only spread
  { code: "AS", name: "American Samoa", stateFips: "60", bbox: { minLng: -171.09, minLat: -14.55, maxLng: -169.42, maxLat: -14.16 }, note: "Territory: no public official ASEMA evacuation FeatureServer yet (FEMA flow-depth inundation ≠ official zones); assessor queued." },
  // MP moved to northern-mariana-islands.ts (PCRP Tsunami_EvacZones_CNMI) — keep out of federal-only spread
];

export const federalOnlyStates: Record<string, StateConfig> = Object.fromEntries(
  SPECS.map((s) => [s.code, federalOnly(s)]),
);

export const federalOnlyCodes = SPECS.map((s) => s.code);
