import type { MortgageContext, SourceResult } from "../types";

/**
 * Nationwide educational mortgage context — NOT a lender quote.
 * Rates default to a documented national snapshot; override via env for refresh
 * without code change. Live Freddie Mac PMMS / lender APIs are a later plan step.
 *
 * Payment = principal & interest only (taxes, insurance, HOA, MIP/funding fee excluded).
 */

export type MortgageRateTable = {
  fixed30: number;
  fixed15: number;
  arm51: number;
  fha30: number;
  va30: number;
  jumbo30: number;
  asOfLabel: string;
  source: string;
};

const EXAMPLE_LOAN_AMOUNTS_USD = [250_000, 400_000, 600_000] as const;

function envRate(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 && n < 30 ? n : fallback;
}

/** Educational national snapshot — supersede via MORTGAGE_RATE_* env vars. */
export function nationalRateTable(): MortgageRateTable {
  return {
    // Illustrative US averages for product education (update via env / later PMMS fetch)
    fixed30: envRate("MORTGAGE_RATE_FIXED_30", 6.75),
    fixed15: envRate("MORTGAGE_RATE_FIXED_15", 6.0),
    arm51: envRate("MORTGAGE_RATE_ARM_51", 6.15),
    fha30: envRate("MORTGAGE_RATE_FHA_30", 6.45),
    va30: envRate("MORTGAGE_RATE_VA_30", 6.35),
    jumbo30: envRate("MORTGAGE_RATE_JUMBO_30", 6.9),
    asOfLabel: process.env.MORTGAGE_RATES_AS_OF?.trim() || "educational snapshot (override with MORTGAGE_RATE_* env)",
    source:
      process.env.MORTGAGE_RATES_SOURCE?.trim() ||
      "Educational national rate bands (configure from Freddie Mac PMMS / lender sheets)",
  };
}

/** Standard amortizing P&I monthly payment. */
export function monthlyPrincipalAndInterest(
  principalUsd: number,
  annualRatePct: number,
  termYears: number,
): number {
  const r = annualRatePct / 100 / 12;
  const n = termYears * 12;
  if (r === 0) return principalUsd / n;
  const factor = Math.pow(1 + r, n);
  return (principalUsd * r * factor) / (factor - 1);
}

function roundMoney(n: number): number {
  return Math.round(n);
}

export function buildMortgageContext(): SourceResult<MortgageContext> {
  const rates = nationalRateTable();
  const products = [
    {
      id: "fixed30",
      label: "30-year fixed",
      rateAprPct: rates.fixed30,
      termYears: 30,
      note: "Most common purchase loan; payment stable for full term.",
    },
    {
      id: "fixed15",
      label: "15-year fixed",
      rateAprPct: rates.fixed15,
      termYears: 15,
      note: "Higher payment, less interest over life of loan.",
    },
    {
      id: "arm51",
      label: "5/1 ARM (illustrative start rate)",
      rateAprPct: rates.arm51,
      termYears: 30,
      note: "Payment can adjust after fixed period — use only as a starting illustration.",
    },
    {
      id: "fha30",
      label: "FHA 30-year (rate only)",
      rateAprPct: rates.fha30,
      termYears: 30,
      note: "Excludes upfront/annual MIP — total housing cost will be higher.",
    },
    {
      id: "va30",
      label: "VA 30-year (rate only)",
      rateAprPct: rates.va30,
      termYears: 30,
      note: "Eligible borrowers; funding fee not included in P&I.",
    },
    {
      id: "jumbo30",
      label: "Jumbo 30-year fixed",
      rateAprPct: rates.jumbo30,
      termYears: 30,
      note: "Above conforming limits; pricing varies widely by lender.",
    },
  ] as const;

  const examples = EXAMPLE_LOAN_AMOUNTS_USD.flatMap((loanAmountUsd) =>
    products.map((p) => ({
      loanAmountUsd,
      productId: p.id,
      productLabel: p.label,
      rateAprPct: p.rateAprPct,
      termYears: p.termYears,
      monthlyPiUsd: roundMoney(
        monthlyPrincipalAndInterest(loanAmountUsd, p.rateAprPct, p.termYears),
      ),
    })),
  );

  return {
    status: "estimated",
    source: rates.source,
    data: {
      asOfLabel: rates.asOfLabel,
      scope: "nationwide",
      disclaimer:
        "Educational only — not a loan estimate, LE, or commitment. Actual APR, points, credit, LTV, property type, and taxes/insurance change payment. Confirm with a licensed lender.",
      products: products.map((p) => ({
        id: p.id,
        label: p.label,
        rateAprPct: p.rateAprPct,
        termYears: p.termYears,
        note: p.note,
      })),
      exampleLoanAmountsUsd: [...EXAMPLE_LOAN_AMOUNTS_USD],
      examples,
    },
  };
}
