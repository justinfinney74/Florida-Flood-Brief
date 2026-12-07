import type { StateConfig } from "./types";

/**
 * Texas Phase 2 coastal pilot — Houston / Galveston Bay corridor only.
 * Evac layer: Harris County Hurricane Evac Zones (Matagorda → Galveston).
 */
export const texas: StateConfig = {
  code: "TX",
  name: "Texas (coastal pilot)",
  enabled: true,
  bbox: {
    // Coastal corridor covering Harris / Galveston / Brazoria bay side
    minLng: -96.05,
    minLat: 28.85,
    maxLng: -94.35,
    maxLat: 30.15,
  },
  geocodeBias: {
    defaultStateHint: "TX",
    mapboxBbox: "-96.05,28.85,-94.35,30.15",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Harris County Hurricane Evac Zones (coastal pilot)",
    url: "https://www.gis.hctx.net/arcgis/rest/services/Emer_Response/HurricaneEvacZones/MapServer/0/query",
    fields: {
      level: "Zone",
      countyName: "County",
    },
  },
  surge: {
    kind: "from-evacuation",
    label: "Texas surge via evacuation zone proxy",
    note: "Coastal pilot uses evacuation zone as surge planning context until a dedicated TX surge layer is wired.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "48",
  },
  coverageNotes: [
    "Phase 2 coastal pilot: Houston/Galveston Bay corridor only — not statewide Texas.",
    "Evacuation from Harris County Hurricane Evac Zones (verified for Galveston-area points).",
    "OpenFEMA claims FIPS 48 + national FEMA/USGS apply inside the pilot bbox.",
  ],
};
