/**
 * Region config — adding a US state later means registering a StateConfig,
 * not rewriting FEMA/USGS/premium logic.
 */

export type BBox = {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
};

export type EvacuationArcGisFields = {
  level: string;
  stormCategory?: string;
  windVelocityMph?: string;
  surgeHeightFt?: string;
  countyName?: string;
  emWeb?: string;
};

export type EvacuationAdapterConfig =
  | {
      kind: "arcgis-point";
      /** Human label for report attribution */
      label: string;
      url: string;
      /** Attribute map — field names vary by county/state layer */
      fields: EvacuationArcGisFields;
    }
  | {
      /** Query several zone layers in priority order (e.g. A then B then C). */
      kind: "arcgis-layered";
      label: string;
      layers: Array<{
        url: string;
        /** Fixed zone letter when the layer is zone-specific */
        level: string;
        fields?: Partial<EvacuationArcGisFields>;
      }>;
    }
  | {
      kind: "none";
      label: string;
      note: string;
    };

export type SurgeAdapterConfig =
  | {
      kind: "arcgis-point";
      label: string;
      url: string;
      fields: {
        category: string;
        countyName?: string;
      };
    }
  | {
      kind: "from-evacuation";
      label: string;
      note: string;
    }
  | {
      kind: "none";
      label: string;
      note: string;
    };

export type ClaimsAdapterConfig = {
  kind: "openfema-nfip";
  /** Prefer ZIP filter; fall back to state FIPS prefix when ZIP missing */
  stateFips: string;
};

export type StateConfig = {
  code: string;
  name: string;
  enabled: boolean;
  bbox: BBox;
  /** Census / Mapbox country filter is always US; this scopes suggestions */
  geocodeBias: {
    /** Appended when user omits state */
    defaultStateHint: string;
    mapboxBbox: string;
  };
  evacuation: EvacuationAdapterConfig;
  /** Optional higher-resolution county overrides (e.g. Sarasota County GIS) */
  countyEvacuationOverrides?: Record<
    string,
    EvacuationAdapterConfig & { matchCountyNames: string[] }
  >;
  surge: SurgeAdapterConfig;
  claims: ClaimsAdapterConfig;
  /** Phase notes for admin / data health */
  coverageNotes: string[];
};

export type NationalConfig = {
  defaultStateCode: string;
  states: Record<string, StateConfig>;
};
