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
  { code: "IA", name: "Iowa", stateFips: "19", bbox: { minLng: -96.64, minLat: 40.38, maxLng: -90.14, maxLat: 43.5 }, note: "Assessor Polk live; local-evac blocked — eoc.iowa.gov Public/rep_public subareas fails standard TLS (CERT_VERIFY_FAILED); no SSL bypass. AGO/geodata.iowa.gov + Butler Know Your Zone templates empty or routes-only. Do not invent." },
  // IL moved to illinois.ts (IEMA Quad Cities/Clinton EPZ + DuPage FCVTOTAL) — keep out of federal-only spread
  { code: "IN", name: "Indiana", stateFips: "18", bbox: { minLng: -88.1, minLat: 37.77, maxLng: -84.78, maxLat: 41.76 }, note: "Assessor Marion live; local-evac documented-none — IndyGIS Evacuation_Areas_2022 is 500-yr flood rescue/inundation (FloodSource), not community/EPZ zones; IDHS folder empty. Do not invent." },
  // KS moved to kansas.ts (KDEM Wolf Creek EPZ subzones) — keep out of federal-only spread
  { code: "KY", name: "Kentucky", stateFips: "21", bbox: { minLng: -89.57, minLat: 36.5, maxLng: -81.96, maxLat: 39.15 }, note: "Assessor Boone PVA live; local-evac documented-none — EPA Applegate Superfund SIP/evac only; KYEM hub has no public zone FS; CT DEMHS KYZ is not KY. Do not invent." },
  // ME moved to maine.ts (MEMA Know Your Zone hurricane evacuation) — keep out of federal-only spread
  // MA moved to massachusetts.ts (MassGIS / MEMA hurricane evacuation) — keep out of federal-only spread
  // MI moved to michigan.ts (MSP SEOC nuclear EPZ sectors) — keep out of federal-only spread
  // MN moved to minnesota.ts (Arrowhead county evacuation polygons) — keep out of federal-only spread
  // MO moved to missouri.ts (Callaway Nuclear EPZ subareas) — keep out of federal-only spread
  { code: "MT", name: "Montana", stateFips: "30", bbox: { minLng: -116.05, minLat: 44.36, maxLng: -104.04, maxLat: 49.0 }, note: "Assessor DNRC live; local-evac documented-none (routes/incident only). Do not invent." },
  { code: "NE", name: "Nebraska", stateFips: "31", bbox: { minLng: -104.05, minLat: 39.99, maxLng: -95.31, maxLat: 43.0 }, note: "Assessor Douglas live; local-evac documented-none (Cooper EPZ letter wedges only / no subarea FeatureServer). Do not invent." },
  { code: "NV", name: "Nevada", stateFips: "32", bbox: { minLng: -120.01, minLat: 35.0, maxLng: -114.04, maxLat: 42.0 }, note: "Assessor Clark live; local-evac documented-none (Nevada County CA Genasys false positives only). Do not invent." },
  // NH moved to new-hampshire.ts (Seabrook protective-action sectors) — keep out of federal-only spread
  // NJ moved to new-jersey.ts (HES 2020 hurricane evacuation) — keep out of federal-only spread
  { code: "NM", name: "New Mexico", stateFips: "35", bbox: { minLng: -109.05, minLat: 31.33, maxLng: -103.0, maxLat: 37.0 }, note: "Assessor Bernalillo live; local-evac documented-none (Los Alamos routes; Bernalillo CWPP communities ≠ zones). Do not invent." },
  // NY moved to new-york.ts (NYC/Nassau/Suffolk hurricane evacuation) — keep out of federal-only spread
  { code: "ND", name: "North Dakota", stateFips: "38", bbox: { minLng: -104.05, minLat: 45.94, maxLng: -96.55, maxLat: 49.0 }, note: "Assessor Fargo live; local-evac documented-none (Cass County MN false positive only). Do not invent." },
  // OH moved to ohio.ts (Davis-Besse Nuclear EPZ subareas) — keep out of federal-only spread
  { code: "OK", name: "Oklahoma", stateFips: "40", bbox: { minLng: -103.0, minLat: 33.62, maxLng: -94.43, maxLat: 37.0 }, note: "Assessor Oklahoma County live; local-evac documented-none (OFS fire warnings + EPA incident only). Do not invent." },
  // OR moved to oregon.ts (DOGAMI tsunami evacuation) — keep out of federal-only spread
  // PA moved to pennsylvania.ts (PEMA Nuclear EPZ sectors) — keep out of federal-only spread
  // RI moved to rhode-island.ts (RIEMA hurricane evacuation) — keep out of federal-only spread
  { code: "SD", name: "South Dakota", stateFips: "46", bbox: { minLng: -104.06, minLat: 42.48, maxLng: -96.44, maxLat: 45.95 }, note: "Assessor Minnehaha live; local-evac documented-none (no public community/EPZ zone FeatureServer). Do not invent." },
  // TN moved to tennessee.ts (TEMA SQN/WBN/ORR sectors) — keep out of federal-only spread
  // UT moved to utah.ts (Davis / Draper / UFA Salt Lake evacuation) — keep out of federal-only spread
  { code: "VT", name: "Vermont", stateFips: "50", bbox: { minLng: -73.44, minLat: 42.73, maxLng: -71.46, maxLat: 45.02 } },
  // WA moved to washington.ts (WGS tsunami hazard) — keep out of federal-only spread
  { code: "WV", name: "West Virginia", stateFips: "54", bbox: { minLng: -82.64, minLat: 37.2, maxLng: -77.72, maxLat: 40.64 }, note: "Assessor live; local-evac documented-none (AGO hits are SC Charleston routes). Do not invent." },
  // WI moved to wisconsin.ts (WEM Point Beach EPZ subareas) — keep out of federal-only spread
  // WY moved to wyoming.ts (Washakie County evacuation zones) — keep out of federal-only spread
  // Five territories — same full-treatment backlog; federal flood where NFHL exists
  // PR moved to puerto-rico.ts (tsunami desalojo polygons) — keep out of federal-only spread

  // GU moved to guam.ts (GovGuamGIS tsunami evacuation) — keep out of federal-only spread
  // VI moved to virgin-islands.ts (USVI_Tsunami impact zones) — keep out of federal-only spread
  { code: "AS", name: "American Samoa", stateFips: "60", bbox: { minLng: -171.09, minLat: -14.55, maxLng: -169.42, maxLat: -14.16 }, note: "Local-evac documented-none (FEMA R9 flow-depth inundation ≠ ASEMA zones). Assessor queued — no public CAMA/value FeatureServer. Do not invent." },
  // MP moved to northern-mariana-islands.ts (PCRP Tsunami_EvacZones_CNMI) — keep out of federal-only spread
];

export const federalOnlyStates: Record<string, StateConfig> = Object.fromEntries(
  SPECS.map((s) => [s.code, federalOnly(s)]),
);

export const federalOnlyCodes = SPECS.map((s) => s.code);
