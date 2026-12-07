export type DataStatus = "ok" | "unavailable" | "estimated" | "skipped";

export type SourceResult<T> = {
  status: DataStatus;
  source: string;
  note?: string;
  data?: T;
};

export type FloodZoneData = {
  fldZone: string;
  zoneSubtype: string | null;
  sfha: boolean;
  staticBfe: number | null;
};

export type ElevationData = {
  elevationFt: number;
  units: "Feet";
  datum: "NAVD88 (approx via USGS EPQS)";
};

export type EvacuationData = {
  level: string;
  stormCategory: string | null;
  windVelocityMph: number | null;
  surgeHeightFt: number | null;
};

export type PremiumEstimate = {
  annualLowUsd: number;
  annualHighUsd: number;
  method: string;
  disclaimer: string;
};

export type ClaimsSummary = {
  sampleSize: number;
  zip: string | null;
  countyCode: string;
  totalPaidSampleUsd: number;
  recentYears: number[];
  note: string;
};

export type GeocodeResult = {
  address: string;
  lat: number;
  lng: number;
  zip: string | null;
  city: string | null;
  state: string | null;
  provider: "mapbox" | "census";
};

export type RiskReport = {
  geocode: GeocodeResult;
  floodZone: SourceResult<FloodZoneData>;
  elevation: SourceResult<ElevationData>;
  evacuation: SourceResult<EvacuationData>;
  premium: SourceResult<PremiumEstimate>;
  claims: SourceResult<ClaimsSummary>;
  surge: SourceResult<{ summary: string; categoryHint: string | null }>;
  resale: SourceResult<{ impactSummary: string; severity: "low" | "moderate" | "elevated" | "high" }>;
  generatedAt: string;
  preview: {
    floodZoneLabel: string;
    elevationFt: number | null;
    sfha: boolean | null;
  };
  regionCode: string;
  coverageNotes: string[];
};

export type PfcProfile = {
  name: string;
  title: string;
  market: string;
  phone: string;
  email: string;
  calendlyUrl: string;
  contactTagline: string;
  note: string;
};
