import type {
  HomeownersPropertyType,
  ListingDetails,
  SourceResult,
  UtilitiesEstimate,
  UtilityLine,
  UtilityOccupancyClass,
} from "../types";

/**
 * Educational monthly utility estimates by state + property size/type.
 * Residential: EIA-style state residential averages (2024) + planning water/sewer/trash/gas.
 * Commercial: separate planning bands from assessor land-use (restaurant/bar/retail/…);
 * never reuse the residential single-family default when commercial use is detected.
 */

export type { UtilitiesEstimate };

type StateUtilityProfile = {
  /** EIA-style average residential electric bill $/mo */
  electricBaseUsd: number;
  /** Modeled year-round gas bill $/mo (climate-sensitive) */
  gasBaseUsd: number;
  waterBaseUsd: number;
  sewerBaseUsd: number;
  trashBaseUsd: number;
  notes: string[];
};

/** Educational snapshot — FL-first markets + coastal pilots + West Coast stubs. */
const STATE_UTILS: Record<string, StateUtilityProfile> = {
  FL: {
    electricBaseUsd: 156,
    gasBaseUsd: 45,
    waterBaseUsd: 40,
    sewerBaseUsd: 45,
    trashBaseUsd: 28,
    notes: ["FL electric near EIA 2024 avg ~$156/mo; AC drives summer peaks."],
  },
  GA: {
    electricBaseUsd: 151,
    gasBaseUsd: 70,
    waterBaseUsd: 36,
    sewerBaseUsd: 42,
    trashBaseUsd: 26,
    notes: ["GA electric ~EIA 2024 $151; gas higher in heating season."],
  },
  VA: {
    electricBaseUsd: 149,
    gasBaseUsd: 70,
    waterBaseUsd: 39,
    sewerBaseUsd: 44,
    trashBaseUsd: 28,
    notes: ["VA electric ~EIA 2024 $149."],
  },
  MD: {
    electricBaseUsd: 166,
    gasBaseUsd: 72,
    waterBaseUsd: 47,
    sewerBaseUsd: 50,
    trashBaseUsd: 30,
    notes: ["MD electric among higher East Coast EIA averages (~$166)."],
  },
  NC: {
    electricBaseUsd: 145,
    gasBaseUsd: 65,
    waterBaseUsd: 38,
    sewerBaseUsd: 42,
    trashBaseUsd: 26,
    notes: ["NC electric near South Atlantic averages."],
  },
  SC: {
    electricBaseUsd: 150,
    gasBaseUsd: 62,
    waterBaseUsd: 37,
    sewerBaseUsd: 42,
    trashBaseUsd: 26,
    notes: ["SC electric ~EIA 2024 ~$150."],
  },
  TX: {
    electricBaseUsd: 164,
    gasBaseUsd: 55,
    waterBaseUsd: 36,
    sewerBaseUsd: 40,
    trashBaseUsd: 28,
    notes: ["TX electric ~EIA 2024 $164; competitive retail electric varies by REP."],
  },
  MS: {
    electricBaseUsd: 155,
    gasBaseUsd: 55,
    waterBaseUsd: 34,
    sewerBaseUsd: 38,
    trashBaseUsd: 24,
    notes: ["MS electric ~EIA 2024 ~$155."],
  },
  AL: {
    electricBaseUsd: 174,
    gasBaseUsd: 58,
    waterBaseUsd: 35,
    sewerBaseUsd: 40,
    trashBaseUsd: 25,
    notes: ["AL electric ~EIA 2024 ~$174 (higher kWh use)."],
  },
  LA: {
    electricBaseUsd: 145,
    gasBaseUsd: 50,
    waterBaseUsd: 36,
    sewerBaseUsd: 40,
    trashBaseUsd: 26,
    notes: ["LA educational coastal sketch."],
  },
  CA: {
    electricBaseUsd: 161,
    gasBaseUsd: 55,
    waterBaseUsd: 55,
    sewerBaseUsd: 50,
    trashBaseUsd: 40,
    notes: ["CA electric ~EIA 2024 $161; water/trash often higher coastal metros."],
  },
  OR: {
    electricBaseUsd: 120,
    gasBaseUsd: 55,
    waterBaseUsd: 45,
    sewerBaseUsd: 48,
    trashBaseUsd: 35,
    notes: ["OR electric typically below national bill average."],
  },
  WA: {
    electricBaseUsd: 115,
    gasBaseUsd: 55,
    waterBaseUsd: 50,
    sewerBaseUsd: 55,
    trashBaseUsd: 40,
    notes: ["WA electric often lower (hydro); Seattle trash/water can run higher."],
  },
  IL: {
    electricBaseUsd: 118,
    gasBaseUsd: 75,
    waterBaseUsd: 42,
    sewerBaseUsd: 48,
    trashBaseUsd: 30,
    notes: ["IL electric often below coastal averages; winter gas lifts totals."],
  },
  OH: {
    electricBaseUsd: 135,
    gasBaseUsd: 72,
    waterBaseUsd: 40,
    sewerBaseUsd: 45,
    trashBaseUsd: 28,
    notes: ["OH electric ~East North Central mid band."],
  },
  IN: {
    electricBaseUsd: 140,
    gasBaseUsd: 70,
    waterBaseUsd: 38,
    sewerBaseUsd: 42,
    trashBaseUsd: 26,
    notes: ["IN educational Midwest utility sketch."],
  },
  MI: {
    electricBaseUsd: 128,
    gasBaseUsd: 78,
    waterBaseUsd: 40,
    sewerBaseUsd: 45,
    trashBaseUsd: 28,
    notes: ["MI winter gas often material; electric mid-pack."],
  },
  WI: {
    electricBaseUsd: 125,
    gasBaseUsd: 75,
    waterBaseUsd: 38,
    sewerBaseUsd: 44,
    trashBaseUsd: 28,
    notes: ["WI cold-climate gas + electric sketch."],
  },
  MN: {
    electricBaseUsd: 122,
    gasBaseUsd: 80,
    waterBaseUsd: 38,
    sewerBaseUsd: 44,
    trashBaseUsd: 28,
    notes: ["MN winter heating dominates gas line."],
  },
  IA: {
    electricBaseUsd: 130,
    gasBaseUsd: 70,
    waterBaseUsd: 36,
    sewerBaseUsd: 40,
    trashBaseUsd: 26,
    notes: ["IA Midwest residential utility sketch."],
  },
  MO: {
    electricBaseUsd: 138,
    gasBaseUsd: 68,
    waterBaseUsd: 38,
    sewerBaseUsd: 42,
    trashBaseUsd: 26,
    notes: ["MO electric mid-South/Midwest blend."],
  },
  OK: {
    electricBaseUsd: 135,
    gasBaseUsd: 55,
    waterBaseUsd: 36,
    sewerBaseUsd: 40,
    trashBaseUsd: 26,
    notes: ["OK Tornado-belt utility sketch."],
  },
  KS: {
    electricBaseUsd: 132,
    gasBaseUsd: 58,
    waterBaseUsd: 36,
    sewerBaseUsd: 40,
    trashBaseUsd: 26,
    notes: ["KS Plains utility sketch."],
  },
  NE: {
    electricBaseUsd: 128,
    gasBaseUsd: 62,
    waterBaseUsd: 36,
    sewerBaseUsd: 40,
    trashBaseUsd: 26,
    notes: ["NE Plains / Omaha utility sketch (Wave B)."],
  },
  AR: {
    electricBaseUsd: 136,
    gasBaseUsd: 55,
    waterBaseUsd: 36,
    sewerBaseUsd: 40,
    trashBaseUsd: 26,
    notes: ["AR mid-South utility sketch (Wave B)."],
  },
  TN: {
    electricBaseUsd: 142,
    gasBaseUsd: 60,
    waterBaseUsd: 36,
    sewerBaseUsd: 40,
    trashBaseUsd: 26,
    notes: ["TN / TVA-region educational electric sketch."],
  },
  KY: {
    electricBaseUsd: 138,
    gasBaseUsd: 62,
    waterBaseUsd: 36,
    sewerBaseUsd: 40,
    trashBaseUsd: 25,
    notes: ["KY Ohio Valley utility sketch."],
  },
  CO: {
    electricBaseUsd: 118,
    gasBaseUsd: 55,
    waterBaseUsd: 48,
    sewerBaseUsd: 45,
    trashBaseUsd: 32,
    notes: ["CO Front Range — water often higher than Midwest."],
  },
  AZ: {
    electricBaseUsd: 155,
    gasBaseUsd: 35,
    waterBaseUsd: 50,
    sewerBaseUsd: 42,
    trashBaseUsd: 28,
    notes: ["AZ summer electric / AC peaks; low gas."],
  },
  NV: {
    electricBaseUsd: 145,
    gasBaseUsd: 40,
    waterBaseUsd: 48,
    sewerBaseUsd: 42,
    trashBaseUsd: 30,
    notes: ["NV desert / Las Vegas Valley utility sketch (Wave C)."],
  },
  UT: {
    electricBaseUsd: 118,
    gasBaseUsd: 55,
    waterBaseUsd: 42,
    sewerBaseUsd: 40,
    trashBaseUsd: 28,
    notes: ["UT Wasatch Front utility sketch (Wave C)."],
  },
  NM: {
    electricBaseUsd: 130,
    gasBaseUsd: 48,
    waterBaseUsd: 42,
    sewerBaseUsd: 40,
    trashBaseUsd: 28,
    notes: ["NM high-desert utility sketch (Wave C)."],
  },
  ID: {
    electricBaseUsd: 110,
    gasBaseUsd: 55,
    waterBaseUsd: 38,
    sewerBaseUsd: 40,
    trashBaseUsd: 26,
    notes: ["ID Intermountain utility sketch (Wave C)."],
  },
  MT: {
    electricBaseUsd: 112,
    gasBaseUsd: 58,
    waterBaseUsd: 38,
    sewerBaseUsd: 40,
    trashBaseUsd: 26,
    notes: ["MT Intermountain utility sketch (Wave C)."],
  },
  PA: {
    electricBaseUsd: 145,
    gasBaseUsd: 75,
    waterBaseUsd: 42,
    sewerBaseUsd: 48,
    trashBaseUsd: 30,
    notes: ["PA Mid-Atlantic utility sketch (Wave D)."],
  },
  WV: {
    electricBaseUsd: 135,
    gasBaseUsd: 65,
    waterBaseUsd: 38,
    sewerBaseUsd: 42,
    trashBaseUsd: 26,
    notes: ["WV Appalachian utility sketch (Wave D)."],
  },
  NY: {
    electricBaseUsd: 155,
    gasBaseUsd: 80,
    waterBaseUsd: 45,
    sewerBaseUsd: 50,
    trashBaseUsd: 32,
    notes: ["NY inland utility sketch (Wave D); NYC/LI often higher."],
  },
  ND: {
    electricBaseUsd: 115,
    gasBaseUsd: 70,
    waterBaseUsd: 36,
    sewerBaseUsd: 38,
    trashBaseUsd: 24,
    notes: ["ND Plains utility sketch (Wave E)."],
  },
  SD: {
    electricBaseUsd: 118,
    gasBaseUsd: 68,
    waterBaseUsd: 36,
    sewerBaseUsd: 38,
    trashBaseUsd: 24,
    notes: ["SD Plains utility sketch (Wave E)."],
  },
  WY: {
    electricBaseUsd: 120,
    gasBaseUsd: 60,
    waterBaseUsd: 40,
    sewerBaseUsd: 40,
    trashBaseUsd: 26,
    notes: ["WY high-plains utility sketch (Wave E)."],
  },
};

