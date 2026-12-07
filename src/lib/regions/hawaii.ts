import type { StateConfig } from "./types";

/**
 * Hawaii tsunami evacuation zones — State GIS Hazards MapServer layer 2.
 * Zone_Type = Tsunami Evacuation Zone; island attribution in `island`.
 */
export const hawaii: StateConfig = {
  code: "HI",
  name: "Hawaii",
  enabled: true,
  bbox: {
    minLng: -178.33,
    minLat: 18.91,
    maxLng: -154.81,
    maxLat: 28.4,
  },
  geocodeBias: {
    defaultStateHint: "HI",
    mapboxBbox: "-160.5,18.9,-154.8,22.3",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Hawaii Tsunami Evacuation Zones (State GIS)",
    url: "https://geodata.hawaii.gov/arcgis/rest/services/Hazards/MapServer/2/query?where=zone_type%3D%27Tsunami%20Evacuation%20Zone%27",
    fields: {
      level: "zone_type",
      countyName: "island",
    },
  },
  surge: {
    kind: "from-evacuation",
    label: "Hawaii tsunami via evacuation-zone context",
    note: "Tsunami Evacuation Zone is planning context for any tsunami warning — not a forecast.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "15",
  },
  coverageNotes: [
    "Pacific deepen: HI State GIS Tsunami Evacuation Zones + national FEMA/USGS/OpenFEMA.",
    "Coastal points may need a short buffer to hit polygons; inland correctly returns none.",
    "Assessor: Honolulu County ASMTGIS (CadastralTables/9) landvalue+buildingvalue via LEGDAT_ADDRESS / All_Parcels TMK join.",
  ],
};
