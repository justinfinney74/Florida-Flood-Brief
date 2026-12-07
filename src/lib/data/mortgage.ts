import type { MortgageContext, SourceResult } from "../types";

/**
 * Nationwide educational mortgage context — NOT a lender quote.
 * Prefers live Freddie Mac PMMS weekly averages (CSV), then env overrides,
 * then static educational fallbacks. ARM/FHA/VA/jumbo use documented spreads
 * off the PMMS 30-year when only 30/15 are published.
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

const FALLBACK: MortgageRateTable = {
  fixed30: 7.21,
  fixed15: 6.5,
  arm51: 6.55,
  fha30: 6.95,
  va30: 6.85,
  jumbo30: 7.35,
  asOfLabel: "educational fallback (PMMS fetch unavailable)",
  source: "Educational fallback rates — set MORTGAGE_RATE_* or enable PMMS fetch",
};

const PMMS_CSV_URL =
  process.env.MORTGAGE_PMMS_CSV_URL?.trim() ||
  "https://www.freddiemac.com/pmms/docs/PMMS_history.csv";

function envRate(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 && n < 30 ? n : fallback;
}

function parsePmmsCsv(text: string): { fixed30: number; fixed15: number; dateLabel: string } | null {
  const lines = text
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return null;
  // Skip header; walk from end for last usable row
  for (let i = lines.length - 1; i >= 1; i--) {
    const cols = lines[i].split(",");
    const dateLabel = cols[0]?.trim();
    const r30 = Number(cols[1]);
    const r15 = Number(cols[3]);
    if (dateLabel && Number.isFinite(r30) && r30 > 0 && Number.isFinite(r15) && r15 > 0) {
      return { fixed30: r30, fixed15: r15, dateLabel };
    }
  }
  return null;
}

async function fetchPmmsRates(): Promise<MortgageRateTable | null> {
  if (process.env.MORTGAGE_PMMS_DISABLE?.trim() === "1") return null;
  try {
    const res = await fetch(PMMS_CSV_URL, {
      next: { revalidate: 60 * 60 * 12 }, // refresh at most twice daily
      headers: { Accept: "text/csv,text/plain,*/*" },
    });
    if (!res.ok) return null;
    const text = await res.text();
    const parsed = parsePmmsCsv(text);
    if (!parsed) return null;
    const fixed30 = parsed.fixed30;
    const fixed15 = parsed.fixed15;
    // Educational spreads off PMMS 30yr when product not in survey
    return {
      fixed30,
      fixed15,
      arm51: Math.round((fixed30 - 0.6) * 100) / 100,
      fha30: Math.round((fixed30 - 0.25) * 100) / 100,
      va30: Math.round((fixed30 - 0.35) * 100) / 100,
      jumbo30: Math.round((fixed30 + 0.15) * 100) / 100,
      asOfLabel: `Freddie Mac PMMS week of ${parsed.dateLabel}`,
      source: "Freddie Mac Primary Mortgage Market Survey (PMMS) weekly averages + educational product spreads",
    };
  } catch {
    return null;
  }
}

/** Resolve rate table: env overrides win per field; PMMS fills defaults when available. */
export async function nationalRateTable(): Promise<MortgageRateTable> {
  const pmms = await fetchPmmsRates();
  const base = pmms ?? FALLBACK;
  return {
    fixed30: envRate("MORTGAGE_RATE_FIXED_30", base.fixed30),
    fixed15: envRate("MORTGAGE_RATE_FIXED_15", base.fixed15),
    arm51: envRate("MORTGAGE_RATE_ARM_51", base.arm51),
    fha30: envRate("MORTGAGE_RATE_FHA_30", base.fha30),
    va30: envRate("MORTGAGE_RATE_VA_30", base.va30),
    jumbo30: envRate("MORTGAGE_RATE_JUMBO_30", base.jumbo30),
    asOfLabel: process.env.MORTGAGE_RATES_AS_OF?.trim() || base.asOfLabel,
    source: process.env.MORTGAGE_RATES_SOURCE?.trim() || base.source,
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

export async function buildMortgageContext(): Promise<SourceResult<MortgageContext>> {
  const rates = await nationalRateTable();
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
