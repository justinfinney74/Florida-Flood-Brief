import type { StateConfig } from "./types";

/**
 * Kansas — KDEM Wolf Creek Nuclear EPZ / EVAC subzones (public view).
 * Topeka / Wichita correctly return none. Assessor: Shawnee County already
 * live in parcel-tax.ts.
 */
export const kansas: StateConfig = {
  code: "KS",
  name: "Kansas",
  enabled: true,
  bbox: {
    minLng: -102.05,
    minLat: 36.99,
    maxLng: -94.59,
    maxLat: 40.0,
  },
  geocodeBias: {
    defaultStateHint: "KS",
    mapboxBbox: "-102.05,36.99,-94.59,40.0",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Kansas KDEM Wolf Creek Nuclear EPZ subzones",
    url: "https://services9.arcgis.com/TBjVrb472JlHWFf7/arcgis/rest/services/Wolf_Creek_2023_View_Only/FeatureServer/9/query",
    fields: {
      /** Subzone labels e.g. SW-1 / NE-2; STATUS is operational — not used as level. */
      level: "ZONE_",
      countyName: "REG_CTR",
    },
  },
  surge: {
    kind: "none",
    label: "Kansas surge (not applicable)",
    note: "Wolf Creek EPZ subzones are nuclear protective-action planning context, not coastal surge.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "20",
  },
  coverageNotes: [
    "Remaining-16 revisit: KS KDEM Wolf Creek EVAC/EPZ Zones (ZONE_) + national FEMA/USGS/OpenFEMA.",
    "Topeka / Wichita correctly return none outside the Wolf Creek EPZ. Live WebEOC protective-action status is not used as zone level.",
    "Assessor: Shawnee County already live.",
  ],
};