const DEFAULT_UTILS: StateUtilityProfile = {
  electricBaseUsd: 142,
  gasBaseUsd: 55,
  waterBaseUsd: 40,
  sewerBaseUsd: 45,
  trashBaseUsd: 28,
  notes: ["US educational baseline (~EIA national electric ~$142)."],
};

const TYPE_MULT: Record<HomeownersPropertyType, number> = {
  single_family: 1,
  townhome: 0.9,
  condo: 0.7,
  manufactured: 0.95,
};

/** National residential electric anchor for cross-state commercial scaling. */
const NATIONAL_ELECTRIC_ANCHOR = 142;

type CommercialKind =
  | "restaurant_bar"
  | "retail"
  | "office"
  | "lodging"
  | "industrial"
  | "general_commercial";

type CommercialUse = {
  kind: CommercialKind;
  label: string;
  rawLandUse: string;
};

/** Unknown-area commercial monthly bases (educational planning envelopes). */
const COMMERCIAL_UNKNOWN_AREA_BASE: Record<
  CommercialKind,
  {
    electric: [number, number];
    gas: [number, number];
    water: [number, number];
    sewer: [number, number];
    trash: [number, number];
  }
> = {
  restaurant_bar: {
    electric: [1400, 4200],
    gas: [800, 2400],
    water: [350, 1100],
    sewer: [300, 900],
    trash: [200, 550],
  },
  retail: {
    electric: [700, 2200],
    gas: [150, 550],
    water: [120, 400],
    sewer: [100, 350],
    trash: [120, 400],
  },
  office: {
    electric: [600, 1800],
    gas: [120, 450],
    water: [80, 250],
    sewer: [70, 220],
    trash: [80, 250],
  },
  lodging: {
    electric: [1600, 5000],
    gas: [400, 1400],
    water: [500, 1600],
    sewer: [450, 1400],
    trash: [250, 700],
  },
  industrial: {
    electric: [1200, 4500],
    gas: [400, 1800],
    water: [200, 800],
    sewer: [180, 700],
    trash: [200, 800],
  },
  general_commercial: {
    electric: [900, 2800],
    gas: [200, 700],
    water: [150, 500],
    sewer: [130, 450],
    trash: [150, 450],
  },
};

