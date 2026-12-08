import type { StateConfig } from "./types";

/**
 * Montana — Missoula County OEM flood evacuation planning polygons
 * (Evacution_Zones_Public, incidenttype = Flood). Wildfire incident archives
 * on the same service are excluded. Billings / Bozeman correctly return none.
 * Assessor: DNRC cadastral TotalValue already live in parcel-tax.ts.
 */
export const montana: StateConfig = {
  code: "MT",
  name: "Montana",
  enabled: true,
  bbox: {
    minLng: -116.05,
    minLat: 44.36,
    maxLng: -104.04,
    maxLat: 49.0,
  },
  geocodeBias: {
    defaultStateHint: "MT",
    mapboxBbox: "-116.05,44.36,-104.04,49.0",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Montana Missoula flood evacuation zones (OEM)",
    url: "https://services1.arcgis.com/NQWYt9dWr9BlL9QE/arcgis/rest/services/Evacution_Zones_Public/FeatureServer/0/query?where=incidenttype%3D%27Flood%27",
    fields: {
      level: "zonename",
      countyName: "agency",
    },
  },
  surge: {
    kind: "none",
    label: "Montana surge (inland — no tropical surge product)",
    note: "Missoula OEM flood evacuation zones are riverine planning context, not coastal surge.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "30",
  },
  coverageNotes: [
    "Full-parity deepen: MT Missoula OEM flood evacuation polygons (CITY/MRFD/FRFD zones) + DNRC TotalValue assessor + national FEMA/USGS/OpenFEMA.",
    "Missoula downtown resolves CITY zones; Billings / Bozeman return none outside Missoula County. Wildfire incident archives on the same FeatureServer are filtered out (incidenttype=Flood only).",
  ],
};
