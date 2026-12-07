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

export type HomeownersPropertyType =
  | "single_family"
  | "condo"
  | "townhome"
  | "manufactured";

export type HomeownersPropertyBand = {
  propertyType: HomeownersPropertyType;
  label: string;
  annualLowUsd: number;
  annualHighUsd: number;
  note: string;
};

export type HomeownersEstimate = {
  regionCode: string;
  annualLowUsd: number;
  annualHighUsd: number;
  baselinePropertyType: HomeownersPropertyType;
  factors: string[];
  byPropertyType: HomeownersPropertyBand[];
  method: string;
  disclaimer: string;
};

export type MortgageProduct = {
  id: string;
  label: string;
  rateAprPct: number;
  termYears: number;
  note: string;
};

export type MortgagePaymentExample = {
  loanAmountUsd: number;
  productId: string;
  productLabel: string;
  rateAprPct: number;
  termYears: number;
  monthlyPiUsd: number;
};

export type MortgageContext = {
  asOfLabel: string;
  scope: "nationwide";
  disclaimer: string;
  products: MortgageProduct[];
  exampleLoanAmountsUsd: number[];
  examples: MortgagePaymentExample[];
};

export type RiskReport = {
  geocode: GeocodeResult;
  floodZone: SourceResult<FloodZoneData>;
  elevation: SourceResult<ElevationData>;
  evacuation: SourceResult<EvacuationData>;
  premium: SourceResult<PremiumEstimate>;
  homeowners: SourceResult<HomeownersEstimate>;
  claims: SourceResult<ClaimsSummary>;
  surge: SourceResult<{ summary: string; categoryHint: string | null }>;
  resale: SourceResult<{ impactSummary: string; severity: "low" | "moderate" | "elevated" | "high" }>;
  mortgage: SourceResult<MortgageContext>;
  generatedAt: string;
  preview: {
    floodZoneLabel: string;
    elevationFt: number | null;
    sfha: boolean | null;
  };
  regionCode: string;
  coverageNotes: string[];
};

export type JustinProfile = {
  name: string;
  title: string;
  market: string;
  phone: string;
  email: string;
  calendlyUrl: string;
  note: string;
};