/** Combined $/sqft/mo intensity when commercial building area is known. */
const COMMERCIAL_SQFT_INTENSITY: Record<
  CommercialKind,
  { low: number; high: number }
> = {
  restaurant_bar: { low: 3.2, high: 8.5 },
  retail: { low: 1.1, high: 3.0 },
  office: { low: 0.9, high: 2.4 },
  lodging: { low: 2.0, high: 5.5 },
  industrial: { low: 1.4, high: 4.2 },
  general_commercial: { low: 1.3, high: 3.6 },
};

/** Split of combined commercial total across utility lines. */
const COMMERCIAL_LINE_SHARE = {
  electricity: 0.42,
  gas: 0.22,
  water: 0.14,
  sewer: 0.12,
  trash: 0.1,
} as const;

function sizeMult(sqft: number | null): number {
  if (sqft == null || sqft <= 0) return 1;
  const m = sqft / 1800;
  return Math.min(1.55, Math.max(0.65, m));
}

function band(base: number, mult: number): { low: number; high: number } {
  const mid = base * mult;
  return {
    low: Math.max(5, Math.round((mid * 0.85) / 5) * 5),
    high: Math.max(10, Math.round((mid * 1.2) / 5) * 5),
  };
}

function roundMoney(n: number): number {
  return Math.max(5, Math.round(n / 5) * 5);
}

