import type {
  EvacuationData,
  FloodZoneData,
  HomeownersEstimate,
  HomeownersPropertyType,
  SourceResult,
} from "../types";

/**
 * Educational homeowners (HO-3 / wind-inclusive) annual premium bands by market
 * and risk proxies — NOT a binder or carrier quote. Flood insurance remains a
 * separate educational band (`estimatePremium`).
 *
 * Drivers (v1 heuristic):
 * - Region base (coastal wind / litigation / reinsurance pressure)
 * - FEMA SFHA / VE as coastal exposure proxy (does not replace flood policy)
 * - Evacuation zone letter as surge/wind order proxy when present
 * - Property-type multipliers (single-family, condo, townhome, manufactured)
 */

type RegionBand = { low: number; high: number; label: string };

const REGION_BASE: Record<string, RegionBand> = {
  FL: { low: 2800, high: 7200, label: "Florida coastal/inland mix — wind & litigation pressure" },
  GA: { low: 1800, high: 4200, label: "Georgia — moderate coastal uplift near coast" },
  VA: { low: 1600, high: 3800, label: "Virginia — Tidewater uplift vs inland" },
  MD: { low: 1500, high: 3600, label: "Maryland — Bay/ocean wind exposure varies" },
  NC: { low: 2000, high: 4800, label: "North Carolina — Outer Banks / coastal wind" },
  SC: { low: 2100, high: 5000, label: "South Carolina — coastal wind & named-storm deductibles" },
  TX: { low: 2400, high: 6500, label: "Texas Gulf coast — hurricane / hail pressure" },
  TX_INLAND: {
    low: 1800,
    high: 4500,
    label: "Texas inland (DFW/Austin) — hail / tornado / convective (not coastal wind)",
  },
  LA: { low: 2600, high: 7000, label: "Louisiana — high coastal wind/flood adjacency" },
  AL: { low: 2200, high: 5600, label: "Alabama coastal — wind & named-storm pressure" },
  MS: { low: 2200, high: 5600, label: "Mississippi coastal — wind & named-storm pressure" },
  // Inland Wave A — Midwest riverine metros (Phase 24)
  IL: { low: 1600, high: 3800, label: "Illinois — Midwest riverine / urban Convective risk" },
  OH: { low: 1400, high: 3400, label: "Ohio — Great Lakes / Ohio River corridor" },
  IN: { low: 1400, high: 3400, label: "Indiana — Midwest severe-weather & riverine mix" },
  MI: { low: 1400, high: 3300, label: "Michigan — Great Lakes wind/winter + inland severe wx" },
  WI: { low: 1300, high: 3200, label: "Wisconsin — Upper Midwest winter / convective" },
  MN: { low: 1400, high: 3400, label: "Minnesota — cold-climate / hail & winter losses" },
  IA: { low: 1500, high: 3600, label: "Iowa — Midwest hail / tornado corridor" },
  MO: { low: 1600, high: 3900, label: "Missouri — riverine flood + Tornado Alley fringe" },
  // Inland Wave B sketch (ahead of full Wave B step)
  OK: { low: 2200, high: 5200, label: "Oklahoma — Tornado Alley / hail pressure" },
  KS: { low: 2000, high: 4800, label: "Kansas — hail & tornado underwriting pressure" },
  NE: { low: 1700, high: 4000, label: "Nebraska — Plains hail / convective" },
  AR: { low: 1700, high: 4200, label: "Arkansas — severe wx + riverine" },
  TN: { low: 1500, high: 3800, label: "Tennessee — Dixie Alley tornado / riverine" },
  KY: { low: 1400, high: 3500, label: "Kentucky — Ohio River / severe wx" },
  // Inland Wave C sketch
  CO: { low: 1800, high: 4200, label: "Colorado — hail / wildfire WUI / Front Range" },
  AZ: { low: 1400, high: 3600, label: "Arizona — heat / monsoon / wildfire fringe" },
  NV: { low: 1300, high: 3400, label: "Nevada — desert heat / wildfire fringe" },
  UT: { low: 1300, high: 3300, label: "Utah — Wasatch seismic / wildfire fringe" },
  NM: { low: 1400, high: 3500, label: "New Mexico — wildfire / hail / drought" },
  ID: { low: 1300, high: 3200, label: "Idaho — wildfire WUI / winter / hail fringe" },
  MT: { low: 1300, high: 3100, label: "Montana — wildfire WUI / winter / hail fringe" },
  // Inland Wave D — Mid-Atlantic / Northeast inland
  PA: { low: 1400, high: 3400, label: "Pennsylvania — riverine / winter / urban convective" },
  WV: { low: 1300, high: 3100, label: "West Virginia — Appalachian riverine / winter" },
  NY: { low: 1600, high: 4000, label: "New York inland — winter / riverine (coastal LI separate)" },
  // Inland Wave E — Plains / Rockies remainder (MT already Wave C)
  ND: { low: 1200, high: 2900, label: "North Dakota — Plains winter / hail fringe" },
  SD: { low: 1200, high: 3000, label: "South Dakota — Plains hail / winter" },
  WY: { low: 1300, high: 3200, label: "Wyoming — high plains winter / wildfire fringe" },
};

