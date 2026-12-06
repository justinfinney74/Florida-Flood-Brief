import { resolveStateForPoint } from "../regions";
import type { ClaimsSummary, SourceResult } from "../types";

/**
 * OpenFEMA NFIP redacted claims — ZIP preferred, else state FIPS prefix.
 * Property-level claim addresses are never published.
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

  for (const base of endpoints) {
    try {
      const url = new URL(base);
      if (zip) {
        url.searchParams.set("$filter", `reportedZipCode eq '${zip}'`);
      } else {
        url.searchParams.set("$filter", `startswith(countyCode,'${stateFips}')`);
      }
      url.searchParams.set("$top", "25");
      url.searchParams.set(
        "$select",
        "floodZone,amountPaidOnBuildingClaim,amountPaidOnContentsClaim,yearOfLoss,reportedZipCode,countyCode",
      );
      url.searchParams.set("$orderby", "yearOfLoss desc");

      const res = await fetch(url.toString(), {
        headers: { Accept: "application/json" },
        next: { revalidate: 86400 },
      });
      const contentType = res.headers.get("content-type") ?? "";
      if (!res.ok || !contentType.includes("json")) continue;

      const json = (await res.json()) as {
        FimaNfipClaims?: Array<Record<string, unknown>>;
        NfipRedactedClaims?: Array<Record<string, unknown>>;
      };
      const rows = json.FimaNfipClaims ?? json.NfipRedactedClaims ?? [];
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
        source: `OpenFEMA ${base.includes("v2") ? "FimaNfipClaims v2" : "NfipRedactedClaims v1"}`,
        data: {
          sampleSize: rows.length,
          zip,
          countyCode: String(rows[0]?.countyCode ?? countyCodeFallback),
          totalPaidSampleUsd: Math.round(total),
          recentYears: [...new Set(years)].sort((a, b) => b - a).slice(0, 8),
          note: "Redacted claims — ZIP/county sample only, not the specific structure.",
        },
      };
    } catch {
      // try next
    }
  }

  return {
    status: "unavailable",
    source: "OpenFEMA NFIP Redacted Claims",
    note: "OpenFEMA returned non-JSON or was unreachable. ZIP/county aggregates only when healthy — never street-level.",
  };
}