function stateScale(profile: StateUtilityProfile): number {
  return profile.electricBaseUsd / NATIONAL_ELECTRIC_ANCHOR;
}

export type LandUseOccupancyResult =
  | { occupancy: "commercial"; use: CommercialUse }
  | { occupancy: "residential"; label: string; rawLandUse: string }
  | { occupancy: "unverified"; reason: string; rawLandUse: string | null };

/**
 * Detect residential vs commercial from county assessor land-use / zoning /
 * property-class text. Nationwide — adapters only need to populate `landUse`.
 */
export function classifyAssessorLandUse(
  landUse: string | null | undefined,
): LandUseOccupancyResult {
  if (!landUse?.trim()) {
    return {
      occupancy: "unverified",
      reason: "Assessor land-use / property-class field missing on this parcel adapter.",
      rawLandUse: null,
    };
  }
  const raw = landUse.trim();
  const u = raw.toUpperCase().replace(/\s+/g, " ");

  const residentialHint =
    /\b(SFR|SFH|SINGLFAM|SINGLE[-\s]?FAMILY|RESIDENTIAL|RES\b|DUPLEX|TRIPLEX|CONDO|TOWNHOME|TOWNHOUSE|MOBILE|MANUFACTURED|APARTMENT|MULTI[-\s]?FAMILY|MULTIFAM|VACANT RES|R-?1|R-?2|R-?3|RSF|RMF|RMH|RH)\b/.test(
      u,
    ) ||
    // GA Chatham Property_Use residential letter codes (R1/R3/…)
    /\bPROPERTY USE R\d*\b/.test(u) ||
    // AZ Maricopa / ADOR PUC major 01–03 (residential / multi-res)
    /\bPUC 0[1-3]\d{0,2}\b/.test(u) ||
    // IL Cook/DuPage residential classes 2xx
    /\bCLASS 2\d{2}\b/.test(u);
  const commercialHint =
    /\b(COMMERCIAL|COMM|RETAIL|STORE|SHOP|OFFICES?|OFFC|INDUSTRIAL|WAREHOUSE|HOTEL|MOTEL|LODGING|INN|HTL|SPCLTY|RESTAURANT|RESTURANT|CAFETERIA|CAFE|BAR\b|TAVERN|NIGHTCLUB|CLUB|FOOD|LIQUOR|SALOON|PUB\b|BREWERY|WINERY|MALL|SHOPPING|STRIP|BANK|SERVICE STATION|GAS STATION|AUTO|GARAGE|THEATER|THEATRE|HOSPITAL|MEDICAL|CLINIC|CHURCH|SCHOOL|GOVERNMENT|EXEMPT|PARKING|MIXED USE|BUSINESS|C&R|COMML)\b/.test(
      u,
    ) ||
    /\b(CG|C-?1|C-?2|C-?3|CBD|CR|CH|IL|IH|I-?1|I-?2|M-?1|M-?2|MU|MXD|B-?1|B-?2|BC|CC|GC|CI|DTE|DTC|DTN)\b/.test(
      u,
    ) ||
    /\b(RMX|CMX|MX)\d*\b/.test(u) ||
    // GA Chatham Property_Use commercial / industrial / exempt letter codes
    /\bPROPERTY USE [CIE]\d*\b/.test(u) ||
    // AZ Maricopa / ADOR PUC lodging 04–06, commercial/industrial 07–89, gov/exempt 90–99
    /\bPUC 0[4-9]\d{0,2}\b/.test(u) ||
    /\bPUC [1-9]\d{2,3}\b/.test(u) ||
    // IL Cook/DuPage commercial 5xx, industrial 6xx, exempt EX
    /\bCLASS [56]\d{2}\b/.test(u) ||
    /\bCLASS EX\b/.test(u);

  if (residentialHint && !commercialHint) {
    return {
      occupancy: "residential",
      label: "Residential (assessor land use)",
      rawLandUse: raw,
    };
  }
  if (!commercialHint) {
    return {
      occupancy: "unverified",
      reason: `Assessor land-use “${raw}” is present but not a clear residential or commercial class.`,
      rawLandUse: raw,
    };
  }

  let kind: CommercialKind = "general_commercial";
  let label = "Commercial";

  if (
    /\b(RESTAURANT|RESTURANT|CAFETERIA|CAFE|BAR\b|TAVERN|NIGHTCLUB|SALOON|PUB\b|FOOD|BREWERY|WINERY|LIQUOR)\b/.test(
      u,
    )
  ) {
    kind = "restaurant_bar";
    label = "Restaurant / bar / food service";
  } else if (/\b(HOTEL|MOTEL|LODGING|INN|HTL|SPCLTY-?HTL)\b/.test(u)) {
    kind = "lodging";
    label = "Lodging / hotel";
  } else if (/\b(INDUSTRIAL|WAREHOUSE|MANUFACTUR|FACTORY|IL|IH|I-?1|I-?2)\b/.test(u)) {
    kind = "industrial";
    label = "Industrial / warehouse";
  } else if (/\b(OFFICES?|OFFC|BANK|MEDICAL|CLINIC|HOSPITAL)\b/.test(u)) {
    kind = "office";
    label = "Office / professional";
  } else if (/\b(RETAIL|STORE|SHOP|MALL|SHOPPING|STRIP)\b/.test(u)) {
    kind = "retail";
    label = "Retail";
  } else {
    kind = "general_commercial";
    label = "Commercial";
  }

  return {
    occupancy: "commercial",
    use: { kind, label, rawLandUse: raw },
  };
}

