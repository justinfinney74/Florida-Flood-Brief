import type { StateConfig } from "./types";

/**
 * Texas — statewide routing (Census state code).
 * Coastal hurricane-evac polygons: Harris County Hurricane Evac Zones
 * (Houston / Galveston Bay). Inland TX (DFW, Austin, etc.) is Phase 24 Wave B:
 * no coastal surge/evac hit expected; NRI + NFHL carry diligence; Justin
 * confirmed DFW is inland, not coastal.
 */
export const texas: StateConfig = {
  code: "TX",
  name: "Texas",
  enabled: true,
  bbox: {
    minLng: -106.65,
    minLat: 25.84,
    maxLng: -93.51,
    maxLat: 36.5,
  },
  geocodeBias: {
    defaultStateHint: "TX",
    mapboxBbox: "-106.65,25.84,-93.51,36.5",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Harris County Hurricane Evac Zones (Gulf coast only)",
    url: "https://www.gis.hctx.net/arcgis/rest/services/Emer_Response/HurricaneEvacZones/MapServer/0/query",
    fields: {
      level: "Zone",
      countyName: "County",
    },
  },
  surge: {
    kind: "from-evacuation",
    label: "Texas surge via coastal evacuation zone proxy",
    note: "Local surge/evac polygons cover the Gulf corridor only. Inland TX (DFW/Austin) correctly returns no coastal evac hit — use NRI hurricane/tornado/hail bands instead.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "48",
  },
  coverageNotes: [
    "Statewide TX via Census state-code routing + FEMA NFHL/USGS/OpenFEMA FIPS 48 + NRI multi-hazard.",
    "Gulf coast: Harris County Hurricane Evac Zones (Houston/Galveston Bay). Inland TX (DFW, Austin, etc.) is Phase 24 Wave B — not coastal; no Harris evac/surge overlay expected.",
    "Assessor: public HCAD + Galveston city GIS + DCAD Dallas (Wave B inland flagship); paid parcel APIs deferred indefinitely.",
    "Inland HOI uses TX_INLAND hail/tornado band when lat/lng outside Gulf coastal corridor.",
  ],
};
