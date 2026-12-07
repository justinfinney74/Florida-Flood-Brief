import type { ElevationData, FloodZoneData, PremiumEstimate, SourceResult } from "../types";

/**
 * Rough annual premium bands for consumer education — NOT Risk Rating 2.0
 * and NOT a quote. Calibrated to common Sarasota coastal ranges discussed
 * publicly for SFHA vs non-SFHA homes; lenders/insurers will differ.
 */
export function estimatePremium(
  flood: FloodZoneData | undefined,
  elevation: ElevationData | undefined,
): SourceResult<PremiumEstimate> {
  if (!flood) {
    return {
      status: "unavailable",
      source: "Heuristic (zone-based)",
      note: "Need a FEMA flood zone to estimate.",
    };
  }

  const zone = flood.fldZone.toUpperCase();
  let low = 400;
  let high = 900;

  if (flood.sfha || ["A", "AE", "AH", "AO", "VE", "V"].some((z) => zone.startsWith(z))) {
    if (zone.startsWith("V")) {
      low = 3500;
      high = 12000;
    } else {
      low = 1200;
      high = 5500;
    }
  } else if (zone === "X" && flood.zoneSubtype?.toLowerCase().includes("0.2")) {
    low = 500;
    high = 1600;
  }

  if (elevation && flood.staticBfe != null) {
    const freeboard = elevation.elevationFt - flood.staticBfe;
    if (freeboard >= 2) {
      low = Math.round(low * 0.75);
      high = Math.round(high * 0.8);
    } else if (freeboard < 0) {
      low = Math.round(low * 1.25);
      high = Math.round(high * 1.4);
    }
  }

  return {
    status: "estimated",
    source: "Educational heuristic (not FEMA Risk Rating 2.0)",
    data: {
      annualLowUsd: low,
      annualHighUsd: high,
      method: `Banded from FEMA zone ${zone}${flood.sfha ? " (SFHA)" : ""} with optional elevation vs BFE adjustment.`,
      disclaimer:
        "This is not an insurance quote. Actual NFIP or private premiums depend on structure details, replacement cost, deductible, CRS discounts, and Risk Rating 2.0 inputs. Confirm with a local insurance agent.",
    },
  };
}
