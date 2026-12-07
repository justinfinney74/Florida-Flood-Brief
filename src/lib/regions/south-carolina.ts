import type { StateConfig } from "./types";

/**
 * South Carolina Phase 2 — statewide hurricane evacuation zones
 * (Horry County OpenData EvacuationZones_SC FeatureServer).
 */
export const southCarolina: StateConfig = {
  code: "SC",
  name: "South Carolina",
  enabled: true,
  bbox: {
    minLng: -83.35,
    minLat: 32.03,
    maxLng: -78.54,
    maxLat: 35.22,
  },
  geocodeBias: {
    defaultStateHint: "SC",
    mapboxBbox: "-83.35,32.03,-78.54,35.22",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "South Carolina Hurricane Evacuation Zones (SCEMD / Horry OpenData)",
    url: "https://gisportal.horrycounty.org/server/rest/services/OpenData/EvacuationZones_SC/FeatureServer/0/query",
    fields: {
      level: "Zone",
      countyName: "CountyName",
    },
  },
  surge: {
    kind: "from-evacuation",
    label: "South Carolina surge via evacuation zone proxy",
    note: "Uses Know-Your-Zone style evacuation polygons as planning context.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "45",
  },
  coverageNotes: [
    "Phase 2: SC statewide bbox with EvacuationZones_SC FeatureServer (Zone A–…).",
    "Inland points may return no zone (expected).",
    "OpenFEMA claims FIPS 45 + national FEMA/USGS apply.",
  ],
};
