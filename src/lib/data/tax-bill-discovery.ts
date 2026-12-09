/**
 * Nationwide tax-bill auto-discovery (TASK-QUEUE #3).
 *
 * Justin mandate: exhaust every public-record avenue (tax collector, assessor,
 * recorder, GIS, other public portals) so payment/bill history surfaces with
 * no snags — thoroughness beats speed; no MLS; roadblock rule applies.
 *
 * Template: Manatee County Tax Collector ptaxweb (secure.taxcollector.com) —
 * POST account/parcel id, parse Amount Paid + Due for the latest tax year.
 *
 * This module owns bill/payment discovery; ownership and legal/owner fields
 * come from PA GIS adapters + parcel-tax-itemize.
 *
 * For every market we:
 *  1. Build candidate official tax-collector URL patterns from county + state
 *  2. Probe known portal families (ptaxweb / generic HTML bill tables)
 *  3. Validate year + amount (+ optional parcel match)
 *  4. Return null → UI discloses gap only after avenues are exhausted
 *
 * No per-county manual config. Each report lookup re-runs discovery (fresh bill).
 */

export type DiscoveredTaxBill = {
  year: number;
  amountUsd: number;
  status: string | null;
};

export type TaxBillDiscoveryResult = {
  bills: DiscoveredTaxBill[];
  latest: DiscoveredTaxBill;
  sourceLabel: string;
  sourceUrl: string;
  method: string;
};

const UA =
  "Mozilla/5.0 (compatible; ParcelFloodCheck/1.0; +https://florida-flood-brief.vercel.app)";

const PTAXWEB_PATH = "/ptaxweb/editPropertySearch2.action";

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

function parseMoney(raw: string): number | null {
  const n = Number(String(raw).replace(/[$,]/g, "").trim());
  return Number.isFinite(n) ? n : null;
}

