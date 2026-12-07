import { queryArcGisPoint, readAttr } from "./arcgis";
import type { ParcelTaxRecord, ParcelTaxYear, SourceResult } from "../types";

/**
 * County assessor / parcel tax + iMap lookup.
 * Pilot: Sarasota County ParcelHosted. Expand via county adapters (see
 * docs/PARCEL-TAX-IMAP-RESEARCH.md). Part of the unified address lookup —
 * never a separate search UI.
 */

export type { ParcelTaxRecord };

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
    const saleDateRaw = readAttr(attrs, "SALE_DATE");
    const deedBook = readAttr(attrs, "OR_BOOK");
    const deedPage = readAttr(attrs, "OR_PAGE");
    const living = num(readAttr(attrs, "LIVING"));
    const yrbl = num(readAttr(attrs, "YRBL"));
    const acres = num(readAttr(attrs, "MeasuredAcreage"));
    const lastSaleDate =
      saleDateRaw == null
        ? null
        : typeof saleDateRaw === "number"
          ? new Date(saleDateRaw).toISOString().slice(0, 10)
          : String(saleDateRaw);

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
        lastSalePriceUsd: saleAmt && saleAmt > 0 ? saleAmt : null,
        lastSaleDate,
        deedBook: deedBook != null ? String(deedBook) : null,
        deedPage: deedPage != null ? String(deedPage) : null,
        imapUrl: hyperlink != null ? String(hyperlink) : null,
        imapLabel: "Sarasota County Property Appraiser parcel card",
        method:
          "Point/address query against Sarasota ParcelHosted FeatureServer (JUST/ASSD/TXBL + HYPERLINK).",
        disclaimer:
          "Public appraisal roll — not a tax bill. Annual tax due is set by the tax collector using millage and exemptions; amount not published on this GIS layer. Last sale belongs in Property history when present.",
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

async function queryMiamiDadeByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const street = address
    .split(",")[0]
    ?.trim()
    .toUpperCase()
    .replace(/\./g, "")
    .replace(/\s+/g, " ");
  if (!street || street.length < 5) return null;
  const safe = street.replace(/'/g, "''");
  const where = `UPPER(TRUE_SITE_ADDR) LIKE '${safe}%' OR UPPER(TRUE_SITE_ADDR_NO_UNIT) LIKE '${safe}%'`;
  const url = new URL(
    "https://gis.miamidade.gov/arcgis/rest/services/MD_Communications/MapServer/1/query",
  );
  url.searchParams.set("where", where);
  url.searchParams.set(
    "outFields",
    "FOLIO,TRUE_SITE_ADDR,TRUE_SITE_CITY,TRUE_SITE_ZIP_CODE,ASSESSED_VAL_CUR,ASSESSED_VAL_PRI,ASSESSED_VAL_2_PRI,CNTY_TAXABLE_VAL_CUR,TOTAL_VAL_CUR,ASSESSMENT_YEAR_CUR,ASSESSMENT_YEAR_PRI,ASSESSMENT_YEAR_2_PRI,YEAR_BUILT",
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "5");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = json.features ?? [];
  if (feats.length === 0) return null;
  // Prefer a taxable residential-scale folio when multi-hit (avoid huge public tracts)
  const ranked = [...feats].sort((a, b) => {
    const ta = num(a.attributes.CNTY_TAXABLE_VAL_CUR) ?? 0;
    const tb = num(b.attributes.CNTY_TAXABLE_VAL_CUR) ?? 0;
    if (ta !== tb) return tb - ta;
    const aa = num(a.attributes.ASSESSED_VAL_CUR) ?? Number.MAX_SAFE_INTEGER;
    const ab = num(b.attributes.ASSESSED_VAL_CUR) ?? Number.MAX_SAFE_INTEGER;
    return aa - ab;
  });
  return ranked[0]?.attributes ?? null;
}

async function lookupMiamiDade(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Miami-Dade County PaParcel (Property Appraiser GIS)";
  try {
    const attrs =
      (await queryMiamiDadeByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        "https://gis.miamidade.gov/arcgis/rest/services/MD_Communications/MapServer/1/query",
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Miami-Dade parcel matched this address/point.",
      };
    }
    const assessed = num(readAttr(attrs, "ASSESSED_VAL_CUR"));
    const taxable = num(readAttr(attrs, "CNTY_TAXABLE_VAL_CUR"));
    const market = num(readAttr(attrs, "TOTAL_VAL_CUR"));
    const year = num(readAttr(attrs, "ASSESSMENT_YEAR_CUR"));
    const folio = readAttr(attrs, "FOLIO");
    const site = readAttr(attrs, "TRUE_SITE_ADDR");
    const city = readAttr(attrs, "TRUE_SITE_CITY");
    const zip = readAttr(attrs, "TRUE_SITE_ZIP_CODE");
    const yearBuilt = num(readAttr(attrs, "YEAR_BUILT"));
    const history = [
      {
        year: num(readAttr(attrs, "ASSESSMENT_YEAR_CUR")),
        assessedUsd: assessed,
        taxableUsd: taxable,
        marketOrJustUsd: market,
        taxAmountUsd: null,
      },
      {
        year: num(readAttr(attrs, "ASSESSMENT_YEAR_PRI")),
        assessedUsd: num(readAttr(attrs, "ASSESSED_VAL_PRI")),
        taxableUsd: null,
        marketOrJustUsd: null,
        taxAmountUsd: null,
      },
      {
        year: num(readAttr(attrs, "ASSESSMENT_YEAR_2_PRI")),
        assessedUsd: num(readAttr(attrs, "ASSESSED_VAL_2_PRI")),
        taxableUsd: null,
        marketOrJustUsd: null,
        taxAmountUsd: null,
      },
    ].filter((h) => h.year != null || h.assessedUsd != null);

    const folioStr = folio != null ? String(folio) : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Miami-Dade",
        regionCode: "FL",
        parcelId: folioStr,
        situsAddress: [site, city, zip]
          .filter((x) => x != null && String(x).trim())
          .map((x) => String(x).replace(/-0000$/, ""))
          .join(", "),
        assessedUsd: assessed,
        taxableUsd: taxable,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: year,
        history,
        acres: null,
        landUse: null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: folioStr
          ? `https://www.miamidade.gov/Apps/PA/propertysearch/#/?folio=${encodeURIComponent(folioStr)}`
          : "https://www.miamidade.gov/propertysearch/",
        imapLabel: "Miami-Dade Property Appraiser search",
        method:
          "Address/point query on Miami-Dade MD_Communications PaParcel (multi-year ASSESSED_VAL_* + CNTY_TAXABLE_VAL_CUR).",
        disclaimer:
          "Public appraisal roll with multi-year assessed values — not a tax bill. Confirm millage and amounts with the tax collector.",
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Miami-Dade parcel request failed",
    };
  }
}

