import type { StateConfig } from "./types";

/**
 * Puerto Rico tsunami evacuation (zonas de desalojo) — public FeatureServer
 * Zonas_Desalojo_ALL. Coastal hit returns municipality attribution; inland none.
 * CRIM assessor values remain unavailable on public GIS (NUM_CATASTRO only).
 */
export const puertoRico: StateConfig = {
  code: "PR",
  name: "Puerto Rico",
  enabled: true,
  bbox: {
    minLng: -67.95,
    minLat: 17.88,
    maxLng: -65.22,
    maxLat: 18.52,
  },
  geocodeBias: {
    defaultStateHint: "PR",
    mapboxBbox: "-67.95,17.88,-65.22,18.52",
  },
  evacuation: {
    kind: "arcgis-layered",
    label: "Puerto Rico tsunami evacuation zones (desalojo)",
    layers: [
      {
        url: "https://services.arcgis.com/XG15cJAlne2vxtgt/arcgis/rest/services/PR_Tsunami_Evacuation_Zones/FeatureServer/0/query",
        level: "Tsunami Evacuation Zone",
        fields: {
          countyName: "Municipio",
        },
      },
    ],
  },
  surge: {
    kind: "from-evacuation",
    label: "Puerto Rico tsunami via evacuation-zone context",
    note: "Tsunami desalojo polygons are planning context — not a forecast.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "72",
  },
  coverageNotes: [
    "Territory deepen: PR tsunami desalojo polygons (Zonas_Desalojo_ALL) + national FEMA/USGS/OpenFEMA.",
    "Assessor: CRIM Catastro Digital Parcelario/Parcelas/654 via portal proxy (TOTALVAL / LAND+STRUCTURE+TAXABLE).",
    "PREMA 2018 letter zones also exist publicly; tsunami desalojo is the primary local-evac product this pass.",
  ],
};