function stripHtmlText(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function validateBill(b: DiscoveredTaxBill): boolean {
  return (
    Number.isFinite(b.year) &&
    b.year >= 1990 &&
    b.year <= 2100 &&
    Number.isFinite(b.amountUsd) &&
    b.amountUsd > 0 &&
    b.amountUsd < 50_000_000
  );
}

/** Candidate portal origins / search endpoints from county + state patterns. */
export function buildTaxCollectorCandidates(
  regionCode: string,
  county: string | null | undefined,
): string[] {
  const st = regionCode.toLowerCase();
  const raw = (county || "").trim();
  if (!raw) {
    // State-level hosts only
    return [
      `https://secure.taxcollector.com`,
      `https://www.${st}.gov`,
    ];
  }
  const compact = slugCounty(raw);
  const hyphen = slugCountyHyphen(raw);
  const out = new Set<string>();

  // Shared FL tax-collector SaaS host used by Manatee (and potentially peers).
  out.add("https://secure.taxcollector.com");

  // Common county tax collector hostname patterns
  const hosts = [
    `https://www.${compact}taxcollector.com`,
    `https://${compact}taxcollector.com`,
    `https://www.${hyphen}-taxcollector.com`,
    `https://www.${compact}countytaxcollector.com`,
    `https://taxcollector.${compact}.gov`,
    `https://taxcollector.${hyphen}.gov`,
    `https://www.${compact}county${st}.gov`,
    `https://www.${hyphen}county${st}.gov`,
    `https://${compact}.${st}.gov`,
    `https://www.${compact}.${st}.gov`,
    `https://${compact}.county-taxes.net`,
    `https://www.${compact}.county-taxes.net`,
    // Shorthand FL / coastal patterns
    `https://www.${compact}tax.com`,
    `https://${compact}tax.org`,
    `https://www.${compact}tax.org`,
    `https://${compact}taxcollector.${st}.gov`,
  ];
  for (const h of hosts) out.add(h);

  return [...out];
}

async function fetchText(
  url: string,
  init?: RequestInit,
): Promise<{ ok: boolean; status: number; text: string } | null> {
  try {
    const res = await fetch(url, {
      ...init,
      headers: {
        Accept: "text/html,application/xhtml+xml,application/json",
        "User-Agent": UA,
        ...(init?.headers || {}),
      },
      signal: AbortSignal.timeout(6_000),
      // Always refresh tax amounts on each report lookup (no long cache).
      cache: "no-store",
    });
    const text = await res.text();
    return { ok: res.ok, status: res.status, text };
  } catch {
    return null;
  }
}

/**
 * Manatee-template ptaxweb Struts search — POST accountNumber / parcel id.
 */
export async function tryPtaxwebBillSearch(
  originOrActionUrl: string,
  parcelId: string,
): Promise<{ bills: DiscoveredTaxBill[]; actionUrl: string } | null> {
  const id = parcelId.trim();
  if (!id || id.length < 4) return null;

  const actionUrl = originOrActionUrl.includes("/ptaxweb/")
    ? originOrActionUrl
    : `${originOrActionUrl.replace(/\/$/, "")}${PTAXWEB_PATH}`;

  const body = new URLSearchParams({
    action: "search",
    mode: "",
    caseNumber: "",
    disableGroupButton: "N",
    disablePaymentButton: "N",
    disableTaxBillButton: "N",
    searchField: "accountNumber",
    searchValue: id,
    taxYear: "",
    paidStatus: "",
  });

  const res = await fetchText(actionUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!res?.ok) return null;

  const table = res.text.match(/id="currentTableObject"[\s\S]*?<\/table>/i)?.[0];
  if (!table) return null;

  const tbody = table.match(/<tbody[\s\S]*?<\/tbody>/i)?.[0] ?? table;
  const rows = [...tbody.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((m) => m[0]);
  const idDigits = id.replace(/\D/g, "");

  const bills: DiscoveredTaxBill[] = [];
  for (const row of rows) {
    const cells = [...row.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((m) =>
      stripHtmlText(m[1]),
    );
    // Pay | Print | Year | Property Id | Name/Location | Status | Amount Paid | Date Paid | Due
    if (cells.length < 9) continue;
    const year = Number(cells[2]);
    const rowParcel = (cells[3] ?? "").replace(/\D/g, "");
    if (!Number.isFinite(year)) continue;
    if (idDigits && rowParcel && rowParcel !== idDigits) continue;
    const paid = parseMoney(cells[6] ?? "");
    const due = parseMoney(cells[8] ?? "");
    const amountUsd = Math.round(((paid ?? 0) + (due ?? 0)) * 100) / 100;
    const bill = { year, amountUsd, status: cells[5] || null };
    if (!validateBill(bill)) continue;
    bills.push(bill);
  }

  if (!bills.length) return null;
  bills.sort((a, b) => b.year - a.year);
  return { bills, actionUrl };
}

/**
 * Generic HTML scrape: find year + dollar amounts near the parcel id.
 * Conservative — requires parcel id digits nearby and a plausible annual total.
 */
export async function tryGenericHtmlTaxBill(
  pageUrl: string,
  parcelId: string,
): Promise<{ bills: DiscoveredTaxBill[]; sourceUrl: string } | null> {
  const id = parcelId.trim();
  const idDigits = id.replace(/\D/g, "");
  if (idDigits.length < 5) return null;

  const res = await fetchText(pageUrl);
  if (!res?.ok || res.text.length < 200) return null;
  const html = res.text;
  if (!html.includes(idDigits) && !html.toLowerCase().includes(id.toLowerCase())) {
    // Try search query variants
    const qUrls = [
      `${pageUrl.replace(/\/$/, "")}?account=${encodeURIComponent(id)}`,
      `${pageUrl.replace(/\/$/, "")}?parcel=${encodeURIComponent(id)}`,
      `${pageUrl.replace(/\/$/, "")}?parid=${encodeURIComponent(id)}`,
      `${pageUrl.replace(/\/$/, "")}?pin=${encodeURIComponent(id)}`,
      `${pageUrl.replace(/\/$/, "")}/search?q=${encodeURIComponent(id)}`,
    ];
    for (const q of qUrls) {
      const r = await fetchText(q);
      if (!r?.ok) continue;
      const parsed = parseGenericBillHtml(r.text, idDigits);
      if (parsed?.length) {
        return { bills: parsed, sourceUrl: q };
      }
    }
    return null;
  }

  const parsed = parseGenericBillHtml(html, idDigits);
  if (!parsed?.length) return null;
  return { bills: parsed, sourceUrl: pageUrl };
}

function parseGenericBillHtml(
  html: string,
  idDigits: string,
): DiscoveredTaxBill[] | null {
  const text = stripHtmlText(html);
  // Prefer a window around the parcel id
  const idx = text.indexOf(idDigits);
  const window =
    idx >= 0
      ? text.slice(Math.max(0, idx - 400), Math.min(text.length, idx + 1200))
      : text.slice(0, 4000);

  const yearAmount = [
    ...window.matchAll(
      /\b(19\d{2}|20[0-2]\d)\b[^$]{0,40}\$\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2})?)/g,
    ),
  ];
  const amountYear = [
    ...window.matchAll(
      /\$\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2})?)[^0-9]{0,40}\b(19\d{2}|20[0-2]\d)\b/g,
    ),
  ];

  const bills: DiscoveredTaxBill[] = [];
  for (const m of yearAmount) {
    const bill = {
      year: Number(m[1]),
      amountUsd: parseMoney(m[2]) ?? 0,
      status: null as string | null,
    };
    if (validateBill(bill)) bills.push(bill);
  }
  for (const m of amountYear) {
    const bill = {
      year: Number(m[2]),
      amountUsd: parseMoney(m[1]) ?? 0,
      status: null as string | null,
    };
    if (validateBill(bill)) bills.push(bill);
  }

  // Deduplicate by year (keep max amount for that year — usually the total bill)
  const byYear = new Map<number, DiscoveredTaxBill>();
  for (const b of bills) {
    const prev = byYear.get(b.year);
    if (!prev || b.amountUsd > prev.amountUsd) byYear.set(b.year, b);
  }
  const out = [...byYear.values()].sort((a, b) => b.year - a.year);
  return out.length ? out : null;
}