function commercialLinesFromTotals(
  lowTotal: number,
  highTotal: number,
  basis: string,
): UtilityLine[] {
  const ids = [
    "electricity",
    "gas",
    "water",
    "sewer",
    "trash",
  ] as const;
  const labels: Record<(typeof ids)[number], string> = {
    electricity: "Electricity",
    gas: "Natural gas",
    water: "Water",
    sewer: "Sewer",
    trash: "Trash / recycling",
  };
  return ids.map((id) => ({
    id,
    label: labels[id],
    monthlyLowUsd: roundMoney(lowTotal * COMMERCIAL_LINE_SHARE[id]),
    monthlyHighUsd: roundMoney(highTotal * COMMERCIAL_LINE_SHARE[id]),
    basis,
  }));
}

function estimateCommercialUtilities(input: {
  regionCode: string;
  profile: StateUtilityProfile;
  use: CommercialUse;
  buildingSqft: number | null;
}): SourceResult<UtilitiesEstimate> {
  const { profile, use, regionCode, buildingSqft } = input;
  const scale = stateScale(profile);
  const occupancyClass: UtilityOccupancyClass = "commercial";

  let lines: UtilityLine[];
  let method: string;
  let sizeNote: string;

  // Linear $/sqft overstates tower / campus footprints. Cap intensity path at
  // 40k sq ft; larger footprints use the category planning envelope instead.
  const LARGE_COMMERCIAL_SQFT = 40_000;
  if (buildingSqft != null && buildingSqft > 0 && buildingSqft <= LARGE_COMMERCIAL_SQFT) {
    const intensity = COMMERCIAL_SQFT_INTENSITY[use.kind];
    const lowTotal = roundMoney(buildingSqft * intensity.low * scale);
    const highTotal = roundMoney(buildingSqft * intensity.high * scale);
    lines = commercialLinesFromTotals(
      lowTotal,
      highTotal,
      `Commercial ${use.label.toLowerCase()} intensity × ${buildingSqft.toLocaleString()} sq ft (educational; state-scaled)`,
    );
    method =
      "Commercial educational bands from assessor land-use class × reported building area; state electric index scales the envelope. Not a utility tariff quote.";
    sizeNote = `Building area ${buildingSqft.toLocaleString()} sq ft from listing/assessor fields.`;
  } else {
    const bases = COMMERCIAL_UNKNOWN_AREA_BASE[use.kind];
    const mk = (pair: [number, number], label: string, id: UtilityLine["id"]): UtilityLine => ({
      id,
      label,
      monthlyLowUsd: roundMoney(pair[0] * scale),
      monthlyHighUsd: roundMoney(pair[1] * scale),
      basis: `Commercial ${use.label.toLowerCase()} planning band (building area unknown — not a residential default)`,
    });
    lines = [
      mk(bases.electric, "Electricity", "electricity"),
      mk(bases.gas, "Natural gas", "gas"),
      mk(bases.water, "Water", "water"),
      mk(bases.sewer, "Sewer", "sewer"),
      mk(bases.trash, "Trash / recycling", "trash"),
    ];
    method =
      "Commercial educational planning bands keyed to assessor land-use (restaurant/bar, retail, office, etc.). Does not fall back to residential single-family EIA averages.";
    sizeNote =
      buildingSqft != null && buildingSqft > LARGE_COMMERCIAL_SQFT
        ? `Reported building area ${buildingSqft.toLocaleString()} sq ft exceeds the linear educational intensity cap (${LARGE_COMMERCIAL_SQFT.toLocaleString()} sq ft) — using commercial category planning envelope instead of raw $/sqft.`
        : "Building area unknown — using commercial category planning envelope (not residential home defaults). Lot acreage alone is not used as living area.";
  }

  const totalMonthlyLowUsd = lines.reduce((s, l) => s + l.monthlyLowUsd, 0);
  const totalMonthlyHighUsd = lines.reduce((s, l) => s + l.monthlyHighUsd, 0);

  return {
    status: "estimated",
    source: "Educational commercial utility heuristic (assessor land-use class)",
    data: {
      regionCode,
      propertyTypeLabel: use.label,
      livingAreaSqft: buildingSqft,
      occupancyClass,
      occupancyLabel: `Commercial · ${use.label}`,
      landUse: use.rawLandUse,
      totalMonthlyLowUsd,
      totalMonthlyHighUsd,
      lines,
      assumptions: [
        `Occupancy: commercial (${use.label}) from assessor land use “${use.rawLandUse}”.`,
        sizeNote,
        `Region ${regionCode}; state electric index ×${scale.toFixed(2)} vs national residential anchor.`,
        "Commercial bands are educational planning ranges for deal context — not rate quotes, not residential EIA Form EIA-861 averages.",
        ...profile.notes,
      ],
      method,
      disclaimer:
        "Educational commercial utility sketch only — not a utility quote. Food service, lodging, and other commercial loads vary widely by hours, kitchen equipment, occupancy, and tariffs. Confirm with recent statements or the serving utilities.",
      sourcesNote:
        "Commercial estimates are internal educational planning bands triggered by assessor land-use text. They are intentionally separate from residential EIA-style averages so commercial parcels are not labeled as typical homes.",
    },
  };
}

