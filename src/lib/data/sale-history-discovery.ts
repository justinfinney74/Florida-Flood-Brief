/**
 * Nationwide sold / sale-history auto-discovery (Justin TASK-QUEUE #4).
 *
 * Same auto-update posture as tax-bill discovery: every report re-runs discovery
 * so history stays fresh without manual re-entry.
 *
 * Public sources only (no paid parcel APIs unless Justin reopens them):
 *  1. County PA GIS last-sale fields already on the parcel tax adapter
 *  2. Constructed official-records / clerk search URLs (county + state patterns)
 *  3. Optional public MLS/listing stub history when MLS_LISTING_API_URL returns sales
 *  4. Hooks for county sales MapServer / open CSV extracts as adapters land
 */

import type { ParcelTaxRecord, PropertyHistoryEvent } from "../types";

const UA =
  "Mozilla/5.0 (compatible; ParcelFloodCheck/1.0; +https://florida-flood-brief.vercel.app)";

export type SaleHistoryDiscovery = {
  events: PropertyHistoryEvent[];
  officialRecordsUrl: string | null;
  sourcesTried: string[];
  method: string;
};

function slugCounty(county: string): string {
  return county
    .toLowerCase()
    .replace(/\bcounty\b/g, "")
    .replace(/[^a-z0-9]+/g, "")
    .trim();
}

function slugCountyHyphen(county: string): string {
  return county
    .toLowerCase()
    .replace(/\bcounty\b/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Candidate public official-records / clerk search landing pages. */
export function buildOfficialRecordsCandidates(
  regionCode: string,
  county: string | null | undefined,
): string[] {
  const st = regionCode.toLowerCase();
  const raw = (county || "").trim();
  const out = new Set<string>();

  if (!raw) {
    out.add(`https://www.${st}.gov`);
    return [...out];
  }

  const compact = slugCounty(raw);
  const hyphen = slugCountyHyphen(raw);

  const hosts = [
    // FL-style clerk / official records
    `https://www.${compact}clerk.com`,
    `https://${compact}clerk.com`,
    `https://www.${hyphen}clerk.com`,
    `https://www.clerkofcourt.${compact}.fl.us`,
    `https://www.${compact}clerk.org`,
    `https://officialrecords.${compact}.gov`,
    `https://or.${compact}.gov`,
    `https://www.${compact}countyclerk.com`,
    `https://www.${compact}county${st}.gov/official-records`,
    `https://www.${hyphen}county${st}.gov/official-records`,
    `https://${compact}.${st}.gov/official-records`,
    `https://www.${compact}.${st}.gov/recorder`,
    `https://www.${compact}.${st}.gov/clerk`,
    `https://recorder.${compact}.gov`,
    `https://www.${compact}recorder.com`,
    // Generic search portals used by many counties
    `https://www.${compact}.${st}.us/officialrecords`,
    `https://officialrecords.${hyphen}.gov`,
  ];
  for (const h of hosts) out.add(h);
  return [...out];
}

function eventsFromParcelTax(tax: ParcelTaxRecord | null | undefined): PropertyHistoryEvent[] {
  if (!tax) return [];
  if (!tax.lastSalePriceUsd && !tax.lastSaleDate) return [];
  const deedRef =
    tax.deedBook || tax.deedPage
      ? `OR ${tax.deedBook ?? "—"}/${tax.deedPage ?? "—"}`
      : null;
  return [
    {
      id: "pa-last-sale",
      kind: "sale",
      dateLabel: tax.lastSaleDate,
      priceUsd: tax.lastSalePriceUsd,
      parties: null,
      deedRef,
      detail:
        "Last sale amount/date from county property appraiser / assessor GIS (refreshed on each brief lookup).",
    },
  ];
}

async function probeOfficialRecordsUrl(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method: "HEAD",
      headers: { "user-agent": UA, accept: "text/html" },
      redirect: "follow",
      signal: AbortSignal.timeout(4_000),
    });
    // Many clerks block HEAD — treat 405/403 as “host exists”
    if (res.ok || res.status === 405 || res.status === 403 || res.status === 401) {
      return true;
    }
    if (res.status === 404 || res.status === 410) return false;
    // Fallback GET for portals that reject HEAD
    const get = await fetch(url, {
      method: "GET",
      headers: { "user-agent": UA, accept: "text/html" },
      redirect: "follow",
      signal: AbortSignal.timeout(5_000),
    });
    return get.ok;
  } catch {
    return false;
  }
}

