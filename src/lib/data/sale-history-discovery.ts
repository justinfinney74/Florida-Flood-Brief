/**
 * Nationwide sold / sale-history auto-discovery (Justin TASK-QUEUE #4).
 *
 * Same auto-update posture as tax-bill discovery: every report re-runs discovery
 * so history stays fresh without manual re-entry.
 *
 * Public county recorder/assessor only (TASK-QUEUE standing rule):
 *  1. County PA GIS last-sale / transfer fields on the parcel tax adapter
 *  2. Constructed official-records / clerk search URLs (county + state patterns)
 *  3. Hooks for county sales MapServer / open CSV extracts as adapters land
 *
 * EXCLUDE: all MLS-sourced data (comps, listing history, DOM, agent remarks,
 * price-change timelines, iRealist or any MLS/IDX feed).
 */

import { readAttr } from "./arcgis";
import type { ParcelTaxRecord, PropertyHistoryEvent } from "../types";

const UA =
  "Mozilla/5.0 (compatible; ParcelFloodCheck/1.0; +https://florida-flood-brief.vercel.app)";

/** Orange County FL Property Appraiser — public All Sales layer (no MLS). */
const ORANGE_FL_ALL_SALES_URL =
  "https://vgispublic.ocpafl.org/server/rest/services/Webmap/SALES/MapServer/5/query";

/** Palm Beach County PAO — public PARCEL_SALES_PAPA (no MLS). */
const PALM_BEACH_SALES_URL =
  "https://gis.pbcgov.org/arcgis/rest/services/Parcels/PARCEL_SALES_PAPA/MapServer/12/query";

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

function saleDateLabel(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return new Date(raw).toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  return s ? s.slice(0, 10) : null;
}

