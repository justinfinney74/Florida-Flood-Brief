import { resolveStateForPoint } from "../regions";
import type { ClaimsSummary, SourceResult } from "../types";

const FETCH_MS = 8_000;

async function fetchClaimsJson(
  base: string,
  filter: string,
): Promise<Array<Record<string, unknown>> | null> {
  const url = new URL(base);
  url.searchParams.set("$filter", filter);
  url.searchParams.set("$top", "25");
  url.searchParams.set(
    "$select",
    "floodZone,amountPaidOnBuildingClaim,amountPaidOnContentsClaim,yearOfLoss,reportedZipCode,countyCode",
  );
  url.searchParams.set("$orderby", "yearOfLoss desc");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_MS);
  try {
    const res = await fetch(url.toString(), {
      headers: { Accept: "application/json" },
      signal: controller.signal,
      next: { revalidate: 86400 },
    });
    const contentType = res.headers.get("content-type") ?? "";
    if (!res.ok || !contentType.includes("json")) return null;

    const json = (await res.json()) as {
      FimaNfipClaims?: Array<Record<string, unknown>>;
      NfipRedactedClaims?: Array<Record<string, unknown>>;
    };
    return json.FimaNfipClaims ?? json.NfipRedactedClaims ?? [];
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function summarize(
  rows: Array<Record<string, unknown>>,
  zip: string | null,
  countyCodeFallback: string,
  sourceLabel: string,
): SourceResult<ClaimsSummary> {
  let total = 0;
  const years: number[] = [];
  for (const row of rows) {
    const building = Number(row.amountPaidOnBuildingClaim ?? 0);
    const contents = Number(row.amountPaidOnContentsClaim ?? 0);
    total +=
      (Number.isFinite(building) ? building : 0) + (Number.isFinite(contents) ? contents : 0);
    const y = Number(row.yearOfLoss);
    if (Number.isFinite(y)) years.push(y);
  }

  return {
    status: "ok",
    source: sourceLabel,
    data: {
      sampleSize: rows.length,
      zip,
      countyCode: String(rows[0]?.countyCode ?? countyCodeFallback),
      totalPaidSampleUsd: Math.round(total),
      recentYears: [...new Set(years)].sort((a, b) => b - a).slice(0, 8),
      note: "Redacted claims — ZIP/county sample only, not the specific structure.",
    },
  };
}

/**
 * OpenFEMA NFIP redacted claims — ZIP preferred, else state FIPS prefix.
 * Property-level claim addresses are never published.
 * Timeouts + dual endpoints so a hung OpenFEMA host does not block the report.
 */
export async function lookupNfipClaims(
  zip: string | null,
  lat: number,
  lng: number,
): Promise<SourceResult<ClaimsSummary>> {
  const state = resolveStateForPoint(lat, lng);
  const stateFips = state?.claims.stateFips ?? "12";
  const countyCodeFallback = stateFips === "12" ? "12115" : `${stateFips}000`;

  const endpoints = [
    "https://www.fema.gov/api/open/v2/FimaNfipClaims",
    "https://www.fema.gov/api/open/v1/NfipRedactedClaims",
  ];

  const filters: string[] = [];
  if (zip) filters.push(`reportedZipCode eq '${zip}'`);
  filters.push(`startswith(countyCode,'${stateFips}')`);

  for (const base of endpoints) {
    for (const filter of filters) {
      const rows = await fetchClaimsJson(base, filter);
      if (!rows) continue;
      const sourceLabel = `OpenFEMA ${base.includes("v2") ? "FimaNfipClaims v2" : "NfipRedactedClaims v1"}`;
      return summarize(rows, zip, countyCodeFallback, sourceLabel);
    }
  }

  return {
    status: "unavailable",
    source: "OpenFEMA NFIP Redacted Claims",
    note: "OpenFEMA timed out, returned non-JSON, or was unreachable. ZIP/county aggregates only when healthy — never street-level.",
  };
}