/**
 * Optional public listing/MLS history when an env endpoint is configured.
 * Expects JSON: { sales?: Array<{ date?, priceUsd?, parties?, detail? }> }
 */
async function fetchMlsPublicSales(
  address: string | null | undefined,
  regionCode: string,
): Promise<PropertyHistoryEvent[]> {
  const base = process.env.MLS_LISTING_API_URL?.trim();
  if (!base || !address) return [];
  try {
    const u = new URL(base);
    u.searchParams.set("address", address);
    u.searchParams.set("state", regionCode);
    u.searchParams.set("history", "1");
    const headers: Record<string, string> = {
      accept: "application/json",
      "user-agent": UA,
    };
    const key = process.env.MLS_LISTING_API_KEY?.trim();
    if (key) headers.authorization = `Bearer ${key}`;
    const res = await fetch(u.toString(), {
      headers,
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return [];
    const raw = (await res.json()) as {
      sales?: Array<{
        date?: string | null;
        priceUsd?: number | null;
        parties?: string | null;
        detail?: string | null;
      }>;
    };
    const sales = Array.isArray(raw.sales) ? raw.sales : [];
    return sales.slice(0, 12).map((s, i) => ({
      id: `mls-sale-${i}`,
      kind: "sale" as const,
      dateLabel: s.date ?? null,
      priceUsd: s.priceUsd ?? null,
      parties: s.parties ?? null,
      deedRef: null,
      detail: s.detail || "Sale/listing history from configured public MLS/listing endpoint.",
    }));
  } catch {
    return [];
  }
}

/**
 * Discover sold history for a parcel. Re-run on every report (auto-update).
 */
export async function discoverSaleHistory(input: {
  regionCode: string;
  county: string | null | undefined;
  parcelTax: ParcelTaxRecord | null | undefined;
  situsAddress?: string | null;
}): Promise<SaleHistoryDiscovery> {
  const sourcesTried: string[] = [];
  const events: PropertyHistoryEvent[] = [];

  const fromPa = eventsFromParcelTax(input.parcelTax);
  if (fromPa.length) {
    sourcesTried.push("county-pa-gis-last-sale");
    events.push(...fromPa);
  } else {
    sourcesTried.push("county-pa-gis-last-sale:empty");
  }

  const mls = await fetchMlsPublicSales(
    input.situsAddress || input.parcelTax?.situsAddress,
    input.regionCode,
  );
  if (mls.length) {
    sourcesTried.push("mls-listing-api-history");
    for (const e of mls) {
      if (!events.some((x) => x.dateLabel === e.dateLabel && x.priceUsd === e.priceUsd)) {
        events.push(e);
      }
    }
  } else {
    sourcesTried.push(
      process.env.MLS_LISTING_API_URL?.trim()
        ? "mls-listing-api-history:empty"
        : "mls-listing-api-history:not-configured",
    );
  }

  let officialRecordsUrl: string | null = input.parcelTax?.imapUrl ?? null;
  const candidates = buildOfficialRecordsCandidates(input.regionCode, input.county);
  sourcesTried.push(`official-records-candidates:${candidates.length}`);

  // Probe a capped set so report latency stays bounded (auto-refresh each lookup).
  for (const url of candidates.slice(0, 6)) {
    const ok = await probeOfficialRecordsUrl(url);
    if (ok) {
      officialRecordsUrl = officialRecordsUrl || url;
      sourcesTried.push(`official-records-live:${url}`);
      break;
    }
  }

  return {
    events,
    officialRecordsUrl,
    sourcesTried,
    method:
      "Nationwide sale-history auto-discovery: county PA last-sale fields + official-records URL probe + optional public MLS history endpoint; refreshed on each brief lookup (same posture as tax-bill discovery).",
  };
}
