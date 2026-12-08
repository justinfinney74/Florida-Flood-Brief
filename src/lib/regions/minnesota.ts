import type { StateConfig } from "./types";

/**
 * Minnesota — flagship local evacuation polygons from Arrowhead counties
 * (St. Louis, Lake, Cook). Wildfire/emergency planning zones; Twin Cities
 * correctly return none until a metro layer exists. Assessor: Hennepin EMV live.
 */
export const minnesota: StateConfig = {
  code: "MN",
  name: "Minnesota",
  enabled: true,
  bbox: {
    minLng: -97.24,
    minLat: 43.5,
    maxLng: -89.49,
    maxLat: 49.38,
  },
  geocodeBias: {
    defaultStateHint: "MN",
    mapboxBbox: "-97.24,43.5,-89.49,49.38",
  },
  evacuation: {
    kind: "arcgis-layered",
    label: "Minnesota Arrowhead county evacuation zones (St. Louis / Lake / Cook)",
    layers: [
      {
        url: "https://services3.arcgis.com/PBz5hDp35DPCX9Xs/arcgis/rest/services/Evacuation_Zones_public/FeatureServer/0/query",
        level: "St. Louis County Evacuation Zone",
        fields: { level: "Name", countyName: "FireAgency" },
      },
      {
        url: "https://services1.arcgis.com/NlvHF2FHoAfPIDvG/arcgis/rest/services/Evacuation_Zones_Public/FeatureServer/0/query",
        level: "Lake County Evacuation Zone",
        fields: { level: "EvacuationZone", countyName: "FireAgency" },
      },
      {
        url: "https://services.arcgis.com/L3KwVADPEG6iD24f/arcgis/rest/services/Evacuation_Zones_Cook_County_MN_public_view/FeatureServer/3/query",
        level: "Cook County MN Evacuation Zone",
        fields: { level: "Zone", countyName: "FireDpt" },
      },
    ],
  },
  surge: {
    kind: "none",
    label: "Minnesota surge (not applicable)",
    note: "No coastal surge product; Arrowhead evacuation polygons are wildfire/emergency planning context.",
  },
  claims: {
    kind: "openfema-nfip",
    stateFips: "27",
  },
  coverageNotes: [
    "29-state gap: MN Arrowhead county evacuation polygons (St. Louis / Lake / Cook) + national FEMA/USGS/OpenFEMA.",
    "Metro Twin Cities correctly return no local-evac hit until a public metro layer appears.",
    "Assessor: Hennepin Met Council Parcels_2025 EMV_TOTAL already live.",
  ],
};
