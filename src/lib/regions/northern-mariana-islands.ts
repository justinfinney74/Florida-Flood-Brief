import type { StateConfig } from "./types";

/**
 * Northern Mariana Islands (CNMI) tsunami evacuation — PCRP
 * Tsunami_EvacZones_CNMI (officially adopted 2023 maps for Saipan/Tinian/Rota).
 * Assessor values still unavailable on public parcel layers (tenure only).
 */
export const northernMarianaIslands: StateConfig = {
  code: "MP",
  name: "Northern Mariana Islands",
  enabled: true,
  bbox: {
    minLng: 145.13,
    minLat: 14.11,
    maxLng: 145.83,
    maxLat: 20.55,
  },
  geocodeBias: {
    defaultStateHint: "MP",
    mapboxBbox: "145.13,14.11,145.83,20.55",
  },
  evacuation: {
    kind: "arcgis-layered",
    label: "CNMI tsunami evacuation zones (PCRP)",
    layers: [
      {
        url: "https://services3.arcgis.com/4Zeh5m68zOX6235S/arcgis/rest/services/Tsunami_EvacZones_CNMI/FeatureServer/0/query",
        level: "Tsunami Evacuation Zone",
        fields: {
          countyName: "Island",
        },
      },
    ],
  },
  surge: {
    kind: "from-evacuation",
    label: "CNMI tsunami via evacuation-zone context",
    note: "Tsunami Evacuation Zone is planning context from officially adopted CNMI 2023 maps — not a forecast.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "69",
  },
  coverageNotes: [
    "Territory deepen: MP PCRP Tsunami_EvacZones_CNMI (Saipan/Tinian/Rota) + national FEMA/USGS/OpenFEMA.",
    "FINAL PASS LOCKED 2026-12-07: Assessor permanently documented-none — CNMI has no land/building property tax; public parcels are tenure/lot only. Full parity blocked on valuation until a taxable CAMA publishes.",
  ],
};