async function fetchOrangeFlAllSales(
  parcelId: string | null | undefined,
): Promise<PropertyHistoryEvent[]> {
  const pid = parcelId?.trim();
  if (!pid) return [];
  try {
    const safe = pid.replace(/'/g, "''");
    const url = new URL(ORANGE_FL_ALL_SALES_URL);
    url.searchParams.set("where", `PARCEL='${safe}'`);
    url.searchParams.set(
      "outFields",
      "PARCEL,SALE_DATE,SALE_AMT,ADJ_SALE_AMT,BOOK,PAGE,GRANTOR,GRANTEE,DEED_CODE,INSTR_NUM",
    );
    url.searchParams.set("orderByFields", "SALE_DATE DESC");
    url.searchParams.set("returnGeometry", "false");
    url.searchParams.set("resultRecordCount", "25");
    url.searchParams.set("f", "json");
    const res = await fetch(url.toString(), {
      headers: { "user-agent": UA, accept: "application/json" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      features?: Array<{ attributes: Record<string, unknown> }>;
    };
    const out: PropertyHistoryEvent[] = [];
    for (const f of json.features ?? []) {
      const a = f.attributes;
      const amt =
        Number(readAttr(a, "ADJ_SALE_AMT") ?? readAttr(a, "SALE_AMT")) || null;
      const book = readAttr(a, "BOOK");
      const page = readAttr(a, "PAGE");
      out.push({
        id: `orange-sale-${readAttr(a, "INSTR_NUM") ?? out.length}`,
        kind: "sale",
        dateLabel: saleDateLabel(readAttr(a, "SALE_DATE")),
        priceUsd: amt && amt > 0 ? amt : null,
        parties: [readAttr(a, "GRANTOR"), readAttr(a, "GRANTEE")]
          .map((x) => (x != null ? String(x) : null))
          .filter(Boolean)
          .join(" → ") || null,
        deedRef:
          book || page
            ? `OR ${book != null ? String(book) : "—"}/${page != null ? String(page) : "—"}`
            : null,
        detail: "Orange County PA public All Sales layer (grantor/grantee + deed).",
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchPalmBeachSales(
  parcelId: string | null | undefined,
): Promise<PropertyHistoryEvent[]> {
  const pid = parcelId?.trim();
  if (!pid) return [];
  try {
    const safe = pid.replace(/'/g, "''");
    const url = new URL(PALM_BEACH_SALES_URL);
    url.searchParams.set("where", `PARCEL_NUMBER='${safe}'`);
    url.searchParams.set(
      "outFields",
      "PARCEL_NUMBER,OWNER_NAME1,OWNER_NAME2,SALE_DATE,BOOK,PAGE,PRICE,INSTRUMENT,SALEKEY",
    );
    url.searchParams.set("orderByFields", "SALE_DATE DESC");
    url.searchParams.set("returnGeometry", "false");
    url.searchParams.set("resultRecordCount", "25");
    url.searchParams.set("f", "json");
    const res = await fetch(url.toString(), {
      headers: { "user-agent": UA, accept: "application/json" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      features?: Array<{ attributes: Record<string, unknown> }>;
    };
    const out: PropertyHistoryEvent[] = [];
    for (const f of json.features ?? []) {
      const a = f.attributes;
      const rawPrice = readAttr(a, "PRICE");
      const amt =
        typeof rawPrice === "number"
          ? rawPrice
          : Number(String(rawPrice ?? "").replace(/[$,]/g, "")) || null;
      const book = readAttr(a, "BOOK");
      const page = readAttr(a, "PAGE");
      const parties = [readAttr(a, "OWNER_NAME1"), readAttr(a, "OWNER_NAME2")]
        .map((x) => (x != null ? String(x).trim() : ""))
        .filter(Boolean)
        .join("; ");
      out.push({
        id: `palm-beach-sale-${readAttr(a, "SALEKEY") ?? out.length}`,
        kind: "sale",
        dateLabel: saleDateLabel(readAttr(a, "SALE_DATE")),
        priceUsd: amt && amt > 0 ? amt : null,
        parties: parties || null,
        deedRef:
          book || page
            ? `OR ${book != null ? String(book) : "—"}/${page != null ? String(page) : "—"}`
            : null,
        detail:
          "Palm Beach PAO public PARCEL_SALES_PAPA layer (sale date, price, deed book/page).",
      });
    }
    return out;
  } catch {
    return [];
  }
}

function eventsFromParcelTax(tax: ParcelTaxRecord | null | undefined): PropertyHistoryEvent[] {
  if (!tax) return [];
  const out: PropertyHistoryEvent[] = [];
  const seen = new Set<string>();
  const push = (e: PropertyHistoryEvent) => {
    const key = `${e.dateLabel ?? ""}|${e.priceUsd ?? ""}|${e.deedRef ?? ""}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(e);
  };
  for (const row of [
    ...(tax.priorSaleHistory ?? []),
    ...(tax.ownershipHistory ?? []),
  ]) {
    if (!row.dateLabel && row.amountUsd == null) continue;
    push({
      id: row.id || `pa-transfer-${out.length}`,
      kind: "sale",
      dateLabel: row.dateLabel,
      priceUsd: row.amountUsd,
      parties: [row.grantor, row.grantee].filter(Boolean).join(" → ") || null,
      deedRef: row.deedRef,
      detail:
        row.source ||
        "County PA / assessor public transfer or sale slot (refreshed on each brief lookup).",
    });
  }
  if (!out.length && (tax.lastSalePriceUsd || tax.lastSaleDate)) {
    const deedRef =
      tax.deedBook || tax.deedPage
        ? `OR ${tax.deedBook ?? "—"}/${tax.deedPage ?? "—"}`
        : null;
    push({
      id: "pa-last-sale",
      kind: "sale",
      dateLabel: tax.lastSaleDate,
      priceUsd: tax.lastSalePriceUsd,
      parties: null,
      deedRef,
      detail:
        "Last sale amount/date from county property appraiser / assessor GIS (refreshed on each brief lookup).",
    });
  }
  return out;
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
 * Discover sold history for a parcel from county public records only.
 * Re-run on every report (auto-update). MLS feeds are excluded by standing rule.
 */
export async function discoverSaleHistory(input: {
  regionCode: string;
  county: string | null | undefined;
  parcelTax: ParcelTaxRecord | null | undefined;
  situsAddress?: string | null;
}): Promise<SaleHistoryDiscovery> {
  void input.situsAddress;
  const sourcesTried: string[] = ["mls:excluded-by-standing-rule"];
  const events: PropertyHistoryEvent[] = [];

  const fromPa = eventsFromParcelTax(input.parcelTax);
  if (fromPa.length) {
    sourcesTried.push("county-pa-gis-last-sale");
    events.push(...fromPa);
  } else {
    sourcesTried.push("county-pa-gis-last-sale:empty");
  }

  const county = (input.county || input.parcelTax?.county || "").toLowerCase();
  if (input.regionCode === "FL" && county.includes("orange")) {
    const orangeSales = await fetchOrangeFlAllSales(input.parcelTax?.parcelId);
    if (orangeSales.length) {
      sourcesTried.push(`orange-fl-all-sales:${orangeSales.length}`);
      for (const e of orangeSales) {
        if (
          !events.some(
            (x) => x.dateLabel === e.dateLabel && x.priceUsd === e.priceUsd,
          )
        ) {
          events.push(e);
        }
      }
    } else {
      sourcesTried.push("orange-fl-all-sales:empty");
    }
  }

  if (input.regionCode === "FL" && county.includes("palm beach")) {
    const pbcSales = await fetchPalmBeachSales(input.parcelTax?.parcelId);
    if (pbcSales.length) {
      sourcesTried.push(`palm-beach-fl-sales:${pbcSales.length}`);
      for (const e of pbcSales) {
        if (
          !events.some(
            (x) => x.dateLabel === e.dateLabel && x.priceUsd === e.priceUsd,
          )
        ) {
          events.push(e);
        }
      }
    } else {
      sourcesTried.push("palm-beach-fl-sales:empty");
    }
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
      "Nationwide sale-history auto-discovery from public county PA / recorder only (MLS excluded); refreshed on each brief lookup (same posture as tax-bill discovery).",
  };
}
