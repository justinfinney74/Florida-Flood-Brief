import type { StateConfig } from "./types";

/**
 * Rhode Island RIEMA hurricane evacuation zones (2012) — five county MapServer
 * layers (Providence/Bristol/Newport/Kent/Washington). Field: EVAC (A/B/C).
 */
export const rhodeIsland: StateConfig = {
  code: "RI",
  name: "Rhode Island",
  enabled: true,
  bbox: {
    minLng: -71.86,
    minLat: 41.15,
    maxLng: -71.12,
    maxLat: 42.02,
  },
  geocodeBias: {
    defaultStateHint: "RI",
    mapboxBbox: "-71.86,41.15,-71.12,42.02",
  },
  evacuation: {
    kind: "arcgis-layered",
    label: "Rhode Island Hurricane Evacuation Zones (RIEMA 2012)",
    layers: [
      {
        url: "https://risegis.ri.gov/hosting/rest/services/RIEMA/HurrEvacZones/MapServer/0/query",
        level: "A",
        fields: { level: "EVAC", countyName: "NAME" },
      },
      {
        url: "https://risegis.ri.gov/hosting/rest/services/RIEMA/HurrEvacZones/MapServer/1/query",
        level: "A",
        fields: { level: "EVAC", countyName: "NAME" },
      },
      {
        url: "https://risegis.ri.gov/hosting/rest/services/RIEMA/HurrEvacZones/MapServer/2/query",
        level: "A",
        fields: { level: "EVAC", countyName: "NAME" },
      },
      {
        url: "https://risegis.ri.gov/hosting/rest/services/RIEMA/HurrEvacZones/MapServer/3/query",
        level: "A",
        fields: { level: "EVAC", countyName: "NAME" },
      },
      {
        url: "https://risegis.ri.gov/hosting/rest/services/RIEMA/HurrEvacZones/MapServer/4/query",
        level: "A",
        fields: { level: "EVAC", countyName: "NAME" },
      },
    ],
  },
  surge: {
    kind: "from-evacuation",
    label: "Rhode Island surge via evacuation zone proxy",
    note: "Uses RIEMA 2012 Know Your Zone polygons as planning context — not a forecast.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "44",
  },
  coverageNotes: [
    "Northeast deepen: RI RIEMA HurrEvacZones (5 coastal counties) + national FEMA/USGS/OpenFEMA.",
    "Zone A/B coastal; Providence may return Zone C (Fox Point barrier contingency).",
    "Providence RI property tax roll assessor already live — local evac completes full parity for RI.",
  ],
};