const DEFAULT_REGION: RegionBand = {
  low: 1400,
  high: 3400,
  label: "National baseline educational band",
};

/**
 * Phase 11b — educational calibration anchors toward publicly discussed
 * statewide average HO ranges (DOI/NAIC summary literature + industry
 * roundups). Not a live NAIC scrape and not a carrier quote. Anchors pull
 * heuristic bands toward published averages without replacing risk proxies.
 */
const PUBLIC_AVG_ANCHOR: Record<string, { midUsd: number; label: string }> = {
  FL: { midUsd: 6000, label: "FL DOI/industry coastal avg sketch ~$6k" },
  LA: { midUsd: 5200, label: "LA high-coastal avg sketch" },
  TX: { midUsd: 3800, label: "TX statewide avg sketch (Gulf higher)" },
  TX_INLAND: { midUsd: 2800, label: "TX inland hail/tornado avg sketch" },
  CA: { midUsd: 2200, label: "CA wildfire/EQ pressure avg sketch" },
  OK: { midUsd: 3200, label: "OK Tornado Alley avg sketch" },
  KS: { midUsd: 3000, label: "KS hail corridor avg sketch" },
  CO: { midUsd: 2800, label: "CO Front Range hail/WUI avg sketch" },
  NY: { midUsd: 2100, label: "NY inland/upstate avg sketch (NYC higher)" },
  PA: { midUsd: 1600, label: "PA statewide avg sketch" },
  IL: { midUsd: 1800, label: "IL Midwest avg sketch" },
  AZ: { midUsd: 2000, label: "AZ heat/monsoon avg sketch" },
};

function applyPublicAvgCalibration(
  low: number,
  high: number,
  regionKey: string,
  factors: string[],
): { low: number; high: number; calibrationLabel: string | null } {
  const anchor = PUBLIC_AVG_ANCHOR[regionKey];
  if (!anchor) return { low, high, calibrationLabel: null };
  const mid = (low + high) / 2;
  // Blend 35% toward public average mid while preserving band width
  const blend = 0.35;
  const targetMid = mid * (1 - blend) + anchor.midUsd * blend;
  const half = (high - low) / 2;
  factors.push(`Calibrated toward ${anchor.label} (educational DOI/NAIC-style anchor)`);
  return {
    low: targetMid - half,
    high: targetMid + half,
    calibrationLabel: anchor.label,
  };
}

const PROPERTY_TYPES: Array<{
  id: HomeownersPropertyType;
  label: string;
  multiplier: number;
  note: string;
}> = [
  {
    id: "single_family",
    label: "Single-family home",
    multiplier: 1,
    note: "Detached HO-3 style illustration.",
  },
  {
    id: "condo",
    label: "Condo (HO-6 style)",
    multiplier: 0.55,
    note: "Interior / walls-in focus; master policy not included.",
  },
  {
    id: "townhome",
    label: "Townhome",
    multiplier: 0.85,
    note: "Often between condo and detached pricing.",
  },
  {
    id: "manufactured",
    label: "Manufactured / mobile",
    multiplier: 1.35,
    note: "Higher wind vulnerability — carriers and deductibles vary widely.",
  },
];

function clampBand(low: number, high: number): { low: number; high: number } {
  const l = Math.max(400, Math.round(low / 50) * 50);
  const h = Math.max(l + 200, Math.round(high / 50) * 50);
  return { low: l, high: h };
}

