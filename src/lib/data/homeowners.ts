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
  TX: { low: 2400, high: 6500, label: "Texas coastal pilot — hurricane / hail pressure" },
  LA: { low: 2600, high: 7000, label: "Louisiana (when enabled) — high coastal wind/flood adjacency" },
  AL: { low: 2200, high: 5600, label: "Alabama coastal (when enabled)" },
  MS: { low: 2200, high: 5600, label: "Mississippi coastal (when enabled)" },
};

const DEFAULT_REGION: RegionBand = {
  low: 1400,
  high: 3400,
  label: "National baseline educational band",
};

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

export function estimateHomeownersInsurance(input: {
  regionCode: string;
  flood?: FloodZoneData;
  evacuation?: EvacuationData;
}): SourceResult<HomeownersEstimate> {
  const base = REGION_BASE[input.regionCode] ?? DEFAULT_REGION;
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
    source: "Educational homeowners heuristic by region + flood/evac risk proxies",
    data: {
      regionCode: input.regionCode,
      annualLowUsd: band.low,
      annualHighUsd: band.high,
      baselinePropertyType: "single_family",
      factors,
      byPropertyType,
      method:
        "Banded from regional homeowners base, adjusted with FEMA zone and evacuation letter as wind/coastal proxies. Flood coverage is NOT included.",
      disclaimer:
        "Educational only — not a binder, declaration page, or carrier quote. Actual premiums depend on replacement cost, year built, roof age, claims history, credit where allowed, deductibles (including hurricane), and carrier appetite. Flood insurance is separate.",
    },
  };
}