function estimateResidentialUtilities(input: {
  regionCode: string;
  profile: StateUtilityProfile;
  listing?: ListingDetails | null;
  livingAreaSqft?: number | null;
  propertyType?: HomeownersPropertyType | null;
  occupancyClass: UtilityOccupancyClass;
  occupancyLabel: string;
  landUse: string | null;
  extraAssumptions?: string[];
}): SourceResult<UtilitiesEstimate> {
  const profile = input.profile;
  const propertyType =
    input.propertyType ?? input.listing?.propertyType ?? "single_family";
  const sqft = input.livingAreaSqft ?? input.listing?.livingAreaSqft ?? null;
  const mult = TYPE_MULT[propertyType] * sizeMult(sqft);
  const typeLabel =
    input.listing?.propertyTypeLabel ??
    (propertyType === "condo"
      ? "Condo"
      : propertyType === "townhome"
        ? "Townhome"
        : propertyType === "manufactured"
          ? "Manufactured / mobile"
          : "Single-family home");

  const electric = band(profile.electricBaseUsd, mult);
  const gas = band(profile.gasBaseUsd, mult * (propertyType === "condo" ? 0.85 : 1));
  const water = band(profile.waterBaseUsd, mult);
  const sewer = band(profile.sewerBaseUsd, mult);
  const trash = band(profile.trashBaseUsd, propertyType === "condo" ? 0.5 : 1);

  const lines: UtilityLine[] = [
    {
      id: "electricity",
      label: "Electricity",
      monthlyLowUsd: electric.low,
      monthlyHighUsd: electric.high,
      basis: "State residential average bill sketch (EIA-style) × size/type",
    },
    {
      id: "gas",
      label: "Natural gas",
      monthlyLowUsd: gas.low,
      monthlyHighUsd: gas.high,
      basis:
        "Year-round residential gas sketch (climate + property type); many FL homes use little gas",
    },
    {
      id: "water",
      label: "Water",
      monthlyLowUsd: water.low,
      monthlyHighUsd: water.high,
      basis: "Municipal residential planning estimate (no single national official bill series)",
    },
    {
      id: "sewer",
      label: "Sewer",
      monthlyLowUsd: sewer.low,
      monthlyHighUsd: sewer.high,
      basis: "Often billed with water; educational residential split",
    },
    {
      id: "trash",
      label: "Trash / recycling",
      monthlyLowUsd: trash.low,
      monthlyHighUsd: trash.high,
      basis: "Hauler/municipal residential sketch; condo may be in HOA dues",
    },
  ];

  const totalMonthlyLowUsd = lines.reduce((s, l) => s + l.monthlyLowUsd, 0);
  const totalMonthlyHighUsd = lines.reduce((s, l) => s + l.monthlyHighUsd, 0);
  const unverified = input.occupancyClass === "unverified";

  return {
    status: "estimated",
    source: unverified
      ? "Educational utility heuristic — occupancy unverified (assessor land use missing/unclear)"
      : "Educational residential utility heuristic (EIA-style electric + modeled water/sewer/trash/gas)",
    data: {
      regionCode: input.regionCode,
      propertyTypeLabel: typeLabel,
      livingAreaSqft: sqft,
      occupancyClass: input.occupancyClass,
      occupancyLabel: input.occupancyLabel,
      landUse: input.landUse,
      totalMonthlyLowUsd,
      totalMonthlyHighUsd,
      lines,
      assumptions: [
        `Occupancy flag: ${input.occupancyLabel}.`,
        `Region ${input.regionCode}; planning type ${typeLabel}.`,
        sqft
          ? `Living area ${sqft.toLocaleString()} sq ft scales usage vs ~1,800 sq ft anchor.`
          : "Living area unknown — using typical home size multiplier (1.0).",
        ...(input.extraAssumptions ?? []),
        ...profile.notes,
      ],
      method: unverified
        ? "Occupancy could not be verified from assessor land-use; showing residential EIA-style planning bands with an explicit Unverified flag (not a confirmed home or commercial tariff sketch)."
        : "State electric baselines aligned to EIA 2024 average residential bills; gas/water/sewer/trash are educational planning bands adjusted by residential property type and size.",
      disclaimer: unverified
        ? "Occupancy unverified — educational planning sketch only. Do not treat as a confirmed residential or commercial utility estimate. Confirm use and bills with the assessor roll and serving utilities."
        : "Educational residential estimates only — not a utility quote. Actual bills depend on usage, rates, seasons, solar, HOA inclusions, and local tariffs. Confirm with recent statements or the serving utilities.",
      sourcesNote:
        "Electric sketch informed by EIA Form EIA-861 / Table 5A style state averages (2024). Water/sewer/trash lack a single official national residential series — labeled as planning estimates.",
    },
  };
}

