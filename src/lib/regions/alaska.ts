import type { StateConfig } from "./types";

/**
 * Alaska — Kenai Peninsula Borough tsunami evacuation polygons as coastal
 * flagship (Homer/Seward). Inland Anchorage correctly misses; NRI + NFHL carry diligence.
 */
export const alaska: StateConfig = {
  code: "AK",
  name: "Alaska",
  enabled: true,
  bbox: {
    minLng: -179.15,
    minLat: 51.21,
    maxLng: -129.98,
    maxLat: 71.44,
  },
  geocodeBias: {
    defaultStateHint: "AK",
    mapboxBbox: "-170,54,-130,71.5",
  },
  evacuation: {
    kind: "arcgis-point",
    label: "Kenai Peninsula Borough Tsunami Evacuation Zones",
    url: "https://services.arcgis.com/ba4DH9pIcqkXJVfl/arcgis/rest/services/KPB_Tsunami_Evacuation_Zones/FeatureServer/0/query",
    fields: {
      level: "Area",
    },
  },
  surge: {
    kind: "from-evacuation",
    label: "Alaska tsunami via KPB evacuation-zone proxy",
    note: "Kenai Peninsula tsunami evacuation polygons are planning context — not a forecast. Other boroughs queued as public layers appear.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "02",
  },
  coverageNotes: [
    "Pacific deepen: KPB Tsunami Evacuation Zones + Municipality of Anchorage PropertyInformation assessor.",
    "Coastal Kenai (Homer/Seward) populates Area; Anchorage inland correctly returns no KPB tsunami hit.",
  ],
};
