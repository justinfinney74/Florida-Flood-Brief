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
  /** False when assessor land-use is commercial — residential flood-band sketch withheld. */
  applicableToParcel?: boolean;
  occupancyNote?: string | null;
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
  /** County / parish when the geocoder publishes it (TASK-QUEUE #14 validation). */
  county?: string | null;
  provider: "mapbox" | "census" | "nominatim";
  /** True when city/state(/county) were resolved for parcel-routing safety. */
  validated?: boolean;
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
  /** Soft-preview teaser fields (Phase 11c) */
  teaserLowUsd?: number;
  teaserHighUsd?: number;
  calibrationLabel?: string | null;
  /** False when assessor land-use is commercial — HO-3 sketch withheld. */
  applicableToParcel?: boolean;
  occupancyNote?: string | null;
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
  /** False when assessor land-use is commercial — residential PMMS / P&I sketch withheld. */
  applicableToParcel?: boolean;
  occupancyNote?: string | null;
};

export type Exchange1031StepDollars = {
  salePriceUsd?: number;
  sellingCostsUsd?: number;
  mortgagePayoffUsd?: number;
  netCashToQiUsd?: number;
  illustratedAdjustedBasisUsd?: number;
  illustratedRealizedGainUsd?: number;
  identifiedProperties?: Array<{ label: string; priceUsd: number }>;
  replacementPriceUsd?: number;
  cashFromQiUsd?: number;
  newMortgageUsd?: number;
  deferredGainIfCompleteUsd?: number;
  taxIfTaxableSaleSketchUsd?: number;
  bootCashKeptUsd?: number;
  gainRecognizedUsd?: number;
};

export type Exchange1031Step = {
  step: number;
  title: string;
  dateLabel: string;
  dollars: Exchange1031StepDollars | null;
  detail: string;
};

export type Exchange1031FailureCase = {
  id: string;
  title: string;
  outcome: string;
  dollars: Exchange1031StepDollars | null;
  detail: string;
};

export type Exchange1031Walkthrough = {
  title: string;
  scenarioSummary: string;
  relinquishedAddress: string;
  regionCode: string;
  rulesOfThumb: string[];
  steps: Exchange1031Step[];
  /** Phase 12b — vacation-home / related-party failure contrasts */
  failureCases?: Exchange1031FailureCase[];
  disclaimer: string;
};

export type ClosingCostLine = {
  id: string;
  label: string;
  amountUsd: number;
  basis: string;
  side: "buyer" | "seller" | "shared";
};

export type ListingPriceSource =
  | "mls"
  | "address_parse"
  | "regional_median"
  | "assessed_just_value";

export type ClosingCostsEstimate = {
  regionCode: string;
  priceUsd: number;
  propertyTypeLabel: string;
  priceSource: ListingPriceSource;
  buyerTotalUsd: number;
  sellerTotalUsd: number;
  buyerLines: ClosingCostLine[];
  sellerLines: ClosingCostLine[];
  assumptions: string[];
  /** False when assessor land-use is commercial — residential closing sketch withheld. */
  applicableToParcel?: boolean;
  occupancyNote?: string | null;
  method: string;
  disclaimer: string;
};

export type ListingDetails = {
  address: string;
  regionCode: string;
  /** Headline home price — assessed just value when available. */
  priceUsd: number;
  propertyType: HomeownersPropertyType;
  beds: number | null;
  baths: number | null;
  livingAreaSqft: number | null;
  mlsId: string | null;
  priceSource: ListingPriceSource;
  /**
   * Secondary comparison (MLS / pasted / educational median) when the
   * headline is assessed just value. Null when no separate comparison exists.
   */
  comparisonPriceUsd: number | null;
  comparisonPriceSource: Exclude<ListingPriceSource, "assessed_just_value"> | null;
  /**
   * When set, the educational median / residential comparison is withheld for
   * this parcel (typically commercial assessor land-use).
   */
  comparisonNotApplicableReason?: string | null;
  propertyTypeLabel: string;
  notes: string[];
};

export type ParcelTaxYear = {
  year: number | null;
  assessedUsd: number | null;
  taxableUsd: number | null;
  marketOrJustUsd: number | null;
  taxAmountUsd: number | null;
  note?: string;
};

/** One ownership / deed transfer from public recorder or assessor sales layers. */
export type ParcelOwnershipTransfer = {
  id: string;
  dateLabel: string | null;
  amountUsd: number | null;
  grantor: string | null;
  grantee: string | null;
  deedRef: string | null;
  source: string;
};

/** One tax payment / bill year from collector or assessor rolls. */
export type ParcelTaxPayment = {
  id: string;
  year: number | null;
  amountUsd: number | null;
  status: string | null;
  paidDateLabel: string | null;
  source: string;
};