export function estimateUtilities(input: {
  regionCode: string;
  listing?: ListingDetails | null;
  livingAreaSqft?: number | null;
  propertyType?: HomeownersPropertyType | null;
  /** Assessor land-use / LUDesc / zoning / property class — classifies occupancy nationwide. */
  landUse?: string | null;
}): SourceResult<UtilitiesEstimate> {
  const profile = STATE_UTILS[input.regionCode] ?? DEFAULT_UTILS;
  const classified = classifyAssessorLandUse(input.landUse);

  if (classified.occupancy === "commercial") {
    return estimateCommercialUtilities({
      regionCode: input.regionCode,
      profile,
      use: classified.use,
      buildingSqft: input.livingAreaSqft ?? input.listing?.livingAreaSqft ?? null,
    });
  }

  if (classified.occupancy === "residential") {
    return estimateResidentialUtilities({
      regionCode: input.regionCode,
      profile,
      listing: input.listing,
      livingAreaSqft: input.livingAreaSqft,
      propertyType: input.propertyType,
      occupancyClass: "residential",
      occupancyLabel: `Residential · ${classified.label}`,
      landUse: classified.rawLandUse,
      extraAssumptions: [
        `Assessor land use “${classified.rawLandUse}” classified as residential.`,
      ],
    });
  }

  return estimateResidentialUtilities({
    regionCode: input.regionCode,
    profile,
    listing: input.listing,
    livingAreaSqft: input.livingAreaSqft,
    propertyType: input.propertyType,
    occupancyClass: "unverified",
    occupancyLabel: "Unverified occupancy",
    landUse: classified.rawLandUse,
    extraAssumptions: [classified.reason],
  });
}
