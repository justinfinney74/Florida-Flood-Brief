import type { BBox, StateConfig } from "./types";

/**
 * Federal-only market factory — FEMA NFHL + USGS EPQS + OpenFEMA claims;
 * evacuation/surge = none until local polygons land. Used to cover the
 * remaining of all 56 markets (50 + DC + PR/GU/VI/AS/MP) without waiting.
 *
 * FINAL PASS LOCKED 2026-12-07 (America/Toronto): IN KY ND NV OK SD VT AS
 * permanently documented-none for local-evac (and AS assessor). User-facing
 * `note` / coverageNotes stay disclosure-safe — audit detail lives in
 * docs/IP-LOG.md + inline comments only.
 */

type FederalSpec = {
  code: string;
  name: string;
  stateFips: string;
  bbox: BBox;
  /** User-facing disclosure (report + soft-preview sourceNotes). */
  note?: string;
};

const EVAC_NONE_DISCLOSURE =
  "No official public local evacuation-zone polygons are published for this market. FEMA flood zone, elevation, NRI multi-hazard bands, and NFIP claims context still apply.";

function federalOnly(spec: FederalSpec): StateConfig {
  const disclosure = spec.note || EVAC_NONE_DISCLOSURE;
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
      label: `${spec.name} local evacuation zones`,
      note: disclosure,
    },
    surge: {
      kind: "none",
      label: `${spec.name} surge`,
      note: "No local surge / tropical product for this market — educational flood and hazard context still apply.",
    },
    claims: {
      kind: "openfema-nfip",
      stateFips: spec.stateFips,
    },
    coverageNotes: [
      `Federal + NRI multi-hazard for ${spec.code}: FEMA NFHL + USGS EPQS + OpenFEMA FIPS ${spec.stateFips} + census-tract hazard bands.`,
      disclosure,
      "Closing costs, utilities, and HOI use state educational profiles where configured; else national defaults.",
    ],
  };
}

/** Approximate bboxes — routing prefers Census state/territory code over bbox. */
const SPECS: FederalSpec[] = [
  // AK–IL, KS, ME–MT, NE, NH–NM, NY, OH, OR–RI, TN–UT, WA–WY, PR/GU/VI/MP: dedicated region files.
  // IN — assessor Marion live; local-evac documented-none (IndyGIS flood rescue ≠ community/EPZ; Cook 10-mi IN=0; FEMA EPZ=0).
  {
    code: "IN",
    name: "Indiana",
    stateFips: "18",
    bbox: { minLng: -88.1, minLat: 37.77, maxLng: -84.78, maxLat: 41.76 },
    note: EVAC_NONE_DISCLOSURE,
  },
  // KY — assessor Boone PVA live; local-evac documented-none (KYEM/Louisville empty; FEMA EPZ=0).
  {
    code: "KY",
    name: "Kentucky",
    stateFips: "21",
    bbox: { minLng: -89.57, minLat: 36.5, maxLng: -81.96, maxLat: 39.15 },
    note: EVAC_NONE_DISCLOSURE,
  },
  // NV — assessor Clark live; Washoe EOC incident-only; FEMA EPZ=0.
  {
    code: "NV",
    name: "Nevada",
    stateFips: "32",
    bbox: { minLng: -120.01, minLat: 35.0, maxLng: -114.04, maxLat: 42.0 },
    note: EVAC_NONE_DISCLOSURE,
  },
  // ND — assessor Fargo live; Cass ESZ is 911 dispatch not evacuation; FEMA EPZ=0.
  {
    code: "ND",
    name: "North Dakota",
    stateFips: "38",
    bbox: { minLng: -104.05, minLat: 45.94, maxLng: -96.55, maxLat: 49.0 },
    note: EVAC_NONE_DISCLOSURE,
  },
  // OK — assessor Oklahoma County live; EPA incident ≠ community zones; FEMA EPZ=0.
  {
    code: "OK",
    name: "Oklahoma",
    stateFips: "40",
    bbox: { minLng: -103.0, minLat: 33.62, maxLng: -94.43, maxLat: 37.0 },
    note: EVAC_NONE_DISCLOSURE,
  },
  // SD — assessor Minnehaha live; no public community/EPZ FS; FEMA EPZ=0.
  {
    code: "SD",
    name: "South Dakota",
    stateFips: "46",
    bbox: { minLng: -104.06, minLat: 42.48, maxLng: -96.44, maxLat: 45.95 },
    note: EVAC_NONE_DISCLOSURE,
  },
  // VT — assessor live; VEM/VCGI audit + FEMA EPZ=0; Vermont Yankee decommissioned.
  {
    code: "VT",
    name: "Vermont",
    stateFips: "50",
    bbox: { minLng: -73.44, minLat: 42.73, maxLng: -71.46, maxLat: 45.02 },
    note: EVAC_NONE_DISCLOSURE,
  },
  // AS — no ASEMA zone FS; no public CAMA. Assessor handled in parcel-tax empty path.
  {
    code: "AS",
    name: "American Samoa",
    stateFips: "60",
    bbox: { minLng: -171.09, minLat: -14.55, maxLng: -169.42, maxLat: -14.16 },
    note:
      "No official public ASEMA tsunami/community evacuation-zone FeatureServer is published. FEMA flood/elevation/claims context still applies where available. County assessor market values are not published on a public CAMA layer.",
  },
];

export const federalOnlyStates: Record<string, StateConfig> = Object.fromEntries(
  SPECS.map((s) => [s.code, federalOnly(s)]),
);

export const federalOnlyCodes = SPECS.map((s) => s.code);