async function firstSuccessful<T>(
  tasks: Array<() => Promise<T | null>>,
  concurrency: number,
): Promise<T | null> {
  const queue = [...tasks];
  let hit: T | null = null;
  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    while (!hit && queue.length) {
      const task = queue.shift();
      if (!task) return;
      try {
        const v = await task();
        if (v != null && !hit) hit = v;
      } catch {
        // continue
      }
    }
  });
  await Promise.all(workers);
  return hit;
}

/**
 * Discover and fetch a published annual tax bill for a parcel.
 * Returns null when no validated source is found.
 * Bounded concurrency so non-publishing counties fail fast.
 */
export async function discoverTaxBill(input: {
  regionCode: string;
  county?: string | null;
  parcelId?: string | null;
}): Promise<TaxBillDiscoveryResult | null> {
  const parcelId = input.parcelId?.trim();
  if (!parcelId) return null;

  const origins = buildTaxCollectorCandidates(input.regionCode, input.county);

  // 1) ptaxweb family (Manatee template) — parallel, capped
  const ptaxOrigins = [
    "https://secure.taxcollector.com",
    ...origins.filter((o) => !o.includes("secure.taxcollector.com")),
  ].slice(0, 6);

  const ptaxHit = await firstSuccessful(
    ptaxOrigins.map((origin) => async () => {
      const hit = await tryPtaxwebBillSearch(origin, parcelId);
      if (!hit?.bills.length) return null;
      const latest = hit.bills[0]!;
      if (!validateBill(latest)) return null;
      return {
        bills: hit.bills,
        latest,
        sourceLabel: `${input.county || input.regionCode} Tax Collector (ptaxweb)`,
        sourceUrl: hit.actionUrl,
        method:
          "Auto-discovered ptaxweb property-id search; Amount Paid + Due for latest tax year (Manatee template).",
      } satisfies TaxBillDiscoveryResult;
    }),
    3,
  );
  if (ptaxHit) return ptaxHit;

  // 2) Lightweight HTML probes — only homepage + /taxes on top hostname patterns
  const htmlPages = origins.slice(0, 5).flatMap((origin) => [
    origin,
    `${origin.replace(/\/$/, "")}/taxes`,
  ]);

  const htmlHit = await firstSuccessful(
    htmlPages.map((page) => async () => {
      const hit = await tryGenericHtmlTaxBill(page, parcelId);
      if (!hit?.bills.length) return null;
      const latest = hit.bills[0]!;
      if (!validateBill(latest)) return null;
      return {
        bills: hit.bills,
        latest,
        sourceLabel: `${input.county || input.regionCode} tax collector (HTML)`,
        sourceUrl: hit.sourceUrl,
        method:
          "Auto-discovered county tax collector page; parsed year/$ amounts near parcel id.",
      } satisfies TaxBillDiscoveryResult;
    }),
    3,
  );
  if (htmlHit) return htmlHit;

  return null;
}

