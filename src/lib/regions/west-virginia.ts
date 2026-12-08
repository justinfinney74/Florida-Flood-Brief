import type { StateConfig } from "./types";

/**
 * West Virginia — WVDHSEM Beaver Valley (BVPS) plume EPZ sector polygons
 * (EPZ_General_Pop, Distance = 10 Mile). Charleston / Morgantown correctly
 * return none. Assessor: Kanawha Total_Appraised already live in parcel-tax.ts.
 * Multi-ring 5/15/20-mile buffers are not used as planning zones.
 */
export const westVirginia: StateConfig = {
  code: "WV",
  name: "West Virginia",
  enabled: true,
  bbox: {
    minLng: -82.64,
    minLat: 37.2,
    maxLng: -77.72,
    maxLat: 40.64,
  },
  geocodeBias: {
    defaultStateHint: "WV",
    mapboxBbox: "-82.64,37.2,-77.72,40.64",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "West Virginia Beaver Valley nuclear EPZ sectors (WVDHSEM)",
    url: "https://services3.arcgis.com/XQfPLTVDElDOMEad/arcgis/rest/services/EPZ_General_Pop/FeatureServer/0/query?where=Distance%3D%2710%20Mile%27",
    fields: {
      level: "Name",
      countyName: "Distance",
    },
  },
  surge: {
    kind: "none",
    label: "West Virginia surge (inland — no tropical surge product)",
    note: "WVDHSEM BVPS 10-mile EPZ sectors are nuclear protective-action planning context, not coastal surge.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "54",
  },
  coverageNotes: [
    "Full-parity deepen: WV WVDHSEM Beaver Valley 10-mile EPZ sectors (Name 10K–10N) + Kanawha Total_Appraised assessor + national FEMA/USGS/OpenFEMA.",
    "Newell / Chester (Hancock) resolve 10-mile sectors; Charleston / Morgantown return none outside the EPZ. 5/15/20-mile rings and route-only layers are not used.",
  ],
};
