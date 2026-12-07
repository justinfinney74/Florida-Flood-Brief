import { queryArcGisPoint, readAttr } from "./arcgis";
import type { SourceResult } from "../types";

/**
 * County assessor / parcel tax + iMap lookup.
 * Pilot: Sarasota County ParcelHosted. Expand via county adapters (see
 * docs/PARCEL-TAX-IMAP-RESEARCH.md). Part of the unified address lookup —
 * never a separate search UI.
 */

export type ParcelTaxYear = {
  year: number | null;
  assessedUsd: number | null;
  taxableUsd: number | null;
  marketOrJustUsd: number | null;
  taxAmountUsd: number | null;
  note?: string;
};

export type ParcelTaxRecord = {
  county: string;
  regionCode: string;
  parcelId: string | null;
  situsAddress: string | null;
  assessedUsd: number | null;
  taxableUsd: number | null;
  marketOrJustUsd: number | null;
  taxAmountUsd: number | null;
  taxAmountEstimated: boolean;
  valuationYear: number | null;
  history: ParcelTaxYear[];
  acres: number | null;
  landUse: string | null;
  yearBuilt: number | null;
  livingAreaSqft: number | null;
  imapUrl: string | null;
  imapLabel: string;
  method: string;
  disclaimer: string;
};

function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim()) {
    const n = Number(v.replace(/[$,]/g, ""));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

async function querySarasotaByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const street = address
    .split(",")[0]
    ?.trim()
    .toUpperCase()
    .replace(/\./g, "")
    .replace(/\s+/g, " ");
  if (!street || street.length < 5) return null;

  // Escape single quotes for ArcGIS SQL
  const safe = street.replace(/'/g, "''");
  const where = `UPPER(FullAddress) LIKE '${safe}%' OR UPPER(FullAddress) LIKE '%${safe}%'`;
  const url = new URL(
    "https://services3.arcgis.com/icrWMv7eBkctFu1f/arcgis/rest/services/ParcelHosted/FeatureServer/0/query",
  );
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", "*");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "1");
  url.searchParams.set("f", "json");

  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupSarasota(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Sarasota County ParcelHosted (Property Appraiser GIS)";
  try {
    const attrs =
      (await querySarasotaByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        "https://services3.arcgis.com/icrWMv7eBkctFu1f/arcgis/rest/services/ParcelHosted/FeatureServer/0/query",
        lat,
        lng,
      ));

    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Sarasota parcel polygon matched this point/address.",
      };
    }

    const assessed = num(readAttr(attrs, "ASSD"));
    const taxable = num(readAttr(attrs, "TXBL"));
    const just = num(readAttr(attrs, "JUST"));
    const account = readAttr(attrs, "ACCOUNT");
    const hyperlink = readAttr(attrs, "HYPERLINK");
    const fullAddress = readAttr(attrs, "FullAddress") ?? readAttr(attrs, "FULLADDRESS");
    const saleAmt = num(readAttr(attrs, "SALE_AMT"));
    const living = num(readAttr(attrs, "LIVING"));
    const yrbl = num(readAttr(attrs, "YRBL"));
    const acres = num(readAttr(attrs, "MeasuredAcreage"));

    // Tax amount is not on ParcelHosted — disclose estimate gap (collector millage).
    const history: ParcelTaxYear[] = [
      {
        year: null,
        assessedUsd: assessed,
        taxableUsd: taxable,
        marketOrJustUsd: just,
        taxAmountUsd: null,
        note: "Current roll fields from ParcelHosted (multi-year history not on this layer).",
      },
    ];

    return {
      status: "ok",
      source,
      data: {
        county: "Sarasota",
        regionCode: "FL",
        parcelId: account != null ? String(account) : null,
        situsAddress: fullAddress != null ? String(fullAddress) : null,
        assessedUsd: assessed,
        taxableUsd: taxable,
        marketOrJustUsd: just,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history,
        acres,
        landUse: null,
        yearBuilt: yrbl && yrbl > 1800 ? yrbl : null,
        livingAreaSqft: living && living > 0 ? living : null,
        imapUrl: hyperlink != null ? String(hyperlink) : null,
        imapLabel: "Sarasota County Property Appraiser parcel card",
        method:
          "Point/address query against Sarasota ParcelHosted FeatureServer (JUST/ASSD/TXBL + HYPERLINK).",
        disclaimer:
          "Public appraisal roll — not a tax bill. Annual tax due is set by the tax collector using millage and exemptions; amount not published on this GIS layer. Last sale field is informational only" +
          (saleAmt && saleAmt > 0 ? ` (recorded sale $${saleAmt.toLocaleString()}).` : "."),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Parcel tax request failed",
    };
  }
}

/**
 * Resolve parcel tax / iMap for an address. County adapters expand over time;
 * outside known pilots → skipped with disclosure.
 */
export async function lookupParcelTax(input: {
  lat: number;
  lng: number;
  address: string;
  regionCode: string;
  countyHint?: string | null;
}): Promise<SourceResult<ParcelTaxRecord>> {
  const county = (input.countyHint || "").toUpperCase();
  const addr = input.address.toUpperCase();
  const sarasotaHint =
    input.regionCode === "FL" &&
    (county.includes("SARASOTA") ||
      addr.includes("SARASOTA") ||
      // Downtown Ringling / coastal Sarasota ZIP band often in Justin samples
      /\b3423[0-9]\b/.test(addr));

  if (sarasotaHint) {
    return lookupSarasota(input.lat, input.lng, input.address);
  }

  // Spatial fallback for FL points inside Sarasota bbox (approx)
  if (
    input.regionCode === "FL" &&
    input.lng >= -82.7 &&
    input.lng <= -82.25 &&
    input.lat >= 27.0 &&
    input.lat <= 27.5
  ) {
    return lookupSarasota(input.lat, input.lng, input.address);
  }

  return {
    status: "skipped",
    source: "Parcel tax / iMap",
    note:
      "County assessor adapter not enabled for this market yet. See docs/PARCEL-TAX-IMAP-RESEARCH.md (Sarasota pilot live; MD iMAP, Miami-Dade, HCAD next).",
  };
}