/**
 * Merge a discovered bill into an existing parcel-tax record payload.
 */
export function applyDiscoveredTaxBill<
  T extends {
    taxAmountUsd: number | null;
    taxAmountEstimated: boolean;
    valuationYear: number | null;
    history: Array<{
      year: number | null;
      assessedUsd: number | null;
      taxableUsd: number | null;
      marketOrJustUsd: number | null;
      taxAmountUsd: number | null;
      note?: string;
    }>;
    method: string;
    disclaimer: string;
    taxPaymentHistory?: Array<{
      id: string;
      year: number | null;
      amountUsd: number | null;
      status: string | null;
      paidDateLabel: string | null;
      source: string;
    }>;
  },
>(
  data: T,
  discovered: TaxBillDiscoveryResult,
): T {
  const latest = discovered.latest;
  const history = [...data.history];
  if (history[0]) {
    history[0] = {
      ...history[0],
      year: history[0].year ?? latest.year,
      taxAmountUsd: latest.amountUsd,
      note: [
        history[0].note,
        `${discovered.sourceLabel} ${latest.year} bill${
          latest.status ? ` (${latest.status})` : ""
        }.`,
      ]
        .filter(Boolean)
        .join(" "),
    };
  } else {
    history.push({
      year: latest.year,
      assessedUsd: null,
      taxableUsd: null,
      marketOrJustUsd: null,
      taxAmountUsd: latest.amountUsd,
      note: `${discovered.sourceLabel} ${latest.year} bill.`,
    });
  }
  for (const b of discovered.bills.slice(1, 5)) {
    if (history.some((h) => h.year === b.year && h.taxAmountUsd === b.amountUsd)) {
      continue;
    }
    history.push({
      year: b.year,
      assessedUsd: null,
      taxableUsd: null,
      marketOrJustUsd: null,
      taxAmountUsd: b.amountUsd,
      note: `${discovered.sourceLabel} ${b.year} bill${b.status ? ` (${b.status})` : ""}.`,
    });
  }

  const taxPaymentHistory = discovered.bills.map((b, i) => ({
    id: `discovered-bill-${b.year ?? i}`,
    year: b.year,
    amountUsd: b.amountUsd,
    status: b.status,
    paidDateLabel: null,
    source: discovered.sourceLabel,
  }));

  return {
    ...data,
    taxAmountUsd: latest.amountUsd,
    taxAmountEstimated: false,
    valuationYear: data.valuationYear ?? latest.year,
    history,
    taxPaymentHistory,
    method: `${data.method} ${discovered.method}`.trim(),
    disclaimer: `${data.disclaimer} Tax bill auto-discovered from ${discovered.sourceLabel} (${discovered.sourceUrl}) when published — educational, not a payoff quote.`,
  };
}