/** Gulf coastal corridor matching the Harris/Galveston hurricane-evac pilot. */
export function isTexasGulfCoast(lat?: number | null, lng?: number | null): boolean {
  if (lat == null || lng == null) return false;
  return lng >= -96.05 && lng <= -94.35 && lat >= 28.85 && lat <= 30.15;
}

export function estimateHomeownersInsurance(input: {
  regionCode: string;
  flood?: FloodZoneData;
  evacuation?: EvacuationData;
  lat?: number | null;
  lng?: number | null;
}): SourceResult<HomeownersEstimate> {
  const regionKey =
    input.regionCode === "TX" && !isTexasGulfCoast(input.lat, input.lng)
      ? "TX_INLAND"
      : input.regionCode;
  const base = REGION_BASE[regionKey] ?? DEFAULT_REGION;
  let low = base.low;
  let high = base.high;
  const factors: string[] = [base.label];

  const zone = input.flood?.fldZone?.toUpperCase() ?? "";
  if (input.flood?.sfha || ["A", "AE", "AH", "AO", "VE", "V"].some((z) => zone.startsWith(z))) {
    if (zone.startsWith("V") || zone.startsWith("VE")) {
      low *= 1.35;
      high *= 1.55;
      factors.push("VE/V coastal high-velocity zone nearby — wind/storm underwriting pressure");
    } else {
      low *= 1.12;
      high *= 1.22;
      factors.push("SFHA / A-zone adjacency — carriers may tighten wind & roof guidelines");
    }
  } else if (zone === "X" && input.flood?.zoneSubtype?.toLowerCase().includes("0.2")) {
    low *= 1.05;
    high *= 1.1;
    factors.push("0.2% annual-chance flood area — modest coastal/riverine risk signal");
  }

  const evacRaw = input.evacuation?.level?.toString().trim().toUpperCase() ?? "";
  const evacNum = evacRaw.match(/\bZONE\s*([1-5])\b/)?.[1] ?? evacRaw;
  const evac =
    evacNum === "1" || evacNum === "2" || evacNum === "3" || evacNum === "4" || evacNum === "5"
      ? evacNum
      : evacRaw;
  if (evac === "A" || evac === "1" || evac === "COASTAL") {
    low *= 1.25;
    high *= 1.4;
    factors.push(`Evacuation zone ${evacRaw || evac} — earlier surge/wind order proxy`);
  } else if (evac === "B" || evac === "2") {
    low *= 1.12;
    high *= 1.22;
    factors.push(`Evacuation zone ${evacRaw || evac} — elevated coastal planning zone`);
  } else if (evac === "C" || evac === "3") {
    low *= 1.05;
    high *= 1.12;
    factors.push(`Evacuation zone ${evacRaw || evac}`);
  } else if (evac === "4" || evac === "5" || evacRaw.includes("BALDWIN") || evacRaw.includes("STUDY")) {
    low *= 1.04;
    high *= 1.1;
    factors.push(`Evacuation / coastal study context (${evacRaw || evac})`);
  }

  const calibrated = applyPublicAvgCalibration(low, high, regionKey, factors);
  low = calibrated.low;
  high = calibrated.high;

  const band = clampBand(low, high);
  const byPropertyType = PROPERTY_TYPES.map((p) => {
    const scaled = clampBand(band.low * p.multiplier, band.high * p.multiplier);
    return {
      propertyType: p.id,
      label: p.label,
      annualLowUsd: scaled.low,
      annualHighUsd: scaled.high,
      note: p.note,
    };
  });

  return {
    status: "estimated",
    source:
      "Educational homeowners heuristic by region + flood/evac proxies + DOI/NAIC-style public average anchors",
    data: {
      regionCode: input.regionCode,
      annualLowUsd: band.low,
      annualHighUsd: band.high,
      teaserLowUsd: band.low,
      teaserHighUsd: band.high,
      calibrationLabel: calibrated.calibrationLabel,
      baselinePropertyType: "single_family",
      factors,
      byPropertyType,
      method:
        "Banded from regional homeowners base, adjusted with FEMA zone and evacuation letter as wind/coastal proxies, then lightly calibrated toward public statewide average anchors (Phase 11b). Flood coverage is NOT included.",
      disclaimer:
        "Educational only — not a binder, declaration page, or carrier quote. Calibration anchors are illustrative public averages, not live NAIC extracts. Actual premiums depend on replacement cost, year built, roof age, claims history, credit where allowed, deductibles (including hurricane), and carrier appetite. Flood insurance is separate.",
    },
  };
}