async function lookupMarylandImap(
  lat: number,
  lng: number,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "MD iMAP Property Data (SDAT-linked parcel points)";
  try {
    const attrs = await queryArcGisPoint<Record<string, unknown>>(
      "https://mdgeodata.md.gov/imap/rest/services/PlanningCadastre/MD_PropertyData/MapServer/0/query",
      lat,
      lng,
    );
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No MD iMAP parcel point near this address.",
      };
    }
    const assessed = num(readAttr(attrs, "NFMTTLVL"));
    const land = num(readAttr(attrs, "NFMLNDVL"));
    const impr = num(readAttr(attrs, "NFMIMPVL"));
    const acct = readAttr(attrs, "ACCTID");
    const sdat = readAttr(attrs, "SDATWEBADR");
    const addressLine = [readAttr(attrs, "ADDRESS"), readAttr(attrs, "CITY"), readAttr(attrs, "ZIPCODE")]
      .filter((x) => x != null && String(x).trim())
      .join(", ");
    const yearBuilt = num(readAttr(attrs, "YEARBLT"));
    const sqft = num(readAttr(attrs, "SQFTSTRC"));
    const landUse = readAttr(attrs, "DESCLU");
    const lastAssd = readAttr(attrs, "LASTASSD");

    return {
      status: "ok",
      source,
      data: {
        county: String(readAttr(attrs, "JURSCODE") ?? "Maryland"),
        regionCode: "MD",
        parcelId: acct != null ? String(acct) : null,
        situsAddress: addressLine || null,
        assessedUsd: assessed,
        taxableUsd: null,
        marketOrJustUsd: assessed,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear:
          lastAssd != null && String(lastAssd).length >= 4
            ? Number(String(lastAssd).slice(0, 4))
            : null,
        history: [
          {
            year:
              lastAssd != null && String(lastAssd).length >= 4
                ? Number(String(lastAssd).slice(0, 4))
                : null,
            assessedUsd: assessed,
            taxableUsd: null,
            marketOrJustUsd: assessed,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${impr?.toLocaleString() ?? "—"} (NFM* fields).`
                : "MD iMAP total value (NFMTTLVL).",
          },
        ],
        acres: null,
        landUse: landUse != null ? String(landUse) : null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: sqft && sqft > 0 ? sqft : null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: readAttr(attrs, "DR1LIBER") != null ? String(readAttr(attrs, "DR1LIBER")) : null,
        deedPage: readAttr(attrs, "DR1FOLIO") != null ? String(readAttr(attrs, "DR1FOLIO")) : null,
        imapUrl: sdat != null ? String(sdat) : null,
        imapLabel: "Maryland SDAT real property view",
        method:
          "Point query against MD iMAP MD_PropertyData parcel points (SDAT valuation fields NFMTTLVL / NFMLNDVL / NFMIMPVL).",
        disclaimer:
          "Public SDAT-linked assessment sketch — not a tax bill. Maryland transfer/recordation taxes are separate. Confirm on SDAT for billing.",
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "MD iMAP request failed",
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

  if (input.regionCode === "MD") {
    return lookupMarylandImap(input.lat, input.lng);
  }

  const miamiDadeHint =
    input.regionCode === "FL" &&
    (county.includes("MIAMI") ||
      county.includes("DADE") ||
      addr.includes("MIAMI") ||
      addr.includes("CORAL GABLES") ||
      addr.includes("MIAMI BEACH") ||
      // Miami-Dade approx bbox
      (input.lng >= -80.9 &&
        input.lng <= -80.05 &&
        input.lat >= 25.3 &&
        input.lat <= 25.98));

  if (miamiDadeHint) {
    return lookupMiamiDade(input.lat, input.lng, input.address);
  }

  return {
    status: "skipped",
    source: "Parcel tax / iMap",
    note:
      "County assessor adapter not enabled for this market yet. See docs/PARCEL-TAX-IMAP-RESEARCH.md (Sarasota + MD iMAP + Miami-Dade live; HCAD next).",
  };
}