export type ParcelTaxRecord = {
  county: string;
  regionCode: string;
  parcelId: string | null;
  situsAddress: string | null;
  assessedUsd: number | null;
  taxableUsd: number | null;
  marketOrJustUsd: number | null;
  taxAmountUsd: number | null;
  taxAmountEstimated: boolean;
  valuationYear: number | null;
  history: ParcelTaxYear[];
  acres: number | null;
  landUse: string | null;
  yearBuilt: number | null;
  livingAreaSqft: number | null;
  /** Last sale fields when present on PA GIS — also fed into propertyHistory */
  lastSalePriceUsd: number | null;
  lastSaleDate: string | null;
  deedBook: string | null;
  deedPage: string | null;
  imapUrl: string | null;
  imapLabel: string;
  method: string;
  disclaimer: string;
  /**
   * Itemized taxes-tab fields (TASK-QUEUE #3) — every nationwide address.
   * Filled from public county recorder/assessor when published; null/empty → disclose.
   */
  legalDescription?: string | null;
  ownerName?: string | null;
  /** Full ownership / transfer chain (every known transfer with dates + amounts). */
  ownershipHistory?: ParcelOwnershipTransfer[];
  /** Tax payment / bill history (years paid / due). */
  taxPaymentHistory?: ParcelTaxPayment[];
  /** Prior sale history (may overlap ownershipHistory; kept for taxes-tab clarity). */
  priorSaleHistory?: ParcelOwnershipTransfer[];
  /** County/public source label for freshness stamps (TASK-QUEUE #8). */
  sourceLabel?: string | null;
  /** ISO timestamp when this parcel-tax payload was fetched/refreshed. */
  fetchedAt?: string | null;
};

export type UtilityLine = {
  id: "electricity" | "gas" | "water" | "sewer" | "trash";
  label: string;
  monthlyLowUsd: number;
  monthlyHighUsd: number;
  basis: string;
  /** Full serving-utility name when county territory is mapped with confidence. */
  providerName?: string | null;
  /** Short UI token beside the line amount (e.g. FPL); null when unknown. */
  providerShortName?: string | null;
};

/** Residential EIA-style path vs commercial land-use path vs unverified (no clear use). */
export type UtilityOccupancyClass =
  | "residential"
  | "commercial"
  | "unverified"
  | "not_applicable";

export type UtilitiesEstimate = {
  regionCode: string;
  propertyTypeLabel: string;
  livingAreaSqft: number | null;
  /** How the estimate was classified for display (residential / commercial / unverified). */
  occupancyClass: UtilityOccupancyClass;
  /** Short UI flag, e.g. `Commercial · Restaurant / bar` or `Unverified occupancy`. */
  occupancyLabel: string;
  /** Raw assessor land-use string when available. */
  landUse: string | null;
  /**
   * Known electric utility for this county/market when mapped with high confidence
   * (e.g. "Florida Power & Light"). Null when territory is ambiguous — never guessed.
   */
  electricProviderName: string | null;
  /** Short label for UI (e.g. "FPL"); null when provider unknown. */
  electricProviderShortName: string | null;
  totalMonthlyLowUsd: number;
  totalMonthlyHighUsd: number;
  lines: UtilityLine[];
  assumptions: string[];
  method: string;
  disclaimer: string;
  sourcesNote: string;
};

export type PropertyHistoryEvent = {
  id: string;
  kind: "sale" | "transfer" | "listing_price" | "other";
  dateLabel: string | null;
  priceUsd: number | null;
  parties: string | null;
  deedRef: string | null;
  detail: string;
};

export type PropertyHistory = {
  regionCode: string;
  county: string | null;
  parcelId: string | null;
  events: PropertyHistoryEvent[];
  officialRecordsUrl: string | null;
  method: string;
  disclaimer: string;
  limitations: string[];
};

export type HazardKind =
  | "hurricane"
  | "tornado"
  | "wildfire"
  | "earthquake"
  | "hail"
  | "heat"
  | "coastal_flood"
  | "riverine_flood"
  | "strong_wind"
  | "lightning"
  | "drought"
  | "tsunami"
  | "landslide"
  | "avalanche"
  | "volcano"
  | "ice_storm"
  | "winter_weather"
  | "cold_wave";

export type HazardSeverity =
  | "none"
  | "low"
  | "moderate"
  | "elevated"
  | "high"
  | "very_high"
  | "unknown";

export type HazardBand = {
  id: HazardKind;
  label: string;
  rating: string | null;
  score: number | null;
  annualFrequency: number | null;
  eventCount: number | null;
  severity: HazardSeverity;
  summary: string;
  localOverlay: string | null;
  source: string;
  status: DataStatus;
  note?: string;
};

export type MultiHazardAssessment = {
  regionCode: string;
  tractFips: string | null;
  county: string | null;
  compositeRating: string | null;
  compositeScore: number | null;
  bands: HazardBand[];
  method: string;
  disclaimer: string;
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
  hazards: SourceResult<MultiHazardAssessment>;
  resale: SourceResult<{ impactSummary: string; severity: "low" | "moderate" | "elevated" | "high" }>;
  mortgage: SourceResult<MortgageContext>;
  exchange1031: SourceResult<Exchange1031Walkthrough>;
  listing: SourceResult<ListingDetails>;
  closingCosts: SourceResult<ClosingCostsEstimate>;
  parcelTax: SourceResult<ParcelTaxRecord>;
  utilities: SourceResult<UtilitiesEstimate>;
  propertyHistory: SourceResult<PropertyHistory>;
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
