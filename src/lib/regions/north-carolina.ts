import type { StateConfig } from "./types";

/**
 * North Carolina Phase 2 — statewide Hurricane Evacuation Study Zones (NCEM).
 * FEMA/USGS/claims already national; surge uses evacuation proxy.
 */
export const northCarolina: StateConfig = {
  code: "NC",
  name: "North Carolina",
  enabled: true,
  bbox: {
    minLng: -84.32,
    minLat: 33.84,
    maxLng: -75.46,
    maxLat: 36.59,
  },
  geocodeBias: {
    defaultStateHint: "NC",
    mapboxBbox: "-84.32,33.84,-75.46,36.59",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "NCEM Hurricane Evacuation Study Zones",
    url: "https://spartagis.ncem.org/arcgis/rest/services/Public/HurricaneEvacStudyZones/MapServer/0/query",
    fields: {
      level: "Zone",
      countyName: "NAME",
    },
  },
  surge: {
    kind: "from-evacuation",
    label: "North Carolina surge via evacuation zone proxy",
    note: "Uses NCEM study zones as planning context until a dedicated surge layer is wired.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "37",
  },
  coverageNotes: [
    "Phase 2: statewide NC bbox with NCEM Hurricane Evacuation Study Zones (A–E).",
    "Inland points may return no zone (expected).",
    "OpenFEMA claims FIPS 37 + national FEMA/USGS apply.",
  ],
};
