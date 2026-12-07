import type {
  HomeownersPropertyType,
  ListingDetails,
  SourceResult,
  UtilitiesEstimate,
  UtilityLine,
} from "../types";

/**
 * Educational monthly utility estimates by state + property size/type.
 * Electricity & gas sketches use EIA-style state residential averages (2024).
 * Water / sewer / trash are planning estimates (no single national official
 * residential bill series) — always disclosed as educational, usage-dependent.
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
    gasBaseUsd: 45, // many FL homes electric; lower year-round gas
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
  // Inland Wave A — Midwest (EIA-style educational electric)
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
  condo: 0.7, // shared walls; some utilities in HOA
  manufactured: 0.95,
};

function sizeMult(sqft: number | null): number {
  if (sqft == null || sqft <= 0) return 1;
  // Anchor ~1,800 sq ft as 1.0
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

export function estimateUtilities(input: {
  regionCode: string;
  listing?: ListingDetails | null;
  livingAreaSqft?: number | null;
  propertyType?: HomeownersPropertyType | null;
}): SourceResult<UtilitiesEstimate> {
  const profile = STATE_UTILS[input.regionCode] ?? DEFAULT_UTILS;
  const propertyType = input.propertyType ?? input.listing?.propertyType ?? "single_family";
  const sqft =
    input.livingAreaSqft ??
    input.listing?.livingAreaSqft ??
    null;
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
      basis: "Year-round gas sketch (climate + property type); many FL homes use little gas",
    },
    {
      id: "water",
      label: "Water",
      monthlyLowUsd: water.low,
      monthlyHighUsd: water.high,
      basis: "Municipal planning estimate (no single national official bill series)",
    },
    {
      id: "sewer",
      label: "Sewer",
      monthlyLowUsd: sewer.low,
      monthlyHighUsd: sewer.high,
      basis: "Often billed with water; educational split",
    },
    {
      id: "trash",
      label: "Trash / recycling",
      monthlyLowUsd: trash.low,
      monthlyHighUsd: trash.high,
      basis: "Hauler/municipal sketch; condo may be in HOA dues",
    },
  ];

  const totalMonthlyLowUsd = lines.reduce((s, l) => s + l.monthlyLowUsd, 0);
  const totalMonthlyHighUsd = lines.reduce((s, l) => s + l.monthlyHighUsd, 0);

  return {
    status: "estimated",
    source: "Educational utility heuristic (EIA-style electric + modeled water/sewer/trash/gas)",
    data: {
      regionCode: input.regionCode,
      propertyTypeLabel: typeLabel,
      livingAreaSqft: sqft,
      totalMonthlyLowUsd,
      totalMonthlyHighUsd,
      lines,
      assumptions: [
        `Region ${input.regionCode}; property type ${typeLabel}.`,
        sqft
          ? `Living area ${sqft.toLocaleString()} sq ft scales usage vs ~1,800 sq ft anchor.`
          : "Living area unknown — using typical home size multiplier (1.0).",
        ...profile.notes,
      ],
      method:
        "State electric baselines aligned to EIA 2024 average residential bills; gas/water/sewer/trash are educational planning bands adjusted by property type and size.",
      disclaimer:
        "Educational estimates only — not a utility quote. Actual bills depend on usage, rates, seasons, solar, HOA inclusions, and local tariffs. Confirm with recent statements or the serving utilities.",
      sourcesNote:
        "Electric sketch informed by EIA Form EIA-861 / Table 5A style state averages (2024). Water/sewer/trash lack a single official national residential series — labeled as planning estimates.",
    },
  };
}
