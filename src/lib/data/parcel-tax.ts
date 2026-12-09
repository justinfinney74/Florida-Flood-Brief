import { fetchArcGisJson, queryArcGisPoint, readAttr } from "./arcgis";
import type { ParcelTaxRecord, ParcelTaxYear, SourceResult } from "../types";
import {
  getCachedParcelTax,
  parcelTaxCacheKey,
  setCachedParcelTax,
} from "./parcel-lookup-cache";
import { pickLegalDescription, pickOwnerName } from "./parcel-public-fields";
import {
  applyDiscoveredTaxBill,
  discoverTaxBill,
  tryPtaxwebBillSearch,
} from "./tax-bill-discovery";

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
    const owner = pickOwnerName(attrs);
    const localDeedRef =
      deedBook || deedPage
        ? `OR ${deedBook != null ? String(deedBook) : "—"}/${deedPage != null ? String(deedPage) : "—"}`
        : null;
    const localTransfer =
      saleAmt || lastSaleDate
        ? [
            {
              id: "sarasota-last-sale",
              dateLabel: lastSaleDate,
              amountUsd: saleAmt && saleAmt > 0 ? saleAmt : null,
              grantor: null as null,
              grantee: owner,
              deedRef: localDeedRef,
              source: "Sarasota ParcelHosted SALE_AMT/SALE_DATE/OR_BOOK/OR_PAGE",
            },
          ]
        : [];
    const flSalesAttrs = await queryFlParcelsSalesByCounty(
      "Sarasota",
      address,
      lat,
      lng,
    );
    const flSales = flSalesAttrs
      ? fdorSaleSlots(flSalesAttrs, "Sarasota FL_Parcels SALE_PRC1/2 / OR_BOOK")
      : [];
    const sales = flSales.length ? flSales : localTransfer;
    const latest = sales[0] ?? null;

    return {
      status: "ok",
      source: flSales.length
        ? "Sarasota ParcelHosted + FL_Parcels sale slots (public)"
        : source,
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
        landUse: (() => {
          const zoning = readAttr(attrs, "ZONING");
          return zoning != null && String(zoning).trim()
            ? String(zoning).trim()
            : null;
        })(),
        yearBuilt: yrbl && yrbl > 1800 ? yrbl : null,
        livingAreaSqft: living && living > 0 ? living : null,
        lastSalePriceUsd:
          latest?.amountUsd ?? (saleAmt && saleAmt > 0 ? saleAmt : null),
        lastSaleDate: latest?.dateLabel ?? lastSaleDate,
        deedBook: deedBook != null ? String(deedBook) : null,
        deedPage: deedPage != null ? String(deedPage) : null,
        imapUrl: hyperlink != null ? String(hyperlink) : null,
        imapLabel: "Sarasota County Property Appraiser parcel card",
        method:
          "Sarasota ParcelHosted for JUST/ASSD/TXBL; FL_Parcels SALE_PRC1/2 multi-sale deepen by CountyName=Sarasota.",
        disclaimer:
          "Public appraisal roll — not a tax bill. Annual tax due is set by the tax collector using millage and exemptions; amount not published on this GIS layer. Sale slots from FL_Parcels when available.",
        ownerName: owner,
        legalDescription:
          pickLegalDescription(attrs) ||
          (flSalesAttrs ? pickLegalDescription(flSalesAttrs) : null),
        ownershipHistory: sales,
        priorSaleHistory: sales,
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
  url.searchParams.set("outFields", "*");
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
        landUse: (() => {
          const dor = readAttr(attrs, "DOR_DESC");
          if (dor != null && String(dor).trim()) return String(dor).trim();
          const zone = readAttr(attrs, "PRIMARY_ZONE");
          if (zone != null && String(zone).trim()) return `Zone ${String(zone).trim()}`;
          const cluc = readAttr(attrs, "CLUC_CODE_CUR");
          return cluc != null && String(cluc).trim()
            ? `CLUC ${String(cluc).trim()}`
            : null;
        })(),
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: null,
        lastSalePriceUsd: (() => {
          const p = num(readAttr(attrs, "PRICE_1"));
          return p != null && p > 0 ? p : null;
        })(),
        lastSaleDate: null,
        deedBook:
          readAttr(attrs, "OR_BK_1") != null
            ? String(readAttr(attrs, "OR_BK_1"))
            : null,
        deedPage:
          readAttr(attrs, "OR_PG_1") != null
            ? String(readAttr(attrs, "OR_PG_1"))
            : null,
        imapUrl: folioStr
          ? `https://www.miamidade.gov/Apps/PA/propertysearch/#/?folio=${encodeURIComponent(folioStr)}`
          : "https://www.miamidade.gov/propertysearch/",
        imapLabel: "Miami-Dade Property Appraiser search",
        method:
          "Address/point query on Miami-Dade MD_Communications PaParcel (multi-year values + GRANTOR/GRANTEE/PRICE/OR book-page transfer slots).",
        disclaimer:
          "Public appraisal roll with multi-year assessed values and recorded transfer slots — not a tax bill. Confirm millage and amounts with the tax collector.",
        ownerName: pickOwnerName(attrs),
        legalDescription: pickLegalDescription(attrs),
        ownershipHistory: (() => {
          const rows: Array<{
            id: string;
            dateLabel: string | null;
            amountUsd: number | null;
            grantor: string | null;
            grantee: string | null;
            deedRef: string | null;
            source: string;
          }> = [];
          for (const i of [1, 2, 3] as const) {
            const grantor = readAttr(attrs, `GRANTOR_${i}`);
            const grantee = readAttr(attrs, `GRANTEE_${i}`);
            const price = num(readAttr(attrs, `PRICE_${i}`));
            const book = readAttr(attrs, `OR_BK_${i}`);
            const page = readAttr(attrs, `OR_PG_${i}`);
            if (
              grantor == null &&
              grantee == null &&
              (price == null || price <= 0) &&
              book == null
            ) {
              continue;
            }
            rows.push({
              id: `miami-dade-transfer-${i}`,
              dateLabel: null,
              amountUsd: price != null && price > 0 ? price : null,
              grantor: grantor != null ? String(grantor) : null,
              grantee: grantee != null ? String(grantee) : null,
              deedRef:
                book || page
                  ? `OR ${book != null ? String(book) : "—"}/${page != null ? String(page) : "—"}`
                  : null,
              source:
                "Miami-Dade PaParcel GRANTOR_/GRANTEE_/PRICE_/OR_BK_/OR_PG_ public fields",
            });
          }
          if (!rows.length && pickOwnerName(attrs)) {
            rows.push({
              id: "miami-dade-owner",
              dateLabel: null,
              amountUsd: null,
              grantor: null,
              grantee: pickOwnerName(attrs),
              deedRef: null,
              source: "Miami-Dade TRUE_OWNER* public fields",
            });
          }
          return rows;
        })(),
        priorSaleHistory: (() => {
          const rows: Array<{
            id: string;
            dateLabel: string | null;
            amountUsd: number | null;
            grantor: string | null;
            grantee: string | null;
            deedRef: string | null;
            source: string;
          }> = [];
          for (const i of [1, 2, 3] as const) {
            const price = num(readAttr(attrs, `PRICE_${i}`));
            if (price == null || price <= 0) continue;
            const grantor = readAttr(attrs, `GRANTOR_${i}`);
            const grantee = readAttr(attrs, `GRANTEE_${i}`);
            const book = readAttr(attrs, `OR_BK_${i}`);
            const page = readAttr(attrs, `OR_PG_${i}`);
            rows.push({
              id: `miami-dade-sale-${i}`,
              dateLabel: null,
              amountUsd: price,
              grantor: grantor != null ? String(grantor) : null,
              grantee: grantee != null ? String(grantee) : null,
              deedRef:
                book || page
                  ? `OR ${book != null ? String(book) : "—"}/${page != null ? String(page) : "—"}`
                  : null,
              source: "Miami-Dade PaParcel PRICE_/OR book-page public fields",
            });
          }
          return rows;
        })(),
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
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

function parseStreetParts(address: string): { num: string; name: string } | null {
  const street = address
    .split(",")[0]
    ?.trim()
    .toUpperCase()
    .replace(/\./g, "")
    .replace(/\s+/g, " ");
  if (!street) return null;
  const m = street.match(/^(\d+)\s+(.+)$/);
  if (!m) return null;
  // Drop trailing suffix token for LIKE stem (HCAD stores suffix separately)
  const name = m[2]
    .replace(/\bSTREET\b/g, "ST")
    .replace(/\bAVENUE\b/g, "AVE")
    .replace(/\bBOULEVARD\b/g, "BLVD")
    .replace(/\bDRIVE\b/g, "DR")
    .replace(/\bLANE\b/g, "LN")
    .replace(/\bROAD\b/g, "RD")
    .replace(/\bCOURT\b/g, "CT")
    .replace(/\bPLACE\b/g, "PL")
    .replace(/\bNORTH\b/g, "N")
    .replace(/\bSOUTH\b/g, "S")
    .replace(/\bEAST\b/g, "E")
    .replace(/\bWEST\b/g, "W")
    .replace(/\b(ST|AVE|BLVD|DR|LN|RD|CT|PL|HWY|PKWY|CIR)\b$/g, "")
    .trim();
  if (!name) return null;
  return { num: m[1], name };
}

async function queryHcadByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const safeName = parts.name.replace(/'/g, "''");
  const where = `site_str_num=${parts.num} AND UPPER(site_str_name) LIKE '${safeName.split(" ")[0]}%'`;
  const url = new URL(
    "https://www.gis.hctx.net/arcgishcpid/rest/services/HCAD/Parcels/FeatureServer/0/query",
  );
  url.searchParams.set("where", where);
  url.searchParams.set(
    "outFields",
    "HCAD_NUM,acct_num,owner_name_1,owner_name_2,owner_name_3,total_appraised_val,total_market_val,tax_value,tax_year,site_str_num,site_str_name,site_str_sfx,site_city,site_zip,Situs_Address,Acreage,land_use,new_owner_date,land_value,bld_value,impr_value,legal_dscr_1,legal_dscr_2,legal_dscr_3,legal_dscr_4,clerk_id",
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
  // Prefer exact street name stem match
  const stem = parts.name.split(" ")[0];
  const exact = feats.find((f) => {
    const n = String(f.attributes.site_str_name ?? "").toUpperCase();
    return n === stem || n.startsWith(stem);
  });
  return (exact ?? feats[0]).attributes;
}

async function lookupHcad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Harris County Appraisal District (HCAD) Parcels";
  try {
    const attrs =
      (await queryHcadByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        "https://www.gis.hctx.net/arcgishcpid/rest/services/HCAD/Parcels/FeatureServer/0/query",
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No HCAD parcel matched this address/point.",
      };
    }
    const assessed = num(readAttr(attrs, "total_appraised_val"));
    const market = num(readAttr(attrs, "total_market_val"));
    const taxable = num(readAttr(attrs, "tax_value"));
    const year = num(readAttr(attrs, "tax_year"));
    const acct = readAttr(attrs, "HCAD_NUM") ?? readAttr(attrs, "acct_num");
    const site =
      (readAttr(attrs, "Situs_Address") != null
        ? String(readAttr(attrs, "Situs_Address")).replace(/\s+/g, " ").trim()
        : null) ||
      [
        readAttr(attrs, "site_str_num"),
        readAttr(attrs, "site_str_name"),
        readAttr(attrs, "site_str_sfx"),
        readAttr(attrs, "site_city"),
        readAttr(attrs, "site_zip"),
      ]
        .filter((x) => x != null && String(x).trim())
        .join(" ");
    const acresRaw = readAttr(attrs, "Acreage");
    const acres =
      typeof acresRaw === "number"
        ? acresRaw
        : typeof acresRaw === "string"
          ? num(acresRaw.replace(/[^0-9.]/g, ""))
          : null;
    const acctStr = acct != null ? String(acct) : null;
    const saleMs = num(readAttr(attrs, "new_owner_date"));
    const saleDate =
      saleMs != null && saleMs > Date.UTC(1950, 0, 1)
        ? new Date(saleMs).toISOString().slice(0, 10)
        : null;
    const owner =
      pickOwnerName(attrs) ||
      [1, 2, 3]
        .map((i) => readAttr(attrs, `owner_name_${i}`))
        .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
        .filter(Boolean)
        .join("; ") ||
      null;
    const legal =
      pickLegalDescription(attrs) ||
      [1, 2, 3, 4]
        .map((i) => readAttr(attrs, `legal_dscr_${i}`))
        .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
        .filter(Boolean)
        .join(" ") ||
      null;
    const clerk =
      readAttr(attrs, "clerk_id") != null
        ? String(readAttr(attrs, "clerk_id")).trim()
        : null;
    const transfer =
      saleDate || clerk || owner
        ? [
            {
              id: "hcad-owner-transfer",
              dateLabel: saleDate,
              amountUsd: null as null,
              grantor: null as null,
              grantee: owner,
              deedRef: clerk || null,
              source: "HCAD new_owner_date / clerk_id / owner_name_*",
            },
          ]
        : [];
    return {
      status: "ok",
      data: {
        county: "Harris",
        regionCode: "TX",
        parcelId: acctStr,
        situsAddress: site || null,
        assessedUsd: assessed,
        taxableUsd: taxable,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: year,
        history: [
          {
            year,
            assessedUsd: assessed,
            taxableUsd: taxable,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note: "HCAD total_appraised_val / tax_value for current tax_year.",
          },
        ],
        acres,
        landUse: readAttr(attrs, "land_use") != null ? String(readAttr(attrs, "land_use")) : null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: saleDate,
        deedBook: null,
        deedPage: null,
        imapUrl: acctStr
          ? `https://public.hcad.org/records/details.asp?acct=${encodeURIComponent(acctStr)}`
          : "https://hcad.org/property-search/",
        imapLabel: "HCAD public property record",
        method:
          "Address (site_str_num/name) then point query on HCAD Parcels FeatureServer — owner, legal, appraised/market/taxable, new_owner_date.",
        disclaimer:
          "HCAD appraisal roll values — not a tax bill. Sale amount is not published on this layer (transfer date/clerk id when present). Confirm with the tax office.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: transfer,
        priorSaleHistory: saleDate || clerk ? transfer : [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
      source,
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "HCAD parcel request failed",
    };
  }
}

async function queryGalvestonByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `UPPER(SITUS) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(
    "https://services2.arcgis.com/uGo7PKALPg93ZiO2/arcgis/rest/services/Parcel/FeatureServer/2/query",
  );
  url.searchParams.set("where", where);
  url.searchParams.set(
    "outFields",
    "XREF,ID,PARID,SITUS,VAL_TOT,VAL_LAND,VAL_IMP,YearBuilt,ACRES,LANDUSE",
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
  // Prefer situs that starts with the house number + stem
  const want = `${parts.num} ${stem}`;
  const ranked = [...feats].sort((a, b) => {
    const sa = String(a.attributes.SITUS ?? "").toUpperCase();
    const sb = String(b.attributes.SITUS ?? "").toUpperCase();
    const saHit = sa.startsWith(want) ? 0 : 1;
    const sbHit = sb.startsWith(want) ? 0 : 1;
    return saHit - sbHit;
  });
  return ranked[0]?.attributes ?? null;
}

async function lookupGalvestonCity(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "City of Galveston Parcel GIS (CAD-linked values)";
  try {
    const attrs =
      (await queryGalvestonByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        "https://services2.arcgis.com/uGo7PKALPg93ZiO2/arcgis/rest/services/Parcel/FeatureServer/2/query",
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Galveston city parcel matched this address/point.",
      };
    }
    const assessed = num(readAttr(attrs, "VAL_TOT"));
    const land = num(readAttr(attrs, "VAL_LAND"));
    const impr = num(readAttr(attrs, "VAL_IMP"));
    const xref = readAttr(attrs, "XREF");
    const situs = readAttr(attrs, "SITUS");
    const yearBuilt = num(readAttr(attrs, "YearBuilt"));
    const acres = num(readAttr(attrs, "ACRES"));
    const xrefStr = xref != null ? String(xref) : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Galveston",
        regionCode: "TX",
        parcelId: xrefStr ?? (readAttr(attrs, "PARID") != null ? String(readAttr(attrs, "PARID")) : null),
        situsAddress: situs != null ? String(situs).trim() || null : null,
        assessedUsd: assessed,
        taxableUsd: null,
        marketOrJustUsd: assessed,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed,
            taxableUsd: null,
            marketOrJustUsd: assessed,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${impr?.toLocaleString() ?? "—"} (city GIS VAL_*).`
                : "City of Galveston parcel VAL_TOT.",
          },
        ],
        acres,
        landUse: readAttr(attrs, "LANDUSE") != null ? String(readAttr(attrs, "LANDUSE")) : null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.galvestoncad.org/",
        imapLabel: "Galveston CAD property search",
        method:
          "Address/point query on City of Galveston Parcel FeatureServer (VAL_TOT/LAND/IMP CAD-linked attributes).",
        disclaimer:
          "City GIS valuation sketch linked to CAD attributes — not a tax bill. Confirm on Galveston CAD for certified values and taxes.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Galveston parcel request failed",
    };
  }
}

const BEXAR_PARCELS_URL =
  "https://maps.bexar.org/arcgis/rest/services/Parcels/MapServer/0/query";
/** Include Owner for taxes-tab current-owner / ownership history. */
const BEXAR_OUT_FIELDS =
  "PropID,Situs,AcctNumb,TotVal,LandVal,ImprVal,YrBlt,Acres,PropUse,Owner";

async function queryBexarByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `UPPER(Situs) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(BEXAR_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", BEXAR_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "5");
  url.searchParams.set("orderByFields", "TotVal DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = (json.features ?? []).filter((f) => {
    const v = num(readAttr(f.attributes, "TotVal"));
    return v != null && v > 0;
  });
  if (feats.length === 0) return null;
  const want = `${parts.num} ${stem}`;
  const ranked = [...feats].sort((a, b) => {
    const sa = String(a.attributes.Situs ?? "")
      .toUpperCase()
      .replace(/\s+/g, " ");
    const sb = String(b.attributes.Situs ?? "")
      .toUpperCase()
      .replace(/\s+/g, " ");
    return (sa.startsWith(want) ? 0 : 1) - (sb.startsWith(want) ? 0 : 1);
  });
  return ranked[0]?.attributes ?? null;
}

async function lookupBexar(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Bexar County Parcels (BCAD TotVal via maps.bexar.org)";
  try {
    const attrs =
      (await queryBexarByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(BEXAR_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Bexar County / BCAD parcel matched this address/point.",
      };
    }
    const tot = num(readAttr(attrs, "TotVal"));
    const land = num(readAttr(attrs, "LandVal"));
    const impr = num(readAttr(attrs, "ImprVal"));
    const market = tot != null && tot > 0 ? tot : null;
    const acct = readAttr(attrs, "AcctNumb") ?? readAttr(attrs, "PropID");
    const situs = readAttr(attrs, "Situs");
    const yearBuilt = num(readAttr(attrs, "YrBlt"));
    const acres = num(readAttr(attrs, "Acres"));
    const parcelId = acct != null ? String(acct).trim() : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Bexar",
        regionCode: "TX",
        parcelId,
        situsAddress: situs != null ? String(situs).replace(/\s+/g, " ").trim() : null,
        assessedUsd: market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${impr?.toLocaleString() ?? "—"} (BCAD TotVal).`
                : "Bexar BCAD TotVal (appraised total) — educational, not a listing price.",
          },
        ],
        acres,
        landUse: readAttr(attrs, "PropUse") != null ? String(readAttr(attrs, "PropUse")) : null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.bcad.org/",
        imapLabel: "Bexar CAD property search",
        method:
          "Address then point query on maps.bexar.org Parcels MapServer (BCAD TotVal / LandVal / ImprVal).",
        disclaimer:
          "Bexar CAD appraisal sketch from county GIS export — not a tax bill. Confirm on BCAD for certified values.",
        ownerName: pickOwnerName(attrs),
        legalDescription: pickLegalDescription(attrs),
        ownershipHistory: pickOwnerName(attrs)
          ? [
              {
                id: "bexar-owner",
                dateLabel: null,
                amountUsd: null,
                grantor: null,
                grantee: pickOwnerName(attrs),
                deedRef: null,
                source: "Bexar CAD Parcels Owner field (maps.bexar.org)",
              },
            ]
          : [],
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Bexar parcel request failed",
    };
  }
}

async function queryDetroitByAddress(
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
  // Detroit layer often drops street suffix (AVE/ST)
  const stem = safe.replace(/\b(ST|AVE|BLVD|DR|RD|LN|CT|PL)\b$/g, "").trim();
  const where = `UPPER(address) = '${safe}' OR UPPER(address) LIKE '${safe}%' OR UPPER(address) = '${stem}' OR UPPER(address) LIKE '${stem}%'`;
  const url = new URL(
    "https://services2.arcgis.com/PpbvckyUgaYqseNQ/arcgis/rest/services/Detroit_MP_Parcel_Authoritative/FeatureServer/0/query",
  );
  url.searchParams.set("where", where);
  url.searchParams.set(
    "outFields",
    "parcel_id,address,amt_assessed_value,amt_taxable_value,year_built,sale_date,sale_price,zoning_district,total_floor_area,total_acreage,zip_code",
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
  const ranked = [...feats].sort((a, b) => {
    const aa = num(a.attributes.amt_assessed_value) ?? 0;
    const ab = num(b.attributes.amt_assessed_value) ?? 0;
    return ab - aa;
  });
  return ranked[0]?.attributes ?? null;
}

async function lookupDetroit(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Detroit Master Plan parcels (Wayne County / City of Detroit GIS)";
  try {
    const attrs =
      (await queryDetroitByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        "https://services2.arcgis.com/PpbvckyUgaYqseNQ/arcgis/rest/services/Detroit_MP_Parcel_Authoritative/FeatureServer/0/query",
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Detroit/Wayne parcel matched this address/point.",
      };
    }
    const assessed = num(readAttr(attrs, "amt_assessed_value"));
    const taxable = num(readAttr(attrs, "amt_taxable_value"));
    const parcelId = readAttr(attrs, "parcel_id");
    const site = readAttr(attrs, "address");
    const zip = readAttr(attrs, "zip_code");
    const yearBuilt = num(readAttr(attrs, "year_built"));
    const sqft = num(readAttr(attrs, "total_floor_area"));
    const acres = num(readAttr(attrs, "total_acreage"));
    const salePrice = num(readAttr(attrs, "sale_price"));
    const saleMs = num(readAttr(attrs, "sale_date"));
    const zoning = readAttr(attrs, "zoning_district");
    const idStr = parcelId != null ? String(parcelId) : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Wayne (Detroit)",
        regionCode: "MI",
        parcelId: idStr,
        situsAddress: [site, zip != null ? `Detroit MI ${zip}` : "Detroit, MI"]
          .filter((x) => x != null && String(x).trim())
          .join(", "),
        assessedUsd: assessed,
        taxableUsd: taxable,
        marketOrJustUsd: assessed,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed,
            taxableUsd: taxable,
            marketOrJustUsd: assessed,
            taxAmountUsd: null,
            note: "Detroit MP parcel amt_assessed_value / amt_taxable_value.",
          },
        ],
        acres,
        landUse: zoning != null ? String(zoning) : null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: sqft && sqft > 0 ? sqft : null,
        lastSalePriceUsd: salePrice && salePrice > 0 ? salePrice : null,
        lastSaleDate:
          saleMs != null && saleMs > 0
            ? new Date(saleMs).toISOString().slice(0, 10)
            : null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://detroitmi.gov/departments/assessors-office",
        imapLabel: "Detroit Assessor / parcel resources",
        method:
          "Address/point query on public Detroit_MP_Parcel_Authoritative FeatureServer (assessed, taxable, sale, zoning).",
        disclaimer:
          "City of Detroit public parcel sketch — not a tax bill. Confirm with Wayne County / Detroit Assessor for billing.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Detroit parcel request failed",
    };
  }
}

const MD_IMAP_PROPERTY_URL =
  "https://mdgeodata.md.gov/imap/rest/services/PlanningCadastre/MD_PropertyData/MapServer/0/query";
const MD_IMAP_OUT_FIELDS =
  "ACCTID,ADDRESS,CITY,ZIPCODE,NFMTTLVL,NFMLNDVL,NFMIMPVL,JURSCODE,SDATWEBADR,YEARBLT,SQFTSTRC,DESCLU,LASTASSD,DR1LIBER,DR1FOLIO";

/**
 * MD iMAP MapServer returns empty features for outFields=* on buffered point
 * queries — always request an explicit field list + meter buffers.
 */
async function queryMarylandImapPoint(
  lat: number,
  lng: number,
): Promise<Record<string, unknown> | null> {
  for (const distance of ["50", "250", "1000", "2000"]) {
    const url = new URL(MD_IMAP_PROPERTY_URL);
    url.searchParams.set("geometry", `${lng},${lat}`);
    url.searchParams.set("geometryType", "esriGeometryPoint");
    url.searchParams.set("inSR", "4326");
    url.searchParams.set("spatialRel", "esriSpatialRelIntersects");
    url.searchParams.set("distance", distance);
    url.searchParams.set("units", "esriSRUnit_Meter");
    url.searchParams.set("outFields", MD_IMAP_OUT_FIELDS);
    url.searchParams.set("returnGeometry", "false");
    url.searchParams.set("resultRecordCount", "5");
    url.searchParams.set("orderByFields", "NFMTTLVL DESC");
    url.searchParams.set("f", "json");
    const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
    if (!res.ok) continue;
    const json = (await res.json()) as {
      features?: Array<{ attributes: Record<string, unknown> }>;
    };
    const feats = (json.features ?? []).filter((f) => {
      const v = num(readAttr(f.attributes, "NFMTTLVL"));
      return v != null && v > 0;
    });
    if (feats[0]) return feats[0].attributes;
    if (json.features?.[0]) return json.features[0].attributes;
  }
  return null;
}

async function queryMarylandImapByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  // Use full street name tokens — stem "STATE" alone matches "ESTATES" statewide.
  const streetName = parts.name
    .replace(/\bCIRCLE\b/g, "CIR")
    .replace(/\bSQUARE\b/g, "SQ")
    .replace(/\bPLAZA\b/g, "PL")
    .trim();
  const safeName = streetName.replace(/'/g, "''");
  const cityHint = address
    .split(",")[1]
    ?.trim()
    .toUpperCase()
    .replace(/\s+[A-Z]{2}\b/, "")
    .replace(/'/g, "''")
    .trim();
  const whereParts = [
    `UPPER(ADDRESS) LIKE '${parts.num} ${safeName}%'`,
    `UPPER(ADDRESS) LIKE '${parts.num} %${safeName.split(" ")[0]} %'`,
  ];
  // Prefer city when present (Annapolis vs statewide false positives)
  const where =
    cityHint && cityHint.length >= 3
      ? `(${whereParts.join(" OR ")}) AND UPPER(CITY) LIKE '${cityHint}%'`
      : whereParts.join(" OR ");
  const url = new URL(MD_IMAP_PROPERTY_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", MD_IMAP_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "5");
  url.searchParams.set("orderByFields", "NFMTTLVL DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = json.features ?? [];
  if (feats.length === 0) return null;
  const want = `${parts.num} ${safeName}`.toUpperCase();
  const ranked = [...feats].sort((a, b) => {
    const sa = String(a.attributes.ADDRESS ?? "").toUpperCase();
    const sb = String(b.attributes.ADDRESS ?? "").toUpperCase();
    const saHit = sa.startsWith(want) || sa.startsWith(`${parts.num} ${safeName.split(" ")[0]}`) ? 0 : 1;
    const sbHit = sb.startsWith(want) || sb.startsWith(`${parts.num} ${safeName.split(" ")[0]}`) ? 0 : 1;
    if (saHit !== sbHit) return saHit - sbHit;
    return (num(b.attributes.NFMTTLVL) ?? 0) - (num(a.attributes.NFMTTLVL) ?? 0);
  });
  return ranked[0]?.attributes ?? null;
}

/** Montgomery County MD parcels — assessed + sale (prefer over statewide iMAP). */
const MONTGOMERY_MD_PARCELS_URL =
  "https://services7.arcgis.com/oAewSvIrZvtBAjYs/arcgis/rest/services/Montgomery_Parcels/FeatureServer/0/query";
const MONTGOMERY_MD_OUT_FIELDS =
  "ACCT,OWNERS_NAME,LEGAL_DESC,PREMISE_ADDR_HOUSENO,PREMISE_ADDR_DIRECTION,PREMISE_ADDR_STREET,PREMISE_ADDR_STREET_TYPE,PREMISE_ADDR_CITY,PREMISE_ADDR_ZIP,LAND_ASSMT,IMPROV_ASSMT,PREF_ASSMT,SALES_PRICE,TRANSFER_DATE,PARCEL_NO,LIBER,FOLIO,AZCODE_NAME";

function montgomeryMdSaleDate(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw) && raw > Date.UTC(1950, 0, 1)) {
    return new Date(raw).toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  return s ? s.slice(0, 10) : null;
}

async function queryMontgomeryMdByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `PREMISE_ADDR_HOUSENO='${parts.num}' AND UPPER(PREMISE_ADDR_STREET) LIKE '%${stem}%'`;
  const url = new URL(MONTGOMERY_MD_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", MONTGOMERY_MD_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "IMPROV_ASSMT DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupMontgomeryMd(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Montgomery County MD Parcels (LAND_ASSMT / SALES_PRICE)";
  try {
    const attrs =
      (await queryMontgomeryMdByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        MONTGOMERY_MD_PARCELS_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Montgomery County MD parcel matched this address/point.",
      };
    }
    const land = num(readAttr(attrs, "LAND_ASSMT"));
    const impr = num(readAttr(attrs, "IMPROV_ASSMT"));
    const assessed =
      land != null || impr != null ? (land ?? 0) + (impr ?? 0) : null;
    const market = assessed != null && assessed > 0 ? assessed : null;
    const parcelId =
      readAttr(attrs, "ACCT") != null
        ? String(readAttr(attrs, "ACCT")).trim()
        : readAttr(attrs, "PARCEL_NO") != null
          ? String(readAttr(attrs, "PARCEL_NO")).trim()
          : null;
    const situs = (() => {
      const n = readAttr(attrs, "PREMISE_ADDR_HOUSENO");
      const st = readAttr(attrs, "PREMISE_ADDR_STREET");
      if (n == null || st == null) return null;
      const dir = readAttr(attrs, "PREMISE_ADDR_DIRECTION");
      const typ = readAttr(attrs, "PREMISE_ADDR_STREET_TYPE");
      const city = readAttr(attrs, "PREMISE_ADDR_CITY");
      const zip = readAttr(attrs, "PREMISE_ADDR_ZIP");
      const line = [
        String(n).trim(),
        dir != null ? String(dir).trim() : "",
        String(st).replace(/\s+/g, " ").trim(),
        typ != null ? String(typ).trim() : "",
      ]
        .filter(Boolean)
        .join(" ");
      return `${line}${city != null ? `, ${String(city).trim()}` : ""}${zip != null ? ` ${String(zip).trim()}` : ""}, MD`;
    })();
    const owner =
      pickOwnerName(attrs) ||
      (readAttr(attrs, "OWNERS_NAME") != null
        ? String(readAttr(attrs, "OWNERS_NAME")).replace(/\s+/g, " ").trim()
        : null);
    const legal =
      pickLegalDescription(attrs) ||
      (readAttr(attrs, "LEGAL_DESC") != null
        ? String(readAttr(attrs, "LEGAL_DESC")).replace(/\s+/g, " ").trim()
        : null);
    const saleDate = montgomeryMdSaleDate(readAttr(attrs, "TRANSFER_DATE"));
    const sale = num(readAttr(attrs, "SALES_PRICE"));
    const liber = readAttr(attrs, "LIBER");
    const folio = readAttr(attrs, "FOLIO");
    const deedRef =
      liber || folio
        ? `Liber ${liber != null ? String(liber) : "—"}/${folio != null ? String(folio) : "—"}`
        : null;
    const sales =
      saleDate || (sale != null && sale > 0) || owner
        ? [
            {
              id: "montgomery-md-sale",
              dateLabel: saleDate,
              amountUsd: sale != null && sale > 0 ? sale : null,
              grantor: null as null,
              grantee: owner,
              deedRef,
              source: "Montgomery MD TRANSFER_DATE / SALES_PRICE",
            },
          ]
        : [];
    return {
      status: "ok",
      source,
      data: {
        county: "Montgomery",
        regionCode: "MD",
        parcelId,
        situsAddress: situs,
        assessedUsd: market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improv $${impr?.toLocaleString() ?? "—"} (Montgomery LAND_ASSMT+IMPROV_ASSMT).`
                : "Montgomery MD assessed total — educational, not a listing price.",
          },
        ],
        acres: null,
        landUse:
          readAttr(attrs, "AZCODE_NAME") != null
            ? String(readAttr(attrs, "AZCODE_NAME")).replace(/\s+/g, " ").trim()
            : null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: sale != null && sale > 0 ? sale : null,
        lastSaleDate: saleDate,
        deedBook: liber != null ? String(liber) : null,
        deedPage: folio != null ? String(folio) : null,
        imapUrl: "https://www.montgomerycountymd.gov/",
        imapLabel: parcelId
          ? `Montgomery MD parcel ${parcelId}`
          : "Montgomery County MD Property",
        method:
          "Address (PREMISE_ADDR_HOUSENO + STREET) then point query on Montgomery_Parcels (owner, assessed, sale/transfer).",
        disclaimer:
          "Montgomery MD assessed values and sales are educational public records — not a tax bill or listing price. Confirm on SDAT / county.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: sales,
        priorSaleHistory: saleDate || (sale != null && sale > 0) ? sales : [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Montgomery MD parcel request failed",
    };
  }
}

/** Prince George's County MD Property_Flattened — assessed + sale/transfer (prefer over statewide iMAP). */
const PRINCE_GEORGES_MD_PARCELS_URL =
  "https://gis.princegeorgescountymd.gov/arcgis/rest/services/Property/Property_Flattened/MapServer/0/query";
const PRINCE_GEORGES_MD_OUT_FIELDS =
  "ACCOUNT,OWNER_NAME,PROPERTY_DESC,HOUSE_NUMBER,HOUSE_SUFFIX,STREET_DIRECTION,STREET_NAME,STREET_TYPE,CITY,ZIP5,CURR_ASSESS,PREF_ASSESS,SALES_PRICE,TRANSFER_DATE,LIBER,FOLIO,SDAT_ACCOUNT_URL";

function princeGeorgesMdSaleDate(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw) && raw > Date.UTC(1950, 0, 1)) {
    return new Date(raw).toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  if (/^\d{8}$/.test(s)) {
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  }
  return s ? s.slice(0, 10) : null;
}

async function queryPrinceGeorgesMdByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const padded = parts.num.padStart(6, "0");
  const where = `(HOUSE_NUMBER='${padded}' OR HOUSE_NUMBER='${parts.num}' OR HOUSE_NUMBER LIKE '%${parts.num}') AND UPPER(STREET_NAME) LIKE '%${stem}%'`;
  const url = new URL(PRINCE_GEORGES_MD_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", PRINCE_GEORGES_MD_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "CURR_ASSESS DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

/** Baltimore County MD CleanedParcels — owner/values/purchase + deed (prefer over statewide iMAP). */
const BALTIMORE_COUNTY_MD_PARCELS_URL =
  "https://services5.arcgis.com/njRHYVhl2CMXMsap/arcgis/rest/services/BaltimoreCountyParcels/FeatureServer/0/query";
const BALTIMORE_COUNTY_MD_OUT_FIELDS =
  "TAXPIN,FULL_OWNER,OWNER_NA1,OWNER_NA2,FORMER_OWN,PREMISE_AD,ST_NUM,STREETNAME,STREETTYPE,LAND_VALUE,IMPROV_VAL,TOTAL_VALU,PURCH_PRIC,DEED_REF,DESCRIPT1,DESCRIPT2,DESCRIPT3,YEAR_BUILT,STRCT_SQFT,LU_CODE,URL,LAND_AREA";

async function queryBaltimoreCountyMdByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `ST_NUM='${parts.num}' AND UPPER(STREETNAME) LIKE '%${stem}%'`;
  const url = new URL(BALTIMORE_COUNTY_MD_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", BALTIMORE_COUNTY_MD_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "TOTAL_VALU DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

/** Wicomico County MD Parcels — assessed + transfer/consideration (prefer over statewide iMAP). Owner names often null on public layer. */
const WICOMICO_MD_PARCELS_URL =
  "https://services6.arcgis.com/Hx8jJ6McXQ0jnqLk/arcgis/rest/services/Parcels1/FeatureServer/12/query";
const WICOMICO_MD_OUT_FIELDS =
  "acctid,ownname1,ownname2,address,strtnum,strtdir,strtnam,strttyp,city,zipcode,legal1,legal2,legal3,nfmlndvl,nfmimpvl,nfmttlvl,tradate,considr1,dr1liber,dr1folio,yearblt,sqftstrc,acres,desclu,sdatwebadr";

function wicomicoMdSaleDate(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw) && raw > Date.UTC(1950, 0, 1)) {
    return new Date(raw).toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  if (/^\d{8}$/.test(s)) {
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  }
  return s ? s.slice(0, 10) : null;
}

async function queryWicomicoMdByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `strtnum='${parts.num}' AND UPPER(strtnam) LIKE '%${stem}%'`;
  const url = new URL(WICOMICO_MD_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", WICOMICO_MD_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "nfmttlvl DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupWicomicoMd(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Wicomico County MD Parcels (nfmttlvl / considr1)";
  try {
    const attrs =
      (await queryWicomicoMdByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        WICOMICO_MD_PARCELS_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Wicomico County MD parcel matched this address/point.",
      };
    }
    const land = num(readAttr(attrs, "nfmlndvl"));
    const impr = num(readAttr(attrs, "nfmimpvl"));
    const total = num(readAttr(attrs, "nfmttlvl"));
    const assessed =
      total != null && total > 0
        ? total
        : land != null || impr != null
          ? (land ?? 0) + (impr ?? 0)
          : null;
    const parcelId =
      readAttr(attrs, "acctid") != null
        ? String(readAttr(attrs, "acctid")).trim()
        : null;
    const situs =
      readAttr(attrs, "address") != null
        ? `${String(readAttr(attrs, "address")).replace(/\s+/g, " ").trim()}${
            readAttr(attrs, "city") != null
              ? `, ${String(readAttr(attrs, "city")).trim()}`
              : ""
          }${
            readAttr(attrs, "zipcode") != null
              ? ` ${String(readAttr(attrs, "zipcode")).trim()}`
              : ""
          }, MD`
        : null;
    const owner = [readAttr(attrs, "ownname1"), readAttr(attrs, "ownname2")]
      .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
      .filter(Boolean)
      .join("; ");
    const legal = [readAttr(attrs, "legal1"), readAttr(attrs, "legal2"), readAttr(attrs, "legal3")]
      .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
      .filter(Boolean)
      .join("; ");
    const saleDate = wicomicoMdSaleDate(readAttr(attrs, "tradate"));
    const sale = num(readAttr(attrs, "considr1"));
    const liber = readAttr(attrs, "dr1liber");
    const folio = readAttr(attrs, "dr1folio");
    const deedRef =
      liber || folio
        ? `Liber ${liber != null ? String(liber) : "—"}/${folio != null ? String(folio) : "—"}`
        : null;
    const sales =
      saleDate || (sale != null && sale > 0) || owner || deedRef
        ? [
            {
              id: "wicomico-md-sale",
              dateLabel: saleDate,
              amountUsd: sale != null && sale > 0 ? sale : null,
              grantor: null as null,
              grantee: owner || null,
              deedRef,
              source: "Wicomico MD tradate / considr1 / dr1liber-folio",
            },
          ]
        : [];
    const yearBuilt = num(readAttr(attrs, "yearblt"));
    const sqft = num(readAttr(attrs, "sqftstrc"));
    const acres = num(readAttr(attrs, "acres"));
    const sdat = readAttr(attrs, "sdatwebadr");
    return {
      status: "ok",
      source,
      data: {
        county: "Wicomico",
        regionCode: "MD",
        parcelId,
        situsAddress: situs,
        assessedUsd: assessed,
        taxableUsd: null,
        marketOrJustUsd: assessed,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed,
            taxableUsd: null,
            marketOrJustUsd: assessed,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improv $${impr?.toLocaleString() ?? "—"} (Wicomico nfm*).`
                : "Wicomico nfmttlvl — educational, not a listing price.",
          },
        ],
        acres: acres != null && acres > 0 ? acres : null,
        landUse:
          readAttr(attrs, "desclu") != null
            ? String(readAttr(attrs, "desclu")).replace(/\s+/g, " ").trim()
            : null,
        yearBuilt: yearBuilt != null && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: sqft != null && sqft > 0 ? sqft : null,
        lastSalePriceUsd: sale != null && sale > 0 ? sale : null,
        lastSaleDate: saleDate,
        deedBook: liber != null ? String(liber) : null,
        deedPage: folio != null ? String(folio) : null,
        imapUrl:
          sdat != null && String(sdat).trim()
            ? String(sdat).trim()
            : "https://www.wicomicocounty.org/",
        imapLabel: parcelId
          ? `Wicomico MD account ${parcelId}`
          : "Wicomico County MD Property",
        method:
          "Address (strtnum + strtnam) then point query on Wicomico Parcels1 (assessed, tradate/considr1). Owner names often null on this public extract.",
        disclaimer:
          "Wicomico MD assessed values and sales are educational public records — not a tax bill or listing price. Confirm on SDAT / county.",
        ownerName: owner || null,
        legalDescription: legal || null,
        ownershipHistory: sales,
        priorSaleHistory:
          saleDate || (sale != null && sale > 0) ? sales : [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note:
        e instanceof Error ? e.message : "Wicomico MD parcel request failed",
    };
  }
}

/** Charles County MD Tax_Parcels — owner/deed; merge MD iMAP for assessed values. */
const CHARLES_MD_PARCELS_URL =
  "https://services7.arcgis.com/3BMWkdyrt45RNCrq/arcgis/rest/services/Tax_Parcels/FeatureServer/0/query";
const CHARLES_MD_OUT_FIELDS =
  "ACCTID,OWNNAME1,OWNNAME2,ADDRESS,STRTNUM,STRTDIR,STRTNAM,STRTTYP,CITY,ZIPCODE,LEGAL1,LEGAL2,LEGAL3,DR1LIBER,DR1FOLIO,YEARBLT,LANDAREA,DESCLU,SDATWEBADR";

async function queryCharlesMdByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `STRTNUM='${parts.num}' AND UPPER(STRTNAM) LIKE '%${stem}%'`;
  const url = new URL(CHARLES_MD_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", CHARLES_MD_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupCharlesMd(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Charles County MD Tax_Parcels + MD iMAP values";
  try {
    const chAttrs =
      (await queryCharlesMdByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        CHARLES_MD_PARCELS_URL,
        lat,
        lng,
      ));
    const imapAttrs =
      (await queryMarylandImapByAddress(address)) ||
      (await queryMarylandImapPoint(lat, lng));
    if (!chAttrs && !imapAttrs) {
      return {
        status: "unavailable",
        source,
        note: "No Charles County MD parcel matched this address/point.",
      };
    }
    const assessed = imapAttrs ? num(readAttr(imapAttrs, "NFMTTLVL")) : null;
    const land = imapAttrs ? num(readAttr(imapAttrs, "NFMLNDVL")) : null;
    const impr = imapAttrs ? num(readAttr(imapAttrs, "NFMIMPVL")) : null;
    const parcelId = (() => {
      if (chAttrs && readAttr(chAttrs, "ACCTID") != null) {
        return String(readAttr(chAttrs, "ACCTID")).trim();
      }
      if (imapAttrs && readAttr(imapAttrs, "ACCTID") != null) {
        return String(readAttr(imapAttrs, "ACCTID")).trim();
      }
      return null;
    })();
    const owner = (() => {
      if (chAttrs) {
        const a = [readAttr(chAttrs, "OWNNAME1"), readAttr(chAttrs, "OWNNAME2")]
          .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
          .filter(Boolean)
          .join("; ");
        if (a) return a;
      }
      return imapAttrs ? pickOwnerName(imapAttrs) : null;
    })();
    const legal = (() => {
      if (chAttrs) {
        const desc = [
          readAttr(chAttrs, "LEGAL1"),
          readAttr(chAttrs, "LEGAL2"),
          readAttr(chAttrs, "LEGAL3"),
        ]
          .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
          .filter(Boolean)
          .join("; ");
        if (desc) return desc;
      }
      return imapAttrs ? pickLegalDescription(imapAttrs) : null;
    })();
    const situs = (() => {
      if (chAttrs && readAttr(chAttrs, "ADDRESS") != null) {
        const city = readAttr(chAttrs, "CITY");
        const zip = readAttr(chAttrs, "ZIPCODE");
        return `${String(readAttr(chAttrs, "ADDRESS")).replace(/\s+/g, " ").trim()}${city != null ? `, ${String(city).trim()}` : ""}${zip != null ? ` ${String(zip).trim()}` : ""}, MD`;
      }
      if (imapAttrs) {
        return (
          [
            readAttr(imapAttrs, "ADDRESS"),
            readAttr(imapAttrs, "CITY"),
            readAttr(imapAttrs, "ZIPCODE"),
          ]
            .filter((x) => x != null && String(x).trim())
            .join(", ") || null
        );
      }
      return null;
    })();
    const liber =
      chAttrs && readAttr(chAttrs, "DR1LIBER") != null
        ? String(readAttr(chAttrs, "DR1LIBER")).trim()
        : imapAttrs && readAttr(imapAttrs, "DR1LIBER") != null
          ? String(readAttr(imapAttrs, "DR1LIBER")).trim()
          : null;
    const folio =
      chAttrs && readAttr(chAttrs, "DR1FOLIO") != null
        ? String(readAttr(chAttrs, "DR1FOLIO")).trim()
        : imapAttrs && readAttr(imapAttrs, "DR1FOLIO") != null
          ? String(readAttr(imapAttrs, "DR1FOLIO")).trim()
          : null;
    const deedRef =
      liber || folio
        ? `Liber ${liber ?? "—"}/${folio ?? "—"}`
        : null;
    const sales =
      owner || deedRef
        ? [
            {
              id: "charles-md-owner",
              dateLabel: null as null,
              amountUsd: null as null,
              grantor: null as null,
              grantee: owner,
              deedRef,
              source: "Charles County MD OWNNAME / DR1LIBER-FOLIO",
            },
          ]
        : [];
    const yearBuilt = chAttrs
      ? num(readAttr(chAttrs, "YEARBLT"))
      : imapAttrs
        ? num(readAttr(imapAttrs, "YEARBLT"))
        : null;
    const acres = chAttrs ? num(readAttr(chAttrs, "LANDAREA")) : null;
    const sdat =
      (chAttrs && readAttr(chAttrs, "SDATWEBADR")) ||
      (imapAttrs && readAttr(imapAttrs, "SDATWEBADR"));
    return {
      status: "ok",
      source,
      data: {
        county: "Charles",
        regionCode: "MD",
        parcelId,
        situsAddress: situs,
        assessedUsd: assessed,
        taxableUsd: null,
        marketOrJustUsd: assessed,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed,
            taxableUsd: null,
            marketOrJustUsd: assessed,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improv $${impr?.toLocaleString() ?? "—"} (MD iMAP NFM*).`
                : assessed != null
                  ? "MD iMAP total value (NFMTTLVL)."
                  : "Charles County owner/deed from Tax_Parcels; assessed value unavailable on this layer.",
          },
        ],
        acres: acres != null && acres > 0 ? acres : null,
        landUse:
          chAttrs && readAttr(chAttrs, "DESCLU") != null
            ? String(readAttr(chAttrs, "DESCLU")).replace(/\s+/g, " ").trim()
            : null,
        yearBuilt: yearBuilt != null && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft:
          imapAttrs && num(readAttr(imapAttrs, "SQFTSTRC"))
            ? num(readAttr(imapAttrs, "SQFTSTRC"))
            : null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: liber,
        deedPage: folio,
        imapUrl:
          sdat != null && String(sdat).trim()
            ? String(sdat).trim()
            : "https://www.charlescountymd.gov/",
        imapLabel: parcelId
          ? `Charles County MD account ${parcelId}`
          : "Charles County MD Property",
        method:
          "Charles Tax_Parcels for owner/legal/deed; MD iMAP for assessed values when available.",
        disclaimer:
          "Charles County / MD iMAP public records are educational — not a tax bill or listing price. Confirm on SDAT / county.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: sales,
        priorSaleHistory: [],
        sourceLabel: chAttrs && imapAttrs
          ? source
          : chAttrs
            ? "Charles County MD Tax_Parcels (owner/deed)"
            : "MD iMAP Property Data (Charles fallback)",
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note:
        e instanceof Error ? e.message : "Charles County MD parcel request failed",
    };
  }
}

/** St. Mary's County MD Public/Primary Parcels — owner/values/transfer (prefer over statewide iMAP). */
const ST_MARYS_MD_PARCELS_URL =
  "https://gis.stmaryscountymd.gov/server/rest/services/Public/Primary/MapServer/0/query";
const ST_MARYS_MD_OUT_FIELDS = [
  "SDE.IT_Parcels.ACCTID",
  "SDE.IT_SDAT.Owners_Name",
  "SDE.IT_SDAT.ownersname1",
  "SDE.IT_SDAT.ownersname2",
  "SDE.IT_SDAT.Legal_Description",
  "SDE.IT_SDAT.Address",
  "SDE.IT_SDAT.PANumber",
  "SDE.IT_SDAT.PADirection",
  "SDE.IT_SDAT.PAName",
  "SDE.IT_SDAT.PAType",
  "SDE.IT_SDAT.PACity",
  "SDE.IT_SDAT.PAZipCode",
  "SDE.IT_SDAT.landvalue",
  "SDE.IT_SDAT.improvevalue",
  "SDE.IT_SDAT.transferdate",
  "SDE.IT_SDAT.Liber",
  "SDE.IT_SDAT.Folio",
  "SDE.IT_SDAT.YearBuilt",
  "SDE.IT_SDAT.StructureArea",
  "SDE.IT_SDAT.LandArea",
  "SDE.IT_SDAT.LandUse",
  "SDE.IT_SDAT.sdaturl",
].join(",");

function stMarysMdAttr(
  attrs: Record<string, unknown>,
  short: string,
): string | number | null {
  return (
    readAttr(attrs, `SDE.IT_SDAT.${short}`) ??
    readAttr(attrs, `SDE.IT_Parcels.${short}`) ??
    readAttr(attrs, short)
  );
}

function stMarysMdSaleDate(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw) && raw > Date.UTC(1950, 0, 1)) {
    return new Date(raw).toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  if (/^\d{8}$/.test(s)) {
    // MMDDYYYY from county SDAT join
    return `${s.slice(4, 8)}-${s.slice(0, 2)}-${s.slice(2, 4)}`;
  }
  return s ? s.slice(0, 10) : null;
}

async function queryStMarysMdByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `SDE.IT_SDAT.PANumber='${parts.num}' AND UPPER(SDE.IT_SDAT.PAName) LIKE '%${stem}%'`;
  const url = new URL(ST_MARYS_MD_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", ST_MARYS_MD_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupStMarysMd(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "St. Mary's County MD Parcels (landvalue / transferdate)";
  try {
    const attrs =
      (await queryStMarysMdByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        ST_MARYS_MD_PARCELS_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No St. Mary's County MD parcel matched this address/point.",
      };
    }
    const land = num(stMarysMdAttr(attrs, "landvalue"));
    const impr = num(stMarysMdAttr(attrs, "improvevalue"));
    const assessed =
      land != null || impr != null ? (land ?? 0) + (impr ?? 0) : null;
    const parcelId =
      stMarysMdAttr(attrs, "ACCTID") != null
        ? String(stMarysMdAttr(attrs, "ACCTID")).trim()
        : null;
    const situs = (() => {
      const full = stMarysMdAttr(attrs, "Address");
      const city = stMarysMdAttr(attrs, "PACity");
      const zip = stMarysMdAttr(attrs, "PAZipCode");
      if (full != null) {
        return `${String(full).replace(/\s+/g, " ").trim()}${city != null ? `, ${String(city).trim()}` : ""}${zip != null ? ` ${String(zip).trim()}` : ""}, MD`;
      }
      const n = stMarysMdAttr(attrs, "PANumber");
      const st = stMarysMdAttr(attrs, "PAName");
      if (n == null || st == null) return null;
      const dir = stMarysMdAttr(attrs, "PADirection");
      const typ = stMarysMdAttr(attrs, "PAType");
      const line = [
        String(n).trim(),
        dir != null ? String(dir).trim() : "",
        String(st).replace(/\s+/g, " ").trim(),
        typ != null ? String(typ).trim() : "",
      ]
        .filter(Boolean)
        .join(" ");
      return `${line}${city != null ? `, ${String(city).trim()}` : ""}${zip != null ? ` ${String(zip).trim()}` : ""}, MD`;
    })();
    const owner =
      (stMarysMdAttr(attrs, "Owners_Name") != null
        ? String(stMarysMdAttr(attrs, "Owners_Name")).replace(/\s+/g, " ").trim()
        : null) ||
      [
        stMarysMdAttr(attrs, "ownersname1"),
        stMarysMdAttr(attrs, "ownersname2"),
      ]
        .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
        .filter(Boolean)
        .join("; ") ||
      null;
    const legal =
      stMarysMdAttr(attrs, "Legal_Description") != null
        ? String(stMarysMdAttr(attrs, "Legal_Description"))
            .replace(/\s+/g, " ")
            .trim()
        : null;
    const saleDate = stMarysMdSaleDate(stMarysMdAttr(attrs, "transferdate"));
    const liber = stMarysMdAttr(attrs, "Liber");
    const folio = stMarysMdAttr(attrs, "Folio");
    const deedRef =
      liber || folio
        ? `Liber ${liber != null ? String(liber) : "—"}/${folio != null ? String(folio) : "—"}`
        : null;
    const sales =
      saleDate || owner || deedRef
        ? [
            {
              id: "st-marys-md-transfer",
              dateLabel: saleDate,
              amountUsd: null as null,
              grantor: null as null,
              grantee: owner,
              deedRef,
              source: "St. Mary's MD transferdate / Liber-Folio",
            },
          ]
        : [];
    const yearBuilt = num(stMarysMdAttr(attrs, "YearBuilt"));
    const sqft = num(stMarysMdAttr(attrs, "StructureArea"));
    const acres = num(stMarysMdAttr(attrs, "LandArea"));
    const sdat = stMarysMdAttr(attrs, "sdaturl");
    return {
      status: "ok",
      source,
      data: {
        county: "St. Mary's",
        regionCode: "MD",
        parcelId,
        situsAddress: situs,
        assessedUsd: assessed != null && assessed > 0 ? assessed : null,
        taxableUsd: null,
        marketOrJustUsd: assessed != null && assessed > 0 ? assessed : null,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed != null && assessed > 0 ? assessed : null,
            taxableUsd: null,
            marketOrJustUsd: assessed != null && assessed > 0 ? assessed : null,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improv $${impr?.toLocaleString() ?? "—"} (St. Mary's landvalue+improvevalue).`
                : "St. Mary's County assessed fields — educational, not a listing price.",
          },
        ],
        acres: acres != null && acres > 0 ? acres : null,
        landUse:
          stMarysMdAttr(attrs, "LandUse") != null
            ? String(stMarysMdAttr(attrs, "LandUse")).replace(/\s+/g, " ").trim()
            : null,
        yearBuilt: yearBuilt != null && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: sqft != null && sqft > 0 ? sqft : null,
        lastSalePriceUsd: null,
        lastSaleDate: saleDate,
        deedBook: liber != null ? String(liber) : null,
        deedPage: folio != null ? String(folio) : null,
        imapUrl:
          sdat != null && String(sdat).trim()
            ? String(sdat).trim()
            : "https://www.stmaryscountymd.gov/",
        imapLabel: parcelId
          ? `St. Mary's MD account ${parcelId}`
          : "St. Mary's County MD Property",
        method:
          "Address (PANumber + PAName) then point query on Public/Primary Parcels (owner, values, transfer/deed).",
        disclaimer:
          "St. Mary's MD assessed values and transfer fields are educational public records — not a tax bill or listing price. Confirm on SDAT / county.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: sales,
        priorSaleHistory: saleDate ? sales : [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note:
        e instanceof Error ? e.message : "St. Mary's MD parcel request failed",
    };
  }
}

/** Anne Arundel County MD Parcels — owner/transfer/deed; merge MD iMAP for assessed values. */
const ANNE_ARUNDEL_MD_PARCELS_URL =
  "https://gis.aacounty.org/arcgis/rest/services/OpenData/Planning_OpenData/MapServer/34/query";
const ANNE_ARUNDEL_MD_OUT_FIELDS =
  "ASST_ACCOUNT_NO,ASST_FIRST_OWNER,ASST_SECND_OWNER,ASST_HOUSE_NO,ASST_STREET_DIR,ASST_STREET_NAME,ASST_STREET_TYPE,ASST_POST_OFFICE,ASST_ZIP_CODE,PROP_DESC_DES1,PROP_DESC_DES2,PROP_DESC_DES3,ASST_TRANSFER_DATE,ASST_DEED_REF_1,ASST_DEED_REF_2,ASST_YR_BUILT,ASST_USE_CODE,ASST_PROP_SIZE,ASST_PROP_SIZE_TYP";

function anneArundelMdSaleDate(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw) && raw > Date.UTC(1950, 0, 1)) {
    return new Date(raw).toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  return s ? s.slice(0, 10) : null;
}

async function queryAnneArundelMdByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `ASST_HOUSE_NO=${parts.num} AND UPPER(ASST_STREET_NAME) LIKE '%${stem}%'`;
  const url = new URL(ANNE_ARUNDEL_MD_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", ANNE_ARUNDEL_MD_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupAnneArundelMd(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Anne Arundel County MD Parcels + MD iMAP values";
  try {
    const aaAttrs =
      (await queryAnneArundelMdByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        ANNE_ARUNDEL_MD_PARCELS_URL,
        lat,
        lng,
      ));
    const imapAttrs =
      (await queryMarylandImapByAddress(address)) ||
      (await queryMarylandImapPoint(lat, lng));
    if (!aaAttrs && !imapAttrs) {
      return {
        status: "unavailable",
        source,
        note: "No Anne Arundel County MD parcel matched this address/point.",
      };
    }
    const assessed = imapAttrs ? num(readAttr(imapAttrs, "NFMTTLVL")) : null;
    const land = imapAttrs ? num(readAttr(imapAttrs, "NFMLNDVL")) : null;
    const impr = imapAttrs ? num(readAttr(imapAttrs, "NFMIMPVL")) : null;
    const parcelId = (() => {
      if (aaAttrs && readAttr(aaAttrs, "ASST_ACCOUNT_NO") != null) {
        return String(readAttr(aaAttrs, "ASST_ACCOUNT_NO")).trim();
      }
      if (imapAttrs && readAttr(imapAttrs, "ACCTID") != null) {
        return String(readAttr(imapAttrs, "ACCTID")).trim();
      }
      return null;
    })();
    const situs = (() => {
      if (aaAttrs) {
        const n = readAttr(aaAttrs, "ASST_HOUSE_NO");
        const st = readAttr(aaAttrs, "ASST_STREET_NAME");
        if (n != null && st != null) {
          const dir = readAttr(aaAttrs, "ASST_STREET_DIR");
          const typ = readAttr(aaAttrs, "ASST_STREET_TYPE");
          const city = readAttr(aaAttrs, "ASST_POST_OFFICE");
          const zip = readAttr(aaAttrs, "ASST_ZIP_CODE");
          const line = [
            String(n).trim(),
            dir != null ? String(dir).trim() : "",
            String(st).replace(/\s+/g, " ").trim(),
            typ != null ? String(typ).trim() : "",
          ]
            .filter(Boolean)
            .join(" ");
          return `${line}${city != null ? `, ${String(city).trim()}` : ""}${zip != null ? ` ${String(zip).trim()}` : ""}, MD`;
        }
      }
      if (imapAttrs) {
        const addressLine = [
          readAttr(imapAttrs, "ADDRESS"),
          readAttr(imapAttrs, "CITY"),
          readAttr(imapAttrs, "ZIPCODE"),
        ]
          .filter((x) => x != null && String(x).trim())
          .join(", ");
        return addressLine || null;
      }
      return null;
    })();
    const owner = (() => {
      if (aaAttrs) {
        const a = [
          readAttr(aaAttrs, "ASST_FIRST_OWNER"),
          readAttr(aaAttrs, "ASST_SECND_OWNER"),
        ]
          .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
          .filter(Boolean)
          .join("; ");
        if (a) return a;
      }
      return imapAttrs ? pickOwnerName(imapAttrs) : null;
    })();
    const legal = (() => {
      if (aaAttrs) {
        const desc = [
          readAttr(aaAttrs, "PROP_DESC_DES1"),
          readAttr(aaAttrs, "PROP_DESC_DES2"),
          readAttr(aaAttrs, "PROP_DESC_DES3"),
        ]
          .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
          .filter(Boolean)
          .join("; ");
        if (desc) return desc;
      }
      return imapAttrs ? pickLegalDescription(imapAttrs) : null;
    })();
    const saleDate = aaAttrs
      ? anneArundelMdSaleDate(readAttr(aaAttrs, "ASST_TRANSFER_DATE"))
      : null;
    const deed1 = aaAttrs ? num(readAttr(aaAttrs, "ASST_DEED_REF_1")) : null;
    const deed2 = aaAttrs ? num(readAttr(aaAttrs, "ASST_DEED_REF_2")) : null;
    const deedRef =
      deed1 != null && deed1 > 0
        ? deed2 != null && deed2 > 0
          ? `Deed ${deed1}/${deed2}`
          : `Deed ${deed1}`
        : imapAttrs && readAttr(imapAttrs, "DR1LIBER") != null
          ? `Liber ${String(readAttr(imapAttrs, "DR1LIBER"))}/${
              readAttr(imapAttrs, "DR1FOLIO") != null
                ? String(readAttr(imapAttrs, "DR1FOLIO"))
                : "—"
            }`
          : null;
    const sales =
      saleDate || owner || deedRef
        ? [
            {
              id: "anne-arundel-md-transfer",
              dateLabel: saleDate,
              amountUsd: null as null,
              grantor: null as null,
              grantee: owner,
              deedRef,
              source: "Anne Arundel ASST_TRANSFER_DATE / ASST_DEED_REF",
            },
          ]
        : [];
    const yearBuiltRaw = aaAttrs
      ? num(readAttr(aaAttrs, "ASST_YR_BUILT"))
      : imapAttrs
        ? num(readAttr(imapAttrs, "YEARBLT"))
        : null;
    const sdat = imapAttrs ? readAttr(imapAttrs, "SDATWEBADR") : null;
    const usedAa = Boolean(aaAttrs);
    const usedImap = Boolean(imapAttrs);
    return {
      status: "ok",
      source,
      data: {
        county: "Anne Arundel",
        regionCode: "MD",
        parcelId,
        situsAddress: situs,
        assessedUsd: assessed,
        taxableUsd: null,
        marketOrJustUsd: assessed,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed,
            taxableUsd: null,
            marketOrJustUsd: assessed,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improv $${impr?.toLocaleString() ?? "—"} (MD iMAP NFM*).`
                : assessed != null
                  ? "MD iMAP total value (NFMTTLVL)."
                  : "Anne Arundel owner/transfer from county parcels; assessed value unavailable on this layer.",
          },
        ],
        acres: null,
        landUse:
          aaAttrs && readAttr(aaAttrs, "ASST_USE_CODE") != null
            ? String(readAttr(aaAttrs, "ASST_USE_CODE")).trim()
            : imapAttrs && readAttr(imapAttrs, "DESCLU") != null
              ? String(readAttr(imapAttrs, "DESCLU"))
              : null,
        yearBuilt:
          yearBuiltRaw != null && yearBuiltRaw > 1800 ? yearBuiltRaw : null,
        livingAreaSqft:
          imapAttrs && num(readAttr(imapAttrs, "SQFTSTRC"))
            ? num(readAttr(imapAttrs, "SQFTSTRC"))
            : null,
        lastSalePriceUsd: null,
        lastSaleDate: saleDate,
        deedBook: deed1 != null && deed1 > 0 ? String(deed1) : null,
        deedPage: deed2 != null && deed2 > 0 ? String(deed2) : null,
        imapUrl:
          sdat != null && String(sdat).trim()
            ? String(sdat).trim()
            : "https://www.aacounty.org/",
        imapLabel: parcelId
          ? `Anne Arundel MD account ${parcelId}`
          : "Anne Arundel County MD Property",
        method:
          "Anne Arundel Planning_OpenData Parcels for owner/transfer/deed; MD iMAP for assessed values when available.",
        disclaimer:
          "Anne Arundel / MD iMAP public records are educational — not a tax bill or listing price. Confirm on SDAT / county.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: sales,
        priorSaleHistory: saleDate ? sales : [],
        sourceLabel: usedAa && usedImap
          ? source
          : usedAa
            ? "Anne Arundel County MD Parcels (owner/transfer)"
            : "MD iMAP Property Data (Anne Arundel fallback)",
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note:
        e instanceof Error
          ? e.message
          : "Anne Arundel MD parcel request failed",
    };
  }
}

async function lookupBaltimoreCountyMd(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Baltimore County MD CleanedParcels (TOTAL_VALU / PURCH_PRIC)";
  try {
    const attrs =
      (await queryBaltimoreCountyMdByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        BALTIMORE_COUNTY_MD_PARCELS_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Baltimore County MD parcel matched this address/point.",
      };
    }
    const land = num(readAttr(attrs, "LAND_VALUE"));
    const impr = num(readAttr(attrs, "IMPROV_VAL"));
    const total = num(readAttr(attrs, "TOTAL_VALU"));
    const assessed =
      total != null && total > 0
        ? total
        : land != null || impr != null
          ? (land ?? 0) + (impr ?? 0)
          : null;
    const parcelId =
      readAttr(attrs, "TAXPIN") != null
        ? String(readAttr(attrs, "TAXPIN")).trim()
        : null;
    const situs =
      readAttr(attrs, "PREMISE_AD") != null
        ? `${String(readAttr(attrs, "PREMISE_AD")).replace(/\s+/g, " ").trim()}, MD`
        : (() => {
            const n = readAttr(attrs, "ST_NUM");
            const st = readAttr(attrs, "STREETNAME");
            if (n == null || st == null) return null;
            const typ = readAttr(attrs, "STREETTYPE");
            return `${String(n).trim()} ${String(st).trim()}${typ != null ? ` ${String(typ).trim()}` : ""}, MD`;
          })();
    const owner =
      pickOwnerName(attrs) ||
      (readAttr(attrs, "FULL_OWNER") != null
        ? String(readAttr(attrs, "FULL_OWNER")).replace(/\s+/g, " ").trim()
        : readAttr(attrs, "OWNER_NA1") != null
          ? String(readAttr(attrs, "OWNER_NA1")).replace(/\s+/g, " ").trim()
          : null);
    const legal = [
      readAttr(attrs, "DESCRIPT1"),
      readAttr(attrs, "DESCRIPT2"),
      readAttr(attrs, "DESCRIPT3"),
    ]
      .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
      .filter(Boolean)
      .join("; ");
    const sale = num(readAttr(attrs, "PURCH_PRIC"));
    const former =
      readAttr(attrs, "FORMER_OWN") != null
        ? String(readAttr(attrs, "FORMER_OWN")).replace(/\s+/g, " ").trim()
        : null;
    const deedRef =
      readAttr(attrs, "DEED_REF") != null
        ? String(readAttr(attrs, "DEED_REF")).replace(/\s+/g, " ").trim()
        : null;
    const sales =
      (sale != null && sale > 0) || former || owner || deedRef
        ? [
            {
              id: "baltimore-county-md-sale",
              dateLabel: null as null,
              amountUsd: sale != null && sale > 0 ? sale : null,
              grantor: former && former.length > 1 ? former : null,
              grantee: owner,
              deedRef,
              source: "Baltimore County MD PURCH_PRIC / FORMER_OWN / DEED_REF",
            },
          ]
        : [];
    const yearBuilt = num(readAttr(attrs, "YEAR_BUILT"));
    const sqft = num(readAttr(attrs, "STRCT_SQFT"));
    const acresRaw = num(readAttr(attrs, "LAND_AREA"));
    const acres =
      acresRaw != null && acresRaw > 1000 ? acresRaw / 43560 : acresRaw;
    const sdat = readAttr(attrs, "URL");
    return {
      status: "ok",
      source,
      data: {
        county: "Baltimore",
        regionCode: "MD",
        parcelId,
        situsAddress: situs,
        assessedUsd: assessed,
        taxableUsd: null,
        marketOrJustUsd: assessed,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed,
            taxableUsd: null,
            marketOrJustUsd: assessed,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improv $${impr?.toLocaleString() ?? "—"} (Baltimore TOTAL_VALU).`
                : "Baltimore County assessed total — educational, not a listing price.",
          },
        ],
        acres: acres != null && acres > 0 ? acres : null,
        landUse:
          readAttr(attrs, "LU_CODE") != null
            ? String(readAttr(attrs, "LU_CODE")).replace(/\s+/g, " ").trim()
            : null,
        yearBuilt: yearBuilt != null && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: sqft != null && sqft > 0 ? sqft : null,
        lastSalePriceUsd: sale != null && sale > 0 ? sale : null,
        lastSaleDate: null,
        deedBook: deedRef,
        deedPage: null,
        imapUrl:
          sdat != null && String(sdat).trim()
            ? String(sdat).trim()
            : "https://www.baltimorecountymd.gov/",
        imapLabel: parcelId
          ? `Baltimore County MD TAXPIN ${parcelId}`
          : "Baltimore County MD Property",
        method:
          "Address (ST_NUM + STREETNAME) then point query on BaltimoreCountyParcels CleanedParcels.",
        disclaimer:
          "Baltimore County MD assessed values and purchase fields are educational public records — not a tax bill or listing price. Confirm on SDAT / county.",
        ownerName: owner,
        legalDescription: legal || null,
        ownershipHistory: sales,
        priorSaleHistory: sale != null && sale > 0 ? sales : [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note:
        e instanceof Error
          ? e.message
          : "Baltimore County MD parcel request failed",
    };
  }
}

async function lookupPrinceGeorgesMd(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Prince George's County MD Property_Flattened (CURR_ASSESS / SALES_PRICE)";
  try {
    const attrs =
      (await queryPrinceGeorgesMdByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        PRINCE_GEORGES_MD_PARCELS_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Prince George's County MD parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "CURR_ASSESS"));
    const pref = num(readAttr(attrs, "PREF_ASSESS"));
    const assessed =
      market != null && market > 0
        ? market
        : pref != null && pref > 0
          ? pref
          : null;
    const parcelId =
      readAttr(attrs, "ACCOUNT") != null
        ? String(readAttr(attrs, "ACCOUNT")).trim()
        : null;
    const situs = (() => {
      const n = readAttr(attrs, "HOUSE_NUMBER");
      const st = readAttr(attrs, "STREET_NAME");
      if (n == null || st == null) return null;
      const house = String(n).replace(/^0+/, "") || "0";
      const dir = readAttr(attrs, "STREET_DIRECTION");
      const typ = readAttr(attrs, "STREET_TYPE");
      const city = readAttr(attrs, "CITY");
      const zip = readAttr(attrs, "ZIP5");
      const line = [
        house,
        dir != null ? String(dir).trim() : "",
        String(st).replace(/\s+/g, " ").trim(),
        typ != null ? String(typ).trim() : "",
      ]
        .filter(Boolean)
        .join(" ");
      return `${line}${city != null ? `, ${String(city).trim()}` : ""}${zip != null ? ` ${String(zip).trim()}` : ""}, MD`;
    })();
    const owner =
      pickOwnerName(attrs) ||
      (readAttr(attrs, "OWNER_NAME") != null
        ? String(readAttr(attrs, "OWNER_NAME")).replace(/\s+/g, " ").trim()
        : null);
    const legal =
      pickLegalDescription(attrs) ||
      (readAttr(attrs, "PROPERTY_DESC") != null
        ? String(readAttr(attrs, "PROPERTY_DESC")).replace(/\s+/g, " ").trim()
        : null);
    const saleDate = princeGeorgesMdSaleDate(readAttr(attrs, "TRANSFER_DATE"));
    const sale = num(readAttr(attrs, "SALES_PRICE"));
    const liber = readAttr(attrs, "LIBER");
    const folio = readAttr(attrs, "FOLIO");
    const deedRef =
      liber || folio
        ? `Liber ${liber != null ? String(liber) : "—"}/${folio != null ? String(folio) : "—"}`
        : null;
    const sales =
      saleDate || (sale != null && sale > 0) || owner
        ? [
            {
              id: "prince-georges-md-sale",
              dateLabel: saleDate,
              amountUsd: sale != null && sale > 0 ? sale : null,
              grantor: null as null,
              grantee: owner,
              deedRef,
              source: "Prince George's MD TRANSFER_DATE / SALES_PRICE",
            },
          ]
        : [];
    const sdat = readAttr(attrs, "SDAT_ACCOUNT_URL");
    return {
      status: "ok",
      source,
      data: {
        county: "Prince George's",
        regionCode: "MD",
        parcelId,
        situsAddress: situs,
        assessedUsd: assessed,
        taxableUsd: pref != null && pref > 0 ? pref : null,
        marketOrJustUsd: assessed,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed,
            taxableUsd: pref != null && pref > 0 ? pref : null,
            marketOrJustUsd: assessed,
            taxAmountUsd: null,
            note:
              "Prince George's CURR_ASSESS / PREF_ASSESS — educational, not a listing price.",
          },
        ],
        acres: null,
        landUse: null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: sale != null && sale > 0 ? sale : null,
        lastSaleDate: saleDate,
        deedBook: liber != null ? String(liber) : null,
        deedPage: folio != null ? String(folio) : null,
        imapUrl:
          sdat != null && String(sdat).trim()
            ? String(sdat).trim()
            : "https://www.princegeorgescountymd.gov/",
        imapLabel: parcelId
          ? `Prince George's MD account ${parcelId}`
          : "Prince George's County MD Property",
        method:
          "Address (HOUSE_NUMBER + STREET_NAME) then point query on Property_Flattened (owner, assessed, sale/transfer).",
        disclaimer:
          "Prince George's MD assessed values and sales are educational public records — not a tax bill or listing price. Confirm on SDAT / county.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: sales,
        priorSaleHistory: saleDate || (sale != null && sale > 0) ? sales : [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note:
        e instanceof Error
          ? e.message
          : "Prince George's MD parcel request failed",
    };
  }
}

async function lookupMarylandImap(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "MD iMAP Property Data (SDAT-linked parcel points)";
  try {
    const attrs =
      (await queryMarylandImapByAddress(address)) ||
      (await queryMarylandImapPoint(lat, lng));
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
          "Address then buffered point query on MD iMAP MD_PropertyData (explicit outFields — MapServer rejects outFields=* on distance queries; NFMTTLVL / NFMLNDVL / NFMIMPVL).",
        disclaimer:
          "Public SDAT-linked assessment sketch — not a tax bill. Maryland transfer/recordation taxes are separate. Confirm on SDAT for billing.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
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

/** DCAD MapServer rejects 4326 point intersects — query in Web Mercator. */
function toWebMercator(lng: number, lat: number): { x: number; y: number } {
  const x = (lng * 20037508.34) / 180;
  let y = Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) / (Math.PI / 180);
  y = (y * 20037508.34) / 180;
  return { x, y };
}

async function queryDcadByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `UPPER(SITEADDRESS) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(
    "https://maps.dcad.org/prdwa/rest/services/Property/ParcelQuery/MapServer/4/query",
  );
  url.searchParams.set("where", where);
  url.searchParams.set(
    "outFields",
    "PARCELID,SITEADDRESS,LNDVALUE,IMPVALUE,CNTASSDVAL,PRVASSDVAL,REVALYR,RESYRBLT,RESFLRAREA,USEDSCRP,SCHLDSCRP",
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
  const want = `${parts.num} ${stem}`;
  const ranked = [...feats].sort((a, b) => {
    const sa = String(a.attributes.SITEADDRESS ?? "").toUpperCase();
    const sb = String(b.attributes.SITEADDRESS ?? "").toUpperCase();
    return (sa.startsWith(want) ? 0 : 1) - (sb.startsWith(want) ? 0 : 1);
  });
  return ranked[0]?.attributes ?? null;
}

async function queryDcadByPoint(
  lat: number,
  lng: number,
): Promise<Record<string, unknown> | null> {
  const { x, y } = toWebMercator(lng, lat);
  const attempts: Array<Record<string, string>> = [
    {},
    { distance: "50", units: "esriSRUnit_Meter" },
    { distance: "250", units: "esriSRUnit_Meter" },
  ];
  for (const extra of attempts) {
    const url = new URL(
      "https://maps.dcad.org/prdwa/rest/services/Property/ParcelQuery/MapServer/4/query",
    );
    url.searchParams.set("geometry", `${x},${y}`);
    url.searchParams.set("geometryType", "esriGeometryPoint");
    url.searchParams.set("inSR", "102100");
    url.searchParams.set("spatialRel", "esriSpatialRelIntersects");
    url.searchParams.set(
      "outFields",
      "PARCELID,SITEADDRESS,LNDVALUE,IMPVALUE,CNTASSDVAL,PRVASSDVAL,REVALYR,RESYRBLT,RESFLRAREA,USEDSCRP,SCHLDSCRP",
    );
    url.searchParams.set("returnGeometry", "false");
    url.searchParams.set("resultRecordCount", "1");
    url.searchParams.set("f", "json");
    for (const [k, v] of Object.entries(extra)) url.searchParams.set(k, v);
    const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
    if (!res.ok) continue;
    const json = (await res.json()) as {
      error?: { message?: string };
      features?: Array<{ attributes: Record<string, unknown> }>;
    };
    if (json.error?.message) continue;
    const attrs = json.features?.[0]?.attributes;
    if (attrs) return attrs;
  }
  return null;
}

async function lookupDallasDcad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Dallas Central Appraisal District ParcelPublishing (DCAD)";
  try {
    const attrs =
      (await queryDcadByAddress(address)) || (await queryDcadByPoint(lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No DCAD parcel matched this address/point.",
      };
    }
    const assessed = num(readAttr(attrs, "CNTASSDVAL"));
    const land = num(readAttr(attrs, "LNDVALUE"));
    const impr = num(readAttr(attrs, "IMPVALUE"));
    const parcelId = readAttr(attrs, "PARCELID");
    const site = readAttr(attrs, "SITEADDRESS");
    const year = num(readAttr(attrs, "REVALYR"));
    const yearBuilt = num(readAttr(attrs, "RESYRBLT"));
    const sqft = num(readAttr(attrs, "RESFLRAREA"));
    const parcelStr = parcelId != null ? String(parcelId).trim() : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Dallas",
        regionCode: "TX",
        parcelId: parcelStr,
        situsAddress: site != null ? String(site).trim() || null : null,
        assessedUsd: assessed,
        taxableUsd: null,
        marketOrJustUsd: assessed,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: year && year > 1900 ? year : null,
        history: [
          {
            year: year && year > 1900 ? year : null,
            assessedUsd: assessed,
            taxableUsd: null,
            marketOrJustUsd: assessed,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${impr?.toLocaleString() ?? "—"} (DCAD CNTASSDVAL).`
                : "DCAD county assessed value (CNTASSDVAL).",
          },
        ],
        acres: null,
        landUse: readAttr(attrs, "USEDSCRP") != null ? String(readAttr(attrs, "USEDSCRP")) : null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: sqft && sqft > 0 ? sqft : null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: parcelStr
          ? `https://www.dallascad.org/AcctDetailRes.aspx?ID=${encodeURIComponent(parcelStr)}`
          : "https://www.dallascad.org/",
        imapLabel: "DCAD account detail",
        method:
          "Address then Web-Mercator point query on public DCAD ParcelPublishing MapServer (maps.dcad.org).",
        disclaimer:
          "DCAD appraisal sketch — not a tax bill. Texas tax amounts depend on local jurisdictions/exemptions; confirm with the tax office.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "DCAD parcel request failed",
    };
  }
}

async function queryPhillyOpaByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const tokens = parts.name.split(" ").filter(Boolean);
  const stem =
    tokens.find((t) => !/^[NSEW]$/.test(t))?.replace(/'/g, "''") || "";
  if (!stem) return null;
  const dir = tokens.find((t) => /^[NSEW]$/.test(t));
  const whereParts = [
    `house_number='${parts.num.replace(/'/g, "''")}'`,
    `UPPER(street_name) LIKE '%${stem}%'`,
  ];
  if (dir) {
    whereParts.push(`UPPER(street_direction)='${dir}'`);
  }
  const where = whereParts.join(" AND ");
  const url = new URL(
    "https://services.arcgis.com/fLeGjb7u4uXqeF9q/ArcGIS/rest/services/opa_properties_public_pde/FeatureServer/0/query",
  );
  url.searchParams.set("where", where);
  url.searchParams.set(
    "outFields",
    "parcel_number,location,market_value,sale_price,sale_date,year_built,total_livable_area,taxable_building,taxable_land,zip_code,zoning,category_code_description",
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "market_value DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = json.features ?? [];
  const valued = feats.find((f) => {
    const v = num(readAttr(f.attributes, "market_value"));
    return v != null && v > 0;
  });
  return valued?.attributes ?? feats[0]?.attributes ?? null;
}

async function lookupPhillyOpa(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Philadelphia OPA Properties Public (ArcGIS)";
  try {
    const attrs =
      (await queryPhillyOpaByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        "https://services.arcgis.com/fLeGjb7u4uXqeF9q/ArcGIS/rest/services/opa_properties_public_pde/FeatureServer/0/query",
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Philadelphia OPA parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "market_value"));
    const taxBldg = num(readAttr(attrs, "taxable_building"));
    const taxLand = num(readAttr(attrs, "taxable_land"));
    const taxable =
      taxBldg != null || taxLand != null
        ? (taxBldg ?? 0) + (taxLand ?? 0)
        : null;
    const parcel = readAttr(attrs, "parcel_number");
    const site = readAttr(attrs, "location");
    const sale = num(readAttr(attrs, "sale_price"));
    const saleMs = num(readAttr(attrs, "sale_date"));
    const yearBuilt = num(readAttr(attrs, "year_built"));
    const sqft = num(readAttr(attrs, "total_livable_area"));
    const parcelStr = parcel != null ? String(parcel).trim() : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Philadelphia",
        regionCode: "PA",
        parcelId: parcelStr,
        situsAddress: site != null ? String(site).trim() || null : null,
        assessedUsd: market,
        taxableUsd: taxable && taxable > 0 ? taxable : null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: market,
            taxableUsd: taxable && taxable > 0 ? taxable : null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note: "Philadelphia OPA market_value + taxable building/land.",
          },
        ],
        acres: null,
        landUse: (() => {
          const category = readAttr(attrs, "category_code_description");
          if (category != null && String(category).trim()) {
            return String(category).trim();
          }
          const zoning = readAttr(attrs, "zoning");
          return zoning != null && String(zoning).trim()
            ? String(zoning).trim()
            : null;
        })(),
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: sqft && sqft > 0 ? sqft : null,
        lastSalePriceUsd: sale && sale > 1 ? sale : null,
        lastSaleDate:
          saleMs != null && saleMs > 0
            ? new Date(saleMs).toISOString().slice(0, 10)
            : null,
        deedBook: null,
        deedPage: null,
        imapUrl: parcelStr
          ? `https://property.phila.gov/?p=${encodeURIComponent(parcelStr)}`
          : "https://property.phila.gov/",
        imapLabel: "Philadelphia property search",
        method:
          "Address then point query on public Philadelphia opa_properties_public_pde FeatureServer.",
        disclaimer:
          "OPA assessment sketch — not a tax bill. Confirm with the City of Philadelphia for billing.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Philadelphia OPA request failed",
    };
  }
}

async function queryOklahomaCountyByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `UPPER(location) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(
    "https://services8.arcgis.com/euhkr1dAJeQBIjV0/arcgis/rest/services/TaxParcelsPublics_view/FeatureServer/0/query",
  );
  url.searchParams.set("where", where);
  url.searchParams.set(
    "outFields",
    "accountno,pin,PARCELNB_1,location,locationcity,currentassessed,currentmarket,currenttaxable,netassessed,landvalue,acres,SalePrice,saledate,accttype",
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
  const want = `${parts.num} ${stem}`;
  const ranked = [...feats].sort((a, b) => {
    const sa = String(a.attributes.location ?? "").toUpperCase();
    const sb = String(b.attributes.location ?? "").toUpperCase();
    return (sa.startsWith(want) ? 0 : 1) - (sb.startsWith(want) ? 0 : 1);
  });
  return ranked[0]?.attributes ?? null;
}

async function lookupOklahomaCounty(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source =
    "Oklahoma County Tax Parcels Public (ArcGIS Online Assessor view)";
  try {
    const attrs =
      (await queryOklahomaCountyByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        "https://services8.arcgis.com/euhkr1dAJeQBIjV0/arcgis/rest/services/TaxParcelsPublics_view/FeatureServer/0/query",
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Oklahoma County parcel matched this address/point.",
      };
    }
    const assessed = num(readAttr(attrs, "currentassessed"));
    const market = num(readAttr(attrs, "currentmarket"));
    const taxable = num(readAttr(attrs, "currenttaxable")) ?? num(readAttr(attrs, "netassessed"));
    const land = num(readAttr(attrs, "landvalue"));
    const acct = readAttr(attrs, "accountno");
    const pin = readAttr(attrs, "pin") ?? readAttr(attrs, "PARCELNB_1");
    const site = readAttr(attrs, "location");
    const acres = num(readAttr(attrs, "acres"));
    const sale = num(readAttr(attrs, "SalePrice")) ?? num(readAttr(attrs, "saleprice"));
    const saleDateRaw = readAttr(attrs, "saledate") ?? readAttr(attrs, "SaleDate");
    const saleDate = (() => {
      if (saleDateRaw == null) return null;
      if (typeof saleDateRaw === "number" && Number.isFinite(saleDateRaw)) {
        if (saleDateRaw > 1900 && saleDateRaw < 2100) {
          return String(Math.round(saleDateRaw));
        }
        if (saleDateRaw > Date.UTC(1950, 0, 1)) {
          return new Date(saleDateRaw).toISOString().slice(0, 10);
        }
      }
      const s = String(saleDateRaw).trim();
      return s || null;
    })();
    const owner = pickOwnerName(attrs);
    const acctStr = acct != null ? String(acct).trim() : null;
    const saleRow =
      (sale != null && sale > 0) || saleDate
        ? [
            {
              id: "oklahoma-sale",
              dateLabel: saleDate,
              amountUsd: sale != null && sale > 0 ? sale : null,
              grantor: null,
              grantee: owner,
              deedRef: null,
              source: "Oklahoma County TaxParcelsPublics_view SalePrice / saledate",
            },
          ]
        : [];
    return {
      status: "ok",
      source,
      data: {
        county: "Oklahoma",
        regionCode: "OK",
        parcelId: acctStr ?? (pin != null ? String(pin) : null),
        situsAddress: site != null ? String(site).trim() || null : null,
        assessedUsd: assessed && assessed > 0 ? assessed : market,
        taxableUsd: taxable && taxable > 0 ? taxable : null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed && assessed > 0 ? assessed : market,
            taxableUsd: taxable && taxable > 0 ? taxable : null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null
                ? `Land $${land.toLocaleString()} · market $${market?.toLocaleString() ?? "—"} · assessed $${assessed?.toLocaleString() ?? "—"} (OK County public view).`
                : "Oklahoma County Assessor public tax parcel view.",
          },
        ],
        acres,
        landUse: (() => {
          const acctType = readAttr(attrs, "accttype");
          return acctType != null && String(acctType).trim()
            ? String(acctType).trim()
            : null;
        })(),
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: sale && sale > 0 ? sale : null,
        lastSaleDate: saleDate,
        deedBook: null,
        deedPage: null,
        imapUrl: acctStr
          ? `https://okassessor.oklahomacounty.org/?account=${encodeURIComponent(acctStr)}`
          : "https://okassessor.oklahomacounty.org/",
        imapLabel: "Oklahoma County Assessor",
        method:
          "Address then point query on Oklahoma County TaxParcelsPublics_view (SalePrice / saledate + assessed/market).",
        disclaimer:
          "Oklahoma County appraisal sketch — not a tax bill. Confirm with the County Assessor / Treasurer for billing.",
        ownerName: owner,
        legalDescription: pickLegalDescription(attrs),
        ownershipHistory: saleRow.length
          ? saleRow
          : owner
            ? [
                {
                  id: "oklahoma-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Oklahoma County owner fields",
                },
              ]
            : [],
        priorSaleHistory: saleRow,
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Oklahoma County parcel request failed",
    };
  }
}

async function queryMaricopaByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const tokens = parts.name.split(" ").filter(Boolean);
  const stem =
    tokens.find((t) => !/^[NSEW]$/.test(t))?.replace(/'/g, "''") || "";
  if (!stem) return null;
  const dir = tokens.find((t) => /^[NSEW]$/.test(t));
  const whereParts = [
    `PHYSICAL_STREET_NUM='${parts.num.replace(/'/g, "''")}'`,
    `UPPER(PHYSICAL_STREET_NAME) LIKE '%${stem}%'`,
  ];
  if (dir) {
    whereParts.push(`UPPER(PHYSICAL_STREET_DIR)='${dir}'`);
  }
  const where = whereParts.join(" AND ");
  const url = new URL(
    "https://gis.mcassessor.maricopa.gov/arcgis/rest/services/Parcels/MapServer/0/query",
  );
  url.searchParams.set("where", where);
  url.searchParams.set(
    "outFields",
    "APN,APN_DASH,PHYSICAL_ADDRESS,FCV_CUR,FCV_PREV,SALE_PRICE,SALE_DATE,LAND_SIZE,CONST_YEAR,DEED_NUMBER,PUC,CITY_ZONING,LIVING_SPACE",
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "5");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupMaricopa(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Maricopa County Assessor Parcels (public GIS)";
  try {
    const attrs =
      (await queryMaricopaByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        "https://gis.mcassessor.maricopa.gov/arcgis/rest/services/Parcels/MapServer/0/query",
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Maricopa parcel matched this address/point.",
      };
    }
    const fcv = num(readAttr(attrs, "FCV_CUR"));
    const fcvPrev = num(readAttr(attrs, "FCV_PREV"));
    const apn = readAttr(attrs, "APN_DASH") ?? readAttr(attrs, "APN");
    const site = readAttr(attrs, "PHYSICAL_ADDRESS");
    const sale = num(readAttr(attrs, "SALE_PRICE"));
    const saleDate = readAttr(attrs, "SALE_DATE");
    const yearBuilt = num(readAttr(attrs, "CONST_YEAR"));
    const landSize = num(readAttr(attrs, "LAND_SIZE"));
    const apnStr = apn != null ? String(apn).trim() : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Maricopa",
        regionCode: "AZ",
        parcelId: apnStr,
        situsAddress: site != null ? String(site).replace(/\s+/g, " ").trim() : null,
        assessedUsd: fcv,
        taxableUsd: null,
        marketOrJustUsd: fcv,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: fcv,
            taxableUsd: null,
            marketOrJustUsd: fcv,
            taxAmountUsd: null,
            note:
              fcvPrev != null
                ? `Full cash value current $${fcv?.toLocaleString() ?? "—"} · prior $${fcvPrev.toLocaleString()} (Maricopa FCV_CUR).`
                : "Maricopa Assessor FCV_CUR full cash value.",
          },
        ],
        acres: landSize && landSize > 0 ? landSize : null,
        landUse: (() => {
          const pucRaw = readAttr(attrs, "PUC");
          const puc = pucRaw != null ? String(pucRaw).trim() : "";
          if (puc) return `PUC ${puc}`;
          const zoning = readAttr(attrs, "CITY_ZONING");
          return zoning != null &&
            String(zoning).trim() &&
            !/CONTACT LOCAL/i.test(String(zoning))
            ? String(zoning).trim()
            : null;
        })(),
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: (() => {
          const living = num(readAttr(attrs, "LIVING_SPACE"));
          return living && living > 0 ? living : null;
        })(),
        lastSalePriceUsd: sale && sale > 0 ? sale : null,
        lastSaleDate: saleDate != null ? String(saleDate).slice(0, 10) : null,
        deedBook: readAttr(attrs, "DEED_NUMBER") != null ? String(readAttr(attrs, "DEED_NUMBER")) : null,
        deedPage: null,
        imapUrl: apnStr
          ? `https://mcassessor.maricopa.gov/mcs/?q=${encodeURIComponent(apnStr)}`
          : "https://mcassessor.maricopa.gov/",
        imapLabel: "Maricopa County Assessor parcel search",
        method:
          "Address then point query on public Maricopa Assessor Parcels MapServer (SALE_PRICE / SALE_DATE / DEED_NUMBER).",
        disclaimer:
          "Maricopa full cash value sketch — not a tax bill. Confirm with the Assessor / Treasurer for billing.",
        ownerName: pickOwnerName(attrs),
        legalDescription: pickLegalDescription(attrs),
        ownershipHistory: (() => {
          const owner = pickOwnerName(attrs);
          const dateLabel =
            saleDate != null ? String(saleDate).slice(0, 10) : null;
          const amount = sale != null && sale > 0 ? sale : null;
          const deed =
            readAttr(attrs, "DEED_NUMBER") != null
              ? String(readAttr(attrs, "DEED_NUMBER")).trim()
              : null;
          if (!owner && !amount && !dateLabel) return [];
          return [
            {
              id: "maricopa-sale",
              dateLabel,
              amountUsd: amount,
              grantor: null,
              grantee: owner,
              deedRef: deed,
              source: "Maricopa Assessor SALE_PRICE / SALE_DATE / DEED_NUMBER",
            },
          ];
        })(),
        priorSaleHistory: (() => {
          const owner = pickOwnerName(attrs);
          const dateLabel =
            saleDate != null ? String(saleDate).slice(0, 10) : null;
          const amount = sale != null && sale > 0 ? sale : null;
          if (!amount && !dateLabel) return [];
          return [
            {
              id: "maricopa-prior-sale",
              dateLabel,
              amountUsd: amount,
              grantor: null,
              grantee: owner,
              deedRef:
                readAttr(attrs, "DEED_NUMBER") != null
                  ? String(readAttr(attrs, "DEED_NUMBER")).trim()
                  : null,
              source: "Maricopa Assessor SALE_PRICE / SALE_DATE",
            },
          ];
        })(),
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Maricopa parcel request failed",
    };
  }
}

const NASHVILLE_PARCELS_URL =
  "https://maps.nashville.gov/arcgis/rest/services/Cadastral/Parcels/MapServer/0/query";
const NASHVILLE_OUT_FIELDS =
  "APN,STANPAR,PropAddr,PropCity,PropZip,TotlAssd,TotlAppr,LandAppr,ImprAppr,SalePrice,Acres,AssessDate,LUDesc";

async function queryNashvilleByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  const street = address
    .split(",")[0]
    ?.trim()
    .toUpperCase()
    .replace(/\./g, "")
    .replace(/\s+/g, " ");
  if (!street || street.length < 4) return null;
  // Metro PropAddr uses SQ/PL not Square/Plaza (e.g. "1 PUBLIC SQ")
  const abbrevStreet = street
    .replace(/\bSQUARE\b/g, "SQ")
    .replace(/\bPLAZA\b/g, "PL")
    .replace(/\bCIRCLE\b/g, "CIR")
    .replace(/\bAVENUE\b/g, "AVE")
    .replace(/\bSTREET\b/g, "ST")
    .replace(/\bBOULEVARD\b/g, "BLVD")
    .replace(/\bDRIVE\b/g, "DR")
    .replace(/\bROAD\b/g, "RD");
  const candidates: string[] = [];
  for (const form of Array.from(new Set([street, abbrevStreet]))) {
    const safe = form.replace(/'/g, "''");
    candidates.push(`UPPER(PropAddr) = '${safe}'`);
    candidates.push(`UPPER(PropAddr) LIKE '${safe}%'`);
  }
  if (parts) {
    const stem = parts.name
      .split(" ")[0]
      .replace(/\bSQUARE\b/g, "SQ")
      .replace(/\bPLAZA\b/g, "PL")
      .replace(/'/g, "''");
    candidates.push(`UPPER(PropAddr) LIKE '${parts.num} %${stem}%'`);
  }
  // Civic "1 Public Square" — match square/plaza place names without relying on house#
  if (/\b(SQUARE|SQ|PLAZA|PL|CIRCLE|CIR|PARK)\b/.test(abbrevStreet)) {
    const place = abbrevStreet.replace(/^\d+\s+/, "").replace(/'/g, "''");
    candidates.push(`UPPER(PropAddr) LIKE '%${place}%'`);
    const stemPlace = place.split(" ")[0];
    if (stemPlace.length >= 4) {
      candidates.push(`UPPER(PropAddr) LIKE '%${stemPlace}%'`);
    }
  }
  for (const where of candidates) {
    const url = new URL(NASHVILLE_PARCELS_URL);
    url.searchParams.set("where", where);
    url.searchParams.set("outFields", NASHVILLE_OUT_FIELDS);
    url.searchParams.set("returnGeometry", "false");
    url.searchParams.set("resultRecordCount", "5");
    url.searchParams.set("orderByFields", "TotlAppr DESC");
    url.searchParams.set("f", "json");
    const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
    if (!res.ok) continue;
    const json = (await res.json()) as {
      features?: Array<{ attributes: Record<string, unknown> }>;
    };
    const feats = (json.features ?? []).filter((f) => {
      const v =
        num(readAttr(f.attributes, "TotlAppr")) ??
        num(readAttr(f.attributes, "TotlAssd"));
      return v != null && v > 0;
    });
    if (feats[0]) return feats[0].attributes;
  }
  return null;
}

async function lookupNashvilleDavidson(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Metro Nashville / Davidson County Cadastral Parcels";
  try {
    const attrs =
      (await queryNashvilleByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(NASHVILLE_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Nashville / Davidson parcel polygon near this point.",
      };
    }
    const assessed = num(readAttr(attrs, "TotlAssd"));
    const appraised = num(readAttr(attrs, "TotlAppr"));
    const land = num(readAttr(attrs, "LandAppr"));
    const impr = num(readAttr(attrs, "ImprAppr"));
    const apn = readAttr(attrs, "APN") ?? readAttr(attrs, "STANPAR");
    const site = [
      readAttr(attrs, "PropAddr"),
      readAttr(attrs, "PropCity"),
      readAttr(attrs, "PropZip"),
    ]
      .filter((x) => x != null && String(x).trim())
      .join(", ");
    const sale = num(readAttr(attrs, "SalePrice"));
    const acres = num(readAttr(attrs, "Acres")) ?? num(readAttr(attrs, "DeededAcreage"));
    const assessMs = num(readAttr(attrs, "AssessDate"));
    const ownDateMs = num(readAttr(attrs, "OwnDate"));
    const propDateMs = num(readAttr(attrs, "PropDate"));
    const ownDateLabel =
      ownDateMs != null && ownDateMs > 0
        ? new Date(ownDateMs).toISOString().slice(0, 10)
        : propDateMs != null && propDateMs > 0
          ? new Date(propDateMs).toISOString().slice(0, 10)
          : null;
    const owner =
      pickOwnerName(attrs) ||
      (readAttr(attrs, "Owner") != null
        ? String(readAttr(attrs, "Owner")).replace(/\s+/g, " ").trim()
        : null);
    const deedRef =
      readAttr(attrs, "OwnInstr") != null
        ? String(readAttr(attrs, "OwnInstr")).replace(/\s+/g, " ").trim()
        : readAttr(attrs, "PropInstr") != null
          ? String(readAttr(attrs, "PropInstr")).replace(/\s+/g, " ").trim()
          : null;
    const saleRow =
      (sale != null && sale > 0) || ownDateLabel || deedRef
        ? [
            {
              id: "nashville-sale",
              dateLabel: ownDateLabel,
              amountUsd: sale != null && sale > 0 ? sale : null,
              grantor: null,
              grantee: owner,
              deedRef,
              source: "Metro Nashville Owner / SalePrice / OwnInstr",
            },
          ]
        : [];
    return {
      status: "ok",
      source,
      data: {
        county: "Davidson",
        regionCode: "TN",
        parcelId: apn != null ? String(apn).trim() : null,
        situsAddress: site || null,
        assessedUsd: assessed && assessed > 0 ? assessed : appraised,
        taxableUsd: assessed && assessed > 0 ? assessed : null,
        marketOrJustUsd: appraised,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear:
          assessMs != null && assessMs > 0
            ? new Date(assessMs).getUTCFullYear()
            : null,
        history: [
          {
            year:
              assessMs != null && assessMs > 0
                ? new Date(assessMs).getUTCFullYear()
                : null,
            assessedUsd: assessed && assessed > 0 ? assessed : appraised,
            taxableUsd: assessed && assessed > 0 ? assessed : null,
            marketOrJustUsd: appraised,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land appraised $${land?.toLocaleString() ?? "—"} · improvements $${impr?.toLocaleString() ?? "—"} (Metro TotlAppr / TotlAssd).`
                : "Metro Nashville TotlAppr / TotlAssd.",
          },
        ],
        acres,
        landUse: readAttr(attrs, "LUDesc") != null ? String(readAttr(attrs, "LUDesc")) : null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: sale && sale > 0 ? sale : null,
        lastSaleDate: ownDateLabel,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.nashville.gov/departments/assessor",
        imapLabel: "Metro Nashville Assessor",
        method:
          "Address then point query on Metro Nashville Cadastral/Parcels (Owner / OwnDate / SalePrice / OwnInstr / TotlAppr).",
        disclaimer:
          "Davidson County appraisal sketch — not a tax bill. Confirm with Metro Nashville Assessor for billing.",
        ownerName: owner,
        legalDescription: pickLegalDescription(attrs),
        ownershipHistory: saleRow.length
          ? saleRow
          : owner
            ? [
                {
                  id: "nashville-owner",
                  dateLabel: ownDateLabel,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef,
                  source: "Metro Nashville Owner / OwnInstr",
                },
              ]
            : [],
        priorSaleHistory: saleRow,
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Nashville parcel request failed",
    };
  }
}

async function queryDenverByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `UPPER(SITUS_ADDRESS_LINE1) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(
    "https://services1.arcgis.com/zdB7qR0BtYrg0Xpl/arcgis/rest/services/ODC_PROP_PARCELS_A/FeatureServer/245/query",
  );
  url.searchParams.set("where", where);
  url.searchParams.set(
    "outFields",
    "SCHEDNUM,SITUS_ADDRESS_LINE1,SITUS_CITY,SITUS_ZIP,APPRAISED_TOTAL_VALUE,ASSESSED_TOTAL_VALUE_LOCAL,TAXABLE_AMT_LOCAL,SALE_PRICE,SALE_DATE,LAND_AREA,RES_ORIG_YEAR_BUILT,RES_ABOVE_GRADE_AREA,D_CLASS_CN,PROP_CLASS,COM_STRUCTURE_TYPE",
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "5");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupDenver(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "City & County of Denver open parcels (ODC_PROP_PARCELS_A)";
  try {
    const attrs =
      (await queryDenverByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        "https://services1.arcgis.com/zdB7qR0BtYrg0Xpl/arcgis/rest/services/ODC_PROP_PARCELS_A/FeatureServer/245/query",
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Denver parcel matched this address/point.",
      };
    }
    const appraised = num(readAttr(attrs, "APPRAISED_TOTAL_VALUE"));
    const assessed = num(readAttr(attrs, "ASSESSED_TOTAL_VALUE_LOCAL"));
    const taxable = num(readAttr(attrs, "TAXABLE_AMT_LOCAL"));
    const sched = readAttr(attrs, "SCHEDNUM");
    const site = [
      readAttr(attrs, "SITUS_ADDRESS_LINE1"),
      readAttr(attrs, "SITUS_CITY"),
      readAttr(attrs, "SITUS_ZIP"),
    ]
      .filter((x) => x != null && String(x).trim())
      .join(", ");
    const sale = num(readAttr(attrs, "SALE_PRICE"));
    const saleMs = num(readAttr(attrs, "SALE_DATE"));
    const yearBuilt = num(readAttr(attrs, "RES_ORIG_YEAR_BUILT"));
    const sqft = num(readAttr(attrs, "RES_ABOVE_GRADE_AREA"));
    const landArea = num(readAttr(attrs, "LAND_AREA"));
    const schedStr = sched != null ? String(sched).trim() : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Denver",
        regionCode: "CO",
        parcelId: schedStr,
        situsAddress: site || null,
        assessedUsd: assessed && assessed > 0 ? assessed : appraised,
        taxableUsd: taxable && taxable > 0 ? taxable : null,
        marketOrJustUsd: appraised,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed && assessed > 0 ? assessed : appraised,
            taxableUsd: taxable && taxable > 0 ? taxable : null,
            marketOrJustUsd: appraised,
            taxAmountUsd: null,
            note: "Denver APPRAISED_TOTAL_VALUE / ASSESSED_TOTAL_VALUE_LOCAL.",
          },
        ],
        acres: landArea && landArea > 0 ? landArea / 43560 : null,
        landUse: (() => {
          const dClass = readAttr(attrs, "D_CLASS_CN");
          const comType = readAttr(attrs, "COM_STRUCTURE_TYPE");
          const propClass = readAttr(attrs, "PROP_CLASS");
          const parts = [dClass, comType, propClass]
            .filter((x) => x != null && String(x).trim())
            .map((x) => String(x).trim());
          return parts.length ? parts.join(" · ") : null;
        })(),
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: sqft && sqft > 0 ? sqft : null,
        lastSalePriceUsd: sale && sale > 0 ? sale : null,
        lastSaleDate:
          saleMs != null && saleMs > 0
            ? new Date(saleMs).toISOString().slice(0, 10)
            : null,
        deedBook: null,
        deedPage: null,
        imapUrl: schedStr
          ? `https://www.denvergov.org/Property/realproperty/${encodeURIComponent(schedStr)}`
          : "https://www.denvergov.org/Government/Agencies-Departments-Offices/Agencies-Departments-Offices-Directory/Department-of-Finance/Our-Divisions/Assessment-Division",
        imapLabel: "Denver Assessment Division",
        method:
          "Address then point query on Denver ODC_PROP_PARCELS_A (SALE_PRICE / SALE_DATE).",
        disclaimer:
          "Denver appraisal sketch — not a tax bill. Confirm with the Assessment Division for billing.",
        ownerName: pickOwnerName(attrs),
        legalDescription: pickLegalDescription(attrs),
        ownershipHistory: (() => {
          const owner = pickOwnerName(attrs);
          const dateLabel =
            saleMs != null && saleMs > 0
              ? new Date(saleMs).toISOString().slice(0, 10)
              : null;
          const amount = sale != null && sale > 0 ? sale : null;
          if (!owner && !amount && !dateLabel) return [];
          return [
            {
              id: "denver-sale",
              dateLabel,
              amountUsd: amount,
              grantor: null,
              grantee: owner,
              deedRef: null,
              source: "Denver ODC_PROP_PARCELS_A SALE_PRICE / SALE_DATE",
            },
          ];
        })(),
        priorSaleHistory: (() => {
          const owner = pickOwnerName(attrs);
          const dateLabel =
            saleMs != null && saleMs > 0
              ? new Date(saleMs).toISOString().slice(0, 10)
              : null;
          const amount = sale != null && sale > 0 ? sale : null;
          if (!amount && !dateLabel) return [];
          return [
            {
              id: "denver-prior-sale",
              dateLabel,
              amountUsd: amount,
              grantor: null,
              grantee: owner,
              deedRef: null,
              source: "Denver ODC_PROP_PARCELS_A SALE_PRICE / SALE_DATE",
            },
          ];
        })(),
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Denver parcel request failed",
    };
  }
}

const CLARK_NV_GISMO_URL =
  "https://maps.clarkcountynv.gov/arcgis/rest/services/GISMO/AssessorMapv2/FeatureServer/1/query";
const CLARK_NV_AOEXT_URL =
  "https://maps.clarkcountynv.gov/arcgis/rest/services/OpenDoor/AORes_Comm/FeatureServer/2/query";

/** NV assessed (TOTVAL) is 35% of taxable value per NRS 361.225 / AOExtract docs. */
const CLARK_NV_ASSESSMENT_RATIO = 0.35;

async function queryClarkAoextByApn(
  apn: string,
): Promise<Record<string, unknown> | null> {
  const safe = apn.replace(/'/g, "''");
  const url = new URL(CLARK_NV_AOEXT_URL);
  url.searchParams.set("where", `APN='${safe}'`);
  url.searchParams.set(
    "outFields",
    "APN,TOTVAL,LANDVAL,IMPVAL,CEVAL,strno,strdir,strname,strtype,strunit,ASSDYR,TAXDIST",
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "1");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) throw new Error(`Clark aoext_v HTTP ${res.status}`);
  const json = (await res.json()) as {
    error?: { message?: string };
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  if (json.error?.message) throw new Error(`Clark aoext_v: ${json.error.message}`);
  return json.features?.[0]?.attributes ?? null;
}

async function queryClarkAoextByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const street = address
    .split(",")[0]
    ?.trim()
    .toUpperCase()
    .replace(/\./g, "")
    .replace(/\s+/g, " ");
  if (!street) return null;
  const m = street.match(/^(\d+)\s+(?:([NSEW]|NE|NW|SE|SW)\s+)?(.+)$/);
  if (!m) return null;
  const house = m[1];
  const dir = m[2] ?? "";
  let name = m[3]
    .replace(/\b(STREET|ST|AVENUE|AVE|BOULEVARD|BLVD|DRIVE|DR|ROAD|RD|LANE|LN|WAY|COURT|CT|PLACE|PL|CIRCLE|CIR|PARKWAY|PKWY|HIGHWAY|HWY)\b.*$/i, "")
    .trim()
    .replace(/\s+/g, " ");
  // Strip trailing street type tokens already removed; also drop leading dir if duplicated
  name = name.replace(/^(N|S|E|W|NE|NW|SE|SW)\s+/, "").trim();
  if (!name || name.length < 2) return null;
  const nameSafe = name.replace(/'/g, "''");
  const dirClause = dir
    ? ` AND UPPER(TRIM(strdir))='${dir.replace(/'/g, "''")}'`
    : "";
  const url = new URL(CLARK_NV_AOEXT_URL);
  url.searchParams.set(
    "where",
    `strno=${house}${dirClause} AND UPPER(TRIM(strname)) LIKE '${nameSafe}%'`,
  );
  url.searchParams.set(
    "outFields",
    "APN,TOTVAL,LANDVAL,IMPVAL,CEVAL,strno,strdir,strname,strtype,strunit,ASSDYR,TAXDIST",
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("orderByFields", "TOTVAL DESC");
  url.searchParams.set("resultRecordCount", "1");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

function formatClarkSitus(attrs: Record<string, unknown>): string | null {
  const no = readAttr(attrs, "strno");
  const dir = readAttr(attrs, "strdir");
  const name = readAttr(attrs, "strname");
  const typ = readAttr(attrs, "strtype");
  const unit = readAttr(attrs, "strunit");
  const parts = [no, dir, name, typ, unit != null ? `UNIT ${unit}` : null]
    .filter((x) => x != null && String(x).trim())
    .map((x) => String(x).trim());
  return parts.length ? parts.join(" ") : null;
}

async function lookupClarkCountyNv(
  lat: number,
  lng: number,
  address?: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Clark County NV GISMO + OpenDoor aoext_v (public)";
  try {
    const attrs = await queryArcGisPoint<Record<string, unknown>>(
      CLARK_NV_GISMO_URL,
      lat,
      lng,
    );
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Clark County parcel polygon near this point.",
      };
    }
    const apn = readAttr(attrs, "APN");
    const acres =
      num(readAttr(attrs, "ASSR_ACRES")) ?? num(readAttr(attrs, "CALC_ACRES"));
    const apnStr = apn != null ? String(apn).trim() : null;

    let aoext: Record<string, unknown> | null = null;
    let valueJoin: "apn" | "address" | "none" = "none";
    if (apnStr) {
      aoext = await queryClarkAoextByApn(apnStr);
      if (aoext) valueJoin = "apn";
    }
    if (!aoext && address) {
      aoext = await queryClarkAoextByAddress(address);
      if (aoext) valueJoin = "address";
    }

    const totval = aoext ? num(readAttr(aoext, "TOTVAL")) : null;
    const assessed = totval != null && totval > 0 ? Math.round(totval) : null;
    const taxable =
      assessed != null
        ? Math.round(assessed / CLARK_NV_ASSESSMENT_RATIO)
        : null;
    const year = aoext ? num(readAttr(aoext, "ASSDYR")) : null;
    const situs = aoext ? formatClarkSitus(aoext) : null;
    const taxDist =
      readAttr(attrs, "TAX_DIST") ?? (aoext ? readAttr(aoext, "TAXDIST") : null);
    const aoextApn = aoext ? readAttr(aoext, "APN") : null;
    const valueApn =
      aoextApn != null ? String(aoextApn).trim() : null;

    const valuesNote =
      assessed != null
        ? valueJoin === "apn"
          ? "OpenDoor aoext_v TOTVAL (assessed) joined by GISMO APN; taxable/just ≈ TOTVAL÷0.35 (NRS 361.225)."
          : `OpenDoor aoext_v TOTVAL joined by situs address (aoext APN ${valueApn ?? "n/a"}; GISMO APN ${apnStr ?? "n/a"}). Taxable/just ≈ TOTVAL÷0.35.`
        : apnStr
          ? `GISMO APN ${apnStr} has no TOTVAL row in OpenDoor aoext_v — assessed values unavailable on public extract for this parcel.`
          : "Public GISMO APN/acres only; OpenDoor aoext_v TOTVAL unavailable.";

    return {
      status: "ok",
      source,
      data: {
        county: "Clark",
        regionCode: "NV",
        parcelId: apnStr,
        situsAddress: situs,
        assessedUsd: assessed,
        taxableUsd: taxable,
        marketOrJustUsd: taxable,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: year != null && year > 1900 ? Math.round(year) : null,
        history: [
          {
            year: year != null && year > 1900 ? Math.round(year) : null,
            assessedUsd: assessed,
            taxableUsd: taxable,
            marketOrJustUsd: taxable,
            taxAmountUsd: null,
            note: valuesNote,
          },
        ],
        acres,
        landUse: taxDist != null ? `Tax dist ${taxDist}` : null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: apnStr
          ? `https://maps.clarkcountynv.gov/assessor/AssessorParcelDetail/parceldetail.aspx?parcel=${encodeURIComponent(apnStr)}`
          : "https://www.clarkcountynv.gov/government/assessor/property_search/real-property-records",
        imapLabel: "Clark County Assessor parcel detail",
        method:
          assessed != null
            ? "GISMO AssessorMapv2 point → OpenDoor aoext_v TOTVAL (assessed); taxable/just = TOTVAL÷0.35."
            : "Point query on GISMO AssessorMapv2; aoext_v had no TOTVAL for this APN/address.",
        disclaimer:
          assessed != null
            ? "Clark TOTVAL is assessed value (35% of taxable). Taxable/just estimate = TOTVAL÷0.35 — educational, not a tax bill, listing price, or appraisal."
            : "Clark County public GISMO exposes APN/acres; this parcel has no OpenDoor aoext_v TOTVAL. Open Assessor portal for values.",
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Clark County parcel request failed",
    };
  }
}

async function lookupAllegheny(
  lat: number,
  lng: number,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Allegheny County open parcels (+ WPRDC assessment when available)";
  try {
    const attrs = await queryArcGisPoint<Record<string, unknown>>(
      "https://gisdata.alleghenycounty.us/arcgis/rest/services/OPENDATA/Parcels/MapServer/0/query",
      lat,
      lng,
    );
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Allegheny County parcel polygon near this point.",
      };
    }
    const pin = readAttr(attrs, "PIN");
    const pinStr = pin != null ? String(pin).trim() : null;
    const acres = num(readAttr(attrs, "CALCACREAGE"));
    let assessed: number | null = null;
    let market: number | null = null;
    let sale: number | null = null;
    let yearBuilt: number | null = null;
    let site: string | null = null;
    if (pinStr) {
      const applyAssessment = (a: Record<string, unknown>) => {
        assessed = num(a.COUNTYTOTAL) ?? num(a.LOCALTOTAL);
        market = num(a.FAIRMARKETTOTAL);
        sale = num(a.SALEPRICE);
        yearBuilt = num(a.YEARBLT);
        const house = a.PROPERTYHOUSENUM;
        const street = a.PROPERTYADDRESS;
        const city = a.PROPERTYCITY;
        site = [house, street, city]
          .filter((x) => x != null && String(x).trim() && String(x) !== "0")
          .join(" ");
      };
      try {
        const wRes = await fetch(
          `https://tools.wprdc.org/property-api/v0/parcels/${encodeURIComponent(pinStr)}`,
          { next: { revalidate: 86400 } },
        );
        if (wRes.ok) {
          const wJson = (await wRes.json()) as {
            results?: Array<{
              data?: { assessments?: Array<Record<string, unknown>> };
            }>;
          };
          const a = wJson.results?.[0]?.data?.assessments?.[0];
          if (a) applyAssessment(a);
        }
      } catch {
        // Property API flaky (502) — fall through to datastore
      }
      if (assessed == null && market == null) {
        try {
          const filters = encodeURIComponent(JSON.stringify({ PARID: pinStr }));
          const dsRes = await fetch(
            `https://data.wprdc.org/api/3/action/datastore_search?resource_id=65855e14-549e-4992-b5be-d629afc676fa&filters=${filters}&limit=1`,
            { next: { revalidate: 86400 } },
          );
          if (dsRes.ok) {
            const dsJson = (await dsRes.json()) as {
              result?: { records?: Array<Record<string, unknown>> };
            };
            const a = dsJson.result?.records?.[0];
            if (a) applyAssessment(a);
          }
        } catch {
          // WPRDC optional — PIN still useful
        }
      }
    }
    return {
      status: "ok",
      source,
      data: {
        county: "Allegheny",
        regionCode: "PA",
        parcelId: pinStr,
        situsAddress: site,
        assessedUsd: assessed,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note: market != null || assessed != null
              ? "Allegheny open PIN + WPRDC assessment fields when reachable."
              : "Allegheny open PIN/acres; WPRDC assessment unavailable this run.",
          },
        ],
        acres,
        landUse: readAttr(attrs, "MAPBLOCKLOT") != null ? String(readAttr(attrs, "MAPBLOCKLOT")) : null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: null,
        lastSalePriceUsd: sale && sale > 0 ? sale : null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: pinStr
          ? `https://www2.alleghenycounty.us/RealEstate/Search.aspx?ParcelID=${encodeURIComponent(pinStr)}`
          : "https://www.alleghenycounty.us/real-estate/",
        imapLabel: "Allegheny County real estate search",
        method:
          "Point query on Allegheny OPENDATA/Parcels MapServer; WPRDC Property API or datastore assessment join by PARID.",
        disclaimer:
          "Allegheny parcel sketch — not a tax bill. Confirm with the Office of Property Assessments.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Allegheny parcel request failed",
    };
  }
}

const MANATEE_PARCELS_URL =
  "https://www.mymanatee.org/gisits/rest/services/opendata/General/FeatureServer/0/query";

async function queryManateeByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const street = address
    .split(",")[0]
    ?.trim()
    .toUpperCase()
    .replace(/\./g, "")
    .replace(/\s+/g, " ");
  if (!street || street.length < 5) return null;

  // Normalize common street abbreviations for PRIMARY_ADDRESS match
  // (Census returns "AVE A"; Manatee PA stores "AVENUE A").
  const variants = Array.from(
    new Set([
      street,
      street.replace(/\bAVE\b/g, "AVENUE"),
      street.replace(/\bAVENUE\b/g, "AVE"),
      street.replace(/\bST\b/g, "STREET"),
      street.replace(/\bSTREET\b/g, "ST"),
      street.replace(/\bDR\b/g, "DRIVE"),
      street.replace(/\bDRIVE\b/g, "DR"),
      street.replace(/\bBLVD\b/g, "BOULEVARD"),
      street.replace(/\bBOULEVARD\b/g, "BLVD"),
    ]),
  );

  for (const variant of variants) {
    const safe = variant.replace(/'/g, "''");
    const where = `UPPER(PRIMARY_ADDRESS) = '${safe}' OR UPPER(PRIMARY_ADDRESS) LIKE '${safe} %'`;
    const url = new URL(MANATEE_PARCELS_URL);
    url.searchParams.set("where", where);
    url.searchParams.set("outFields", "*");
    url.searchParams.set("returnGeometry", "false");
    url.searchParams.set("resultRecordCount", "1");
    url.searchParams.set("f", "json");
    const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
    if (!res.ok) continue;
    const json = (await res.json()) as {
      features?: Array<{ attributes: Record<string, unknown> }>;
    };
    const attrs = json.features?.[0]?.attributes;
    if (attrs) return attrs;
  }
  return null;
}





const KING_WA_PARCELS_URL =
  "https://services.arcgis.com/Ej0PsM5Aw677QF1W/arcgis/rest/services/PARCEL_ADDRESS_PUB_AREA_3069/FeatureServer/0/query";
const KING_WA_SALES_URL =
  "https://gismaps.kingcounty.gov/arcgis/rest/services/Property/KingCo_PropertyInfo/MapServer/3/query";

type KingSaleRow = {
  id: string;
  dateLabel: string | null;
  amountUsd: number | null;
  grantor: string | null;
  grantee: string | null;
  deedRef: string | null;
  source: string;
};

async function queryKingWaByAddress(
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
  const url = new URL(KING_WA_PARCELS_URL);
  url.searchParams.set(
    "where",
    `UPPER(ADDR_FULL) LIKE '${safe}%' OR UPPER(ADDR_FULL) LIKE '%${safe}%'`,
  );
  url.searchParams.set(
    "outFields",
    "PIN,ADDR_FULL,CTYNAME,ZIP5,APPRLNDVAL,APPR_IMPR,TAX_LNDVAL,TAX_IMPR,KCTP_TAXYR,PREUSE_DESC",
  );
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

/** Public KingCo_PropertyInfo layer 3 — sales in the last 3 years by PIN. */
async function queryKingWaSalesByPin(pin: string): Promise<KingSaleRow[]> {
  const safe = pin.replace(/'/g, "''");
  const url = new URL(KING_WA_SALES_URL);
  url.searchParams.set("where", `PIN='${safe}'`);
  url.searchParams.set(
    "outFields",
    "PIN,SaleDate,SalePrice,Sellername,buyername,RecNumber,RecVolume,RecPage,ExciseTaxNum",
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("orderByFields", "SaleDate DESC");
  url.searchParams.set("resultRecordCount", "12");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return [];
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const out: KingSaleRow[] = [];
  for (const feat of json.features ?? []) {
    const a = feat.attributes;
    const saleMs = num(readAttr(a, "SaleDate"));
    const dateLabel =
      saleMs != null && saleMs > 0
        ? new Date(saleMs).toISOString().slice(0, 10)
        : null;
    const amount = num(readAttr(a, "SalePrice"));
    const grantor =
      readAttr(a, "Sellername") != null
        ? String(readAttr(a, "Sellername")).replace(/\s+/g, " ").trim() || null
        : null;
    const grantee =
      readAttr(a, "buyername") != null
        ? String(readAttr(a, "buyername")).replace(/\s+/g, " ").trim() || null
        : null;
    const rec =
      readAttr(a, "RecNumber") != null
        ? String(readAttr(a, "RecNumber")).trim()
        : null;
    const vol =
      readAttr(a, "RecVolume") != null
        ? String(readAttr(a, "RecVolume")).trim()
        : null;
    const page =
      readAttr(a, "RecPage") != null
        ? String(readAttr(a, "RecPage")).trim()
        : null;
    const deedParts = [
      rec && rec.replace(/\s+/g, "") ? `Rec ${rec.trim()}` : null,
      vol && vol.replace(/\s+/g, "") ? `Vol ${vol.trim()}` : null,
      page && page.replace(/\s+/g, "") ? `Pg ${page.trim()}` : null,
    ].filter(Boolean);
    if (!dateLabel && !(amount != null && amount > 0) && !grantor && !grantee) {
      continue;
    }
    out.push({
      id: `king-sale-${out.length}-${rec ?? dateLabel ?? out.length}`,
      dateLabel,
      amountUsd: amount != null && amount > 0 ? amount : null,
      grantor,
      grantee,
      deedRef: deedParts.length ? deedParts.join(" · ") : null,
      source: "KingCo_PropertyInfo sales last 3 years (Sellername / buyername)",
    });
  }
  return out;
}

async function lookupKingWa(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source =
    "King County WA PARCEL_ADDRESS_PUB + PropertyInfo sales (3yr)";
  try {
    const attrs =
      (await queryKingWaByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(KING_WA_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No King County parcel matched this address/point.",
      };
    }
    const pin = readAttr(attrs, "PIN");
    const parcelIdStr = pin != null ? String(pin).trim() : null;
    const situs = readAttr(attrs, "ADDR_FULL");
    const city = readAttr(attrs, "CTYNAME");
    const zip = readAttr(attrs, "ZIP5");
    const land = num(readAttr(attrs, "APPRLNDVAL"));
    const impr = num(readAttr(attrs, "APPR_IMPR"));
    const market =
      land != null || impr != null
        ? Math.round((land ?? 0) + (impr ?? 0))
        : null;
    const taxLand = num(readAttr(attrs, "TAX_LNDVAL"));
    const taxImpr = num(readAttr(attrs, "TAX_IMPR"));
    const taxable =
      taxLand != null || taxImpr != null
        ? Math.round((taxLand ?? 0) + (taxImpr ?? 0))
        : null;
    const year = num(readAttr(attrs, "KCTP_TAXYR"));
    const landUse = readAttr(attrs, "PREUSE_DESC");
    const situsFull = [situs, city, zip]
      .filter((x) => x != null && String(x).trim())
      .map(String)
      .join(", ");
    const sales = parcelIdStr
      ? await queryKingWaSalesByPin(parcelIdStr)
      : [];
    const latest = sales[0] ?? null;
    const owner =
      pickOwnerName(attrs) ||
      latest?.grantee ||
      null;

    return {
      status: "ok",
      source,
      data: {
        county: "King",
        regionCode: "WA",
        parcelId: parcelIdStr,
        situsAddress: situsFull || null,
        assessedUsd: market,
        taxableUsd: taxable && taxable > 0 ? taxable : market,
        marketOrJustUsd: market && market > 0 ? market : null,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: year != null ? Math.round(year) : null,
        history: [
          {
            year: year != null ? Math.round(year) : null,
            assessedUsd: market,
            taxableUsd: taxable && taxable > 0 ? taxable : market,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              market != null
                ? "King County APPRLNDVAL+APPR_IMPR (appraised market) — educational Assessed Just Value headline; not a listing price."
                : "King County parcel matched; appraised values unavailable on this feature.",
          },
        ],
        acres: null,
        landUse: landUse != null ? String(landUse) : null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: latest?.amountUsd ?? null,
        lastSaleDate: latest?.dateLabel ?? null,
        deedBook: null,
        deedPage: null,
        imapUrl: parcelIdStr
          ? `https://blue.kingcounty.com/Assessor/eRealProperty/Dashboard.aspx?ParcelNbr=${encodeURIComponent(parcelIdStr)}`
          : "https://www.kingcounty.gov/depts/assessor.aspx",
        imapLabel: parcelIdStr
          ? `King County eRealProperty (PIN ${parcelIdStr})`
          : "King County Assessor",
        method:
          "Address on PARCEL_ADDRESS_PUB_AREA; multi-sale deepen via KingCo_PropertyInfo MapServer/3 (last 3 years) by PIN — Sellername/buyername/SalePrice.",
        disclaimer:
          "King County appraised land+improvement values and recorder sales are for public-record education — not a listing price, appraisal quote, or insurance quote. Confirm with the King County Assessor.",
        ownerName: owner,
        legalDescription: pickLegalDescription(attrs),
        ownershipHistory: sales.length
          ? sales
          : owner
            ? [
                {
                  id: "king-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "King County parcel owner fields",
                },
              ]
            : [],
        priorSaleHistory: sales,
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "King County parcel request failed",
    };
  }
}

const MULTNOMAH_OR_TAXLOTS_URL =
  "https://services2.arcgis.com/McQ0OlIABe29rJJy/arcgis/rest/services/Taxlots_(Public)/FeatureServer/3/query";

function normalizeMultnomahStreet(address: string): string | null {
  const street = address
    .split(",")[0]
    ?.trim()
    .toUpperCase()
    .replace(/\./g, "")
    .replace(/\s+/g, " ");
  if (!street || street.length < 5) return null;
  return street
    .replace(/\bAVENUE\b/g, "AVE")
    .replace(/\bSTREET\b/g, "ST")
    .replace(/\bBOULEVARD\b/g, "BLVD")
    .replace(/\bDRIVE\b/g, "DR")
    .replace(/\bROAD\b/g, "RD")
    .replace(/\bLANE\b/g, "LN")
    .replace(/\bCOURT\b/g, "CT")
    .replace(/\bPLACE\b/g, "PL")
    .replace(/\bCIRCLE\b/g, "CIR")
    .replace(/\bPARKWAY\b/g, "PKWY");
}

async function queryMultnomahOrByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const street = normalizeMultnomahStreet(address);
  if (!street) return null;
  const safe = street.replace(/'/g, "''");
  const outFields =
    "TLID,SITEADDR,SITECITY,SITEZIP,TOTALVAL,ASSESSVAL,LANDVAL,BLDGVAL,YEARBUILT,SALEPRICE,BLDGSQFT,A_T_ACRES,LANDUSE,SALEDATE,COUNTY";

  const tryWhere = async (where: string) => {
    let lastErr: string | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const url = new URL(MULTNOMAH_OR_TAXLOTS_URL);
        url.searchParams.set("where", where);
        url.searchParams.set("outFields", outFields);
        url.searchParams.set("returnGeometry", "false");
        url.searchParams.set("resultRecordCount", "1");
        url.searchParams.set("f", "json");
        const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
        if (!res.ok) {
          lastErr = `HTTP ${res.status}`;
          continue;
        }
        const json = (await res.json()) as {
          error?: { message?: string };
          features?: Array<{ attributes: Record<string, unknown> }>;
        };
        if (json.error?.message) {
          lastErr = json.error.message;
          continue;
        }
        return json.features?.[0]?.attributes ?? null;
      } catch (e) {
        lastErr = e instanceof Error ? e.message : "request failed";
      }
    }
    if (lastErr) throw new Error(`Multnomah taxlot query: ${lastErr}`);
    return null;
  };

  // COUNTY='M' = Multnomah in Metro RLIS taxlots (WKID 2913 — plain 4326 point misses without buffer)
  const prefix = await tryWhere(
    `COUNTY='M' AND UPPER(SITEADDR) LIKE '${safe}%'`,
  );
  if (prefix) return prefix;

  const m = street.match(/^(\d+)\s+(.+)$/);
  if (m) {
    const numSafe = m[1].replace(/'/g, "''");
    const restSafe = m[2].replace(/'/g, "''");
    const structured = await tryWhere(
      `COUNTY='M' AND UPPER(SITEADDR) LIKE '${numSafe} ${restSafe}%'`,
    );
    if (structured) return structured;
    // Drop street type for fuzzy ("1234 NW 25TH" vs "1234 NW 25TH AVE")
    const bareRest = restSafe
      .replace(/\b(AVE|ST|BLVD|DR|RD|LN|CT|PL|CIR|PKWY|WAY|HWY)\b\s*$/g, "")
      .trim();
    if (bareRest && bareRest !== restSafe) {
      const bare = await tryWhere(
        `COUNTY='M' AND UPPER(SITEADDR) LIKE '${numSafe} ${bareRest}%'`,
      );
      if (bare) return bare;
    }
  }

  return tryWhere(`COUNTY='M' AND UPPER(SITEADDR) LIKE '%${safe}%'`);
}

async function lookupMultnomahOr(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Oregon Metro RLIS Taxlots (Public) — Multnomah";
  try {
    let attrs = await queryMultnomahOrByAddress(address);
    if (!attrs) {
      // Layer is Oregon State Plane (2913); queryArcGisPoint retries with meter buffers.
      const pointAttrs = await queryArcGisPoint<Record<string, unknown>>(
        MULTNOMAH_OR_TAXLOTS_URL,
        lat,
        lng,
      );
      const countyCode = readAttr(pointAttrs, "COUNTY");
      if (pointAttrs && String(countyCode ?? "").toUpperCase() === "M") {
        attrs = pointAttrs;
      }
    }
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note:
          "No Multnomah County taxlot matched this address/point (Metro RLIS Taxlots_(Public) COUNTY='M'; WKID 2913 buffered point).",
      };
    }
    const tlid = readAttr(attrs, "TLID");
    const tlidStr = tlid != null ? String(tlid).trim() : null;
    const situs = readAttr(attrs, "SITEADDR");
    const city = readAttr(attrs, "SITECITY");
    const zip = readAttr(attrs, "SITEZIP");
    const market = num(readAttr(attrs, "TOTALVAL"));
    const assessed = num(readAttr(attrs, "ASSESSVAL"));
    const yearBuilt = num(readAttr(attrs, "YEARBUILT"));
    const sqft = num(readAttr(attrs, "BLDGSQFT"));
    const acres = num(readAttr(attrs, "A_T_ACRES"));
    const landUse = readAttr(attrs, "LANDUSE");
    const sale = num(readAttr(attrs, "SALEPRICE"));
    const saleDateRaw = readAttr(attrs, "SALEDATE");
    const saleDate =
      saleDateRaw != null && String(saleDateRaw).trim()
        ? String(saleDateRaw).trim()
        : null;
    const owner = pickOwnerName(attrs);
    const situsFull = [situs, city, zip]
      .filter((x) => x != null && String(x).trim())
      .map(String)
      .join(", ");
    const saleRow =
      (sale != null && sale > 100) || saleDate
        ? [
            {
              id: "multnomah-sale",
              dateLabel: saleDate,
              amountUsd: sale != null && sale > 100 ? Math.round(sale) : null,
              grantor: null,
              grantee: owner,
              deedRef: null,
              source: "Metro RLIS SALEPRICE / SALEDATE",
            },
          ]
        : [];

    return {
      status: "ok",
      source,
      data: {
        county: "Multnomah",
        regionCode: "OR",
        parcelId: tlidStr,
        situsAddress: situsFull || null,
        assessedUsd: assessed && assessed > 0 ? Math.round(assessed) : null,
        taxableUsd: assessed && assessed > 0 ? Math.round(assessed) : null,
        marketOrJustUsd: market && market > 0 ? Math.round(market) : null,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed && assessed > 0 ? Math.round(assessed) : null,
            taxableUsd: assessed && assessed > 0 ? Math.round(assessed) : null,
            marketOrJustUsd: market && market > 0 ? Math.round(market) : null,
            taxAmountUsd: null,
            note:
              market != null
                ? "Metro RLIS TOTALVAL (real market) — educational Assessed Just Value headline; ASSESSVAL is taxable assessed. Not a listing price."
                : "Multnomah taxlot matched; TOTALVAL unavailable on this feature.",
          },
        ],
        acres: acres != null && acres > 0 ? acres : null,
        landUse: landUse != null ? String(landUse) : null,
        yearBuilt:
          yearBuilt != null && yearBuilt > 1800 ? Math.round(yearBuilt) : null,
        livingAreaSqft: sqft != null && sqft > 0 ? Math.round(sqft) : null,
        lastSalePriceUsd: sale != null && sale > 100 ? Math.round(sale) : null,
        lastSaleDate: saleDate,
        deedBook: null,
        deedPage: null,
        imapUrl: situs
          ? `https://www.portlandmaps.com/detail/property/${encodeURIComponent(String(situs).replace(/\s+/g, "-"))}/`
          : "https://multco.us/assessment-taxation",
        imapLabel: tlidStr
          ? `PortlandMaps / Multnomah A&T (TLID ${tlidStr})`
          : "Multnomah County Assessment & Taxation",
        method:
          "Address then point query on Oregon Metro RLIS Taxlots_(Public) FeatureServer filtered COUNTY='M' (TOTALVAL / SALEPRICE / SALEDATE).",
        disclaimer:
          "Oregon Metro TOTALVAL/ASSESSVAL are assessment figures — not a listing price, appraisal quote, or insurance quote. Confirm with Multnomah County Assessment & Taxation.",
        ownerName: owner,
        legalDescription: pickLegalDescription(attrs),
        ownershipHistory: saleRow.length
          ? saleRow
          : owner
            ? [
                {
                  id: "multnomah-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Metro RLIS owner fields",
                },
              ]
            : [],
        priorSaleHistory: saleRow,
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note:
        e instanceof Error ? e.message : "Multnomah County taxlot request failed",
    };
  }
}

/** Marion County OR (Salem) — not covered by Portland Metro RLIS Taxlots. */
const MARION_OR_PARCELS_URL =
  "https://services1.arcgis.com/sYGZnQPdJ0azuLyn/arcgis/rest/services/Parcels_OpenDataView/FeatureServer/0/query";

async function queryMarionOrByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const street = address
    .split(",")[0]
    ?.trim()
    .toUpperCase()
    .replace(/\./g, "")
    .replace(/\s+/g, " ");
  if (!street || street.length < 5) return null;
  const m = street.match(/^(\d+)\s+(.+)$/);
  if (!m) return null;
  const house = Number(m[1]);
  if (!Number.isFinite(house)) return null;
  const rest = m[2]
    .replace(/\bAVENUE\b/g, "AVE")
    .replace(/\bSTREET\b/g, "ST")
    .replace(/\bBOULEVARD\b/g, "BLVD")
    .replace(/\bDRIVE\b/g, "DR")
    .replace(/\bROAD\b/g, "RD")
    .trim();
  const restSafe = rest.replace(/'/g, "''");

  const tryWhere = async (where: string) => {
    const url = new URL(MARION_OR_PARCELS_URL);
    url.searchParams.set("where", where);
    url.searchParams.set(
      "outFields",
      "TAXLOT,TAXACCT,STREETNUM,SITUS,SITUSCSZ,CITY,RMVTOTAL,ASSDVAL,YEARBUILT,BLDGAREA,ACRES,PROPCLASS,REFLINK,MAPLINK",
    );
    url.searchParams.set("returnGeometry", "false");
    url.searchParams.set("resultRecordCount", "1");
    url.searchParams.set("f", "json");
    const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      error?: { message?: string };
      features?: Array<{ attributes: Record<string, unknown> }>;
    };
    if (json.error?.message) throw new Error(json.error.message);
    return json.features?.[0]?.attributes ?? null;
  };

  // SITUS is full "555 LIBERTY ST SE" — STREETNUM is numeric house
  const prefix = await tryWhere(
    `STREETNUM=${house} AND UPPER(SITUS) LIKE '${house} ${restSafe}%'`,
  );
  if (prefix) return prefix;

  const bare = restSafe
    .replace(/\b(AVE|ST|BLVD|DR|RD|LN|CT|PL|CIR|PKWY|WAY|HWY)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (bare) {
    const byName = await tryWhere(
      `STREETNUM=${house} AND UPPER(SITUS) LIKE '%${bare}%'`,
    );
    if (byName) return byName;
  }
  return null;
}

async function lookupMarionOr(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Marion County OR Parcels_OpenDataView (Assessor open data)";
  try {
    let attrs = await queryMarionOrByAddress(address);
    if (!attrs) {
      attrs = await queryArcGisPoint<Record<string, unknown>>(
        MARION_OR_PARCELS_URL,
        lat,
        lng,
      );
    }
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Marion County OR parcel matched this address/point.",
      };
    }
    const taxlot = readAttr(attrs, "TAXLOT");
    const taxacct = readAttr(attrs, "TAXACCT");
    const parcelIdStr =
      taxlot != null
        ? String(taxlot).trim()
        : taxacct != null
          ? String(taxacct).trim()
          : null;
    const situs = readAttr(attrs, "SITUS");
    const situsCsz = readAttr(attrs, "SITUSCSZ");
    const rmv = num(readAttr(attrs, "RMVTOTAL"));
    const assessedRaw = num(readAttr(attrs, "ASSDVAL"));
    // Exempt/public parcels may publish ASSDVAL=0 while RMV is populated
    const market = rmv != null && rmv > 0 ? Math.round(rmv) : null;
    const assessed =
      assessedRaw != null && assessedRaw > 0 ? Math.round(assessedRaw) : null;
    const yearBuilt = num(readAttr(attrs, "YEARBUILT"));
    const sqft = num(readAttr(attrs, "BLDGAREA"));
    const acres = num(readAttr(attrs, "ACRES"));
    const propClass = readAttr(attrs, "PROPCLASS");
    const reflink = readAttr(attrs, "REFLINK");
    const situsFull = [situs, situsCsz]
      .filter((x) => x != null && String(x).trim())
      .map(String)
      .join(", ");

    return {
      status: "ok",
      source,
      data: {
        county: "Marion",
        regionCode: "OR",
        parcelId: parcelIdStr,
        situsAddress: situsFull || null,
        assessedUsd: assessed,
        taxableUsd: assessed,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed,
            taxableUsd: assessed,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              market != null
                ? assessed == null
                  ? "Marion OR RMVTOTAL (real market) — ASSDVAL is 0/exempt on this feature; RMV used for Assessed Just Value headline."
                  : "Marion OR RMVTOTAL (real market) / ASSDVAL — educational Assessed Just Value headline; not a listing price."
                : "Marion OR parcel matched; RMVTOTAL unavailable on this feature.",
          },
        ],
        acres: acres != null && acres > 0 ? acres : null,
        landUse: propClass != null ? `Prop class ${propClass}` : null,
        yearBuilt:
          yearBuilt != null && yearBuilt > 1800 ? Math.round(yearBuilt) : null,
        livingAreaSqft: sqft != null && sqft > 0 ? Math.round(sqft) : null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl:
          reflink != null
            ? String(reflink)
            : taxacct != null
              ? `https://mcasr.co.marion.or.us/PropertySummary.aspx?pid=${encodeURIComponent(String(taxacct))}&da=true`
              : "https://www.co.marion.or.us/AO/",
        imapLabel: taxacct
          ? `Marion County OR Assessor (acct ${taxacct})`
          : "Marion County OR Assessor",
        method:
          "Address (STREETNUM+SITUS) then point query on Marion County OR Parcels_OpenDataView (RMVTOTAL → Assessed Just Value).",
        disclaimer:
          "Marion OR RMV/assessed figures are for tax assessment — not a listing price, appraisal quote, or insurance quote. Confirm with Marion County Assessment.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note:
        e instanceof Error ? e.message : "Marion County OR parcel request failed",
    };
  }
}

const FULTON_GA_PARCELS_URL =
  "https://gismaps.fultoncountyga.gov/arcgispub2/rest/services/Tax/Tax_ParcelCurrentDigest_GCS_WGS_1984/MapServer/0/query";

async function queryFultonGaByAddress(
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
  const url = new URL(FULTON_GA_PARCELS_URL);
  url.searchParams.set(
    "where",
    `UPPER(Address) LIKE '${safe}%' OR UPPER(Address) LIKE '%${safe}%'`,
  );
  url.searchParams.set(
    "outFields",
    "ParcelID,TaxYear,Address,TotAssess,LandAssess,ImprAssess,TotAppr,LandAppr,ImprAppr,LUCode,LandAcres,LivUnits",
  );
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

async function lookupFultonGa(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source =
    "Fulton County GA Tax_ParcelCurrentDigest (Assessor open data)";
  try {
    const attrs =
      (await queryFultonGaByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        FULTON_GA_PARCELS_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Fulton County parcel matched this address/point.",
      };
    }
    const parcelId = readAttr(attrs, "ParcelID");
    const parcelIdStr = parcelId != null ? String(parcelId).trim() : null;
    const situs = readAttr(attrs, "Address");
    const assessed = num(readAttr(attrs, "TotAssess"));
    const market = num(readAttr(attrs, "TotAppr"));
    const year = num(readAttr(attrs, "TaxYear"));
    const acres = num(readAttr(attrs, "LandAcres"));
    const landUse = readAttr(attrs, "LUCode");
    const owner =
      pickOwnerName(attrs) ||
      (readAttr(attrs, "Owner") != null
        ? String(readAttr(attrs, "Owner")).replace(/\s+/g, " ").trim()
        : null);

    return {
      status: "ok",
      source,
      data: {
        county: "Fulton",
        regionCode: "GA",
        parcelId: parcelIdStr,
        situsAddress: situs != null ? String(situs) : null,
        assessedUsd: assessed && assessed > 0 ? Math.round(assessed) : null,
        taxableUsd: assessed && assessed > 0 ? Math.round(assessed) : null,
        marketOrJustUsd: market && market > 0 ? Math.round(market) : null,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: year != null ? Math.round(year) : null,
        history: [
          {
            year: year != null ? Math.round(year) : null,
            assessedUsd: assessed && assessed > 0 ? Math.round(assessed) : null,
            taxableUsd: assessed && assessed > 0 ? Math.round(assessed) : null,
            marketOrJustUsd:
              market && market > 0 ? Math.round(market) : null,
            taxAmountUsd: null,
            note:
              market != null
                ? "Fulton TotAppr (appraised fair market) — educational Assessed Just Value headline; TotAssess is ~40% assessed. Digest year may lag."
                : "Fulton parcel matched; appraised values unavailable on this feature.",
          },
        ],
        acres: acres != null && acres > 0 ? acres : null,
        landUse: landUse != null ? String(landUse) : null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: parcelIdStr
          ? `https://qpublic.schneidercorp.com/Application.aspx?AppID=961&LayerID=18811&PageTypeID=4&PageID=8331&KeyValue=${encodeURIComponent(parcelIdStr)}`
          : "https://www.fultonassessor.org/",
        imapLabel: parcelIdStr
          ? `Fulton Assessor / qPublic (Parcel ${parcelIdStr})`
          : "Fulton County Assessor",
        method:
          "Address then point query on Fulton Tax_ParcelCurrentDigest MapServer (Owner / TotAppr / TotAssess). Sale amounts not on this digest layer.",
        disclaimer:
          "Fulton appraised (TotAppr) and assessed (TotAssess) values are for tax assessment — not a listing price, appraisal quote, or insurance quote. Confirm with the Fulton County Board of Assessors; published digest year may lag.",
        ownerName: owner,
        legalDescription: pickLegalDescription(attrs),
        ownershipHistory: owner
          ? [
              {
                id: "fulton-owner",
                dateLabel: null,
                amountUsd: null,
                grantor: null,
                grantee: owner,
                deedRef: null,
                source: "Fulton Tax_ParcelCurrentDigest Owner",
              },
            ]
          : [],
        priorSaleHistory: [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Fulton County parcel request failed",
    };
  }
}

const CHATHAM_GA_PARCELS_URL =
  "https://pub.sagis.org/arcgis/rest/services/OpenData/Parcels/FeatureServer/27/query";
const CHATHAM_GA_OUT_FIELDS =
  "PIN,PropAddress_Full,PropAddress_Num,PropAddress_PreDir,PropAddress_StreetName,PropAddress_StreetType,FairMarketValue,FMV_Land,FMV_Building,Total_Assessment,Property_Use,Land_Use_1,Commercial_Cat,Acres,YearBuilt,Sale_Price,Sale_YY,Sale_MM,Sale_DD";

async function queryChathamGaByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const tokens = parts.name.split(" ").filter(Boolean);
  const dir = tokens.find((t) => /^[NSEW]$/.test(t));
  const stem =
    tokens.find((t) => !/^[NSEW]$/.test(t))?.replace(/'/g, "''") || "";
  if (!stem) return null;
  const whereParts = [
    `PropAddress_Num='${parts.num.replace(/'/g, "''")}'`,
    `UPPER(PropAddress_StreetName) LIKE '%${stem}%'`,
  ];
  if (dir) {
    whereParts.push(`UPPER(PropAddress_PreDir)='${dir}'`);
  }
  const url = new URL(CHATHAM_GA_PARCELS_URL);
  url.searchParams.set("where", whereParts.join(" AND "));
  url.searchParams.set("outFields", CHATHAM_GA_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "5");
  url.searchParams.set("orderByFields", "FairMarketValue DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

function chathamGaLandUse(attrs: Record<string, unknown>): string | null {
  const propUse = readAttr(attrs, "Property_Use");
  if (propUse != null && String(propUse).trim()) {
    return `Property use ${String(propUse).trim()}`;
  }
  const cat = readAttr(attrs, "Commercial_Cat");
  if (cat != null && String(cat).trim()) {
    const c = String(cat).trim();
    if (/^RES$/i.test(c)) return "Residential";
    return `Commercial category ${c}`;
  }
  const landUse = readAttr(attrs, "Land_Use_1");
  return landUse != null && String(landUse).trim()
    ? String(landUse).trim()
    : null;
}

async function lookupChathamGa(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Chatham County GA / SAGIS Parcel Digest (OpenData)";
  try {
    const attrs =
      (await queryChathamGaByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        CHATHAM_GA_PARCELS_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Chatham County / Savannah parcel matched this address/point.",
      };
    }
    const pin = readAttr(attrs, "PIN");
    const pinStr = pin != null ? String(pin).trim() : null;
    const situs = readAttr(attrs, "PropAddress_Full");
    const market = num(readAttr(attrs, "FairMarketValue"));
    const assessed = num(readAttr(attrs, "Total_Assessment"));
    const acres = num(readAttr(attrs, "Acres"));
    const yearBuilt = num(readAttr(attrs, "YearBuilt"));
    const sale = num(readAttr(attrs, "Sale_Price"));
    const sy = num(readAttr(attrs, "Sale_YY"));
    const sm = num(readAttr(attrs, "Sale_MM"));
    const sd = num(readAttr(attrs, "Sale_DD"));
    const saleDate =
      sy != null && sm != null && sd != null && sy > 1900
        ? `${Math.round(sy)}-${String(Math.round(sm)).padStart(2, "0")}-${String(Math.round(sd)).padStart(2, "0")}`
        : null;
    const marketUsd = market != null && market > 0 ? Math.round(market) : null;
    const assessedUsd =
      assessed != null && assessed > 0 ? Math.round(assessed) : null;
    const owner = pickOwnerName(attrs);
    const saleUsd = sale != null && sale > 100 ? Math.round(sale) : null;
    const saleRow =
      saleUsd != null || saleDate
        ? [
            {
              id: "chatham-sale",
              dateLabel: saleDate,
              amountUsd: saleUsd,
              grantor: null,
              grantee: owner,
              deedRef: null,
              source: "Chatham/SAGIS Sale_Price / Sale_YY-MM-DD",
            },
          ]
        : [];

    return {
      status: "ok",
      source,
      data: {
        county: "Chatham",
        regionCode: "GA",
        parcelId: pinStr,
        situsAddress: situs != null ? String(situs).trim() : null,
        assessedUsd: assessedUsd ?? marketUsd,
        taxableUsd: assessedUsd,
        marketOrJustUsd: marketUsd,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: 2025,
        history: [
          {
            year: 2025,
            assessedUsd: assessedUsd ?? marketUsd,
            taxableUsd: assessedUsd,
            marketOrJustUsd: marketUsd,
            taxAmountUsd: null,
            note:
              marketUsd != null
                ? "Chatham/SAGIS FairMarketValue (Parcel Digest) — educational Assessed Just Value headline; not a listing price."
                : "Chatham parcel matched; FairMarketValue unavailable on this feature.",
          },
        ],
        acres: acres != null && acres > 0 ? acres : null,
        landUse: chathamGaLandUse(attrs),
        yearBuilt: yearBuilt && yearBuilt > 1800 ? Math.round(yearBuilt) : null,
        livingAreaSqft: null,
        lastSalePriceUsd: saleUsd,
        lastSaleDate: saleDate,
        deedBook: null,
        deedPage: null,
        imapUrl: pinStr
          ? `https://www.chathamcountyga.gov/`
          : "https://pub.sagis.org/",
        imapLabel: pinStr
          ? `Chatham / SAGIS parcel ${pinStr}`
          : "Chatham County SAGIS Parcel Digest",
        method:
          "Address (PropAddress_Num + StreetName) then point query on SAGIS OpenData Parcels FeatureServer/27 (FairMarketValue + Sale_Price).",
        disclaimer:
          "Chatham/SAGIS Parcel Digest values are for tax assessment education — not a listing price, appraisal, or insurance quote. Confirm with the Chatham County Board of Assessors.",
        ownerName: owner,
        legalDescription: pickLegalDescription(attrs),
        ownershipHistory: saleRow.length
          ? saleRow
          : owner
            ? [
                {
                  id: "chatham-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Chatham/SAGIS owner fields",
                },
              ]
            : [],
        priorSaleHistory: saleRow,
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Chatham County parcel request failed",
    };
  }
}

const FRANKLIN_OH_PARCELS_URL =
  "https://gis.franklincountyohio.gov/hosting/rest/services/ParcelFeatures/Parcel_Features_WebMercator/FeatureServer/0/query";

async function queryFranklinOhByAddress(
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
  const url = new URL(FRANKLIN_OH_PARCELS_URL);
  url.searchParams.set(
    "where",
    `UPPER(SITEADDRESS) LIKE '${safe}%' OR UPPER(SITEADDRESS) LIKE '%${safe}%'`,
  );
  url.searchParams.set(
    "outFields",
    "PARCELID,SITEADDRESS,ZIPCD,TOTVALUEBASE,CNTTXBLVAL,SALEPRICE,SALEDATE,ACRES,RESFLRAREA,RESYRBLT,CLASSDSCRP",
  );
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

async function lookupFranklinOh(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Franklin County OH Auditor Parcel_Features (WebMercator)";
  try {
    const attrs =
      (await queryFranklinOhByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(FRANKLIN_OH_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Franklin County (Columbus) parcel matched this address/point.",
      };
    }
    const parcelId = readAttr(attrs, "PARCELID");
    const parcelIdStr = parcelId != null ? String(parcelId).trim() : null;
    const situs = readAttr(attrs, "SITEADDRESS");
    const zip = readAttr(attrs, "ZIPCD");
    const market = num(readAttr(attrs, "TOTVALUEBASE"));
    const taxable = num(readAttr(attrs, "CNTTXBLVAL"));
    const sale = num(readAttr(attrs, "SALEPRICE"));
    const saleDateRaw = attrs.SALEDATE;
    let saleDate: string | null = null;
    if (typeof saleDateRaw === "number" && Number.isFinite(saleDateRaw) && saleDateRaw > 0) {
      try {
        saleDate = new Date(saleDateRaw).toISOString().slice(0, 10);
      } catch {
        saleDate = null;
      }
    }
    const acres = num(readAttr(attrs, "ACRES"));
    const sqft = num(readAttr(attrs, "RESFLRAREA"));
    const yearBuilt = num(readAttr(attrs, "RESYRBLT"));
    const landUse = readAttr(attrs, "CLASSDSCRP");
    const owner = pickOwnerName(attrs);
    const saleUsd = sale != null && sale > 100 ? sale : null;
    const situsFull =
      situs != null
        ? `${String(situs)}${zip != null ? `, ${String(zip)}` : ""}`
        : null;
    const saleRow =
      saleUsd != null || saleDate
        ? [
            {
              id: "franklin-sale",
              dateLabel: saleDate,
              amountUsd: saleUsd,
              grantor: null,
              grantee: owner,
              deedRef: null,
              source: "Franklin Auditor SALEPRICE / SALEDATE",
            },
          ]
        : [];

    return {
      status: "ok",
      source,
      data: {
        county: "Franklin",
        regionCode: "OH",
        parcelId: parcelIdStr,
        situsAddress: situsFull,
        assessedUsd: market,
        taxableUsd: taxable,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: market,
            taxableUsd: taxable,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              market != null
                ? "Franklin TOTVALUEBASE (auditor base total / market value) — educational Assessed Just Value headline; not a listing price."
                : "Franklin parcel matched; TOTVALUEBASE unavailable on this feature.",
          },
        ],
        acres,
        landUse: landUse != null ? String(landUse) : null,
        yearBuilt: yearBuilt != null ? Math.round(yearBuilt) : null,
        livingAreaSqft: sqft,
        lastSalePriceUsd: saleUsd,
        lastSaleDate: saleDate,
        deedBook: null,
        deedPage: null,
        imapUrl: parcelIdStr
          ? `https://property.franklincountyauditor.com/_web/search/commonsearch.aspx?mode=parid`
          : "https://www.franklincountyauditor.com/",
        imapLabel: parcelIdStr
          ? `Franklin County Auditor (parcel ${parcelIdStr})`
          : "Franklin County Auditor",
        method:
          "Address then point query on Franklin Auditor Parcel_Features_WebMercator (SITEADDRESS / TOTVALUEBASE / SALEPRICE).",
        disclaimer:
          "Franklin TOTVALUEBASE is auditor market/base total for tax purposes — not a listing price, appraisal, or insurance quote. Confirm with the Franklin County Auditor.",
        ownerName: owner,
        legalDescription: pickLegalDescription(attrs),
        ownershipHistory: saleRow.length
          ? saleRow
          : owner
            ? [
                {
                  id: "franklin-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Franklin Auditor owner fields",
                },
              ]
            : [],
        priorSaleHistory: saleRow,
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Franklin County parcel request failed",
    };
  }
}

/** Hamilton County OH (Cincinnati) BOR parcel polygons — market + sale + taxes. */
const HAMILTON_OH_PARCELS_URL =
  "https://services8.arcgis.com/YU1yCuZZBuqsMM2h/arcgis/rest/services/Parcel_Poly_BOR_20241022/FeatureServer/0/query";
const HAMILTON_OH_OUT_FIELDS =
  "PARCELID,OWNNM1,OWNNM2,OWNER48,PREVOWN1,PREVOWN2,Property_Address,ADDRNO,ADDRST,ADDRSF,LGLDS1,LGLDS2,LGLDS3,MKT_TOTAL_VAL,Current_Market_Val,MKTLND,MKTIMP,SALDAT,SALAMT,ANNUAL_TAXES,TAXES_PAID,BOOK,PAGE";

function hamiltonOhSaleDate(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw) && raw > Date.UTC(1950, 0, 1)) {
    return new Date(raw).toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  return s ? s.slice(0, 10) : null;
}

async function queryHamiltonOhByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `ADDRNO='${parts.num}' AND UPPER(ADDRST) LIKE '%${stem}%'`;
  const url = new URL(HAMILTON_OH_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", HAMILTON_OH_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "Current_Market_Val DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupHamiltonOh(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Hamilton County OH BOR Parcel_Poly (market + sale + taxes)";
  try {
    const attrs =
      (await queryHamiltonOhByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        HAMILTON_OH_PARCELS_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Hamilton County OH parcel matched this address/point.",
      };
    }
    const market =
      num(readAttr(attrs, "Current_Market_Val")) ??
      num(readAttr(attrs, "MKT_TOTAL_VAL"));
    const land = num(readAttr(attrs, "MKTLND"));
    const impr = num(readAttr(attrs, "MKTIMP"));
    const taxAmt = num(readAttr(attrs, "ANNUAL_TAXES"));
    const parcelId =
      readAttr(attrs, "PARCELID") != null
        ? String(readAttr(attrs, "PARCELID")).trim()
        : null;
    const situs =
      readAttr(attrs, "Property_Address") != null
        ? `${String(readAttr(attrs, "Property_Address")).replace(/\s+/g, " ").trim()}, OH`
        : null;
    const owner =
      pickOwnerName(attrs) ||
      [readAttr(attrs, "OWNNM1"), readAttr(attrs, "OWNNM2"), readAttr(attrs, "OWNER48")]
        .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
        .filter(Boolean)
        .join("; ") ||
      null;
    const legal =
      pickLegalDescription(attrs) ||
      ["LGLDS1", "LGLDS2", "LGLDS3"]
        .map((k) => readAttr(attrs, k))
        .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
        .filter(Boolean)
        .join(" ") ||
      null;
    const saleDate = hamiltonOhSaleDate(readAttr(attrs, "SALDAT"));
    const sale = num(readAttr(attrs, "SALAMT"));
    const prev =
      readAttr(attrs, "PREVOWN1") != null
        ? String(readAttr(attrs, "PREVOWN1")).replace(/\s+/g, " ").trim()
        : null;
    const book = readAttr(attrs, "BOOK");
    const page = readAttr(attrs, "PAGE");
    const deedRef =
      book || page
        ? `Book ${book != null ? String(book) : "—"}/${page != null ? String(page) : "—"}`
        : null;
    const sales =
      saleDate || (sale != null && sale > 0) || prev || owner
        ? [
            {
              id: "hamilton-oh-sale",
              dateLabel: saleDate,
              amountUsd: sale != null && sale > 0 ? sale : null,
              grantor: prev,
              grantee: owner,
              deedRef,
              source: "Hamilton OH BOR SALDAT / SALAMT / PREVOWN1",
            },
          ]
        : [];
    return {
      status: "ok",
      source,
      data: {
        county: "Hamilton",
        regionCode: "OH",
        parcelId,
        situsAddress: situs,
        assessedUsd: market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: taxAmt != null && taxAmt > 0 ? taxAmt : null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: taxAmt != null && taxAmt > 0 ? taxAmt : null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · impr $${impr?.toLocaleString() ?? "—"} (Hamilton Current_Market_Val).`
                : "Hamilton County Current_Market_Val — educational, not a listing price.",
          },
        ],
        acres: null,
        landUse: null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: sale != null && sale > 0 ? sale : null,
        lastSaleDate: saleDate,
        deedBook: book != null ? String(book) : null,
        deedPage: page != null ? String(page) : null,
        imapUrl: "https://www.hamiltoncountyauditor.org/",
        imapLabel: parcelId
          ? `Hamilton OH Auditor (${parcelId})`
          : "Hamilton County OH Auditor",
        method:
          "Address (ADDRNO + ADDRST) then point query on Hamilton BOR Parcel_Poly (market, sale, previous owner, annual taxes).",
        disclaimer:
          "Hamilton OH auditor market/sale/tax fields are educational public records — not a listing price or payoff quote. Confirm with the Hamilton County Auditor.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: sales,
        priorSaleHistory: saleDate || (sale != null && sale > 0) ? sales : [],
        taxPaymentHistory:
          taxAmt != null && taxAmt > 0
            ? [
                {
                  id: "hamilton-oh-tax",
                  year: null,
                  amountUsd: taxAmt,
                  status: "published",
                  paidDateLabel: null,
                  source: "Hamilton OH BOR ANNUAL_TAXES",
                },
              ]
            : [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Hamilton County OH parcel request failed",
    };
  }
}

const HENNEPIN_PARCELS_URL =
  "https://gis.hennepin.us/arcgis/rest/services/HennepinData/LAND_PROPERTY/MapServer/1/query";
/** Legacy Met Council extract — point fallback only if county layer misses. */
const HENNEPIN_METC_PARCELS_URL =
  "https://arcgis.metc.state.mn.us/data1/rest/services/parcels/Parcels_2025/FeatureServer/3/query";

async function queryHennepinByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const street = address
    .split(",")[0]
    ?.trim()
    .toUpperCase()
    .replace(/\./g, "")
    .replace(/\s+/g, " ");
  if (!street || street.length < 5) return null;
  const m = street.match(/^(\d+)\s+(?:([NSEW]|NE|NW|SE|SW)\s+)?(.+)$/i);
  if (!m) return null;
  const houseNo = Number(m[1]);
  if (!Number.isFinite(houseNo)) return null;
  const name = (m[3] ?? "")
    .toUpperCase()
    .replace(/\s+(STREET|ST|AVENUE|AVE|BOULEVARD|BLVD|ROAD|RD|DRIVE|DR|LANE|LN|COURT|CT|WAY|PLACE|PL|PARKWAY|PKWY)$/i, "")
    .trim();
  if (!name) return null;
  const safe = name.replace(/'/g, "''");
  const url = new URL(HENNEPIN_PARCELS_URL);
  url.searchParams.set(
    "where",
    `HOUSE_NO=${houseNo} AND UPPER(STREET_NM) LIKE '%${safe}%'`,
  );
  url.searchParams.set(
    "outFields",
    "PID,HOUSE_NO,STREET_NM,MUNIC_NM,ZIP_CD,OWNER_NM,TAXPAYER_NM,MKT_VAL_TOT,TAXABLE_VAL_TOT,TAX_TOT,SALE_DATE,SALE_PRICE,SALE_CODE_NAME,BUILD_YR,PARCEL_AREA,METES_BNDS1,METES_BNDS2,METES_BNDS3,METES_BNDS4,PR_TYP_NM1",
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "3");
  url.searchParams.set("orderByFields", "MKT_VAL_TOT DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

function formatEpochSaleDate(v: unknown): string | null {
  if (typeof v === "number" && Number.isFinite(v) && v > 1e11) {
    try {
      return new Date(v).toISOString().slice(0, 10);
    } catch {
      return null;
    }
  }
  if (typeof v === "string" && v.trim()) {
    const s = v.trim();
    // Hennepin county layer uses YYYYMM
    const ym = s.match(/^(\d{4})(\d{2})$/);
    if (ym) {
      const yyyy = Number(ym[1]);
      const mm = Number(ym[2]);
      if (yyyy >= 1950 && yyyy <= 2100 && mm >= 1 && mm <= 12) {
        return `${yyyy}-${String(mm).padStart(2, "0")}-01`;
      }
    }
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    return s;
  }
  return null;
}

async function lookupHennepin(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Hennepin County LAND_PROPERTY parcels (gis.hennepin.us)";
  try {
    const attrs =
      (await queryHennepinByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        HENNEPIN_PARCELS_URL,
        lat,
        lng,
      )) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        HENNEPIN_METC_PARCELS_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Hennepin County parcel matched this address/point.",
      };
    }
    // County layer uses PID; Met Council fallback uses COUNTY_PIN / EMV_TOTAL.
    const pin =
      readAttr(attrs, "PID") ?? readAttr(attrs, "COUNTY_PIN");
    const parcelIdStr = pin != null ? String(pin).trim() : null;
    const situs =
      [
        readAttr(attrs, "HOUSE_NO") ?? readAttr(attrs, "ANUMBER"),
        readAttr(attrs, "STREET_NM") ??
          [
            readAttr(attrs, "ST_PRE_DIR"),
            readAttr(attrs, "ST_NAME"),
            readAttr(attrs, "ST_POS_TYP"),
          ]
            .filter((x) => x != null && String(x).trim())
            .join(" "),
        readAttr(attrs, "MUNIC_NM") ?? readAttr(attrs, "CTU_NAME"),
        readAttr(attrs, "ZIP_CD") ?? readAttr(attrs, "ZIP"),
      ]
        .filter((x) => x != null && String(x).trim())
        .map((x) => String(x).replace(/\s+/g, " ").trim())
        .join(" ") || null;
    const emv =
      numVal(readAttr(attrs, "MKT_VAL_TOT")) ??
      numVal(readAttr(attrs, "EMV_TOTAL"));
    const taxable =
      numVal(readAttr(attrs, "TAXABLE_VAL_TOT")) ?? emv;
    const sale =
      numVal(readAttr(attrs, "SALE_PRICE")) ??
      numVal(readAttr(attrs, "SALE_VALUE"));
    const saleDate = formatEpochSaleDate(attrs.SALE_DATE);
    const yearBuilt =
      numVal(readAttr(attrs, "BUILD_YR")) ??
      numVal(readAttr(attrs, "YEAR_BUILT"));
    const sqft = numVal(readAttr(attrs, "FIN_SQ_FT"));
    const acres =
      numVal(readAttr(attrs, "ACRES_POLY")) ??
      (() => {
        const area = numVal(readAttr(attrs, "PARCEL_AREA"));
        return area != null && area > 0 ? area / 43560 : null;
      })();
    const taxAmt =
      numVal(readAttr(attrs, "TAX_TOT")) ??
      numVal(readAttr(attrs, "TOTAL_TAX"));
    const landUse =
      readAttr(attrs, "PR_TYP_NM1") ?? readAttr(attrs, "USECLASS1");
    const owner =
      pickOwnerName(attrs) ||
      (readAttr(attrs, "OWNER_NM") != null
        ? String(readAttr(attrs, "OWNER_NM")).replace(/\s+/g, " ").trim()
        : null) ||
      (readAttr(attrs, "TAXPAYER_NM") != null
        ? String(readAttr(attrs, "TAXPAYER_NM")).replace(/\s+/g, " ").trim()
        : null);
    const legal =
      pickLegalDescription(attrs) ||
      [1, 2, 3, 4]
        .map((i) => readAttr(attrs, `METES_BNDS${i}`))
        .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
        .filter(Boolean)
        .join(" ") ||
      null;
    const saleRow =
      (sale != null && sale > 100) || saleDate
        ? [
            {
              id: "hennepin-sale",
              dateLabel: saleDate,
              amountUsd: sale != null && sale > 100 ? sale : null,
              grantor: null as null,
              grantee: owner,
              deedRef: null as null,
              source:
                readAttr(attrs, "SALE_CODE_NAME") != null
                  ? `Hennepin SALE_PRICE / SALE_DATE (${String(readAttr(attrs, "SALE_CODE_NAME")).trim()})`
                  : "Hennepin SALE_PRICE / SALE_DATE",
            },
          ]
        : [];

    return {
      status: "ok",
      source,
      data: {
        county: "Hennepin",
        regionCode: "MN",
        parcelId: parcelIdStr,
        situsAddress: situs,
        assessedUsd: emv,
        taxableUsd: taxable,
        marketOrJustUsd: emv,
        taxAmountUsd: taxAmt,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: emv,
            taxableUsd: taxable,
            marketOrJustUsd: emv,
            taxAmountUsd: taxAmt,
            note:
              emv != null
                ? "Hennepin MKT_VAL_TOT / TAX_TOT — educational public tax records, not a listing price."
                : "Hennepin parcel matched; market value unavailable on this feature.",
          },
        ],
        acres,
        landUse: landUse != null ? String(landUse).replace(/\s+/g, " ").trim() : null,
        yearBuilt: yearBuilt != null ? Math.round(yearBuilt) : null,
        livingAreaSqft: sqft && sqft > 0 ? sqft : null,
        lastSalePriceUsd: sale && sale > 100 ? sale : null,
        lastSaleDate: saleDate,
        deedBook: null,
        deedPage: null,
        imapUrl: parcelIdStr
          ? `https://gis.hennepin.us/property/`
          : "https://gis.hennepin.us/property/",
        imapLabel: parcelIdStr
          ? `Hennepin Property Map (PID ${parcelIdStr})`
          : "Hennepin County Property Map",
        method:
          "Address (HOUSE_NO + STREET_NM) then point on Hennepin LAND_PROPERTY County Parcels; Met Council Parcels_2025 point fallback.",
        disclaimer:
          "Hennepin market/taxable values and sale fields are educational public records — not a listing price or insurance quote. Confirm with Hennepin County Property Tax.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: saleRow.length
          ? saleRow
          : owner
            ? [
                {
                  id: "hennepin-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Hennepin OWNER_NM / TAXPAYER_NM",
                },
              ]
            : [],
        priorSaleHistory: saleRow,
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Hennepin parcel request failed",
    };
  }
}

/** Local alias so inserted block can call existing num() helper. */
function numVal(v: unknown): number | null {
  return num(v);
}

const MILWAUKEE_PARCELS_URL =
  "https://lio.milwaukeecountywi.gov/arcgis/rest/services/PropertyInfo/Parcels_w_Officials/FeatureServer/0/query";

async function queryMilwaukeeByAddress(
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
  const url = new URL(MILWAUKEE_PARCELS_URL);
  url.searchParams.set(
    "where",
    `UPPER(Parcel_Addr) LIKE '${safe}%' OR UPPER(Parcel_Addr) LIKE '%${safe}%'`,
  );
  url.searchParams.set(
    "outFields",
    "Taxkey,Parcel_Addr,AssessedValue,Fair_Mkt_Val,LandValue,ImpValue,Tax_Yr,Acres,Parcel_Info_Link,Net_Tax,Zoning_Desc",
  );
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

async function lookupMilwaukee(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Milwaukee County Parcels_w_Officials (LIO)";
  try {
    const attrs =
      (await queryMilwaukeeByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(MILWAUKEE_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Milwaukee County parcel matched this address/point.",
      };
    }
    const taxkey = readAttr(attrs, "Taxkey");
    const parcelIdStr = taxkey != null ? String(taxkey).trim() : null;
    const situs = readAttr(attrs, "Parcel_Addr");
    const fairRaw = num(readAttr(attrs, "Fair_Mkt_Val"));
    const assessedRaw = num(readAttr(attrs, "AssessedValue"));
    const landRaw = num(readAttr(attrs, "LandValue"));
    const impRaw = num(readAttr(attrs, "ImpValue"));
    // Tax-exempt / public parcels often publish literal 0 — treat as unavailable, not $0 just value.
    const fair = fairRaw != null && fairRaw > 0 ? Math.round(fairRaw) : null;
    const assessed =
      assessedRaw != null && assessedRaw > 0 ? Math.round(assessedRaw) : null;
    const landImp =
      landRaw != null || impRaw != null
        ? Math.round((landRaw ?? 0) + (impRaw ?? 0))
        : null;
    const landImpPositive = landImp != null && landImp > 0 ? landImp : null;
    const just = fair ?? assessed ?? landImpPositive;
    const year = num(readAttr(attrs, "Tax_Yr"));
    const acres = num(readAttr(attrs, "Acres"));
    const taxAmtRaw = num(readAttr(attrs, "Net_Tax"));
    const taxAmt = taxAmtRaw != null && taxAmtRaw > 0 ? Math.round(taxAmtRaw) : null;
    const landUse = readAttr(attrs, "Zoning_Desc");
    const imap = readAttr(attrs, "Parcel_Info_Link");
    const zeroPublished =
      (fairRaw === 0 || assessedRaw === 0) && just == null;

    return {
      status: "ok",
      source,
      data: {
        county: "Milwaukee",
        regionCode: "WI",
        parcelId: parcelIdStr,
        situsAddress: situs != null ? String(situs) : null,
        assessedUsd: assessed,
        taxableUsd: assessed,
        marketOrJustUsd: just,
        taxAmountUsd: taxAmt,
        taxAmountEstimated: false,
        valuationYear: year != null ? Math.round(year) : null,
        history: [
          {
            year: year != null ? Math.round(year) : null,
            assessedUsd: assessed,
            taxableUsd: assessed,
            marketOrJustUsd: just,
            taxAmountUsd: taxAmt,
            note: zeroPublished
              ? "Milwaukee LIO publishes Fair_Mkt_Val/AssessedValue = 0 (common for tax-exempt / public parcels) — Assessed Just Value withheld."
              : just != null
                ? "Milwaukee Fair_Mkt_Val (fallback AssessedValue / Land+Imp) — educational Assessed Just Value headline; not a listing price."
                : "Milwaukee parcel matched; fair market / assessed value unavailable on this feature.",
          },
        ],
        acres,
        landUse: landUse != null ? String(landUse) : null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl:
          imap != null
            ? String(imap)
            : parcelIdStr
              ? `https://assessments.milwaukee.gov/searchresults.asp?searchparcel=${encodeURIComponent(parcelIdStr)}`
              : "https://lio.milwaukeecountywi.gov/",
        imapLabel: "Milwaukee County / City assessment parcel card",
        method:
          "Address then point query on Milwaukee County LIO Parcels_w_Officials FeatureServer (Fair_Mkt_Val / AssessedValue; zeros treated as unavailable).",
        disclaimer:
          "Milwaukee fair market / assessed values are for tax purposes — not a listing price, appraisal, or insurance quote. Confirm with Milwaukee County / City Assessor.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Milwaukee parcel request failed",
    };
  }
}

const MARION_INDY_PARCELS_URL =
  "https://gis.indy.gov/server/rest/services/Common/CommonlyUsedLayers/MapServer/0/query";

async function queryMarionIndyByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const street = address
    .split(",")[0]
    ?.trim()
    .toUpperCase()
    .replace(/\./g, "")
    .replace(/\s+/g, " ");
  if (!street || street.length < 5) return null;
  const m = street.match(/^(\d+)\s+(?:([NSEW])\s+)?(.+?)(?:\s+(ST|STREET|AVE|AVENUE|BLVD|RD|ROAD|DR|DRIVE|LN|LANE|CT|COURT|WAY|PL|PLACE))?$/i);
  if (!m) return null;
  const num = m[1];
  const pre = m[2]?.toUpperCase() ?? "";
  // Drop trailing suffix words if still present
  const name = (m[3] ?? "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s+(STREET|ST|AVENUE|AVE|BOULEVARD|BLVD|ROAD|RD|DRIVE|DR|LANE|LN|COURT|CT|WAY|PLACE|PL)$/i, "")
    .trim();
  if (!name) return null;
  const safeName = name.replace(/'/g, "''");
  const whereParts = [`STNUMBER='${num}'`, `UPPER(STREET_NAME) LIKE '%${safeName}%'`];
  if (pre) whereParts.push(`PRE_DIR='${pre}'`);
  const url = new URL(MARION_INDY_PARCELS_URL);
  url.searchParams.set("where", whereParts.join(" AND "));
  url.searchParams.set(
    "outFields",
    "PARCEL_C,STNUMBER,PRE_DIR,STREET_NAME,SUFFIX,FULL_STNAME,CITY,ZIPCODE,ASSESSORYEAR_TOTALAV,ASSESSORYEAR_LANDTOTAL,ASSESSORYEAR_IMPTOTAL,ACREAGE,PROPERTY_CLASS,ESTSQFT",
  );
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

async function lookupMarionIndy(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Marion County / Indy GIS parcels (Assessor TOTALAV)";
  try {
    const attrs =
      (await queryMarionIndyByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(MARION_INDY_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Marion County (Indianapolis) parcel matched this address/point.",
      };
    }
    const parcelId = readAttr(attrs, "PARCEL_C");
    const parcelIdStr = parcelId != null ? String(parcelId).trim() : null;
    const stNum = readAttr(attrs, "STNUMBER");
    const fullSt = readAttr(attrs, "FULL_STNAME");
    const city = readAttr(attrs, "CITY");
    const zip = readAttr(attrs, "ZIPCODE");
    const situs = [stNum, fullSt, city, zip]
      .filter((x) => x != null && String(x).trim())
      .map(String)
      .join(" ");
    const totalAv = num(readAttr(attrs, "ASSESSORYEAR_TOTALAV"));
    const acres = num(readAttr(attrs, "ACREAGE"));
    const landUse = readAttr(attrs, "PROPERTY_CLASS");
    const sqft = num(readAttr(attrs, "ESTSQFT"));
    const just = totalAv != null && totalAv > 0 ? totalAv : null;

    return {
      status: "ok",
      source,
      data: {
        county: "Marion",
        regionCode: "IN",
        parcelId: parcelIdStr,
        situsAddress: situs || null,
        assessedUsd: just,
        taxableUsd: just,
        marketOrJustUsd: just,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: just,
            taxableUsd: just,
            marketOrJustUsd: just,
            taxAmountUsd: null,
            note:
              just != null
                ? "Marion/Indy ASSESSORYEAR_TOTALAV (assessor total assessed value) — educational Assessed Just Value headline; not a listing price."
                : "Marion parcel matched; TOTALAV unavailable or zero on this feature.",
          },
        ],
        acres,
        landUse: landUse != null ? String(landUse) : null,
        yearBuilt: null,
        livingAreaSqft: sqft,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: parcelIdStr
          ? `https://maps.indy.gov/Assessor/`
          : "https://maps.indy.gov/",
        imapLabel: parcelIdStr
          ? `Indy / Marion Assessor (parcel ${parcelIdStr})`
          : "Indy / Marion Assessor maps",
        method:
          "Address then point query on Indy CommonlyUsedLayers parcels MapServer (ASSESSORYEAR_TOTALAV).",
        disclaimer:
          "Marion County TOTALAV is county assessor assessed value for tax purposes — not a listing price, appraisal, or insurance quote. Confirm with the Marion County Assessor.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Marion County parcel request failed",
    };
  }
}

const WAKE_PARCELS_URL =
  "https://maps.wake.gov/arcgis/rest/services/Property/Parcels/MapServer/0/query";

async function queryWakeByAddress(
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
  const url = new URL(WAKE_PARCELS_URL);
  url.searchParams.set(
    "where",
    `UPPER(SITE_ADDRESS) LIKE '${safe}%' OR UPPER(SITE_ADDRESS) LIKE '%${safe}%'`,
  );
  url.searchParams.set(
    "outFields",
    "PIN_NUM,REID,SITE_ADDRESS,OWNER,OWNERSHIP,TOTAL_VALUE_ASSD,LAND_VAL,BLDG_VAL,TOTSALPRICE,SALE_DATE,YEAR_BUILT,HEATEDAREA,DEED_ACRES,DEED_BOOK,DEED_PAGE,DEED_DATE,CITY_DECODE,TYPE_USE_DECODE,LAND_CLASS_DECODE,TYPE_AND_USE,LAND_CLASS",
  );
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

function formatWakeSaleDate(v: unknown): string | null {
  if (typeof v === "number" && Number.isFinite(v) && v > 1e11) {
    try {
      return new Date(v).toISOString().slice(0, 10);
    } catch {
      return null;
    }
  }
  if (typeof v === "string" && v.trim()) {
    const s = v.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (m) {
      return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    }
    return s;
  }
  return null;
}

const MECK_NC_PARCELS_URL =
  "https://meckgis.mecklenburgcountync.gov/server/rest/services/TaxParcel_camadata/FeatureServer/0/query";

async function queryMeckNcByAddress(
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
  const outFields =
    "parcelid,pid,nc_pin,totalvalue,totmarkval,totlandval,totalbldgval,saleprice,saledate,address,streetnumber,streetname,loccity,zipcode,yearid,yearbuilt,heatedarea,gisacres,landuse_description,deed_book,deed_page";

  const tryWhere = async (where: string) => {
    let lastErr: string | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const url = new URL(MECK_NC_PARCELS_URL);
        url.searchParams.set("where", where);
        url.searchParams.set("outFields", outFields);
        url.searchParams.set("returnGeometry", "false");
        url.searchParams.set("resultRecordCount", "1");
        url.searchParams.set("f", "json");
        const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
        if (!res.ok) {
          lastErr = `HTTP ${res.status}`;
          continue;
        }
        const json = (await res.json()) as {
          error?: { message?: string };
          features?: Array<{ attributes: Record<string, unknown> }>;
        };
        if (json.error?.message) {
          lastErr = json.error.message;
          continue;
        }
        return json.features?.[0]?.attributes ?? null;
      } catch (e) {
        // Host must be meckgis.mecklenburgcountync.gov (maps.mecknc.gov → ENOTFOUND)
        lastErr = e instanceof Error ? e.message : "request failed";
      }
    }
    if (lastErr) throw new Error(`Mecklenburg camadata query: ${lastErr}`);
    return null;
  };

  // Prefer situs prefix match (avoids "%100 N TRYON%" false hits via point fallback only)
  const prefix = await tryWhere(`UPPER(address) LIKE '${safe}%'`);
  if (prefix) return prefix;

  const m = street.match(/^(\d+)\s+(.+)$/);
  if (m) {
    const numSafe = m[1].replace(/'/g, "''");
    const nameSafe = m[2].replace(/'/g, "''");
    const structured = await tryWhere(
      `streetnumber='${numSafe}' AND UPPER(streetname) LIKE '${nameSafe}%'`,
    );
    if (structured) return structured;
    // Directional streetnames are stored without leading N/S/E/W (e.g. TRYON ST)
    const bare = nameSafe.replace(/^(N|S|E|W|NE|NW|SE|SW)\s+/, "");
    if (bare !== nameSafe) {
      const bareHit = await tryWhere(
        `streetnumber='${numSafe}' AND UPPER(streetname) LIKE '${bare}%'`,
      );
      if (bareHit) return bareHit;
    }
  }
  return null;
}

function formatMeckSaleDate(raw: unknown): string | null {
  const n = num(raw);
  if (n == null || n <= 0) return null;
  // Mecklenburg CAMA often publishes epoch milliseconds
  const ms = n > 1e12 ? n : n > 1e9 ? n * 1000 : null;
  if (ms == null) return String(raw);
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getUTCFullYear();
  if (y < 1900 || y > 2100) return null;
  return d.toISOString().slice(0, 10);
}

async function lookupMeckNc(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Mecklenburg County NC TaxParcel_camadata (Assessor open data)";
  try {
    const attrs =
      (await queryMeckNcByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        MECK_NC_PARCELS_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note:
          "No Mecklenburg County parcel matched this address/point (meckgis TaxParcel_camadata).",
      };
    }
    const parcelId = readAttr(attrs, "parcelid") ?? readAttr(attrs, "pid");
    const parcelIdStr = parcelId != null ? String(parcelId).trim() : null;
    const pin = readAttr(attrs, "nc_pin");
    const situs = readAttr(attrs, "address");
    const market =
      num(readAttr(attrs, "totmarkval")) ?? num(readAttr(attrs, "totalvalue"));
    const assessed = num(readAttr(attrs, "totalvalue"));
    const year = num(readAttr(attrs, "yearid"));
    const yearBuilt = num(readAttr(attrs, "yearbuilt"));
    const heated = num(readAttr(attrs, "heatedarea"));
    const acres = num(readAttr(attrs, "gisacres"));
    const landUse = readAttr(attrs, "landuse_description");
    const sale = num(readAttr(attrs, "saleprice"));
    const saleDate = formatMeckSaleDate(attrs.saledate);
    const deedBook = readAttr(attrs, "deed_book");
    const deedPage = readAttr(attrs, "deed_page");

    return {
      status: "ok",
      source,
      data: {
        county: "Mecklenburg",
        regionCode: "NC",
        parcelId: parcelIdStr,
        situsAddress: situs != null ? String(situs) : null,
        assessedUsd: assessed && assessed > 0 ? Math.round(assessed) : null,
        taxableUsd: assessed && assessed > 0 ? Math.round(assessed) : null,
        marketOrJustUsd: market && market > 0 ? Math.round(market) : null,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: year != null ? Math.round(year) : null,
        history: [
          {
            year: year != null ? Math.round(year) : null,
            assessedUsd: assessed && assessed > 0 ? Math.round(assessed) : null,
            taxableUsd: assessed && assessed > 0 ? Math.round(assessed) : null,
            marketOrJustUsd: market && market > 0 ? Math.round(market) : null,
            taxAmountUsd: null,
            note:
              market != null
                ? "Mecklenburg totmarkval/totalvalue (CAMA) — educational Assessed Just Value headline; not a listing price."
                : "Mecklenburg parcel matched; assessed values unavailable on this feature.",
          },
        ],
        acres: acres != null && acres > 0 ? acres : null,
        landUse: landUse != null ? String(landUse) : null,
        yearBuilt: yearBuilt != null && yearBuilt > 1800 ? Math.round(yearBuilt) : null,
        livingAreaSqft: heated != null && heated > 0 ? Math.round(heated) : null,
        lastSalePriceUsd: sale != null && sale > 100 ? Math.round(sale) : null,
        lastSaleDate: saleDate,
        deedBook: deedBook != null ? String(deedBook) : null,
        deedPage: deedPage != null ? String(deedPage) : null,
        imapUrl: pin
          ? `https://property.spatialest.com/nc/mecklenburg/#/property/${encodeURIComponent(String(pin))}`
          : parcelIdStr
            ? `https://property.spatialest.com/nc/mecklenburg/#/property/${encodeURIComponent(parcelIdStr)}`
            : "https://www.mecknc.gov/AssessorsOffice",
        imapLabel: pin
          ? `Mecklenburg Spatialest (PIN ${pin})`
          : "Mecklenburg County Assessor",
        method:
          "Address then point query on Mecklenburg TaxParcel_camadata FeatureServer (totmarkval/totalvalue → Assessed Just Value).",
        disclaimer:
          "Mecklenburg CAMA total/market values are for tax assessment — not a listing price, appraisal quote, or insurance quote. Confirm with the Mecklenburg County Assessor.",
        ownerName: pickOwnerName(attrs),
        legalDescription: pickLegalDescription(attrs),
        ownershipHistory: (() => {
          const owner = pickOwnerName(attrs);
          const deedRef =
            deedBook != null || deedPage != null
              ? `OR ${deedBook != null ? String(deedBook) : "—"}/${deedPage != null ? String(deedPage) : "—"}`
              : null;
          if ((sale != null && sale > 100) || saleDate || deedRef) {
            return [
              {
                id: "meck-sale",
                dateLabel: saleDate,
                amountUsd: sale != null && sale > 100 ? Math.round(sale) : null,
                grantor: null,
                grantee: owner,
                deedRef,
                source: "Mecklenburg saleprice / saledate / deed_book/page",
              },
            ];
          }
          return owner
            ? [
                {
                  id: "meck-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Mecklenburg CAMA owner fields",
                },
              ]
            : [];
        })(),
        priorSaleHistory: (() => {
          const owner = pickOwnerName(attrs);
          if ((sale != null && sale > 100) || saleDate) {
            return [
              {
                id: "meck-prior-sale",
                dateLabel: saleDate,
                amountUsd: sale != null && sale > 100 ? Math.round(sale) : null,
                grantor: null,
                grantee: owner,
                deedRef:
                  deedBook != null || deedPage != null
                    ? `OR ${deedBook != null ? String(deedBook) : "—"}/${deedPage != null ? String(deedPage) : "—"}`
                    : null,
                source: "Mecklenburg saleprice / saledate",
              },
            ];
          }
          return [];
        })(),
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note:
        e instanceof Error ? e.message : "Mecklenburg County parcel request failed",
    };
  }
}

async function lookupWake(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Wake County Property/Parcels (Revenue GIS)";
  try {
    const attrs =
      (await queryWakeByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(WAKE_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Wake County parcel matched this address/point.",
      };
    }
    const pin = readAttr(attrs, "PIN_NUM");
    const reid = readAttr(attrs, "REID");
    const parcelIdStr =
      (pin != null ? String(pin).trim() : null) ||
      (reid != null ? String(reid).trim() : null);
    const situs = readAttr(attrs, "SITE_ADDRESS");
    const assessed = num(readAttr(attrs, "TOTAL_VALUE_ASSD"));
    const sale = num(readAttr(attrs, "TOTSALPRICE"));
    const saleDate =
      formatWakeSaleDate(attrs.SALE_DATE) ||
      formatWakeSaleDate(attrs.DEED_DATE);
    const yearBuilt = num(readAttr(attrs, "YEAR_BUILT"));
    const heated = num(readAttr(attrs, "HEATEDAREA"));
    const acres = num(readAttr(attrs, "DEED_ACRES"));
    const deedBook = readAttr(attrs, "DEED_BOOK");
    const deedPage = readAttr(attrs, "DEED_PAGE");
    const owner =
      pickOwnerName(attrs) ||
      (readAttr(attrs, "OWNER") != null
        ? String(readAttr(attrs, "OWNER")).replace(/\s+/g, " ").trim()
        : null) ||
      (readAttr(attrs, "OWNERSHIP") != null
        ? String(readAttr(attrs, "OWNERSHIP")).replace(/\s+/g, " ").trim()
        : null);
    const deedRef =
      deedBook != null || deedPage != null
        ? `OR ${deedBook != null ? String(deedBook).trim() : "—"}/${deedPage != null ? String(deedPage).trim() : "—"}`
        : null;
    const saleRow =
      (sale != null && sale > 100) || saleDate || deedRef
        ? [
            {
              id: "wake-sale",
              dateLabel: saleDate,
              amountUsd: sale != null && sale > 100 ? sale : null,
              grantor: null as null,
              grantee: owner,
              deedRef,
              source: "Wake TOTSALPRICE / SALE_DATE / DEED_BOOK/PAGE",
            },
          ]
        : [];

    return {
      status: "ok",
      source,
      data: {
        county: "Wake",
        regionCode: "NC",
        parcelId: parcelIdStr,
        situsAddress: situs != null ? String(situs) : null,
        assessedUsd: assessed,
        taxableUsd: assessed,
        marketOrJustUsd: assessed,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed,
            taxableUsd: assessed,
            marketOrJustUsd: assessed,
            taxAmountUsd: null,
            note:
              assessed != null
                ? "Wake TOTAL_VALUE_ASSD (county assessed value) — educational Assessed Just Value headline; not a listing price."
                : "Wake parcel matched; TOTAL_VALUE_ASSD unavailable on this feature.",
          },
        ],
        acres,
        landUse: (() => {
          const landClass = readAttr(attrs, "LAND_CLASS_DECODE");
          if (landClass != null && String(landClass).trim()) {
            return String(landClass).trim();
          }
          const typeUse = readAttr(attrs, "TYPE_USE_DECODE");
          return typeUse != null && String(typeUse).trim()
            ? String(typeUse).trim()
            : null;
        })(),
        yearBuilt: yearBuilt != null ? Math.round(yearBuilt) : null,
        livingAreaSqft: heated,
        lastSalePriceUsd: sale && sale > 100 ? sale : null,
        lastSaleDate: saleDate,
        deedBook: deedBook != null ? String(deedBook) : null,
        deedPage: deedPage != null ? String(deedPage) : null,
        imapUrl: parcelIdStr
          ? `https://services.wake.gov/realestate/Account.asp?id=${encodeURIComponent(String(reid ?? pin))}`
          : "https://www.wake.gov/departments-government/tax-administration",
        imapLabel: "Wake County Real Estate / Tax Administration",
        method:
          "Address then point query on Wake Property/Parcels MapServer (OWNER, TOTAL_VALUE_ASSD, TOTSALPRICE/SALE_DATE, deed book/page).",
        disclaimer:
          "Wake TOTAL_VALUE_ASSD is county assessed value for tax purposes — not a listing price, appraisal, or insurance quote. Confirm with Wake County Tax Administration.",
        ownerName: owner,
        legalDescription: pickLegalDescription(attrs),
        ownershipHistory: saleRow.length
          ? saleRow
          : owner
            ? [
                {
                  id: "wake-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef,
                  source: "Wake OWNER / OWNERSHIP",
                },
              ]
            : [],
        priorSaleHistory: saleRow,
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Wake County parcel request failed",
    };
  }
}

const CUYAHOGA_PARCELS_FS =
  "https://gis.cuyahogacounty.gov/server/rest/services/CCFO/Parcel_Fabric_Taxparcels/FeatureServer/0/query";
const CUYAHOGA_PARCELS_TABLE =
  "https://gis.cuyahogacounty.gov/server/rest/services/CCFO/Parcel_Fabric_Taxparcels/FeatureServer/1/query";

const CUYAHOGA_OUT_FIELDS =
  "parcel_id,par_addr_all,tax_market_total,tax_assessed_total,homestead_assessed_value,homestead_market_value,parcel_year,last_transfer_date,last_sales_amount,parcel_acreage,parcel_owner,certified_tax_total,tax_luc_description,prop_class_desc,zoning_use,total_com_use_area";

function cuyahogaHasValues(attrs: Record<string, unknown> | null | undefined): boolean {
  if (!attrs) return false;
  const market = num(readAttr(attrs, "tax_market_total"));
  const assessed = num(readAttr(attrs, "tax_assessed_total"));
  const certified = num(readAttr(attrs, "certified_tax_total"));
  const homestead = num(readAttr(attrs, "homestead_market_value"));
  return (
    (market != null && market > 0) ||
    (assessed != null && assessed > 0) ||
    (certified != null && certified > 0) ||
    (homestead != null && homestead > 0)
  );
}

function pickCuyahogaAttrs(
  feats: Array<{ attributes: Record<string, unknown> }>,
): Record<string, unknown> | null {
  const withId = feats.filter((f) => {
    const id = readAttr(f.attributes, "parcel_id");
    return id != null && String(id).trim() !== "";
  });
  const valued = withId.filter((f) => cuyahogaHasValues(f.attributes));
  const pool = valued.length > 0 ? valued : withId;
  if (pool.length === 0) return null;
  pool.sort(
    (a, b) =>
      (num(b.attributes.tax_market_total) ?? 0) -
      (num(a.attributes.tax_market_total) ?? 0),
  );
  return pool[0]?.attributes ?? null;
}

async function queryCuyahogaByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const street = address
    .split(",")[0]
    ?.trim()
    .toUpperCase()
    .replace(/\./g, "")
    .replace(/\s+/g, " ");
  if (!street || street.length < 5) return null;
  // Drop trailing N/S/E/W so "601 Lakeside Ave E" matches "601 LAKESIDE AVE"
  const stripped = street.replace(/\s+[NSEW]$/g, "").trim();
  const candidates = Array.from(new Set([street, stripped])).filter(
    (s) => s.length >= 5,
  );
  for (const candidate of candidates) {
    const safe = candidate.replace(/'/g, "''");
    const where = `UPPER(par_addr_all) LIKE '${safe}%' OR UPPER(par_addr_all) LIKE '%${safe}%'`;
    const url = new URL(CUYAHOGA_PARCELS_TABLE);
    url.searchParams.set("where", where);
    url.searchParams.set("outFields", CUYAHOGA_OUT_FIELDS);
    url.searchParams.set("returnGeometry", "false");
    url.searchParams.set("resultRecordCount", "5");
    url.searchParams.set("orderByFields", "tax_market_total DESC");
    url.searchParams.set("f", "json");
    const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
    if (!res.ok) continue;
    const json = (await res.json()) as {
      features?: Array<{ attributes: Record<string, unknown> }>;
    };
    const picked = pickCuyahogaAttrs(json.features ?? []);
    if (picked && cuyahogaHasValues(picked)) return picked;
    if (picked) {
      // Exact tax-exempt hit — keep trying other candidate forms, then nearby
      const nearby = await queryCuyahogaValuedNearPoint(null, null);
      if (nearby) return nearby;
      // Fall through to point / nearby after loop
      if (candidate === candidates[candidates.length - 1]) return picked;
    }
  }
  return null;
}

/** When city-hall / ROW parcels are $0, pull nearest valued neighbor. */
async function queryCuyahogaValuedNearPoint(
  lat: number | null,
  lng: number | null,
): Promise<Record<string, unknown> | null> {
  if (lat == null || lng == null) return null;
  for (const distance of ["75", "200", "500"]) {
    const url = new URL(CUYAHOGA_PARCELS_FS);
    url.searchParams.set("geometry", `${lng},${lat}`);
    url.searchParams.set("geometryType", "esriGeometryPoint");
    url.searchParams.set("inSR", "4326");
    url.searchParams.set("spatialRel", "esriSpatialRelIntersects");
    url.searchParams.set("distance", distance);
    url.searchParams.set("units", "esriSRUnit_Meter");
    url.searchParams.set("outFields", CUYAHOGA_OUT_FIELDS);
    url.searchParams.set("returnGeometry", "false");
    url.searchParams.set("resultRecordCount", "10");
    url.searchParams.set("orderByFields", "tax_market_total DESC");
    url.searchParams.set("f", "json");
    const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
    if (!res.ok) continue;
    const json = (await res.json()) as {
      features?: Array<{ attributes: Record<string, unknown> }>;
    };
    const picked = pickCuyahogaAttrs(json.features ?? []);
    if (picked && cuyahogaHasValues(picked)) return picked;
  }
  return null;
}

async function queryCuyahogaByPoint(
  lat: number,
  lng: number,
): Promise<Record<string, unknown> | null> {
  // Layer often returns an empty shell polygon first — require parcel_id / values.
  for (const distance of ["0", "50", "150", "400"]) {
    const url = new URL(CUYAHOGA_PARCELS_FS);
    url.searchParams.set("geometry", `${lng},${lat}`);
    url.searchParams.set("geometryType", "esriGeometryPoint");
    url.searchParams.set("inSR", "4326");
    url.searchParams.set("spatialRel", "esriSpatialRelIntersects");
    if (distance !== "0") {
      url.searchParams.set("distance", distance);
      url.searchParams.set("units", "esriSRUnit_Meter");
    }
    url.searchParams.set("outFields", CUYAHOGA_OUT_FIELDS);
    url.searchParams.set("returnGeometry", "false");
    url.searchParams.set("resultRecordCount", "10");
    url.searchParams.set("orderByFields", "tax_market_total DESC");
    url.searchParams.set("f", "json");
    const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
    if (!res.ok) continue;
    const json = (await res.json()) as {
      features?: Array<{ attributes: Record<string, unknown> }>;
    };
    const picked = pickCuyahogaAttrs(json.features ?? []);
    if (picked && cuyahogaHasValues(picked)) return picked;
    if (picked) {
      const nearby = await queryCuyahogaValuedNearPoint(lat, lng);
      if (nearby) return nearby;
      return picked;
    }
  }
  return queryCuyahogaValuedNearPoint(lat, lng);
}

function formatCuyahogaSaleDate(v: unknown): string | null {
  if (typeof v === "number" && Number.isFinite(v) && v > 1e11) {
    try {
      return new Date(v).toISOString().slice(0, 10);
    } catch {
      return null;
    }
  }
  if (typeof v === "string" && v.trim()) return v.trim();
  return null;
}

async function lookupCuyahoga(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Cuyahoga County Parcel Fabric (Fiscal Officer GIS)";
  try {
    let attrs =
      (await queryCuyahogaByAddress(address)) ||
      (await queryCuyahogaByPoint(lat, lng));
    // City hall / ROW often $0 — prefer nearest valued neighbor for Assessed Just Value
    if (attrs && !cuyahogaHasValues(attrs)) {
      attrs = (await queryCuyahogaValuedNearPoint(lat, lng)) || attrs;
    }

    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Cuyahoga County parcel matched this address/point.",
      };
    }

    const parcelId = readAttr(attrs, "parcel_id");
    const parcelIdStr = parcelId != null ? String(parcelId).trim() : null;
    const situs = readAttr(attrs, "par_addr_all");
    const marketRaw = num(readAttr(attrs, "tax_market_total"));
    const assessedRaw = num(readAttr(attrs, "tax_assessed_total"));
    const certified = num(readAttr(attrs, "certified_tax_total"));
    const homestead = num(readAttr(attrs, "homestead_market_value"));
    const market =
      marketRaw != null && marketRaw > 0
        ? marketRaw
        : homestead != null && homestead > 0
          ? homestead
          : null;
    const assessed =
      assessedRaw != null && assessedRaw > 0
        ? assessedRaw
        : certified != null && certified > 0
          ? certified
          : null;
    const year = num(readAttr(attrs, "parcel_year"));
    const acres = num(readAttr(attrs, "parcel_acreage"));
    const sale = num(readAttr(attrs, "last_sales_amount"));
    const saleDate = formatCuyahogaSaleDate(attrs.last_transfer_date);

    return {
      status: "ok",
      source,
      data: {
        county: "Cuyahoga",
        regionCode: "OH",
        parcelId: parcelIdStr,
        situsAddress: situs != null ? String(situs) : null,
        assessedUsd: assessed,
        taxableUsd: assessed,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: year != null ? Math.round(year) : null,
        history: [
          {
            year: year != null ? Math.round(year) : null,
            assessedUsd: assessed,
            taxableUsd: assessed,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              market != null
                ? "Cuyahoga tax_market_total (assessor market/just equivalent) — educational, not a listing price."
                : "Cuyahoga parcel matched; tax_market_total unavailable or $0 (tax-exempt) on this feature.",
          },
        ],
        acres,
        landUse: (() => {
          const luc = readAttr(attrs, "tax_luc_description");
          if (luc != null && String(luc).trim()) return String(luc).trim();
          const zoning = readAttr(attrs, "zoning_use");
          if (zoning != null && String(zoning).trim()) return String(zoning).trim();
          const propClass = readAttr(attrs, "prop_class_desc");
          return propClass != null && String(propClass).trim()
            ? String(propClass).trim()
            : null;
        })(),
        yearBuilt: null,
        livingAreaSqft: (() => {
          const com = num(readAttr(attrs, "total_com_use_area"));
          return com && com > 0 ? com : null;
        })(),
        lastSalePriceUsd: sale && sale > 100 ? sale : null,
        lastSaleDate: saleDate,
        deedBook: null,
        deedPage: null,
        imapUrl: parcelIdStr
          ? `https://myplace.cuyahogacounty.us/`
          : "https://myplace.cuyahogacounty.us/",
        imapLabel: parcelIdStr
          ? `Cuyahoga MyPlace (parcel ${parcelIdStr})`
          : "Cuyahoga County MyPlace",
        method:
          "Address (strip trailing N/S/E/W) then buffered point on Cuyahoga CCFO Parcel_Fabric_Taxparcels; skip empty shells; $0 tax-exempt falls back to nearest valued neighbor (par_addr_all / tax_market_total).",
        disclaimer:
          "Cuyahoga tax_market_total is the county Fiscal Officer market value for tax purposes — not a listing price, appraisal, or insurance quote. Confirm with the County Fiscal Officer / auditor.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Cuyahoga parcel request failed",
    };
  }
}

const HILLSBOROUGH_PARCELS_URL =
  "https://maps.hillsboroughcounty.org/arcgis/rest/services/InfoLayers/HC_Parcels/FeatureServer/0/query";
const HILLSBOROUGH_OUT_FIELDS =
  "FOLIO,PIN,JUST,LAND,BLDG,ASD_VAL,TAX_VAL,HEAT_AR,ACREAGE,str,str_num,S_AMT,S_DATE,ACT,SITE_ADDR,TYPE,OWNER,LEGAL1,LEGAL2,LEGAL3,LEGAL4";

async function queryHillsboroughByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  // Layer stores house# in str_num and street name in str (e.g. KENNEDY)
  const where = `str_num='${parts.num}' AND UPPER(str) LIKE '%${stem}%'`;
  const url = new URL(HILLSBOROUGH_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", HILLSBOROUGH_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "5");
  url.searchParams.set("orderByFields", "JUST DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = (json.features ?? []).filter((f) => {
    const v = num(readAttr(f.attributes, "JUST")) ?? num(readAttr(f.attributes, "ASD_VAL"));
    return v != null && v > 0;
  });
  return feats[0]?.attributes ?? null;
}

async function lookupHillsborough(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Hillsborough County HC_Parcels (Property Appraiser JUST)";
  try {
    const attrs =
      (await queryHillsboroughByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(HILLSBOROUGH_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Hillsborough County parcel matched this address/point.",
      };
    }
    const just = num(readAttr(attrs, "JUST"));
    const assessed = num(readAttr(attrs, "ASD_VAL"));
    const taxable = num(readAttr(attrs, "TAX_VAL"));
    const land = num(readAttr(attrs, "LAND"));
    const bldg = num(readAttr(attrs, "BLDG"));
    const market = just != null && just > 0 ? just : assessed != null && assessed > 0 ? assessed : null;
    const folio = readAttr(attrs, "FOLIO");
    const site =
      readAttr(attrs, "SITE_ADDR") ??
      [readAttr(attrs, "str_num"), readAttr(attrs, "str")].filter(Boolean).join(" ");
    const yearBuilt = num(readAttr(attrs, "ACT"));
    const acres = num(readAttr(attrs, "ACREAGE"));
    const sqft = num(readAttr(attrs, "HEAT_AR"));
    const sale = num(readAttr(attrs, "S_AMT"));
    const saleMs = num(readAttr(attrs, "S_DATE"));
    const saleDate =
      saleMs != null && saleMs > Date.UTC(1950, 0, 1)
        ? new Date(saleMs).toISOString().slice(0, 10)
        : null;
    const owner = pickOwnerName(attrs);
    const folioStr = folio != null ? String(folio).trim() : null;
    const localSale =
      (sale != null && sale > 1000) || saleDate
        ? [
            {
              id: "hillsborough-last-sale",
              dateLabel: saleDate,
              amountUsd: sale != null && sale > 1000 ? sale : null,
              grantor: null as string | null,
              grantee: owner,
              deedRef: null as string | null,
              source: "Hillsborough HC_Parcels S_AMT / S_DATE",
            },
          ]
        : [];
    const flSalesAttrs = await queryFlParcelsSalesByCounty(
      "Hillsborough",
      address,
      lat,
      lng,
    );
    const flSales = flSalesAttrs
      ? fdorSaleSlots(
          flSalesAttrs,
          "Hillsborough FL_Parcels SALE_PRC1/2 / OR_BOOK",
        )
      : [];
    const saleRow = flSales.length ? flSales : localSale;
    const last = saleRow[0];
    return {
      status: "ok",
      source: flSales.length
        ? "Hillsborough HC_Parcels + FL_Parcels sale slots (public)"
        : source,
      data: {
        county: "Hillsborough",
        regionCode: "FL",
        parcelId: folioStr,
        situsAddress: site != null ? String(site).trim() || null : null,
        assessedUsd: assessed != null && assessed > 0 ? assessed : market,
        taxableUsd: taxable != null && taxable > 0 ? taxable : null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed != null && assessed > 0 ? assessed : market,
            taxableUsd: taxable != null && taxable > 0 ? taxable : null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null || bldg != null
                ? `Land $${land?.toLocaleString() ?? "—"} · building $${bldg?.toLocaleString() ?? "—"} (Hillsborough JUST / ASD_VAL).`
                : "Hillsborough JUST (market/just) — educational Assessed Just Value headline.",
          },
        ],
        acres,
        landUse: readAttr(attrs, "TYPE") != null ? String(readAttr(attrs, "TYPE")) : null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: sqft && sqft > 0 ? sqft : null,
        lastSalePriceUsd: last?.amountUsd ?? null,
        lastSaleDate: last?.dateLabel ?? null,
        deedBook: last?.deedRef?.match(/OR\s+([^/]+)/)?.[1]?.trim() ?? null,
        deedPage: last?.deedRef?.match(/\/\s*(\S+)/)?.[1]?.trim() ?? null,
        imapUrl: folioStr
          ? `https://gis.hcpafl.org/`
          : "https://www.hcpafl.org/",
        imapLabel: folioStr
          ? `Hillsborough Property Appraiser (folio ${folioStr})`
          : "Hillsborough County Property Appraiser",
        method:
          "Address (str_num + str) then point on HC_Parcels; FL_Parcels SALE_PRC1/2 multi-sale deepen by CountyName=Hillsborough.",
        disclaimer:
          "Hillsborough JUST is the county Property Appraiser market/just value — not a listing price or tax bill. Confirm on HCPA for certified values.",
        ownerName: owner,
        legalDescription: pickLegalDescription(attrs),
        ownershipHistory: saleRow.length
          ? saleRow
          : owner
            ? [
                {
                  id: "hillsborough-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Hillsborough HC_Parcels OWNER",
                },
              ]
            : [],
        priorSaleHistory: saleRow,
        sourceLabel: flSales.length
          ? "Hillsborough HC_Parcels + FL_Parcels sale slots (public)"
          : source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Hillsborough parcel request failed",
    };
  }
}

/** Palm Beach County PAO — public PARCEL_INFO + last-sale fields (no MLS). */
const PALM_BEACH_PARCEL_INFO_URL =
  "https://gis.pbcgov.org/arcgis/rest/services/Parcels/PARCEL_INFO/MapServer/4/query";
const PALM_BEACH_OUT_FIELDS =
  "PARCEL_NUMBER,OWNER_NAME1,OWNER_NAME2,SITE_ADDR_STR,STREET_NUMBER,STREET_NAME,SALE_DATE,BOOK,PAGE,PRICE,INSTRUMENT,TOTAL_MARKET,ASSESSED_VAL,TOTAL_TAXABLE,LAND_MARKET,IMPRV_MRKT,LEGAL1,LEGAL2,LEGAL3,PROPERTY_USE,ACRES";

function palmBeachSaleDateLabel(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return new Date(raw).toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  return s ? s.slice(0, 10) : null;
}

async function queryPalmBeachByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `STREET_NUMBER='${parts.num}' AND UPPER(STREET_NAME) LIKE '%${stem}%'`;
  const url = new URL(PALM_BEACH_PARCEL_INFO_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", PALM_BEACH_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "TOTAL_MARKET DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = json.features ?? [];
  if (feats.length === 0) return null;
  const want = `${parts.num} ${stem}`.toUpperCase();
  const ranked = [...feats].sort((a, b) => {
    const sa = String(a.attributes.SITE_ADDR_STR ?? "")
      .toUpperCase()
      .replace(/\s+/g, " ");
    const sb = String(b.attributes.SITE_ADDR_STR ?? "")
      .toUpperCase()
      .replace(/\s+/g, " ");
    return (sa.startsWith(want) ? 0 : 1) - (sb.startsWith(want) ? 0 : 1);
  });
  return ranked[0]?.attributes ?? null;
}

async function lookupPalmBeach(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Palm Beach County PAO PARCEL_INFO (gis.pbcgov.org)";
  try {
    let attrs =
      (await queryPalmBeachByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        PALM_BEACH_PARCEL_INFO_URL,
        lat,
        lng,
      ));
    // Point intersects can return many condo units — prefer a valued situs match.
    if (attrs && !readAttr(attrs, "PARCEL_NUMBER")) {
      attrs = null;
    }
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Palm Beach County PAO parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "TOTAL_MARKET"));
    const assessed = num(readAttr(attrs, "ASSESSED_VAL"));
    const taxable = num(readAttr(attrs, "TOTAL_TAXABLE"));
    const land = num(readAttr(attrs, "LAND_MARKET"));
    const impr = num(readAttr(attrs, "IMPRV_MRKT"));
    const parcelId =
      readAttr(attrs, "PARCEL_NUMBER") != null
        ? String(readAttr(attrs, "PARCEL_NUMBER")).trim()
        : null;
    const situs =
      readAttr(attrs, "SITE_ADDR_STR") != null
        ? String(readAttr(attrs, "SITE_ADDR_STR")).replace(/\s+/g, " ").trim()
        : null;
    const sale = num(readAttr(attrs, "PRICE"));
    const saleDate = palmBeachSaleDateLabel(readAttr(attrs, "SALE_DATE"));
    const book = readAttr(attrs, "BOOK");
    const page = readAttr(attrs, "PAGE");
    const deedRef =
      book || page
        ? `OR ${book != null ? String(book) : "—"}/${page != null ? String(page) : "—"}`
        : null;
    const owner =
      pickOwnerName(attrs) ||
      [
        readAttr(attrs, "OWNER_NAME1"),
        readAttr(attrs, "OWNER_NAME2"),
      ]
        .map((x) => (x != null ? String(x).trim() : ""))
        .filter(Boolean)
        .join("; ") ||
      null;
    const legal =
      pickLegalDescription(attrs) ||
      [readAttr(attrs, "LEGAL1"), readAttr(attrs, "LEGAL2"), readAttr(attrs, "LEGAL3")]
        .map((x) => (x != null ? String(x).trim() : ""))
        .filter(Boolean)
        .join(" ") ||
      null;
    const localTransfer =
      owner || sale || saleDate
        ? [
            {
              id: "palm-beach-last-sale",
              dateLabel: saleDate,
              amountUsd: sale && sale > 0 ? sale : null,
              grantor: null as null,
              grantee: owner,
              deedRef,
              source: "Palm Beach PAO PARCEL_INFO SALE_DATE / PRICE / BOOK / PAGE",
            },
          ]
        : [];
    const flSalesAttrs = await queryFlParcelsSalesByCounty(
      "Palm Beach",
      address,
      lat,
      lng,
    );
    const flSales = flSalesAttrs
      ? fdorSaleSlots(
          flSalesAttrs,
          "Palm Beach FL_Parcels SALE_PRC1/2 / OR_BOOK",
        )
      : [];
    const transfer = flSales.length ? flSales : localTransfer;
    const last = transfer[0];
    return {
      status: "ok",
      source: flSales.length
        ? "Palm Beach PAO + FL_Parcels sale slots (public)"
        : source,
      data: {
        county: "Palm Beach",
        regionCode: "FL",
        parcelId,
        situsAddress: situs,
        assessedUsd: assessed != null && assessed > 0 ? assessed : market,
        taxableUsd: taxable != null && taxable > 0 ? taxable : null,
        marketOrJustUsd: market != null && market > 0 ? market : assessed,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed != null && assessed > 0 ? assessed : market,
            taxableUsd: taxable != null && taxable > 0 ? taxable : null,
            marketOrJustUsd: market != null && market > 0 ? market : assessed,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${impr?.toLocaleString() ?? "—"} (PAPA TOTAL_MARKET / ASSESSED_VAL).`
                : "Palm Beach PAO TOTAL_MARKET / ASSESSED_VAL — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "ACRES")),
        landUse:
          readAttr(attrs, "PROPERTY_USE") != null
            ? String(readAttr(attrs, "PROPERTY_USE"))
            : null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: last?.amountUsd ?? (sale && sale > 0 ? sale : null),
        lastSaleDate: last?.dateLabel ?? saleDate,
        deedBook:
          last?.deedRef?.match(/OR\s+([^/]+)/)?.[1]?.trim() ??
          (book != null ? String(book) : null),
        deedPage:
          last?.deedRef?.match(/\/\s*(\S+)/)?.[1]?.trim() ??
          (page != null ? String(page) : null),
        imapUrl: parcelId
          ? `https://www.pbcgov.org/papa/`
          : "https://www.pbcgov.org/papa/",
        imapLabel: parcelId
          ? `Palm Beach Property Appraiser (parcel ${parcelId})`
          : "Palm Beach County Property Appraiser",
        method:
          "Address (STREET_NUMBER + STREET_NAME) then point on PARCEL_INFO; FL_Parcels SALE_PRC1/2 multi-sale deepen by CountyName=Palm Beach.",
        disclaimer:
          "Palm Beach PAO values and last-sale fields are educational public records — not a tax bill or listing price. Confirm on PAPA for certified values.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: transfer,
        priorSaleHistory: transfer,
        sourceLabel: flSales.length
          ? "Palm Beach PAO + FL_Parcels sale slots (public)"
          : source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Palm Beach parcel request failed",
    };
  }
}


/** Broward BCPA public tax-roll polygons (ArcGIS Online; workaround for null INTERNAL joins). */
const BROWARD_TAXROLL_URL =
  "https://services.arcgis.com/JMAJrTsHNLrSsWf5/arcgis/rest/services/PARCEL_POLY_BCPA_TAXROLL/FeatureServer/0/query";
const BROWARD_OUT_FIELDS = [
  "FOLIO",
  "FOLIO_NUMBER",
  "NAME_LINE_1",
  "NAME_LINE_2",
  "SITUS_STREET_NUMBER",
  "SITUS_STREET_DIRECTION",
  "SITUS_STREET_NAME",
  "SITUS_STREET_TYPE",
  "SITUS_CITY",
  "SITUS_ZIP_CODE",
  "SITUS_UNIT_NUMBER",
  "JUST_LAND_VALUE",
  "JUST_BUILDING_VALUE",
  "JUST_OTHER_VALUE",
  "PRELIM_JUST_VALUE",
  "COUNTY_TAXABLE",
  "LEGAL_LINE_1",
  "LEGAL_LINE_2",
  "LEGAL_LINE_3",
  "LEGAL_LINE_4",
  "LEGAL_LINE_5",
  "BLDG_YEAR_BUILT",
  "UNDER_AIR_SQFT",
  "SALE_DATE_1",
  "STAMP_AMOUNT_1",
  "BOOK_1",
  "PAGE_1",
  "DEED_TYPE_1",
  "SALE_DATE_2",
  "STAMP_AMOUNT_2",
  "BOOK_2",
  "PAGE_2",
  "DEED_TYPE_2",
  "SALE_DATE_3",
  "STAMP_AMOUNT_3",
  "BOOK_3",
  "PAGE_3",
  "DEED_TYPE_3",
  "SALE_DATE_4",
  "STAMP_AMOUNT_4",
  "BOOK_4",
  "PAGE_4",
  "DEED_TYPE_4",
  "SALE_DATE_5",
  "STAMP_AMOUNT_5",
  "BOOK_5",
  "PAGE_5",
  "DEED_TYPE_5",
].join(",");

function browardEpochDate(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return new Date(raw).toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  return s ? s.slice(0, 10) : null;
}

/** FL deed documentary stamps → consideration sketch ($0.70 / $100). */
function browardPriceFromStamp(stamp: number | null): number | null {
  if (stamp == null || stamp <= 0) return null;
  const price = Math.round(stamp / 0.007);
  return price > 0 ? price : null;
}

function browardSaleSlots(
  attrs: Record<string, unknown>,
): Array<{
  id: string;
  dateLabel: string | null;
  amountUsd: number | null;
  grantor: null;
  grantee: string | null;
  deedRef: string | null;
  source: string;
}> {
  const owner = pickOwnerName(attrs);
  const out: Array<{
    id: string;
    dateLabel: string | null;
    amountUsd: number | null;
    grantor: null;
    grantee: string | null;
    deedRef: string | null;
    source: string;
  }> = [];
  for (let i = 1; i <= 5; i++) {
    const dateLabel = browardEpochDate(readAttr(attrs, `SALE_DATE_${i}`));
    const stamp = num(readAttr(attrs, `STAMP_AMOUNT_${i}`));
    const amountUsd = browardPriceFromStamp(stamp);
    const book = readAttr(attrs, `BOOK_${i}`);
    const page = readAttr(attrs, `PAGE_${i}`);
    if (!dateLabel && amountUsd == null && book == null) continue;
    out.push({
      id: `broward-sale-${i}`,
      dateLabel,
      amountUsd,
      grantor: null,
      grantee: i === 1 ? owner : null,
      deedRef:
        book || page
          ? `OR ${book != null ? String(book) : "—"}/${page != null ? String(page) : "—"}`
          : null,
      source:
        "Broward BCPA PARCEL_POLY_BCPA_TAXROLL (sale dates/books; price from FL doc stamps)",
    });
  }
  return out;
}

async function queryBrowardByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `SITUS_STREET_NUMBER='${parts.num}' AND UPPER(SITUS_STREET_NAME) LIKE '%${stem}%'`;
  const url = new URL(BROWARD_TAXROLL_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", BROWARD_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "PRELIM_JUST_VALUE DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupBroward(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source =
    "Broward County BCPA tax roll (PARCEL_POLY_BCPA_TAXROLL ArcGIS Online)";
  try {
    const attrs =
      (await queryBrowardByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(BROWARD_TAXROLL_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Broward BCPA tax-roll parcel matched this address/point.",
      };
    }
    const land = num(readAttr(attrs, "JUST_LAND_VALUE"));
    const bldg = num(readAttr(attrs, "JUST_BUILDING_VALUE"));
    const other = num(readAttr(attrs, "JUST_OTHER_VALUE"));
    const prelim = num(readAttr(attrs, "PRELIM_JUST_VALUE"));
    const market =
      prelim != null && prelim > 0
        ? prelim
        : (land ?? 0) + (bldg ?? 0) + (other ?? 0) || null;
    const taxable = num(readAttr(attrs, "COUNTY_TAXABLE"));
    const folio =
      readAttr(attrs, "FOLIO") ?? readAttr(attrs, "FOLIO_NUMBER");
    const folioStr = folio != null ? String(folio).trim() : null;
    const situsParts = [
      readAttr(attrs, "SITUS_STREET_NUMBER"),
      readAttr(attrs, "SITUS_STREET_DIRECTION"),
      readAttr(attrs, "SITUS_STREET_NAME"),
      readAttr(attrs, "SITUS_STREET_TYPE"),
    ]
      .map((x) => (x != null ? String(x).trim() : ""))
      .filter(Boolean);
    const unit = readAttr(attrs, "SITUS_UNIT_NUMBER");
    const situs =
      (situsParts.join(" ") +
        (unit != null && String(unit).trim() ? ` #${String(unit).trim()}` : ""))
        .replace(/\s+/g, " ")
        .trim() || null;
    const owner =
      pickOwnerName(attrs) ||
      [readAttr(attrs, "NAME_LINE_1"), readAttr(attrs, "NAME_LINE_2")]
        .map((x) => (x != null ? String(x).trim() : ""))
        .filter(Boolean)
        .join("; ") ||
      null;
    const legal = pickLegalDescription(attrs);
    const sales = browardSaleSlots(attrs);
    const last = sales[0];
    const yearBuilt = num(readAttr(attrs, "BLDG_YEAR_BUILT"));
    const sqft = num(readAttr(attrs, "UNDER_AIR_SQFT"));
    return {
      status: "ok",
      source,
      data: {
        county: "Broward",
        regionCode: "FL",
        parcelId: folioStr,
        situsAddress: situs,
        assessedUsd: market,
        taxableUsd: taxable != null && taxable > 0 ? taxable : null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: market,
            taxableUsd: taxable != null && taxable > 0 ? taxable : null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null || bldg != null
                ? `Land $${land?.toLocaleString() ?? "—"} · building $${bldg?.toLocaleString() ?? "—"} (BCPA just values).`
                : "Broward BCPA just / taxable values — educational, not a listing price.",
          },
        ],
        acres: null,
        landUse: null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: sqft && sqft > 0 ? sqft : null,
        lastSalePriceUsd: last?.amountUsd ?? null,
        lastSaleDate: last?.dateLabel ?? null,
        deedBook:
          readAttr(attrs, "BOOK_1") != null
            ? String(readAttr(attrs, "BOOK_1"))
            : null,
        deedPage:
          readAttr(attrs, "PAGE_1") != null
            ? String(readAttr(attrs, "PAGE_1"))
            : null,
        imapUrl: folioStr
          ? `https://web.bcpa.net/BcpaClient/#/Record-Search`
          : "https://web.bcpa.net/BcpaClient/#/Record-Search",
        imapLabel: folioStr
          ? `Broward Property Appraiser (folio ${folioStr})`
          : "Broward County Property Appraiser",
        method:
          "Address then point query on public BCPA tax-roll FeatureServer (owner, legal, just values, up to 5 sale slots; sale price derived from FL documentary stamps).",
        disclaimer:
          "Broward BCPA tax-roll values and stamp-derived sale amounts are educational public records — not a tax bill or listing price. Confirm on BCPA.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: sales,
        priorSaleHistory: sales,
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Broward parcel request failed",
    };
  }
}

/** Pinellas County public Parcel_JOIN (owner + just values; no MLS). */
const PINELLAS_PARCEL_JOIN_URL =
  "https://services.arcgis.com/f5HgUpxURgEzTccH/arcgis/rest/services/Parcel_JOIN/FeatureServer/0/query";
const PINELLAS_OUT_FIELDS =
  "PARCELID,FULLADDRESS,SITE_ADDRESS_NUM,OWNER1,OWNER2,JUST_MARKET_VALUE,ASSESSED_VALUE_SOH_CAP,JUST_LAND,JUST_BUILDING,PARCELACRES";
/** FDOR-style Pinellas extract with two SALE_PRC / OR_BOOK slots (2022 vintage). */
const PINELLAS_PARCEL_2022_URL =
  "https://services.arcgis.com/04HiymDgLlsbhaV4/arcgis/rest/services/Pinellas_Parcel_2022/FeatureServer/0/query";

/** Parcel_JOIN PARCELID (RNG-TWP-SEC…) → FDOR PARCELNO (SEC TWP RNG …). */
function pinellasJoinIdToFdorParcelNo(joinId: string): string | null {
  const id = joinId.replace(/\D/g, "");
  if (id.length < 18) return null;
  const rng = id.slice(0, 2);
  const twp = id.slice(2, 4);
  const sec = id.slice(4, 6);
  const rest = id.slice(6);
  if (rest.length < 12) return `${sec} ${twp} ${rng} ${rest}`;
  return `${sec} ${twp} ${rng} ${rest.slice(0, 5)} ${rest.slice(5, 8)} ${rest.slice(8)}`;
}

function pinellasSaleDate(yr: unknown, mo: unknown): string | null {
  const y = num(yr);
  if (y == null || y < 1900) return null;
  const m = num(mo != null ? String(mo).trim() : null);
  if (m != null && m >= 1 && m <= 12) {
    return `${Math.round(y)}-${String(Math.round(m)).padStart(2, "0")}-01`;
  }
  return String(Math.round(y));
}

type PinellasSaleRow = {
  id: string;
  dateLabel: string | null;
  amountUsd: number | null;
  grantor: string | null;
  grantee: string | null;
  deedRef: string | null;
  source: string;
};

function pinellasSaleSlots(
  attrs: Record<string, unknown>,
  owner: string | null,
): PinellasSaleRow[] {
  const out: PinellasSaleRow[] = [];
  for (const slot of [1, 2] as const) {
    const amount = num(readAttr(attrs, `SALE_PRC${slot}`));
    const dateLabel = pinellasSaleDate(
      readAttr(attrs, `SALE_YR${slot}`),
      readAttr(attrs, `SALE_MO${slot}`),
    );
    const book = readAttr(attrs, `OR_BOOK${slot}`);
    const page = readAttr(attrs, `OR_PAGE${slot}`);
    const deedRef =
      book != null && String(book).trim()
        ? `OR ${String(book).trim()}${
            page != null && String(page).trim()
              ? `/${String(page).trim()}`
              : ""
          }`
        : null;
    if (!(amount != null && amount > 0) && !dateLabel && !deedRef) continue;
    out.push({
      id: `pinellas-sale-${slot}`,
      dateLabel,
      amountUsd: amount != null && amount > 0 ? amount : null,
      grantor: null,
      grantee: owner,
      deedRef,
      source: `Pinellas_Parcel_2022 SALE_PRC${slot} / OR_BOOK${slot}`,
    });
  }
  return out;
}

async function queryPinellasSalesByJoinId(
  joinId: string,
): Promise<Record<string, unknown> | null> {
  const parcelNo = pinellasJoinIdToFdorParcelNo(joinId);
  if (!parcelNo) return null;
  const safe = parcelNo.replace(/'/g, "''");
  const url = new URL(PINELLAS_PARCEL_2022_URL);
  url.searchParams.set("where", `PARCELNO='${safe}'`);
  url.searchParams.set(
    "outFields",
    "PARCELNO,OWN_NAME,S_LEGAL,SALE_PRC1,SALE_YR1,SALE_MO1,OR_BOOK1,OR_PAGE1,SALE_PRC2,SALE_YR2,SALE_MO2,OR_BOOK2,OR_PAGE2,JV,AV_SD,TV_SD",
  );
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

async function queryPinellasByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `SITE_ADDRESS_NUM=${parts.num} AND UPPER(FULLADDRESS) LIKE '%${stem}%'`;
  const url = new URL(PINELLAS_PARCEL_JOIN_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", PINELLAS_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "5");
  url.searchParams.set("orderByFields", "JUST_MARKET_VALUE DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupPinellas(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source =
    "Pinellas Parcel_JOIN + Parcel_2022 sale slots (public ArcGIS Online)";
  try {
    const attrs =
      (await queryPinellasByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        PINELLAS_PARCEL_JOIN_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Pinellas County parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "JUST_MARKET_VALUE"));
    const assessed = num(readAttr(attrs, "ASSESSED_VALUE_SOH_CAP"));
    const land = num(readAttr(attrs, "JUST_LAND"));
    const bldg = num(readAttr(attrs, "JUST_BUILDING"));
    const parcelId =
      readAttr(attrs, "PARCELID") != null
        ? String(readAttr(attrs, "PARCELID")).trim()
        : null;
    const situs =
      readAttr(attrs, "FULLADDRESS") != null
        ? String(readAttr(attrs, "FULLADDRESS")).replace(/\s+/g, " ").trim()
        : null;
    const owner = pickOwnerName(attrs);
    const salesAttrs = parcelId
      ? await queryPinellasSalesByJoinId(parcelId)
      : null;
    const sales = salesAttrs ? pinellasSaleSlots(salesAttrs, owner) : [];
    const legal =
      pickLegalDescription(attrs) ||
      (salesAttrs ? pickLegalDescription(salesAttrs) : null) ||
      (salesAttrs && readAttr(salesAttrs, "S_LEGAL") != null
        ? String(readAttr(salesAttrs, "S_LEGAL")).replace(/\s+/g, " ").trim()
        : null);
    const latest = sales[0] ?? null;
    return {
      status: "ok",
      source,
      data: {
        county: "Pinellas",
        regionCode: "FL",
        parcelId,
        situsAddress: situs,
        assessedUsd: assessed != null && assessed > 0 ? assessed : market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed != null && assessed > 0 ? assessed : market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null || bldg != null
                ? `Land $${land?.toLocaleString() ?? "—"} · building $${bldg?.toLocaleString() ?? "—"} (Pinellas JUST_MARKET_VALUE).`
                : "Pinellas JUST_MARKET_VALUE / SOH assessed — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "PARCELACRES")),
        landUse: null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: latest?.amountUsd ?? null,
        lastSaleDate: latest?.dateLabel ?? null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.pcpao.gov/",
        imapLabel: parcelId
          ? `Pinellas Property Appraiser (parcel ${parcelId})`
          : "Pinellas County Property Appraiser",
        method:
          "Parcel_JOIN for current owner/just values; Pinellas_Parcel_2022 SALE_PRC1/2 + OR_BOOK by FDOR PARCELNO transform.",
        disclaimer:
          "Pinellas values and FDOR-style sale slots are educational public records — not a tax bill or listing price. Confirm on PCPAO; Parcel_2022 sale slots may lag current transfers.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: sales.length
          ? sales
          : owner
            ? [
                {
                  id: "pinellas-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Pinellas Parcel_JOIN OWNER1/OWNER2",
                },
              ]
            : [],
        priorSaleHistory: sales,
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Pinellas parcel request failed",
    };
  }
}

/** Travis Central Appraisal District parcels via Travis County GIS (public). */
const TRAVIS_TCAD_URL =
  "https://gis.traviscountytx.gov/server1/rest/services/Boundaries_and_Jurisdictions/TCAD/MapServer/0/query";
const TRAVIS_OUT_FIELDS =
  "PROP_ID,geo_id,situs_num,situs_street,situs_address,situs_city,situs_zip,py_owner_name,market_value,appraised_val,assessed_val,imprv_homesite_val,land_homesite_val,deed_date,deed_book_id,deed_book_page,deed_num,legal_desc,tcad_acres,F1year_imprv,land_type_desc";

function travisDeedDate(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return new Date(raw).toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  return s ? s.slice(0, 10) : null;
}

async function queryTravisByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `situs_num='${parts.num}' AND UPPER(situs_street) LIKE '%${stem}%'`;
  const url = new URL(TRAVIS_TCAD_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", TRAVIS_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "5");
  url.searchParams.set("orderByFields", "market_value DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = (json.features ?? []).filter((f) => {
    const v = num(readAttr(f.attributes, "market_value"));
    return v != null && v > 0;
  });
  return feats[0]?.attributes ?? json.features?.[0]?.attributes ?? null;
}

async function lookupTravis(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Travis County TCAD Parcels (gis.traviscountytx.gov)";
  try {
    const attrs =
      (await queryTravisByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(TRAVIS_TCAD_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Travis / TCAD parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "market_value"));
    const appraised = num(readAttr(attrs, "appraised_val"));
    const assessed = num(readAttr(attrs, "assessed_val"));
    const land = num(readAttr(attrs, "land_homesite_val"));
    const impr = num(readAttr(attrs, "imprv_homesite_val"));
    const propId = readAttr(attrs, "PROP_ID") ?? readAttr(attrs, "geo_id");
    const parcelId = propId != null ? String(propId).trim() : null;
    const situs =
      readAttr(attrs, "situs_address") != null
        ? String(readAttr(attrs, "situs_address")).replace(/\s+/g, " ").trim()
        : null;
    const owner = pickOwnerName(attrs);
    const legal = pickLegalDescription(attrs);
    const deedDate = travisDeedDate(readAttr(attrs, "deed_date"));
    const book = readAttr(attrs, "deed_book_id");
    const page = readAttr(attrs, "deed_book_page");
    const deedNum = readAttr(attrs, "deed_num");
    const deedRef =
      book || page || deedNum
        ? [
            book || page
              ? `OR ${book != null ? String(book) : "—"}/${page != null ? String(page).trim() || "—" : "—"}`
              : null,
            deedNum != null ? `Deed ${String(deedNum)}` : null,
          ]
            .filter(Boolean)
            .join(" · ")
        : null;
    const transfer =
      owner || deedDate
        ? [
            {
              id: "travis-deed",
              dateLabel: deedDate,
              amountUsd: null,
              grantor: null,
              grantee: owner,
              deedRef,
              source: "Travis TCAD deed_date / deed_num / owner (public GIS)",
            },
          ]
        : [];
    const yearBuilt = num(readAttr(attrs, "F1year_imprv"));
    return {
      status: "ok",
      source,
      data: {
        county: "Travis",
        regionCode: "TX",
        parcelId,
        situsAddress: situs,
        assessedUsd: assessed != null && assessed > 0 ? assessed : appraised ?? market,
        taxableUsd: null,
        marketOrJustUsd: market ?? appraised ?? assessed,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed != null && assessed > 0 ? assessed : appraised ?? market,
            taxableUsd: null,
            marketOrJustUsd: market ?? appraised ?? assessed,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${impr?.toLocaleString() ?? "—"} (TCAD market/appraised).`
                : "Travis TCAD market / appraised / assessed — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "tcad_acres")),
        landUse:
          readAttr(attrs, "land_type_desc") != null
            ? String(readAttr(attrs, "land_type_desc"))
            : null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: deedDate,
        deedBook: book != null ? String(book) : null,
        deedPage: page != null ? String(page).trim() || null : null,
        imapUrl: parcelId
          ? `https://traviscad.org/`
          : "https://traviscad.org/",
        imapLabel: parcelId
          ? `Travis CAD (PROP_ID ${parcelId})`
          : "Travis Central Appraisal District",
        method:
          "Address (situs_num + situs_street) then point query on Travis County TCAD MapServer (owner, legal, market/assessed, deed date).",
        disclaimer:
          "Travis TCAD appraisal sketch from county GIS — not a tax bill. Confirm on TCAD for certified values. Sale price not published on this layer.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: transfer,
        priorSaleHistory: transfer,
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Travis TCAD request failed",
    };
  }
}



/** Orange County FL Property Appraiser — Dynamic_Parcels polygon layer (no MLS). */
const ORANGE_FL_PARCELS_URL =
  "https://vgispublic.ocpafl.org/server/rest/services/DYNAMIC/Dynamic_Parcels/MapServer/3/query";
const ORANGE_FL_OUT_FIELDS =
  "PARCEL,NAME1,NAME2,SITUS,LAND_MKT,BLDG_MKT,TAXABLE,TAXES,PYJUST_VALUE,PYASSESSED_VALUE,PYTAXABLE_VALUE,SALE_DATE,SALE_ADJ_VALUE,CITY_SITUS,ZIP_SITUS,LAND_DOR_CODE,BLDG_DOR_CODE,DEEDED_SQFT";

function orangeFlSaleDate(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    // OCPA uses epoch 0 / year-1900 sentinels for missing sales
    if (raw < Date.UTC(1950, 0, 1)) return null;
    return new Date(raw).toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  return s ? s.slice(0, 10) : null;
}

async function queryOrangeFlByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `UPPER(SITUS) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(ORANGE_FL_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", ORANGE_FL_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "LAND_MKT DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = json.features ?? [];
  if (!feats.length) return null;
  const want = `${parts.num} ${stem}`.toUpperCase();
  const ranked = [...feats].sort((a, b) => {
    const sa = String(a.attributes.SITUS ?? "")
      .toUpperCase()
      .replace(/\s+/g, " ");
    const sb = String(b.attributes.SITUS ?? "")
      .toUpperCase()
      .replace(/\s+/g, " ");
    return (sa.startsWith(want) ? 0 : 1) - (sb.startsWith(want) ? 0 : 1);
  });
  return ranked[0]?.attributes ?? null;
}

async function lookupOrangeFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Orange County FL OCPA Dynamic_Parcels (vgispublic.ocpafl.org)";
  try {
    const attrs =
      (await queryOrangeFlByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        ORANGE_FL_PARCELS_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Orange County FL parcel matched this address/point.",
      };
    }
    const land = num(readAttr(attrs, "LAND_MKT"));
    const bldg = num(readAttr(attrs, "BLDG_MKT"));
    const marketSum =
      land != null || bldg != null ? (land ?? 0) + (bldg ?? 0) : null;
    const pyJust = num(readAttr(attrs, "PYJUST_VALUE"));
    const market =
      marketSum != null && marketSum > 0
        ? marketSum
        : pyJust != null && pyJust > 0
          ? pyJust
          : null;
    const taxable = num(readAttr(attrs, "TAXABLE"));
    const taxes = num(readAttr(attrs, "TAXES"));
    const assessed = num(readAttr(attrs, "PYASSESSED_VALUE"));
    const parcelId =
      readAttr(attrs, "PARCEL") != null
        ? String(readAttr(attrs, "PARCEL")).trim()
        : null;
    const situs =
      readAttr(attrs, "SITUS") != null
        ? String(readAttr(attrs, "SITUS")).replace(/\s+/g, " ").trim()
        : null;
    const owner =
      pickOwnerName(attrs) ||
      [readAttr(attrs, "NAME1"), readAttr(attrs, "NAME2")]
        .map((x) => (x != null ? String(x).trim() : ""))
        .filter(Boolean)
        .join("; ") ||
      null;
    const saleDate = orangeFlSaleDate(readAttr(attrs, "SALE_DATE"));
    const sale = num(readAttr(attrs, "SALE_ADJ_VALUE"));
    const localTransfer =
      owner || saleDate || (sale != null && sale > 0)
        ? [
            {
              id: "orange-fl-last-sale",
              dateLabel: saleDate,
              amountUsd: sale != null && sale > 0 ? sale : null,
              grantor: null as null,
              grantee: owner,
              deedRef: null as null,
              source: "Orange County FL OCPA SALE_DATE / SALE_ADJ_VALUE",
            },
          ]
        : [];
    const flSalesAttrs = await queryFlParcelsSalesByCounty(
      "Orange",
      address,
      lat,
      lng,
    );
    const flSales = flSalesAttrs
      ? fdorSaleSlots(flSalesAttrs, "Orange FL_Parcels SALE_PRC1/2 / OR_BOOK")
      : [];
    const sales = flSales.length ? flSales : localTransfer;
    const latest = sales[0] ?? null;
    return {
      status: "ok",
      source: flSales.length
        ? "Orange County FL OCPA + FL_Parcels sale slots (public)"
        : source,
      data: {
        county: "Orange",
        regionCode: "FL",
        parcelId,
        situsAddress: situs,
        assessedUsd:
          assessed != null && assessed > 0 ? assessed : market,
        taxableUsd: taxable != null && taxable > 0 ? taxable : null,
        marketOrJustUsd: market,
        taxAmountUsd: taxes != null && taxes > 0 ? taxes : null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd:
              assessed != null && assessed > 0 ? assessed : market,
            taxableUsd: taxable != null && taxable > 0 ? taxable : null,
            marketOrJustUsd: market,
            taxAmountUsd: taxes != null && taxes > 0 ? taxes : null,
            note:
              land != null || bldg != null
                ? `Land $${land?.toLocaleString() ?? "—"} · building $${bldg?.toLocaleString() ?? "—"} (OCPA LAND_MKT/BLDG_MKT)${
                    taxes != null && taxes > 0
                      ? ` · taxes $${taxes.toLocaleString()}`
                      : ""
                  }.`
                : "Orange County FL OCPA just/taxable/tax fields — educational, not a quote.",
          },
        ],
        acres: null,
        landUse:
          readAttr(attrs, "LAND_DOR_CODE") != null
            ? `DOR ${String(readAttr(attrs, "LAND_DOR_CODE"))}`
            : readAttr(attrs, "BLDG_DOR_CODE") != null
              ? `DOR ${String(readAttr(attrs, "BLDG_DOR_CODE"))}`
              : null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd:
          latest?.amountUsd ?? (sale != null && sale > 0 ? sale : null),
        lastSaleDate: latest?.dateLabel ?? saleDate,
        deedBook: null,
        deedPage: null,
        imapUrl: parcelId
          ? `https://www.ocpafl.org/`
          : "https://www.ocpafl.org/",
        imapLabel: parcelId
          ? `Orange County Property Appraiser (parcel ${parcelId})`
          : "Orange County FL Property Appraiser",
        method:
          "OCPA Dynamic_Parcels for owner/values/tax; FL_Parcels SALE_PRC1/2 multi-sale deepen by CountyName=Orange.",
        disclaimer:
          "Orange County FL OCPA values and FL_Parcels sale slots are educational public records — not a tax bill or listing price. Confirm on OCPA.",
        ownerName: owner,
        legalDescription:
          pickLegalDescription(attrs) ||
          (flSalesAttrs ? pickLegalDescription(flSalesAttrs) : null),
        ownershipHistory: sales.length
          ? sales
          : owner
            ? [
                {
                  id: "orange-fl-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Orange County FL OCPA NAME1/2",
                },
              ]
            : [],
        priorSaleHistory: sales,
        taxPaymentHistory:
          taxes != null && taxes > 0
            ? [
                {
                  id: "orange-fl-taxes",
                  year: null,
                  amountUsd: taxes,
                  status: "published",
                  paidDateLabel: null,
                  source: "Orange County FL OCPA TAXES field",
                },
              ]
            : [],
        sourceLabel: flSales.length
          ? "Orange County FL OCPA + FL_Parcels sale slots (public)"
          : source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Orange County FL parcel request failed",
    };
  }
}



/** FDOR / county cadastral FeatureServer fields shared by Duval + South-district layers. */
const FDOR_CADASTRAL_OUT_FIELDS =
  "PARCELNO,PARCEL_ID,CO_NO,OWN_NAME,PHY_ADDR1,PHY_CITY,PHY_ZIPCD,S_LEGAL,LND_VAL,JV,AV_SD,TV_SD,SALE_PRC1,SALE_YR1,SALE_MO1,OR_BOOK1,OR_PAGE1,SALE_PRC2,SALE_YR2,SALE_MO2,OR_BOOK2,OR_PAGE2,ACT_YR_BLT,TOT_LVG_AR,DOR_UC";

const DUVAL_PARCELS_URL =
  "https://services1.arcgis.com/NbEF7l0gBsrypoec/arcgis/rest/services/Parcels/FeatureServer/0/query";
const FDOR_SOUTH_PARCELS_URL =
  "https://services1.arcgis.com/nRHtyn3uE1kyzoYc/arcgis/rest/services/FDORCadastral_SouthDistrict/FeatureServer/0/query";
/** Statewide FL parcel extract — point queries are fast; attribute filters often time out. */
const FL_PARCELS_URL =
  "https://services5.arcgis.com/GcvM6vDlR2gM4x31/arcgis/rest/services/FL_Parcels/FeatureServer/0/query";
/** FL_Parcels schema uses PARCEL_ID (not PARCELNO) — requesting PARCELNO 400s the query. */
const FL_PARCELS_OUT_FIELDS =
  "PARCEL_ID,CO_NO,CountyName,OWN_NAME,PHY_ADDR1,PHY_CITY,PHY_ZIPCD,S_LEGAL,LND_VAL,JV,AV_SD,TV_SD,SALE_PRC1,SALE_YR1,SALE_MO1,OR_BOOK1,OR_PAGE1,SALE_PRC2,SALE_YR2,SALE_MO2,OR_BOOK2,OR_PAGE2,ACT_YR_BLT,TOT_LVG_AR,DOR_UC";

function fdorOutFieldsForUrl(queryUrl: string): string {
  return queryUrl.includes("/FL_Parcels/")
    ? FL_PARCELS_OUT_FIELDS
    : FDOR_CADASTRAL_OUT_FIELDS;
}

function fdorSaleDate(year: unknown, month: unknown): string | null {
  const y = num(year);
  if (y == null || y < 1950 || y > 2100) return null;
  const mRaw = String(month ?? "").trim();
  const m = num(mRaw) ?? 1;
  const mm = Math.min(12, Math.max(1, m));
  return `${y}-${String(mm).padStart(2, "0")}-01`;
}

function fdorSaleSlots(
  attrs: Record<string, unknown>,
  sourceLabel: string,
): Array<{
  id: string;
  dateLabel: string | null;
  amountUsd: number | null;
  grantor: null;
  grantee: string | null;
  deedRef: string | null;
  source: string;
}> {
  const owner = pickOwnerName(attrs);
  const out: Array<{
    id: string;
    dateLabel: string | null;
    amountUsd: number | null;
    grantor: null;
    grantee: string | null;
    deedRef: string | null;
    source: string;
  }> = [];
  for (const i of [1, 2] as const) {
    const price = num(readAttr(attrs, `SALE_PRC${i}`));
    const dateLabel = fdorSaleDate(
      readAttr(attrs, `SALE_YR${i}`),
      readAttr(attrs, `SALE_MO${i}`),
    );
    const book = readAttr(attrs, `OR_BOOK${i}`);
    const page = readAttr(attrs, `OR_PAGE${i}`);
    const bookStr = book != null ? String(book).trim() : "";
    const pageStr = page != null ? String(page).trim() : "";
    if ((price == null || price <= 0) && !dateLabel && !bookStr) continue;
    out.push({
      id: `fdor-sale-${i}`,
      dateLabel,
      amountUsd: price != null && price > 0 ? price : null,
      grantor: null,
      grantee: i === 1 ? owner : null,
      deedRef:
        bookStr || pageStr
          ? `OR ${bookStr || "—"}/${pageStr || "—"}`
          : null,
      source: sourceLabel,
    });
  }
  return out;
}

async function queryFdorCadastralByAddress(
  queryUrl: string,
  address: string,
  coNo: number | null,
  opts?: { countyName?: string | null; timeoutMs?: number; outFields?: string },
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const countyName = opts?.countyName?.replace(/'/g, "''");
  const filterClause =
    countyName != null && countyName
      ? `CountyName='${countyName}' AND `
      : coNo != null
        ? `CO_NO=${coNo} AND `
        : "";
  const where = `${filterClause}UPPER(PHY_ADDR1) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(queryUrl);
  url.searchParams.set("where", where);
  url.searchParams.set(
    "outFields",
    opts?.outFields ?? fdorOutFieldsForUrl(queryUrl),
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "JV DESC");
  url.searchParams.set("f", "json");
  const timeoutMs = opts?.timeoutMs;
  const res = await fetch(url.toString(), {
    next: { revalidate: 86400 },
    ...(timeoutMs != null
      ? { signal: AbortSignal.timeout(timeoutMs) }
      : {}),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupFdorCadastralCounty(input: {
  lat: number;
  lng: number;
  address: string;
  county: string;
  queryUrl: string;
  coNo: number | null;
  source: string;
  imapUrl: string;
  imapLabel: string;
  countyName?: string | null;
  preferPoint?: boolean;
  addressTimeoutMs?: number;
}): Promise<SourceResult<ParcelTaxRecord>> {
  try {
    const byAddress = () =>
      queryFdorCadastralByAddress(input.queryUrl, input.address, input.coNo, {
        countyName: input.countyName ?? null,
        timeoutMs: input.addressTimeoutMs,
      }).catch(() => null);
    const byPoint = () =>
      queryArcGisPoint<Record<string, unknown>>(
        input.queryUrl,
        input.lat,
        input.lng,
      );
    const attrs = input.preferPoint
      ? (await byPoint()) || (await byAddress())
      : (await byAddress()) || (await byPoint());
    if (!attrs) {
      return {
        status: "unavailable",
        source: input.source,
        note: `No ${input.county} cadastral parcel matched this address/point.`,
      };
    }
    // Optional CO_NO / CountyName guard when point-fallback lands outside the target county.
    if (input.coNo != null) {
      const got = num(readAttr(attrs, "CO_NO"));
      if (got != null && got !== input.coNo) {
        return {
          status: "unavailable",
          source: input.source,
          note: `Point matched CO_NO ${got}, not ${input.county} (${input.coNo}).`,
        };
      }
    }
    if (input.countyName) {
      const gotName = readAttr(attrs, "CountyName");
      if (
        gotName != null &&
        String(gotName).trim().toUpperCase() !==
          input.countyName.trim().toUpperCase()
      ) {
        return {
          status: "unavailable",
          source: input.source,
          note: `Point matched CountyName ${String(gotName)}, not ${input.county}.`,
        };
      }
    }
    const market = num(readAttr(attrs, "JV"));
    const assessed = num(readAttr(attrs, "AV_SD"));
    const taxable = num(readAttr(attrs, "TV_SD"));
    const land = num(readAttr(attrs, "LND_VAL"));
    const parcelId = (() => {
      const p =
        readAttr(attrs, "PARCEL_ID") ??
        readAttr(attrs, "PARCELNO") ??
        readAttr(attrs, "PARCEL_ID_");
      return p != null ? String(p).trim() : null;
    })();
    const situsParts = [
      readAttr(attrs, "PHY_ADDR1"),
      readAttr(attrs, "PHY_CITY"),
      readAttr(attrs, "PHY_ZIPCD"),
    ]
      .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
      .filter(Boolean);
    const owner = pickOwnerName(attrs);
    const legal = pickLegalDescription(attrs);
    const sales = fdorSaleSlots(
      attrs,
      `${input.county} FDOR/PA cadastral SALE_PRC/OR_BOOK public fields`,
    );
    const last = sales[0];
    const yearBuilt = num(readAttr(attrs, "ACT_YR_BLT"));
    const sqft = num(readAttr(attrs, "TOT_LVG_AR"));
    const dor = readAttr(attrs, "DOR_UC");
    return {
      status: "ok",
      source: input.source,
      data: {
        county: input.county,
        regionCode: "FL",
        parcelId,
        situsAddress: situsParts.join(", ") || null,
        assessedUsd: assessed != null && assessed > 0 ? assessed : market,
        taxableUsd: taxable != null && taxable > 0 ? taxable : null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed != null && assessed > 0 ? assessed : market,
            taxableUsd: taxable != null && taxable > 0 ? taxable : null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null
                ? `Land $${land.toLocaleString()} · just $${market?.toLocaleString() ?? "—"} (FDOR JV / AV_SD).`
                : "FDOR cadastral just/assessed/taxable values — educational, not a listing price.",
          },
        ],
        acres: null,
        landUse: dor != null && String(dor).trim() ? `DOR ${String(dor).trim()}` : null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: sqft && sqft > 0 ? sqft : null,
        lastSalePriceUsd: last?.amountUsd ?? null,
        lastSaleDate: last?.dateLabel ?? null,
        deedBook:
          readAttr(attrs, "OR_BOOK1") != null &&
          String(readAttr(attrs, "OR_BOOK1")).trim()
            ? String(readAttr(attrs, "OR_BOOK1")).trim()
            : null,
        deedPage:
          readAttr(attrs, "OR_PAGE1") != null &&
          String(readAttr(attrs, "OR_PAGE1")).trim()
            ? String(readAttr(attrs, "OR_PAGE1")).trim()
            : null,
        imapUrl: input.imapUrl,
        imapLabel: input.imapLabel,
        method:
          "Address (PHY_ADDR1) then point query on public FDOR/county cadastral FeatureServer (owner, legal, JV/AV/TV, two sale slots).",
        disclaimer:
          `${input.county} cadastral values and sale slots are educational public records — not a tax bill or listing price. Confirm with the county Property Appraiser.`,
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory:
          sales.length > 0
            ? sales
            : owner
              ? [
                  {
                    id: "fdor-owner",
                    dateLabel: null,
                    amountUsd: null,
                    grantor: null,
                    grantee: owner,
                    deedRef: null,
                    source: `${input.county} cadastral OWN_NAME`,
                  },
                ]
              : [],
        priorSaleHistory: sales,
        sourceLabel: input.source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source: input.source,
      note:
        e instanceof Error
          ? e.message
          : `${input.county} cadastral request failed`,
    };
  }
}

async function lookupDuval(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  // Duval extract mislabels CO_NO as 26 in this hosted layer — do not filter on it.
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Duval",
    queryUrl: DUVAL_PARCELS_URL,
    coNo: null,
    source:
      "Duval County cadastral Parcels (ArcGIS Online NbEF7l0gBsrypoec)",
    imapUrl: "https://www.coj.net/departments/property-appraiser.aspx",
    imapLabel: "Duval / Jacksonville Property Appraiser",
  });
}

async function lookupLeeFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Lee",
    queryUrl: FDOR_SOUTH_PARCELS_URL,
    coNo: 46,
    source: "Lee County FDOR South District cadastral (public)",
    imapUrl: "https://www.leepa.org/",
    imapLabel: "Lee County Property Appraiser",
  });
}

async function lookupCollierFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Collier",
    queryUrl: FDOR_SOUTH_PARCELS_URL,
    coNo: 21,
    source: "Collier County FDOR South District cadastral (public)",
    imapUrl: "https://www.collierappraiser.com/",
    imapLabel: "Collier County Property Appraiser",
  });
}



/** Volusia County open Parcel Ownership (maps5.vcgov.org) — public PA fields, no MLS. */
const VOLUSIA_PARCELS_URL =
  "https://maps5.vcgov.org/arcgis/rest/services/Open_Data/Open_Data_3/FeatureServer/34/query";
const VOLUSIA_OUT_FIELDS =
  "PARID,ALTKEY,OWNER1,OWNER2,ADDRFULL,ADRNO,ADRSTR,CITYNAME,ZIP1,LANDJUST,IMPRJUST,TOTJUST,LASTSALEDT,LASTSALEPRICE,LEGAL1,LEGAL2,LEGAL3,RES_TOTAL_SFLA,COTXBL,CITXBL,LANDACRES,PC_DESC";

function volusiaSaleDate(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    if (raw < Date.UTC(1950, 0, 1)) return null;
    return new Date(raw).toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  return s ? s.slice(0, 10) : null;
}

async function queryVolusiaByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `ADRNO=${parts.num} AND UPPER(ADRSTR) LIKE '%${stem}%'`;
  const url = new URL(VOLUSIA_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", VOLUSIA_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "TOTJUST DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupVolusia(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Volusia County Parcel Ownership (maps5.vcgov.org Open_Data)";
  try {
    const attrs =
      (await queryVolusiaByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(VOLUSIA_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Volusia County parcel matched this address/point.",
      };
    }
    const land = num(readAttr(attrs, "LANDJUST"));
    const impr = num(readAttr(attrs, "IMPRJUST"));
    const market = num(readAttr(attrs, "TOTJUST"));
    const taxable =
      num(readAttr(attrs, "COTXBL")) ?? num(readAttr(attrs, "CITXBL"));
    const parcelId = (() => {
      const p = readAttr(attrs, "PARID") ?? readAttr(attrs, "ALTKEY");
      return p != null ? String(p).trim() : null;
    })();
    const situs =
      readAttr(attrs, "ADDRFULL") != null
        ? String(readAttr(attrs, "ADDRFULL")).replace(/\s+/g, " ").trim()
        : null;
    const owner = pickOwnerName(attrs);
    const legal = pickLegalDescription(attrs);
    const saleDate = volusiaSaleDate(readAttr(attrs, "LASTSALEDT"));
    const sale = num(readAttr(attrs, "LASTSALEPRICE"));
    const localTransfer =
      owner || saleDate || (sale != null && sale > 0)
        ? [
            {
              id: "volusia-last-sale",
              dateLabel: saleDate,
              amountUsd: sale != null && sale > 0 ? sale : null,
              grantor: null as null,
              grantee: owner,
              deedRef: null as null,
              source: "Volusia Parcel Ownership LASTSALEDT / LASTSALEPRICE",
            },
          ]
        : [];
    const flSalesAttrs = await queryFlParcelsSalesByCounty(
      "Volusia",
      address,
      lat,
      lng,
    );
    const flSales = flSalesAttrs
      ? fdorSaleSlots(flSalesAttrs, "Volusia FL_Parcels SALE_PRC1/2 / OR_BOOK")
      : [];
    const sales = flSales.length ? flSales : localTransfer;
    const latest = sales[0] ?? null;
    return {
      status: "ok",
      source: flSales.length
        ? "Volusia Parcel Ownership + FL_Parcels sale slots (public)"
        : source,
      data: {
        county: "Volusia",
        regionCode: "FL",
        parcelId,
        situsAddress: situs,
        assessedUsd: market,
        taxableUsd: taxable != null && taxable > 0 ? taxable : null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: market,
            taxableUsd: taxable != null && taxable > 0 ? taxable : null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${impr?.toLocaleString() ?? "—"} (Volusia TOTJUST).`
                : "Volusia TOTJUST / taxable — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "LANDACRES")),
        landUse:
          readAttr(attrs, "PC_DESC") != null
            ? String(readAttr(attrs, "PC_DESC"))
            : null,
        yearBuilt: null,
        livingAreaSqft: num(readAttr(attrs, "RES_TOTAL_SFLA")),
        lastSalePriceUsd:
          latest?.amountUsd ?? (sale != null && sale > 0 ? sale : null),
        lastSaleDate: latest?.dateLabel ?? saleDate,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://vcpa.vcgov.org/",
        imapLabel: parcelId
          ? `Volusia Property Appraiser (PARID ${parcelId})`
          : "Volusia County Property Appraiser",
        method:
          "Volusia Open_Data Parcel Ownership for owner/TOTJUST; FL_Parcels SALE_PRC1/2 multi-sale deepen by CountyName=Volusia.",
        disclaimer:
          "Volusia values and FL_Parcels sale slots are educational public records — not a tax bill or listing price. Confirm on VCPA.",
        ownerName: owner,
        legalDescription:
          legal || (flSalesAttrs ? pickLegalDescription(flSalesAttrs) : null),
        ownershipHistory: sales.length
          ? sales
          : owner
            ? [
                {
                  id: "volusia-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Volusia Parcel Ownership OWNER1",
                },
              ]
            : [],
        priorSaleHistory: sales,
        sourceLabel: flSales.length
          ? "Volusia Parcel Ownership + FL_Parcels sale slots (public)"
          : source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Volusia parcel request failed",
    };
  }
}

/** Collin County TX public Combined Parcels (owner/legal/site; no MLS). */
const COLLIN_PARCELS_URL =
  "https://services3.arcgis.com/njrdXXbjWuwdufDW/arcgis/rest/services/Combined_Parcels_-_Public/FeatureServer/0/query";
const COLLIN_OUT_FIELDS =
  "CADParcelID,AddressNumber,StreetPrefix,StreetName,StreetType,StreetSuffix,Suite,Zipcode,OwnerName,LegalDescription,Acerage,SiteAddress,County";

async function queryCollinByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `AddressNumber=${parts.num} AND UPPER(StreetName) LIKE '%${stem}%'`;
  const url = new URL(COLLIN_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", COLLIN_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupCollinTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Collin County Combined Parcels - Public (ArcGIS Online)";
  try {
    const attrs =
      (await queryCollinByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(COLLIN_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Collin County parcel matched this address/point.",
      };
    }
    const parcelId =
      readAttr(attrs, "CADParcelID") != null
        ? String(readAttr(attrs, "CADParcelID")).trim()
        : null;
    const situs =
      readAttr(attrs, "SiteAddress") != null
        ? String(readAttr(attrs, "SiteAddress")).replace(/\s+/g, " ").trim()
        : [
            readAttr(attrs, "AddressNumber"),
            readAttr(attrs, "StreetPrefix"),
            readAttr(attrs, "StreetName"),
            readAttr(attrs, "StreetType"),
          ]
            .map((x) => (x != null ? String(x).trim() : ""))
            .filter(Boolean)
            .join(" ") || null;
    const owner = pickOwnerName(attrs);
    const legal = pickLegalDescription(attrs);
    return {
      status: "ok",
      source,
      data: {
        county: "Collin",
        regionCode: "TX",
        parcelId,
        situsAddress: situs,
        assessedUsd: null,
        taxableUsd: null,
        marketOrJustUsd: null,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: null,
            taxableUsd: null,
            marketOrJustUsd: null,
            taxAmountUsd: null,
            note:
              "Collin public Combined Parcels publishes owner/legal/site; CAD market values not on this layer — confirm on Collin CAD.",
          },
        ],
        acres: num(readAttr(attrs, "Acerage")),
        landUse: null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.collincad.org/",
        imapLabel: parcelId
          ? `Collin CAD (parcel ${parcelId})`
          : "Collin Central Appraisal District",
        method:
          "Address (AddressNumber + StreetName) then point query on Combined Parcels - Public (owner, legal, site).",
        disclaimer:
          "Collin Combined Parcels is a public ownership/legal sketch — certified values and sale history are on Collin CAD. Educational only.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: owner
          ? [
              {
                id: "collin-owner",
                dateLabel: null,
                amountUsd: null,
                grantor: null,
                grantee: owner,
                deedRef: null,
                source: "Collin Combined Parcels OwnerName",
              },
            ]
          : [],
        priorSaleHistory: [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Collin parcel request failed",
    };
  }
}



/** Pasco County public parcels assemblage (owner/just/sale; no MLS). */
const PASCO_PARCELS_URL =
  "https://services5.arcgis.com/mCjnd0SqezpuhWXd/arcgis/rest/services/Pasco_Parcels_With_Assemblage/FeatureServer/0/query";
const PASCO_OUT_FIELDS =
  "PARCEL_ID,PARCEL,OWNER_NAME,OWNER_NA_1,SITE_ADDRE,SITE_CITY,SITE_ZIP,JUST_VALUE,ASSD_VAL_C,TAXABLE_VA,LAND_VALUE,SALE_BOOK,SALE_PAGE,SALE_AMOUN,SALE_DATE,LEGAL_DESC";

function pascoSaleDate(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    if (raw < Date.UTC(1950, 0, 1)) return null;
    return new Date(raw).toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  return s ? s.slice(0, 10) : null;
}

async function queryPascoByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `UPPER(SITE_ADDRE) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(PASCO_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", PASCO_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "JUST_VALUE DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupPasco(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Pasco County Parcels With Assemblage (public ArcGIS Online)";
  try {
    const attrs =
      (await queryPascoByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(PASCO_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Pasco County parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "JUST_VALUE"));
    const assessed = num(readAttr(attrs, "ASSD_VAL_C"));
    const taxable = num(readAttr(attrs, "TAXABLE_VA"));
    const land = num(readAttr(attrs, "LAND_VALUE"));
    const parcelId =
      readAttr(attrs, "PARCEL_ID") != null
        ? String(readAttr(attrs, "PARCEL_ID")).trim()
        : readAttr(attrs, "PARCEL") != null
          ? String(readAttr(attrs, "PARCEL")).trim()
          : null;
    const situs =
      readAttr(attrs, "SITE_ADDRE") != null
        ? String(readAttr(attrs, "SITE_ADDRE")).replace(/\s+/g, " ").trim()
        : null;
    const owner =
      pickOwnerName(attrs) ||
      [readAttr(attrs, "OWNER_NAME"), readAttr(attrs, "OWNER_NA_1")]
        .map((x) => (x != null ? String(x).trim() : ""))
        .filter(Boolean)
        .join("; ") ||
      null;
    const saleDate = pascoSaleDate(readAttr(attrs, "SALE_DATE"));
    const sale = num(readAttr(attrs, "SALE_AMOUN"));
    const book = readAttr(attrs, "SALE_BOOK");
    const page = readAttr(attrs, "SALE_PAGE");
    const deedRef =
      book || page
        ? `OR ${book != null ? String(book) : "—"}/${page != null ? String(page) : "—"}`
        : null;
    const localTransfer =
      owner || saleDate || (sale != null && sale > 0) || deedRef
        ? [
            {
              id: "pasco-last-sale",
              dateLabel: saleDate,
              amountUsd: sale != null && sale > 0 ? sale : null,
              grantor: null as null,
              grantee: owner,
              deedRef,
              source: "Pasco Parcels SALE_DATE / SALE_AMOUN / SALE_BOOK / SALE_PAGE",
            },
          ]
        : [];
    const flSalesAttrs = await queryFlParcelsSalesByCounty(
      "Pasco",
      address,
      lat,
      lng,
    );
    const flSales = flSalesAttrs
      ? fdorSaleSlots(flSalesAttrs, "Pasco FL_Parcels SALE_PRC1/2 / OR_BOOK")
      : [];
    const sales = flSales.length ? flSales : localTransfer;
    const latest = sales[0] ?? null;
    return {
      status: "ok",
      source: flSales.length
        ? "Pasco Parcels With Assemblage + FL_Parcels sale slots (public)"
        : source,
      data: {
        county: "Pasco",
        regionCode: "FL",
        parcelId,
        situsAddress: situs,
        assessedUsd: assessed != null && assessed > 0 ? assessed : market,
        taxableUsd: taxable != null && taxable > 0 ? taxable : null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed != null && assessed > 0 ? assessed : market,
            taxableUsd: taxable != null && taxable > 0 ? taxable : null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null
                ? `Land $${land.toLocaleString()} · just $${market?.toLocaleString() ?? "—"} (Pasco JUST_VALUE).`
                : "Pasco JUST_VALUE / assessed / taxable — educational, not a listing price.",
          },
        ],
        acres: null,
        landUse: null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd:
          latest?.amountUsd ?? (sale != null && sale > 0 ? sale : null),
        lastSaleDate: latest?.dateLabel ?? saleDate,
        deedBook: book != null ? String(book) : null,
        deedPage: page != null ? String(page) : null,
        imapUrl: "https://www.pascopa.com/",
        imapLabel: parcelId
          ? `Pasco Property Appraiser (parcel ${parcelId})`
          : "Pasco County Property Appraiser",
        method:
          "Pasco_Parcels_With_Assemblage for owner/just; FL_Parcels SALE_PRC1/2 multi-sale deepen by CountyName=Pasco.",
        disclaimer:
          "Pasco values and FL_Parcels sale slots are educational public records — not a tax bill or listing price. Confirm on PASCOPA.",
        ownerName: owner,
        legalDescription:
          pickLegalDescription(attrs) ||
          (flSalesAttrs ? pickLegalDescription(flSalesAttrs) : null),
        ownershipHistory: sales.length
          ? sales
          : owner
            ? [
                {
                  id: "pasco-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Pasco Parcels OWNER_NAME",
                },
              ]
            : [],
        priorSaleHistory: sales,
        sourceLabel: flSales.length
          ? "Pasco Parcels With Assemblage + FL_Parcels sale slots (public)"
          : source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Pasco parcel request failed",
    };
  }
}

/** Brevard County Parcel Property (gis.brevardfl.gov) — public PA fields, no MLS. */
const BREVARD_PARCELS_URL =
  "https://gis.brevardfl.gov/gissrv/rest/services/Base_Map/Parcel_New_WKID2881/MapServer/5/query";
const BREVARD_OUT_FIELDS =
  "TaxAcct,PARCEL_ID,OWNER_NAME1,OWNER_NAME2,STREET_NUMBER,STREET_DIRECTION_PREFIX,STREET_NAME,STREET_TYPE,LEGAL_DESC,BLDG_VALUE,LAND_VALUE,HOMESTEAD_VALUE";
async function queryBrevardByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `STREET_NUMBER='${parts.num}' AND UPPER(STREET_NAME) LIKE '%${stem}%'`;
  const url = new URL(BREVARD_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", BREVARD_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "BLDG_VALUE DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

/** Address-then-point FL_Parcels SALE_PRC1/2 deepen for a named county (12s timeout). */
async function queryFlParcelsSalesByCounty(
  countyName: string,
  address: string,
  lat?: number,
  lng?: number,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (parts) {
    const stem = parts.name.split(" ")[0].replace(/'/g, "''");
    const where = `CountyName='${countyName.replace(/'/g, "''")}' AND UPPER(PHY_ADDR1) LIKE '${parts.num} %${stem}%'`;
    const url = new URL(FL_PARCELS_URL);
    url.searchParams.set("where", where);
    url.searchParams.set("outFields", FL_PARCELS_OUT_FIELDS);
    url.searchParams.set("returnGeometry", "false");
    url.searchParams.set("resultRecordCount", "5");
    url.searchParams.set("orderByFields", "JV DESC");
    url.searchParams.set("f", "json");
    try {
      const res = await fetch(url.toString(), {
        next: { revalidate: 86400 },
        signal: AbortSignal.timeout(12000),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          features?: Array<{ attributes: Record<string, unknown> }>;
        };
        const hit = json.features?.[0]?.attributes;
        if (hit) return hit;
      }
    } catch {
      /* fall through to point */
    }
  }
  if (lat == null || lng == null) return null;
  try {
    const pt = await queryArcGisPoint<Record<string, unknown>>(
      FL_PARCELS_URL,
      lat,
      lng,
    );
    const name = readAttr(pt, "CountyName");
    return name != null &&
      String(name).trim().toUpperCase() === countyName.toUpperCase()
      ? pt
      : null;
  } catch {
    return null;
  }
}

async function queryBrevardFlParcelsSales(
  address: string,
  lat?: number,
  lng?: number,
): Promise<Record<string, unknown> | null> {
  return queryFlParcelsSalesByCounty("Brevard", address, lat, lng);
}

async function lookupBrevard(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source =
    "Brevard Parcel Property + FL_Parcels sale slots (public)";
  try {
    const attrs =
      (await queryBrevardByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        BREVARD_PARCELS_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Brevard County parcel matched this address/point.",
      };
    }
    const land = num(readAttr(attrs, "LAND_VALUE"));
    const bldg = num(readAttr(attrs, "BLDG_VALUE"));
    const market =
      land != null || bldg != null ? (land ?? 0) + (bldg ?? 0) : null;
    const marketOrNull = market != null && market > 0 ? market : null;
    const taxAcct = readAttr(attrs, "TaxAcct");
    const parcelId =
      taxAcct != null
        ? String(taxAcct).trim()
        : readAttr(attrs, "PARCEL_ID") != null
          ? String(readAttr(attrs, "PARCEL_ID")).trim()
          : null;
    const situs = [
      readAttr(attrs, "STREET_NUMBER"),
      readAttr(attrs, "STREET_DIRECTION_PREFIX"),
      readAttr(attrs, "STREET_NAME"),
      readAttr(attrs, "STREET_TYPE"),
    ]
      .map((x) => (x != null ? String(x).trim() : ""))
      .filter(Boolean)
      .join(" ") || null;
    const owner =
      pickOwnerName(attrs) ||
      [readAttr(attrs, "OWNER_NAME1"), readAttr(attrs, "OWNER_NAME2")]
        .map((x) => (x != null ? String(x).trim() : ""))
        .filter(Boolean)
        .join("; ") ||
      null;
    const salesAttrs = await queryBrevardFlParcelsSales(address, lat, lng);
    const sales = salesAttrs
      ? fdorSaleSlots(
          salesAttrs,
          "Brevard FL_Parcels SALE_PRC1/2 / OR_BOOK",
        )
      : [];
    const latest = sales[0] ?? null;
    return {
      status: "ok",
      source,
      data: {
        county: "Brevard",
        regionCode: "FL",
        parcelId,
        situsAddress: situs,
        assessedUsd: marketOrNull,
        taxableUsd: null,
        marketOrJustUsd: marketOrNull,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: marketOrNull,
            taxableUsd: null,
            marketOrJustUsd: marketOrNull,
            taxAmountUsd: null,
            note:
              land != null || bldg != null
                ? `Land $${land?.toLocaleString() ?? "—"} · building $${bldg?.toLocaleString() ?? "—"} (Brevard Parcel Property).`
                : "Brevard land/building values — educational, not a listing price.",
          },
        ],
        acres: null,
        landUse: null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: latest?.amountUsd ?? null,
        lastSaleDate: latest?.dateLabel ?? null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.bcpao.us/",
        imapLabel: parcelId
          ? `Brevard Property Appraiser (acct ${parcelId})`
          : "Brevard County Property Appraiser",
        method:
          "Brevard Parcel Property for owner/values; FL_Parcels SALE_PRC1/2 multi-sale deepen by CountyName=Brevard.",
        disclaimer:
          "Brevard values and FL_Parcels sale slots are educational public records — not a tax bill or listing price. Confirm on BCPAO.",
        ownerName: owner,
        legalDescription:
          pickLegalDescription(attrs) ||
          (salesAttrs ? pickLegalDescription(salesAttrs) : null),
        ownershipHistory: sales.length
          ? sales
          : owner
            ? [
                {
                  id: "brevard-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Brevard Parcel Property OWNER_NAME1/2",
                },
              ]
            : [],
        priorSaleHistory: sales,
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Brevard parcel request failed",
    };
  }
}

/** Denton County CAD parcels (gis.dentoncounty.com) — public CAD values, no MLS. */
const DENTON_CAD_URL =
  "https://gis.dentoncounty.com/arcgis/rest/services/CAD/MapServer/0/query";
const DENTON_OUT_FIELDS =
  "prop_id,owner_name,situs,situs_num,situs_street,legal_desc,cert_mkt_val,cert_appr_val,cert_asses_val,main_imprv_val,legal_acreage,property_url,prop_val_yr,yr_blt";

async function queryDentonByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `situs_num='${parts.num}' AND UPPER(situs_street) LIKE '%${stem}%'`;
  const url = new URL(DENTON_CAD_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", DENTON_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "cert_mkt_val DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupDentonTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Denton County CAD Parcels (gis.dentoncounty.com)";
  try {
    const attrs =
      (await queryDentonByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(DENTON_CAD_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Denton County CAD parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "cert_mkt_val"));
    const appraised = num(readAttr(attrs, "cert_appr_val"));
    const assessed = num(readAttr(attrs, "cert_asses_val"));
    const impr = num(readAttr(attrs, "main_imprv_val"));
    const propId = readAttr(attrs, "prop_id");
    const parcelId = propId != null ? String(propId).trim() : null;
    const situs =
      readAttr(attrs, "situs") != null
        ? String(readAttr(attrs, "situs")).replace(/\s+/g, " ").trim()
        : null;
    const owner = pickOwnerName(attrs);
    const legal = pickLegalDescription(attrs);
    const year = num(readAttr(attrs, "prop_val_yr"));
    const yearBuilt = num(readAttr(attrs, "yr_blt"));
    const propUrl = readAttr(attrs, "property_url");
    return {
      status: "ok",
      source,
      data: {
        county: "Denton",
        regionCode: "TX",
        parcelId,
        situsAddress: situs,
        assessedUsd: assessed != null && assessed > 0 ? assessed : appraised ?? market,
        taxableUsd: null,
        marketOrJustUsd: market ?? appraised ?? assessed,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: year && year > 1990 ? year : null,
        history: [
          {
            year: year && year > 1990 ? year : null,
            assessedUsd: assessed != null && assessed > 0 ? assessed : appraised ?? market,
            taxableUsd: null,
            marketOrJustUsd: market ?? appraised ?? assessed,
            taxAmountUsd: null,
            note:
              impr != null
                ? `Improvements $${impr.toLocaleString()} · certified market $${market?.toLocaleString() ?? "—"} (Denton CAD).`
                : "Denton CAD certified market/appraised/assessed — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "legal_acreage")),
        landUse: null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl:
          propUrl != null && String(propUrl).trim()
            ? String(propUrl).trim()
            : "https://www.dentoncad.com/",
        imapLabel: parcelId
          ? `Denton CAD (prop ${parcelId})`
          : "Denton Central Appraisal District",
        method:
          "Address (situs_num + situs_street) then point query on Denton County CAD MapServer (owner, legal, certified market/appraised/assessed).",
        disclaimer:
          "Denton CAD certified values are educational public records — not a tax bill. Sale price not published on this layer; confirm on Denton CAD / Prodigy.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: owner
          ? [
              {
                id: "denton-owner",
                dateLabel: null,
                amountUsd: null,
                grantor: null,
                grantee: owner,
                deedRef: null,
                source: "Denton CAD owner_name",
              },
            ]
          : [],
        priorSaleHistory: [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Denton CAD request failed",
    };
  }
}



/** Lake County FL tax parcels (public school GIS backdrop layer with PA fields). */
const LAKE_FL_PARCELS_URL =
  "https://gis-apps.lake.k12.fl.us/server/rest/services/BaseLayers/TaxParcels_for_BackdropPurposes/MapServer/0/query";
const LAKE_FL_OUT_FIELDS =
  "ParcelNumber,OwnerName,PropertyAddress,OwnerCity,TotalJustValue,LandValue,BuildingValue,LastSalePrice,LastSaleDate,LastTaxAmount,YearBuilt,Acres,LandUseDescription";

function lakeFlSaleDate(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    if (raw < Date.UTC(1950, 0, 1)) return null;
    return new Date(raw).toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  if (!s) return null;
  // Layer sometimes publishes MM/DD/YYYY
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  return s.slice(0, 10);
}

async function queryLakeFlByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `UPPER(PropertyAddress) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(LAKE_FL_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", LAKE_FL_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "TotalJustValue DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupLakeFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source =
    "Lake County FL Tax Parcels (gis-apps.lake.k12.fl.us public backdrop)";
  try {
    const attrs =
      (await queryLakeFlByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        LAKE_FL_PARCELS_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Lake County FL parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "TotalJustValue"));
    const land = num(readAttr(attrs, "LandValue"));
    const bldg = num(readAttr(attrs, "BuildingValue"));
    const taxAmt = num(readAttr(attrs, "LastTaxAmount"));
    const parcelId =
      readAttr(attrs, "ParcelNumber") != null
        ? String(readAttr(attrs, "ParcelNumber")).trim()
        : null;
    const situs =
      readAttr(attrs, "PropertyAddress") != null
        ? String(readAttr(attrs, "PropertyAddress")).replace(/\s+/g, " ").trim()
        : null;
    const owner = pickOwnerName(attrs);
    const saleDate = lakeFlSaleDate(readAttr(attrs, "LastSaleDate"));
    const sale = num(readAttr(attrs, "LastSalePrice"));
    const yearBuilt = num(readAttr(attrs, "YearBuilt"));
    const localTransfer =
      owner || saleDate || (sale != null && sale > 0)
        ? [
            {
              id: "lake-fl-last-sale",
              dateLabel: saleDate,
              amountUsd: sale != null && sale > 0 ? sale : null,
              grantor: null as null,
              grantee: owner,
              deedRef: null as null,
              source: "Lake County FL TaxParcels LastSaleDate / LastSalePrice",
            },
          ]
        : [];
    const flSalesAttrs = await queryFlParcelsSalesByCounty(
      "Lake",
      address,
      lat,
      lng,
    );
    const flSales = flSalesAttrs
      ? fdorSaleSlots(flSalesAttrs, "Lake FL_Parcels SALE_PRC1/2 / OR_BOOK")
      : [];
    const sales = flSales.length ? flSales : localTransfer;
    const latest = sales[0] ?? null;
    return {
      status: "ok",
      source: flSales.length
        ? "Lake County FL Tax Parcels + FL_Parcels sale slots (public)"
        : source,
      data: {
        county: "Lake",
        regionCode: "FL",
        parcelId,
        situsAddress: situs,
        assessedUsd: market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: taxAmt != null && taxAmt > 0 ? taxAmt : null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: taxAmt != null && taxAmt > 0 ? taxAmt : null,
            note:
              land != null || bldg != null
                ? `Land $${land?.toLocaleString() ?? "—"} · building $${bldg?.toLocaleString() ?? "—"} (Lake TotalJustValue).`
                : "Lake County TotalJustValue — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "Acres")),
        landUse:
          readAttr(attrs, "LandUseDescription") != null
            ? String(readAttr(attrs, "LandUseDescription"))
            : null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: null,
        lastSalePriceUsd:
          latest?.amountUsd ?? (sale != null && sale > 0 ? sale : null),
        lastSaleDate: latest?.dateLabel ?? saleDate,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.lakecopropappr.com/",
        imapLabel: parcelId
          ? `Lake County Property Appraiser (parcel ${parcelId})`
          : "Lake County Property Appraiser",
        method:
          "Lake TaxParcels backdrop for owner/just/tax; FL_Parcels SALE_PRC1/2 multi-sale deepen by CountyName=Lake.",
        disclaimer:
          "Lake County values and FL_Parcels sale slots are educational public records — not a tax bill or listing price. Confirm on the Property Appraiser site.",
        ownerName: owner,
        legalDescription:
          pickLegalDescription(attrs) ||
          (flSalesAttrs ? pickLegalDescription(flSalesAttrs) : null),
        ownershipHistory: sales.length
          ? sales
          : owner
            ? [
                {
                  id: "lake-fl-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Lake County TaxParcels OwnerName",
                },
              ]
            : [],
        priorSaleHistory: sales,
        taxPaymentHistory:
          taxAmt != null && taxAmt > 0
            ? [
                {
                  id: "lake-fl-last-tax",
                  year: null,
                  amountUsd: taxAmt,
                  status: "published",
                  paidDateLabel: null,
                  source: "Lake County TaxParcels LastTaxAmount",
                },
              ]
            : [],
        sourceLabel: flSales.length
          ? "Lake County FL Tax Parcels + FL_Parcels sale slots (public)"
          : source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Lake County FL parcel request failed",
    };
  }
}

/** Williamson County TX WCAD parcels (gis.wilco.org public). */
const WILLIAMSON_WCAD_URL =
  "https://gis.wilco.org/arcgis/rest/services/public/county_wcad_parcels/MapServer/0/query";
const WILLIAMSON_OUT_FIELDS =
  "PARCELID,OWNERNME1,OWNERNME2,SITEADDRESS,PropertyAddress,LNDVALUE,CNTASSDVAL,CNTTXBLVAL,LegalDesc,PropertyID,Book,Page,RESYRBLT,BLDGAREA";

async function queryWilliamsonByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `UPPER(SITEADDRESS) LIKE '${parts.num} %${stem}%' OR UPPER(PropertyAddress) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(WILLIAMSON_WCAD_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", WILLIAMSON_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "CNTASSDVAL DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = json.features ?? [];
  if (!feats.length) return null;
  const ranked = [...feats].sort((a, b) => {
    const va = num(readAttr(a.attributes, "CNTASSDVAL")) ?? 0;
    const vb = num(readAttr(b.attributes, "CNTASSDVAL")) ?? 0;
    return vb - va;
  });
  return ranked[0]?.attributes ?? null;
}

async function lookupWilliamsonTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Williamson County WCAD parcels (gis.wilco.org public)";
  try {
    const attrs =
      (await queryWilliamsonByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        WILLIAMSON_WCAD_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Williamson / WCAD parcel matched this address/point.",
      };
    }
    const assessed = num(readAttr(attrs, "CNTASSDVAL"));
    const taxable = num(readAttr(attrs, "CNTTXBLVAL"));
    const land = num(readAttr(attrs, "LNDVALUE"));
    const parcelId =
      readAttr(attrs, "PARCELID") != null
        ? String(readAttr(attrs, "PARCELID")).trim()
        : readAttr(attrs, "PropertyID") != null
          ? String(readAttr(attrs, "PropertyID")).trim()
          : null;
    const situs =
      readAttr(attrs, "SITEADDRESS") != null
        ? String(readAttr(attrs, "SITEADDRESS")).replace(/\s+/g, " ").trim()
        : readAttr(attrs, "PropertyAddress") != null
          ? String(readAttr(attrs, "PropertyAddress")).replace(/\s+/g, " ").trim()
          : null;
    const owner =
      pickOwnerName(attrs) ||
      [readAttr(attrs, "OWNERNME1"), readAttr(attrs, "OWNERNME2")]
        .map((x) => (x != null ? String(x).trim() : ""))
        .filter(Boolean)
        .join("; ") ||
      null;
    const legal =
      pickLegalDescription(attrs) ||
      (readAttr(attrs, "LegalDesc") != null
        ? String(readAttr(attrs, "LegalDesc")).trim()
        : null);
    const yearBuilt = num(readAttr(attrs, "RESYRBLT"));
    const sqft = num(readAttr(attrs, "BLDGAREA"));
    const book = readAttr(attrs, "Book");
    const page = readAttr(attrs, "Page");
    return {
      status: "ok",
      source,
      data: {
        county: "Williamson",
        regionCode: "TX",
        parcelId,
        situsAddress: situs,
        assessedUsd: assessed != null && assessed > 0 ? assessed : null,
        taxableUsd: taxable != null && taxable > 0 ? taxable : null,
        marketOrJustUsd: assessed != null && assessed > 0 ? assessed : null,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed != null && assessed > 0 ? assessed : null,
            taxableUsd: taxable != null && taxable > 0 ? taxable : null,
            marketOrJustUsd: assessed != null && assessed > 0 ? assessed : null,
            taxAmountUsd: null,
            note:
              land != null
                ? `Land $${land.toLocaleString()} · assessed $${assessed?.toLocaleString() ?? "—"} (WCAD CNTASSDVAL).`
                : "Williamson WCAD assessed/taxable — educational, not a listing price.",
          },
        ],
        acres: null,
        landUse: null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: sqft && sqft > 0 ? sqft : null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: book != null ? String(book) : null,
        deedPage: page != null ? String(page) : null,
        imapUrl: "https://search.wcad.org/",
        imapLabel: parcelId
          ? `Williamson CAD (parcel ${parcelId})`
          : "Williamson Central Appraisal District",
        method:
          "Address (SITEADDRESS) then point query on gis.wilco.org public county_wcad_parcels (owner, legal, assessed/taxable).",
        disclaimer:
          "Williamson WCAD assessed/taxable values are educational public records — not a tax bill. Confirm certified values on WCAD.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: owner
          ? [
              {
                id: "williamson-owner",
                dateLabel: null,
                amountUsd: null,
                grantor: null,
                grantee: owner,
                deedRef:
                  book || page
                    ? `OR ${book != null ? String(book) : "—"}/${page != null ? String(page) : "—"}`
                    : null,
                source: "Williamson WCAD OWNERNME1/2",
              },
            ]
          : [],
        priorSaleHistory: [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Williamson WCAD request failed",
    };
  }
}

const NASSAU_PARCELS_URL =
  "https://services3.arcgis.com/ImYoiBnIj5kSaAsi/arcgis/rest/services/Nassau_FL_Parcels/FeatureServer/0/query";

/** Polk County FL PA extract hosted as ArcGIS Online "Ownership" (layer name polk_parcel). */
const POLK_PARCELS_URL =
  "https://services.arcgis.com/4qIOeADCgonipFEW/arcgis/rest/services/Ownership/FeatureServer/0/query";

async function lookupNassauFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Nassau",
    queryUrl: NASSAU_PARCELS_URL,
    coNo: null,
    source: "Nassau County FL Parcels (public ArcGIS Online cadastral)",
    imapUrl: "https://www.nassauflpa.com/",
    imapLabel: "Nassau County Property Appraiser",
  });
}

async function lookupPolkFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  // This hosted extract uses CO_NO=63 for Polk (not the classic DOR 53 code).
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Polk",
    queryUrl: POLK_PARCELS_URL,
    coNo: 63,
    source: "Polk County Ownership / polk_parcel cadastral (ArcGIS Online public)",
    imapUrl: "https://www.polkpa.org/",
    imapLabel: "Polk County Property Appraiser",
  });
}



/** Marion County FL parcels via Ocala public FeatureServer (countywide coverage). */
const MARION_PARCELS_URL =
  "https://gis.ocalafl.org/arcgis/rest/services/Public/Parcels/FeatureServer/0/query";
const MARION_OUT_FIELDS =
  "parcel,alt_key,name,situs_1,situs_2,assd_val,tot_val,tot_lnd_va,tot_bld_va,tot_tax_va,tot_taxes,bk1,pg1,mo1,yr1,pr_1,acres,yrblt1,use_sf,pc";

function marionSaleDate(year: unknown, month: unknown): string | null {
  const y = num(year);
  if (y == null || y < 1950 || y > 2100) return null;
  const m = num(month) ?? 1;
  const mm = Math.min(12, Math.max(1, m));
  return `${y}-${String(mm).padStart(2, "0")}-01`;
}

async function queryMarionFlByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `UPPER(situs_1) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(MARION_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", MARION_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "tot_val DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupMarionFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Marion County parcels (gis.ocalafl.org Public/Parcels)";
  try {
    const attrs =
      (await queryMarionFlByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        MARION_PARCELS_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Marion County parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "tot_val"));
    const assessed = num(readAttr(attrs, "assd_val"));
    const taxable = num(readAttr(attrs, "tot_tax_va"));
    const taxes = num(readAttr(attrs, "tot_taxes"));
    const land = num(readAttr(attrs, "tot_lnd_va"));
    const bldg = num(readAttr(attrs, "tot_bld_va"));
    const parcelId =
      readAttr(attrs, "parcel") != null
        ? String(readAttr(attrs, "parcel")).trim()
        : readAttr(attrs, "alt_key") != null
          ? String(readAttr(attrs, "alt_key")).trim()
          : null;
    const situs =
      readAttr(attrs, "situs_1") != null
        ? String(readAttr(attrs, "situs_1")).replace(/\s+/g, " ").trim()
        : null;
    const owner = pickOwnerName(attrs);
    const sale = num(readAttr(attrs, "pr_1"));
    const saleDate = marionSaleDate(readAttr(attrs, "yr1"), readAttr(attrs, "mo1"));
    const book = readAttr(attrs, "bk1");
    const page = readAttr(attrs, "pg1");
    const deedRef =
      book || page
        ? `OR ${book != null ? String(book).trim() || "—" : "—"}/${page != null ? String(page).trim() || "—" : "—"}`
        : null;
    const localTransfer =
      owner || saleDate || (sale != null && sale > 0) || deedRef
        ? [
            {
              id: "marion-last-sale",
              dateLabel: saleDate,
              amountUsd: sale != null && sale > 0 ? sale : null,
              grantor: null as null,
              grantee: owner,
              deedRef,
              source: "Marion Public/Parcels pr_1 / yr1 / mo1 / bk1 / pg1",
            },
          ]
        : [];
    const flSalesAttrs = await queryFlParcelsSalesByCounty(
      "Marion",
      address,
      lat,
      lng,
    );
    const flSales = flSalesAttrs
      ? fdorSaleSlots(flSalesAttrs, "Marion FL_Parcels SALE_PRC1/2 / OR_BOOK")
      : [];
    const sales = flSales.length ? flSales : localTransfer;
    const latest = sales[0] ?? null;
    const yearBuilt = num(readAttr(attrs, "yrblt1"));
    const sqft = num(readAttr(attrs, "use_sf"));
    return {
      status: "ok",
      source: flSales.length
        ? "Marion Public/Parcels + FL_Parcels sale slots (public)"
        : source,
      data: {
        county: "Marion",
        regionCode: "FL",
        parcelId,
        situsAddress: situs,
        assessedUsd: assessed != null && assessed > 0 ? assessed : market,
        taxableUsd: taxable != null && taxable > 0 ? taxable : null,
        marketOrJustUsd: market,
        taxAmountUsd: taxes != null && taxes > 0 ? taxes : null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed != null && assessed > 0 ? assessed : market,
            taxableUsd: taxable != null && taxable > 0 ? taxable : null,
            marketOrJustUsd: market,
            taxAmountUsd: taxes != null && taxes > 0 ? taxes : null,
            note:
              land != null || bldg != null
                ? `Land $${land?.toLocaleString() ?? "—"} · building $${bldg?.toLocaleString() ?? "—"} (Marion tot_val).`
                : "Marion tot_val / assd_val — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "acres")),
        landUse:
          readAttr(attrs, "pc") != null ? `PC ${String(readAttr(attrs, "pc"))}` : null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: sqft && sqft > 0 ? sqft : null,
        lastSalePriceUsd:
          latest?.amountUsd ?? (sale != null && sale > 0 ? sale : null),
        lastSaleDate: latest?.dateLabel ?? saleDate,
        deedBook: book != null ? String(book).trim() || null : null,
        deedPage: page != null ? String(page).trim() || null : null,
        imapUrl: "https://www.pa.marion.fl.us/",
        imapLabel: parcelId
          ? `Marion Property Appraiser (parcel ${parcelId})`
          : "Marion County Property Appraiser",
        method:
          "Ocala Public/Parcels for owner/values/tax; FL_Parcels SALE_PRC1/2 multi-sale deepen by CountyName=Marion.",
        disclaimer:
          "Marion values and FL_Parcels sale slots are educational public records — not a tax bill or listing price. Confirm on MCPA.",
        ownerName: owner,
        legalDescription:
          pickLegalDescription(attrs) ||
          (flSalesAttrs ? pickLegalDescription(flSalesAttrs) : null),
        ownershipHistory: sales.length
          ? sales
          : owner
            ? [
                {
                  id: "marion-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Marion Public/Parcels owner",
                },
              ]
            : [],
        priorSaleHistory: sales,
        taxPaymentHistory:
          taxes != null && taxes > 0
            ? [
                {
                  id: "marion-taxes",
                  year: null,
                  amountUsd: taxes,
                  status: "published",
                  paidDateLabel: null,
                  source: "Marion Public/Parcels tot_taxes",
                },
              ]
            : [],
        sourceLabel: flSales.length
          ? "Marion Public/Parcels + FL_Parcels sale slots (public)"
          : source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Marion parcel request failed",
    };
  }
}

/** Fort Bend CAD public parcel data (ArcGIS Online). */
const FORT_BEND_PARCELS_URL =
  "https://services2.arcgis.com/D4saGHECICkCeoJm/arcgis/rest/services/FBCAD_Public_Data/FeatureServer/0/query";
const FORT_BEND_OUT_FIELDS =
  "PROPNUMBER,OWNERNAME,SITUS,SITUSSNO,SITUSPRDIR,SITUSSNM,SITUSSTP,SITUSAPT,TOTALVALUE,LANDVALUE,IMPVALUE,LEGAL,DEEDDATE,DEEDBOOK,DEEDPAGE,YEARBUILT,TOTSQFTLVG,LANDSIZEAC";

function fortBendDeedDate(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    if (raw < Date.UTC(1950, 0, 1)) return null;
    return new Date(raw).toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  return s ? s.slice(0, 10) : null;
}

async function queryFortBendByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `SITUSSNO='${parts.num}' AND UPPER(SITUSSNM) LIKE '%${stem}%'`;
  const url = new URL(FORT_BEND_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", FORT_BEND_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "TOTALVALUE DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupFortBendTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Fort Bend CAD Public Parcel Data (ArcGIS Online)";
  try {
    const attrs =
      (await queryFortBendByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        FORT_BEND_PARCELS_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Fort Bend CAD parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "TOTALVALUE"));
    const land = num(readAttr(attrs, "LANDVALUE"));
    const impr = num(readAttr(attrs, "IMPVALUE"));
    const parcelId =
      readAttr(attrs, "PROPNUMBER") != null
        ? String(readAttr(attrs, "PROPNUMBER")).trim()
        : null;
    const situs =
      readAttr(attrs, "SITUS") != null
        ? String(readAttr(attrs, "SITUS")).replace(/\s+/g, " ").trim()
        : null;
    const owner = pickOwnerName(attrs);
    const legal = pickLegalDescription(attrs);
    const deedDate = fortBendDeedDate(readAttr(attrs, "DEEDDATE"));
    const book = readAttr(attrs, "DEEDBOOK");
    const page = readAttr(attrs, "DEEDPAGE");
    const deedRef =
      book || page
        ? `OR ${book != null ? String(book) : "—"}/${page != null ? String(page) : "—"}`
        : null;
    const transfer =
      owner || deedDate || deedRef
        ? [
            {
              id: "fort-bend-deed",
              dateLabel: deedDate,
              amountUsd: null,
              grantor: null,
              grantee: owner,
              deedRef,
              source: "Fort Bend CAD DEEDDATE / DEEDBOOK / DEEDPAGE",
            },
          ]
        : [];
    const yearBuilt = num(readAttr(attrs, "YEARBUILT"));
    const sqft = num(readAttr(attrs, "TOTSQFTLVG"));
    return {
      status: "ok",
      source,
      data: {
        county: "Fort Bend",
        regionCode: "TX",
        parcelId,
        situsAddress: situs,
        assessedUsd: market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${impr?.toLocaleString() ?? "—"} (FBCAD TOTALVALUE).`
                : "Fort Bend CAD TOTALVALUE — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "LANDSIZEAC")),
        landUse: null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: sqft && sqft > 0 ? sqft : null,
        lastSalePriceUsd: null,
        lastSaleDate: deedDate,
        deedBook: book != null ? String(book) : null,
        deedPage: page != null ? String(page) : null,
        imapUrl: "https://www.fbcad.org/",
        imapLabel: parcelId
          ? `Fort Bend CAD (prop ${parcelId})`
          : "Fort Bend Central Appraisal District",
        method:
          "Address (SITUSSNO + SITUSSNM) then point query on FBCAD_Public_Data (owner, legal, total/land/imp values, deed date/book/page).",
        disclaimer:
          "Fort Bend CAD public values and deed fields are educational — not a tax bill or listing price. Sale amount not published on this layer; confirm on FBCAD.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: transfer,
        priorSaleHistory: transfer,
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Fort Bend CAD request failed",
    };
  }
}



/** Alachua / Gainesville parcels with just value + sale (city layer) and ACPA countywide owner fallback. */
const GAINESVILLE_PARCELS_URL =
  "https://services2.arcgis.com/Zzhtlau4ccHkQgTu/arcgis/rest/services/Gainesville_Parcels_35/FeatureServer/0/query";
const GAINESVILLE_OUT_FIELDS =
  "parcel,Address1,Address2,firstName1,JustValue,ImpValue,TaxAmount,TaxYear,SaleDate,SaleAmount";
const ACPA_PARCELS_URL =
  "https://services.arcgis.com/cNo3jpluyt69V8Ek/arcgis/rest/services/PublicParcel/FeatureServer/0/query";
const ACPA_OUT_FIELDS =
  "Name,Prop_ID,Owner_Mail_Name,FULLADDR,INC_MUNI,POST_CODE,StatedArea";

function alachuaSaleDate(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    if (raw < Date.UTC(1950, 0, 1)) return null;
    return new Date(raw).toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  return s ? s.slice(0, 10) : null;
}

async function queryGainesvilleByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `UPPER(Address1) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(GAINESVILLE_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", GAINESVILLE_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "JustValue DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function queryAcpaByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `UPPER(FULLADDR) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(ACPA_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", ACPA_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupAlachuaFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const sourceGnv = "Gainesville / Alachua parcels (JustValue + sale)";
  const sourceAcpa = "Alachua County ACPA PublicParcel (owner/site)";
  try {
    const gnv =
      (await queryGainesvilleByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        GAINESVILLE_PARCELS_URL,
        lat,
        lng,
      ));
    if (gnv && (num(readAttr(gnv, "JustValue")) || readAttr(gnv, "parcel"))) {
      const market = num(readAttr(gnv, "JustValue"));
      const impr = num(readAttr(gnv, "ImpValue"));
      const taxAmt = num(readAttr(gnv, "TaxAmount"));
      const year = num(readAttr(gnv, "TaxYear"));
      const parcelId =
        readAttr(gnv, "parcel") != null
          ? String(readAttr(gnv, "parcel")).trim()
          : null;
      const situs =
        readAttr(gnv, "Address1") != null
          ? String(readAttr(gnv, "Address1")).replace(/\s+/g, " ").trim()
          : null;
      const owner =
        pickOwnerName(gnv) ||
        (readAttr(gnv, "firstName1") != null
          ? String(readAttr(gnv, "firstName1")).trim()
          : null);
      const saleDate = alachuaSaleDate(readAttr(gnv, "SaleDate"));
      const sale = num(readAttr(gnv, "SaleAmount"));
      const localTransfer =
        owner || saleDate || (sale != null && sale > 0)
          ? [
              {
                id: "alachua-gnv-sale",
                dateLabel: saleDate,
                amountUsd: sale != null && sale > 0 ? sale : null,
                grantor: null as null,
                grantee: owner,
                deedRef: null as null,
                source: "Gainesville_Parcels SaleDate / SaleAmount",
              },
            ]
          : [];
      const flSalesAttrs = await queryFlParcelsSalesByCounty(
        "Alachua",
        address,
        lat,
        lng,
      );
      const flSales = flSalesAttrs
        ? fdorSaleSlots(flSalesAttrs, "Alachua FL_Parcels SALE_PRC1/2 / OR_BOOK")
        : [];
      const sales = flSales.length ? flSales : localTransfer;
      const latest = sales[0] ?? null;
      return {
        status: "ok",
        source: flSales.length
          ? "Gainesville / Alachua parcels + FL_Parcels sale slots (public)"
          : sourceGnv,
        data: {
          county: "Alachua",
          regionCode: "FL",
          parcelId,
          situsAddress: situs,
          assessedUsd: market,
          taxableUsd: null,
          marketOrJustUsd: market,
          taxAmountUsd: taxAmt != null && taxAmt > 0 ? taxAmt : null,
          taxAmountEstimated: false,
          valuationYear: year && year > 1990 ? year : null,
          history: [
            {
              year: year && year > 1990 ? year : null,
              assessedUsd: market,
              taxableUsd: null,
              marketOrJustUsd: market,
              taxAmountUsd: taxAmt != null && taxAmt > 0 ? taxAmt : null,
              note:
                impr != null
                  ? `Improvements $${impr.toLocaleString()} · just $${market?.toLocaleString() ?? "—"} (Gainesville JustValue).`
                  : "Gainesville JustValue — educational, not a listing price.",
            },
          ],
          acres: null,
          landUse: null,
          yearBuilt: null,
          livingAreaSqft: null,
          lastSalePriceUsd:
            latest?.amountUsd ?? (sale != null && sale > 0 ? sale : null),
          lastSaleDate: latest?.dateLabel ?? saleDate,
          deedBook: null,
          deedPage: null,
          imapUrl: "https://www.acpafl.org/",
          imapLabel: parcelId
            ? `Alachua Property Appraiser (parcel ${parcelId})`
            : "Alachua County Property Appraiser",
          method:
            "Gainesville_Parcels for just/tax; FL_Parcels SALE_PRC1/2 multi-sale deepen by CountyName=Alachua; ACPA fallback when city layer misses.",
          disclaimer:
            "Alachua values and FL_Parcels sale slots are educational public records — not a tax bill. Confirm on ACPA.",
          ownerName: owner,
          legalDescription:
            pickLegalDescription(gnv) ||
            (flSalesAttrs ? pickLegalDescription(flSalesAttrs) : null),
          ownershipHistory: sales,
          priorSaleHistory: sales,
          taxPaymentHistory:
            taxAmt != null && taxAmt > 0
              ? [
                  {
                    id: "alachua-tax",
                    year: year && year > 1990 ? year : null,
                    amountUsd: taxAmt,
                    status: "published",
                    paidDateLabel: null,
                    source: "Gainesville_Parcels TaxAmount",
                  },
                ]
              : [],
          sourceLabel: flSales.length
            ? "Gainesville / Alachua parcels + FL_Parcels sale slots (public)"
            : sourceGnv,
          fetchedAt: new Date().toISOString(),
        },
      };
    }

    const acpa =
      (await queryAcpaByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(ACPA_PARCELS_URL, lat, lng));
    if (!acpa) {
      return {
        status: "unavailable",
        source: sourceAcpa,
        note: "No Alachua County parcel matched this address/point.",
      };
    }
    const parcelId =
      readAttr(acpa, "Name") != null
        ? String(readAttr(acpa, "Name")).trim()
        : readAttr(acpa, "Prop_ID") != null
          ? String(readAttr(acpa, "Prop_ID")).trim()
          : null;
    const situs =
      readAttr(acpa, "FULLADDR") != null
        ? String(readAttr(acpa, "FULLADDR")).replace(/\s+/g, " ").trim()
        : null;
    const owner =
      pickOwnerName(acpa) ||
      (readAttr(acpa, "Owner_Mail_Name") != null
        ? String(readAttr(acpa, "Owner_Mail_Name")).trim()
        : null);
    return {
      status: "ok",
      source: sourceAcpa,
      data: {
        county: "Alachua",
        regionCode: "FL",
        parcelId,
        situsAddress: situs,
        assessedUsd: null,
        taxableUsd: null,
        marketOrJustUsd: null,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: null,
            taxableUsd: null,
            marketOrJustUsd: null,
            taxAmountUsd: null,
            note:
              "ACPA PublicParcel publishes owner/site; just values not on this layer — confirm on ACPA.",
          },
        ],
        acres: num(readAttr(acpa, "StatedArea")),
        landUse: null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.acpafl.org/",
        imapLabel: parcelId
          ? `Alachua Property Appraiser (parcel ${parcelId})`
          : "Alachua County Property Appraiser",
        method:
          "Fallback address/point on ACPA PublicParcel (owner + FULLADDR) after Gainesville value layer miss.",
        disclaimer:
          "ACPA PublicParcel is an ownership/site sketch — certified values and sale history are on ACPA. Educational only.",
        ownerName: owner,
        legalDescription: null,
        ownershipHistory: owner
          ? [
              {
                id: "acpa-owner",
                dateLabel: null,
                amountUsd: null,
                grantor: null,
                grantee: owner,
                deedRef: null,
                source: "ACPA PublicParcel Owner_Mail_Name",
              },
            ]
          : [],
        priorSaleHistory: [],
        sourceLabel: sourceAcpa,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source: sourceGnv,
      note: e instanceof Error ? e.message : "Alachua parcel request failed",
    };
  }
}

/** Montgomery County TX MCAD tax parcels (owner/legal/situs public view). */
const MCAD_PARCELS_URL =
  "https://services1.arcgis.com/PRoAPGnMSUqvTrzq/arcgis/rest/services/Tax_Parcel_view/FeatureServer/0/query";
const MCAD_OUT_FIELDS =
  "PIN,pid,ownerName,situs,legalDescription,imprvActualYearBuilt,imprvMainArea,stateCd,taxingUnits,pYear";

async function queryMcadByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `UPPER(situs) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(MCAD_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", MCAD_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupMontgomeryTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Montgomery County MCAD Tax Parcel View (public)";
  try {
    const attrs =
      (await queryMcadByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(MCAD_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Montgomery / MCAD parcel matched this address/point.",
      };
    }
    const parcelId = (() => {
      const p = readAttr(attrs, "PIN") ?? readAttr(attrs, "pid");
      return p != null ? String(p).trim() : null;
    })();
    const situs =
      readAttr(attrs, "situs") != null
        ? String(readAttr(attrs, "situs")).replace(/\s+/g, " ").trim()
        : null;
    const owner = pickOwnerName(attrs);
    const legal = pickLegalDescription(attrs);
    const yearBuilt = num(readAttr(attrs, "imprvActualYearBuilt"));
    const sqft = num(readAttr(attrs, "imprvMainArea"));
    const year = num(readAttr(attrs, "pYear"));
    return {
      status: "ok",
      source,
      data: {
        county: "Montgomery",
        regionCode: "TX",
        parcelId,
        situsAddress: situs,
        assessedUsd: null,
        taxableUsd: null,
        marketOrJustUsd: null,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: year && year > 1990 ? year : null,
        history: [
          {
            year: year && year > 1990 ? year : null,
            assessedUsd: null,
            taxableUsd: null,
            marketOrJustUsd: null,
            taxAmountUsd: null,
            note:
              "MCAD public Tax Parcel View publishes owner/legal/situs; certified market values not on this layer — confirm on MCAD.",
          },
        ],
        acres: null,
        landUse:
          readAttr(attrs, "stateCd") != null
            ? `State class ${String(readAttr(attrs, "stateCd"))}`
            : null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: sqft && sqft > 0 ? sqft : null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.mcad-tx.org/",
        imapLabel: parcelId
          ? `Montgomery CAD (PIN ${parcelId})`
          : "Montgomery Central Appraisal District",
        method:
          "Address (situs) then point query on MCAD Tax_Parcel_view (owner, legal, situs, year built/sqft).",
        disclaimer:
          "MCAD Tax Parcel View is an ownership/legal sketch — certified values and sale history are on MCAD. Educational only.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: owner
          ? [
              {
                id: "mcad-owner",
                dateLabel: null,
                amountUsd: null,
                grantor: null,
                grantee: owner,
                deedRef: null,
                source: "MCAD Tax_Parcel_view ownerName",
              },
            ]
          : [],
        priorSaleHistory: [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Montgomery MCAD request failed",
    };
  }
}



/** Leon County FL NAL parcels (intervector public Parnal overlay). */
const LEON_PARCELS_URL =
  "https://intervector.leoncountyfl.gov/intervector/rest/services/MapServices/TLC_OverlayParnal_D_WM/MapServer/0/query";
const LEON_OUT_FIELDS =
  "TAXID,OWNER1,OWNER2,SITEADDR,LEGAL1,LEGAL2,LEGAL3,PYR_MARKET,PYR_LAND,PYR_BLDG,PYR_TAXABL,PYR_TAXES,PRICE_S1,SALEDTE_S1,BOOK_S1,PAGE_S1,PRICE_S2,SALEDTE_S2,BOOK_S2,PAGE_S2,YR_BLT,BASE_SQ_FT,CALC_ACREA";

function leonSaleDate(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    if (raw < Date.UTC(1950, 0, 1)) return null;
    return new Date(raw).toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  if (!s) return null;
  // Leon publishes MMDDYY or MMYYYY (e.g. 011990)
  if (/^\d{6}$/.test(s)) {
    const mm = Number(s.slice(0, 2));
    const rest = s.slice(2);
    if (rest.length === 4) {
      const yyyy = Number(rest);
      if (yyyy >= 1950 && yyyy <= 2100 && mm >= 1 && mm <= 12) {
        return `${yyyy}-${String(mm).padStart(2, "0")}-01`;
      }
    }
    const dd = Number(s.slice(2, 4));
    let yy = Number(s.slice(4, 6));
    const yyyy = yy >= 50 ? 1900 + yy : 2000 + yy;
    if (yyyy >= 1950 && yyyy <= 2100 && mm >= 1 && mm <= 12) {
      return `${yyyy}-${String(mm).padStart(2, "0")}-${String(Math.min(28, Math.max(1, dd))).padStart(2, "0")}`;
    }
  }
  return s.slice(0, 10);
}

type LeonSaleRow = {
  id: string;
  dateLabel: string | null;
  amountUsd: number | null;
  grantor: string | null;
  grantee: string | null;
  deedRef: string | null;
  source: string;
};

function leonSaleSlots(attrs: Record<string, unknown>): LeonSaleRow[] {
  const owner = pickOwnerName(attrs);
  const out: LeonSaleRow[] = [];
  for (const i of [1, 2] as const) {
    const price = num(readAttr(attrs, `PRICE_S${i}`));
    const dateLabel = leonSaleDate(readAttr(attrs, `SALEDTE_S${i}`));
    const book = readAttr(attrs, `BOOK_S${i}`);
    const page = readAttr(attrs, `PAGE_S${i}`);
    if ((price == null || price <= 0) && !dateLabel && book == null) continue;
    out.push({
      id: `leon-sale-${i}`,
      dateLabel,
      amountUsd: price != null && price > 0 ? price : null,
      grantor: null,
      grantee: i === 1 ? owner : null,
      deedRef:
        book || page
          ? `OR ${book != null ? String(book) : "—"}/${page != null ? String(page) : "—"}`
          : null,
      source: "Leon County Parnal PRICE_S / SALEDTE_S / BOOK_S / PAGE_S",
    });
  }
  return out;
}

const LEON_SALES_MAPSERVER =
  "https://intervector.leoncountyfl.gov/intervector/rest/services/MapServices/LCPA_Last3YearsSales_D_WM/MapServer";

/** Public Leon PA last-3-years sales by TAXID / SALES_PARID (grantor/grantee). */
async function queryLeonSalesByParid(parid: string): Promise<LeonSaleRow[]> {
  const id = parid.replace(/\s+/g, " ").trim();
  if (!id) return [];
  const safe = id.replace(/'/g, "''");
  const where = `SALES_PARID='${safe}' OR TAXPARCELS_ID='${safe}'`;
  const out: LeonSaleRow[] = [];
  const seen = new Set<string>();
  for (const layer of [0, 1, 2]) {
    try {
      const url = new URL(`${LEON_SALES_MAPSERVER}/${layer}/query`);
      url.searchParams.set("where", where);
      url.searchParams.set(
        "outFields",
        "SALES_PARID,SALES_SALEDT,SALES_PRICE,SALES_BOOK,SALES_PAGE,SALES_OLDOWN,SALES_OWN1,SALES_SEQ,TAXPARCELS_ID",
      );
      url.searchParams.set("returnGeometry", "false");
      url.searchParams.set("resultRecordCount", "12");
      url.searchParams.set("orderByFields", "SALES_SALEDT DESC");
      url.searchParams.set("f", "json");
      const res = await fetch(url.toString(), {
        next: { revalidate: 86400 },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        features?: Array<{ attributes: Record<string, unknown> }>;
      };
      for (const f of json.features ?? []) {
        const a = f.attributes;
        const price = num(readAttr(a, "SALES_PRICE"));
        const dateLabel = leonSaleDate(readAttr(a, "SALES_SALEDT"));
        const book = readAttr(a, "SALES_BOOK");
        const page = readAttr(a, "SALES_PAGE");
        const grantor =
          readAttr(a, "SALES_OLDOWN") != null
            ? String(readAttr(a, "SALES_OLDOWN")).replace(/\s+/g, " ").trim()
            : null;
        const grantee =
          readAttr(a, "SALES_OWN1") != null
            ? String(readAttr(a, "SALES_OWN1")).replace(/\s+/g, " ").trim()
            : null;
        const key = `${dateLabel ?? ""}|${price ?? ""}|${book ?? ""}|${page ?? ""}|${grantee ?? ""}`;
        if (seen.has(key)) continue;
        if ((price == null || price <= 0) && !dateLabel && !grantor && !grantee) {
          continue;
        }
        seen.add(key);
        const seq = readAttr(a, "SALES_SEQ");
        out.push({
          id: `leon-3yr-${layer}-${seq != null ? String(seq) : out.length}`,
          dateLabel,
          amountUsd: price != null && price > 0 ? price : null,
          grantor: grantor || null,
          grantee: grantee || null,
          deedRef:
            book || page
              ? `OR ${book != null ? String(book).trim() : "—"}/${page != null ? String(page).trim() : "—"}`
              : null,
          source: "Leon LCPA_Last3YearsSales (SALES_PRICE / OLDOWN / OWN1)",
        });
      }
    } catch {
      // Layer timeout — keep Parnal slots
    }
  }
  out.sort((a, b) => {
    const da = a.dateLabel ?? "";
    const db = b.dateLabel ?? "";
    return db.localeCompare(da);
  });
  return out;
}

async function queryLeonFlByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `UPPER(SITEADDR) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(LEON_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", LEON_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "PYR_MARKET DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupLeonFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Leon County Parnal parcels (intervector.leoncountyfl.gov)";
  try {
    const attrs =
      (await queryLeonFlByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(LEON_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Leon County parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "PYR_MARKET"));
    const land = num(readAttr(attrs, "PYR_LAND"));
    const bldg = num(readAttr(attrs, "PYR_BLDG"));
    const taxable = num(readAttr(attrs, "PYR_TAXABL"));
    const taxes = num(readAttr(attrs, "PYR_TAXES"));
    const parcelId =
      readAttr(attrs, "TAXID") != null
        ? String(readAttr(attrs, "TAXID")).replace(/\s+/g, " ").trim()
        : null;
    const situs =
      readAttr(attrs, "SITEADDR") != null
        ? String(readAttr(attrs, "SITEADDR")).replace(/\s+/g, " ").trim()
        : null;
    const owner = pickOwnerName(attrs);
    const legal = pickLegalDescription(attrs);
    const parnalSales = leonSaleSlots(attrs);
    const threeYearSales = parcelId
      ? await queryLeonSalesByParid(parcelId)
      : [];
    // Prefer last-3-years layer (grantor/grantee + more rows); fall back to Parnal slots.
    const sales = threeYearSales.length > 0 ? threeYearSales : parnalSales;
    const last = sales[0];
    const yearBuilt = num(readAttr(attrs, "YR_BLT"));
    const sqft = num(readAttr(attrs, "BASE_SQ_FT"));
    return {
      status: "ok",
      source,
      data: {
        county: "Leon",
        regionCode: "FL",
        parcelId,
        situsAddress: situs,
        assessedUsd: market,
        taxableUsd: taxable != null && taxable > 0 ? taxable : null,
        marketOrJustUsd: market,
        taxAmountUsd: taxes != null && taxes > 0 ? taxes : null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: market,
            taxableUsd: taxable != null && taxable > 0 ? taxable : null,
            marketOrJustUsd: market,
            taxAmountUsd: taxes != null && taxes > 0 ? taxes : null,
            note:
              land != null || bldg != null
                ? `Land $${land?.toLocaleString() ?? "—"} · building $${bldg?.toLocaleString() ?? "—"} (Leon PYR_MARKET).`
                : "Leon PYR_MARKET / taxable / taxes — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "CALC_ACREA")),
        landUse: null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: sqft && sqft > 0 ? sqft : null,
        lastSalePriceUsd: last?.amountUsd ?? null,
        lastSaleDate: last?.dateLabel ?? null,
        deedBook:
          last?.deedRef?.match(/OR\s+([^/]+)/)?.[1]?.trim() ||
          (readAttr(attrs, "BOOK_S1") != null
            ? String(readAttr(attrs, "BOOK_S1"))
            : null),
        deedPage:
          last?.deedRef?.match(/\/(.+)$/)?.[1]?.trim() ||
          (readAttr(attrs, "PAGE_S1") != null
            ? String(readAttr(attrs, "PAGE_S1"))
            : null),
        imapUrl: "https://www.leonpa.gov/",
        imapLabel: parcelId
          ? `Leon Property Appraiser (TAXID ${parcelId})`
          : "Leon County Property Appraiser",
        method:
          "Address (SITEADDR) on Leon TLC_OverlayParnal; multi-sale deepen via LCPA_Last3YearsSales by TAXID (grantor/grantee).",
        disclaimer:
          "Leon Parnal values, taxes, and sale fields are educational public records — not a tax bill or listing price. Confirm on Leon PA.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: sales.length
          ? sales
          : owner
            ? [
                {
                  id: "leon-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Leon Parnal OWNER1/2",
                },
              ]
            : [],
        priorSaleHistory: sales,
        taxPaymentHistory:
          taxes != null && taxes > 0
            ? [
                {
                  id: "leon-taxes",
                  year: null,
                  amountUsd: taxes,
                  status: "published",
                  paidDateLabel: null,
                  source: "Leon Parnal PYR_TAXES",
                },
              ]
            : [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Leon parcel request failed",
    };
  }
}

/** Hays CAD public parcels (HaysCADWebService1). */
const HAYS_CAD_URL =
  "https://services6.arcgis.com/j94FvPaik4etwHFk/arcgis/rest/services/HaysCADWebService1/FeatureServer/0/query";
const HAYS_OUT_FIELDS =
  "prop_id,prop_id_text,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,legal_acreage";
/** Supplemental Hays ownership/deed refs (PrevOwnerN / Book / Page). */
const HAYS_OWNERSHIP_URL =
  "https://services7.arcgis.com/Q6vsXnxTnYcWB7qg/arcgis/rest/services/HAYS_PARCELS/FeatureServer/0/query";

async function queryHaysByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `situs_num='${parts.num}' AND UPPER(situs_street) LIKE '%${stem}%'`;
  const url = new URL(HAYS_CAD_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", HAYS_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "market DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function queryHaysOwnershipSupplement(
  parcelId: string | null,
  address: string,
): Promise<Record<string, unknown> | null> {
  const url = new URL(HAYS_OWNERSHIP_URL);
  if (parcelId) {
    url.searchParams.set("where", `PropertyID=${Number(parcelId) || 0} OR CADID='${parcelId.replace(/'/g, "''")}'`);
  } else {
    const parts = parseStreetParts(address);
    if (!parts) return null;
    const stem = parts.name.split(" ")[0].replace(/'/g, "''");
    url.searchParams.set(
      "where",
      `UPPER(Address1) LIKE '${parts.num} %${stem}%'`,
    );
  }
  url.searchParams.set(
    "outFields",
    "PropertyID,OwnerName,PrevOwnerN,Book,Page,Address1,CADID",
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "3");
  url.searchParams.set("f", "json");
  try {
    const res = await fetch(url.toString(), {
      next: { revalidate: 86400 },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      features?: Array<{ attributes: Record<string, unknown> }>;
    };
    return json.features?.[0]?.attributes ?? null;
  } catch {
    return null;
  }
}

async function lookupHaysTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source =
    "Hays CAD parcels (HaysCADWebService1 + HAYS_PARCELS ownership)";
  try {
    const attrs =
      (await queryHaysByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(HAYS_CAD_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Hays CAD parcel matched this address/point.",
      };
    }
    const marketRaw = num(readAttr(attrs, "market"));
    const land = num(readAttr(attrs, "land_val"));
    const impr = num(readAttr(attrs, "imprv_val"));
    const market =
      marketRaw != null && marketRaw > 0
        ? marketRaw
        : land != null || impr != null
          ? (land ?? 0) + (impr ?? 0)
          : null;
    const marketOrNull = market != null && market > 0 ? market : null;
    const propId = readAttr(attrs, "prop_id") ?? readAttr(attrs, "prop_id_text");
    const parcelId = propId != null ? String(propId).trim() : null;
    const situs = [
      readAttr(attrs, "situs_num"),
      readAttr(attrs, "situs_street_prefx"),
      readAttr(attrs, "situs_street"),
      readAttr(attrs, "situs_street_sufix"),
      readAttr(attrs, "situs_city"),
      readAttr(attrs, "situs_zip"),
    ]
      .map((x) => (x != null ? String(x).trim() : ""))
      .filter(Boolean)
      .join(" ") || null;
    const owner =
      pickOwnerName(attrs) ||
      (readAttr(attrs, "file_as_name") != null
        ? String(readAttr(attrs, "file_as_name")).trim()
        : null);
    const legal =
      pickLegalDescription(attrs) ||
      [readAttr(attrs, "legal_desc"), readAttr(attrs, "legal_desc2")]
        .map((x) => (x != null ? String(x).trim() : ""))
        .filter(Boolean)
        .join(" ") ||
      null;
    const ownershipExtra = await queryHaysOwnershipSupplement(parcelId, address);
    const prevOwner =
      ownershipExtra && readAttr(ownershipExtra, "PrevOwnerN") != null
        ? String(readAttr(ownershipExtra, "PrevOwnerN")).replace(/\s+/g, " ").trim()
        : null;
    const book =
      ownershipExtra && readAttr(ownershipExtra, "Book") != null
        ? String(readAttr(ownershipExtra, "Book")).trim()
        : null;
    const page =
      ownershipExtra && readAttr(ownershipExtra, "Page") != null
        ? String(readAttr(ownershipExtra, "Page")).trim()
        : null;
    const ownershipHistory: Array<{
      id: string;
      dateLabel: string | null;
      amountUsd: number | null;
      grantor: string | null;
      grantee: string | null;
      deedRef: string | null;
      source: string;
    }> = [];
    if (owner) {
      ownershipHistory.push({
        id: "hays-owner",
        dateLabel: null,
        amountUsd: null,
        grantor: prevOwner || null,
        grantee: owner,
        deedRef:
          book || page
            ? `Book ${book || "—"} / Page ${page || "—"}`
            : null,
        source: "Hays CAD file_as_name (+ HAYS_PARCELS PrevOwnerN/Book/Page)",
      });
    }
    if (prevOwner && prevOwner.toUpperCase() !== (owner || "").toUpperCase()) {
      ownershipHistory.push({
        id: "hays-prev-owner",
        dateLabel: null,
        amountUsd: null,
        grantor: null,
        grantee: prevOwner,
        deedRef: null,
        source: "Hays HAYS_PARCELS PrevOwnerN",
      });
    }
    return {
      status: "ok",
      source,
      data: {
        county: "Hays",
        regionCode: "TX",
        parcelId,
        situsAddress: situs,
        assessedUsd: marketOrNull,
        taxableUsd: null,
        marketOrJustUsd: marketOrNull,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: marketOrNull,
            taxableUsd: null,
            marketOrJustUsd: marketOrNull,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${impr?.toLocaleString() ?? "—"} (Hays CAD market/land/imprv).`
                : "Hays CAD market value — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "legal_acreage")),
        landUse: null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: book || null,
        deedPage: page || null,
        imapUrl: "https://www.hayscad.com/",
        imapLabel: parcelId
          ? `Hays CAD (prop ${parcelId})`
          : "Hays Central Appraisal District",
        method:
          "HaysCADWebService1 for values; HAYS_PARCELS supplement for PrevOwnerN/Book/Page.",
        disclaimer:
          "Hays CAD values and prior-owner fields are educational public records — sale amounts not published on these layers. Confirm on Hays CAD.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory,
        priorSaleHistory: [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Hays CAD request failed",
    };
  }
}



/** Hidalgo County TX parcels via RGV911 public MapServer (CAD fields). */
const HIDALGO_PARCELS_URL =
  "https://gis.rgv911.org/server/rest/services/RGV911_Web_Apps_MIL1/MapServer/7/query";
const HIDALGO_OUT_FIELDS =
  "prop_id,file_as_name,legal_desc,situs,market,assessed_val,land_val,imp_val,deed_dt,deed_num,yr_blt,imp_sqft,land_acres";

function hidalgoDeedDate(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    if (raw < Date.UTC(1950, 0, 1)) return null;
    return new Date(raw).toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  if (!s) return null;
  // MM/DD/YYYY
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    const mm = Number(m[1]);
    const dd = Number(m[2]);
    const yyyy = Number(m[3]);
    if (yyyy >= 1950 && yyyy <= 2100 && mm >= 1 && mm <= 12) {
      return `${yyyy}-${String(mm).padStart(2, "0")}-${String(Math.min(28, Math.max(1, dd))).padStart(2, "0")}`;
    }
  }
  return s.slice(0, 10);
}

async function queryHidalgoByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `UPPER(situs) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(HIDALGO_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", HIDALGO_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "market DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupHidalgoTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Hidalgo County parcels (RGV911 public MapServer CAD fields)";
  try {
    const attrs =
      (await queryHidalgoByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        HIDALGO_PARCELS_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Hidalgo County parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "market"));
    const assessed = num(readAttr(attrs, "assessed_val"));
    const land = num(readAttr(attrs, "land_val"));
    const impr = num(readAttr(attrs, "imp_val"));
    const marketOrNull = market != null && market > 0 ? market : null;
    const assessedOrNull =
      assessed != null && assessed > 0 ? assessed : marketOrNull;
    const propId = readAttr(attrs, "prop_id");
    const parcelId = propId != null ? String(propId).trim() : null;
    const situs =
      readAttr(attrs, "situs") != null
        ? String(readAttr(attrs, "situs")).replace(/\s+/g, " ").trim()
        : null;
    const owner =
      pickOwnerName(attrs) ||
      (readAttr(attrs, "file_as_name") != null
        ? String(readAttr(attrs, "file_as_name")).trim()
        : null);
    const legal = pickLegalDescription(attrs);
    const deedDate = hidalgoDeedDate(readAttr(attrs, "deed_dt"));
    const deedNum = readAttr(attrs, "deed_num");
    const sales =
      deedDate || deedNum != null
        ? [
            {
              id: "hidalgo-deed",
              dateLabel: deedDate,
              amountUsd: null as number | null,
              grantor: null as null,
              grantee: owner,
              deedRef:
                deedNum != null && String(deedNum).trim()
                  ? String(deedNum).trim()
                  : null,
              source: "Hidalgo RGV911 deed_dt / deed_num (amount not published)",
            },
          ]
        : [];
    const yearBuilt = num(readAttr(attrs, "yr_blt"));
    const sqft = num(readAttr(attrs, "imp_sqft"));
    return {
      status: "ok",
      source,
      data: {
        county: "Hidalgo",
        regionCode: "TX",
        parcelId,
        situsAddress: situs,
        assessedUsd: assessedOrNull,
        taxableUsd: null,
        marketOrJustUsd: marketOrNull,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessedOrNull,
            taxableUsd: null,
            marketOrJustUsd: marketOrNull,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${impr?.toLocaleString() ?? "—"} (Hidalgo market).`
                : "Hidalgo CAD market value via RGV911 — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "land_acres")),
        landUse: null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: sqft && sqft > 0 ? sqft : null,
        lastSalePriceUsd: null,
        lastSaleDate: deedDate,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.hidalgocad.org/",
        imapLabel: parcelId
          ? `Hidalgo CAD (prop ${parcelId})`
          : "Hidalgo Central Appraisal District",
        method:
          "Address (situs) then point query on RGV911 Hidalgo Parcels (owner, legal, market, deed date).",
        disclaimer:
          "Hidalgo values and deed dates are educational public records — sale amounts are not published on this layer. Confirm on Hidalgo CAD.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: sales.length
          ? sales
          : owner
            ? [
                {
                  id: "hidalgo-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Hidalgo RGV911 file_as_name",
                },
              ]
            : [],
        priorSaleHistory: sales,
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Hidalgo parcel request failed",
    };
  }
}



/** Flagler County FL PA parcels (public ArcGIS Online gdb extract). */
const FLAGLER_PARCELS_URL =
  "https://services1.arcgis.com/tpnsCwhQRDqwL3mq/arcgis/rest/services/Flagler_Co_Parcels_gdb/FeatureServer/0/query";
const FLAGLER_OUT_FIELDS =
  "parcelNum,prop_id,file_as_name,Legal,JustVal,Assessed_val,school_assessed_val,appraised_val,reg_imprvVal,mktland,SaleAdj1,saleDt1,book1,page1,SaleAdj2,SaleDt2,Book2,Page2,SaleAdj3,SaleDt3,Book3,Page3,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,legal_acreage,TotalSq,property_use_desc";

function flaglerEpochDate(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const ms = raw > 1e12 ? raw : raw * 1000;
    if (ms < Date.UTC(1950, 0, 1)) return null;
    return new Date(ms).toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  if (!s) return null;
  return s.slice(0, 10);
}

function flaglerSaleSlots(
  attrs: Record<string, unknown>,
): Array<{
  id: string;
  dateLabel: string | null;
  amountUsd: number | null;
  grantor: null;
  grantee: string | null;
  deedRef: string | null;
  source: string;
}> {
  const owner = pickOwnerName(attrs);
  const out: Array<{
    id: string;
    dateLabel: string | null;
    amountUsd: number | null;
    grantor: null;
    grantee: string | null;
    deedRef: string | null;
    source: string;
  }> = [];
  const slots: Array<{
    i: number;
    priceKey: string;
    dateKey: string;
    bookKey: string;
    pageKey: string;
  }> = [
    { i: 1, priceKey: "SaleAdj1", dateKey: "saleDt1", bookKey: "book1", pageKey: "page1" },
    { i: 2, priceKey: "SaleAdj2", dateKey: "SaleDt2", bookKey: "Book2", pageKey: "Page2" },
    { i: 3, priceKey: "SaleAdj3", dateKey: "SaleDt3", bookKey: "Book3", pageKey: "Page3" },
  ];
  for (const slot of slots) {
    const price = num(readAttr(attrs, slot.priceKey));
    const dateLabel = flaglerEpochDate(readAttr(attrs, slot.dateKey));
    const book = readAttr(attrs, slot.bookKey);
    const page = readAttr(attrs, slot.pageKey);
    const bookStr = book != null ? String(book).trim() : "";
    const pageStr = page != null ? String(page).trim() : "";
    if ((price == null || price <= 0) && !dateLabel && !bookStr) continue;
    out.push({
      id: `flagler-sale-${slot.i}`,
      dateLabel,
      amountUsd: price != null && price > 0 ? price : null,
      grantor: null,
      grantee: slot.i === 1 ? owner : null,
      deedRef:
        bookStr || pageStr
          ? `OR ${bookStr || "—"}/${pageStr || "—"}`
          : null,
      source: "Flagler Co PA SaleAdj / saleDt / book / page",
    });
  }
  return out;
}

async function queryFlaglerFlByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `situs_num='${parts.num}' AND UPPER(situs_street) LIKE '%${stem}%'`;
  const url = new URL(FLAGLER_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", FLAGLER_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "JustVal DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupFlaglerFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Flagler County PA parcels (ArcGIS Online Flagler_Co_Parcels_gdb)";
  try {
    const attrs =
      (await queryFlaglerFlByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(FLAGLER_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Flagler County parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "JustVal")) ?? num(readAttr(attrs, "appraised_val"));
    const assessed = num(readAttr(attrs, "Assessed_val"));
    const parcelIdRaw =
      readAttr(attrs, "parcelNum") ?? readAttr(attrs, "prop_id");
    const parcelId = parcelIdRaw != null ? String(parcelIdRaw).trim() : null;
    const situs = [
      readAttr(attrs, "situs_num"),
      readAttr(attrs, "situs_street_prefx"),
      readAttr(attrs, "situs_street"),
      readAttr(attrs, "situs_street_sufix"),
      readAttr(attrs, "situs_city"),
      readAttr(attrs, "situs_zip"),
    ]
      .map((x) => (x != null ? String(x).trim() : ""))
      .filter(Boolean)
      .join(" ") || null;
    const owner =
      pickOwnerName(attrs) ||
      (readAttr(attrs, "file_as_name") != null
        ? String(readAttr(attrs, "file_as_name")).trim()
        : null);
    const legal =
      pickLegalDescription(attrs) ||
      (readAttr(attrs, "Legal") != null
        ? String(readAttr(attrs, "Legal")).trim()
        : null);
    const sales = flaglerSaleSlots(attrs);
    const last = sales[0];
    const land = num(readAttr(attrs, "mktland"));
    const impr = num(readAttr(attrs, "reg_imprvVal"));
    const sqft = num(readAttr(attrs, "TotalSq"));
    const landUse = readAttr(attrs, "property_use_desc");
    return {
      status: "ok",
      source,
      data: {
        county: "Flagler",
        regionCode: "FL",
        parcelId,
        situsAddress: situs,
        assessedUsd: assessed != null && assessed > 0 ? assessed : market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed != null && assessed > 0 ? assessed : market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${impr?.toLocaleString() ?? "—"} (Flagler JustVal).`
                : "Flagler JustVal / Assessed_val — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "legal_acreage")),
        landUse:
          landUse != null && String(landUse).trim()
            ? String(landUse).trim()
            : null,
        yearBuilt: null,
        livingAreaSqft: sqft && sqft > 0 ? sqft : null,
        lastSalePriceUsd: last?.amountUsd ?? null,
        lastSaleDate: last?.dateLabel ?? null,
        deedBook:
          readAttr(attrs, "book1") != null &&
          String(readAttr(attrs, "book1")).trim()
            ? String(readAttr(attrs, "book1")).trim()
            : null,
        deedPage:
          readAttr(attrs, "page1") != null &&
          String(readAttr(attrs, "page1")).trim()
            ? String(readAttr(attrs, "page1")).trim()
            : null,
        imapUrl: "https://www.flaglerpa.com/",
        imapLabel: parcelId
          ? `Flagler Property Appraiser (${parcelId})`
          : "Flagler County Property Appraiser",
        method:
          "Address (situs_num + situs_street) then point query on Flagler_Co_Parcels_gdb (owner, legal, JustVal, three sale slots).",
        disclaimer:
          "Flagler PA values and sale fields are educational public records — not a tax bill or listing price. Confirm on Flagler PA.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: sales.length
          ? sales
          : owner
            ? [
                {
                  id: "flagler-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Flagler file_as_name",
                },
              ]
            : [],
        priorSaleHistory: sales,
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Flagler parcel request failed",
    };
  }
}

/** Bay County FL parcels (public TEST_Parcels FeatureServer). */
const BAY_PARCELS_URL =
  "https://gis.baycountyfl.gov/arcgis/rest/services/TEST_Parcels/FeatureServer/1/query";
const BAY_OUT_FIELDS =
  "A1RENUM,A2OWNAME,DSITEADDR,AHSENO,ASTNAME,ASTMD,ASTDIR,DSITEZIP,VASJUST,VASTAXABLE,VASTOTAL,VAPTOTAL,VAPLNDMRK,VAPBLDG,SALE1DATE,SALE1PRADJ,SALE1GRNTR,SALE1GRTEE,SALE2DATE,SALE2PRADJ,SALE2GRNTR,SALE2GRTEE,SALE3DATE,SALE3PRADJ,SALE3GRNTR,SALE3GRTEE,LEGALINE1,LEGALINE2,LEGALINE3,DTAXACRES,S1YRBLTACT,S1AREAHEAT,DORAPPDESC";

function baySaleSlots(
  attrs: Record<string, unknown>,
): Array<{
  id: string;
  dateLabel: string | null;
  amountUsd: number | null;
  grantor: string | null;
  grantee: string | null;
  deedRef: null;
  source: string;
}> {
  const out: Array<{
    id: string;
    dateLabel: string | null;
    amountUsd: number | null;
    grantor: string | null;
    grantee: string | null;
    deedRef: null;
    source: string;
  }> = [];
  for (const i of [1, 2, 3] as const) {
    const price = num(readAttr(attrs, `SALE${i}PRADJ`));
    const dateRaw = readAttr(attrs, `SALE${i}DATE`);
    const dateLabel =
      dateRaw != null && String(dateRaw).trim()
        ? String(dateRaw).trim().slice(0, 10)
        : null;
    const grantorRaw = readAttr(attrs, `SALE${i}GRNTR`);
    const granteeRaw = readAttr(attrs, `SALE${i}GRTEE`);
    const grantor =
      grantorRaw != null &&
      String(grantorRaw).trim() &&
      String(grantorRaw).trim().toUpperCase() !== "N_A"
        ? String(grantorRaw).trim()
        : null;
    const grantee =
      granteeRaw != null &&
      String(granteeRaw).trim() &&
      String(granteeRaw).trim().toUpperCase() !== "N_A"
        ? String(granteeRaw).trim()
        : null;
    // Ignore placeholder $100 multi-null sales without a date.
    if ((price == null || price <= 100) && !dateLabel) continue;
    out.push({
      id: `bay-sale-${i}`,
      dateLabel,
      amountUsd: price != null && price > 100 ? price : null,
      grantor,
      grantee,
      deedRef: null,
      source: "Bay County SALE#DATE / SALE#PRADJ public fields",
    });
  }
  return out;
}

async function queryBayFlByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `AHSENO='${parts.num}' AND UPPER(ASTNAME) LIKE '%${stem}%'`;
  const url = new URL(BAY_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", BAY_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "VASJUST DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupBayFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Bay County parcels (gis.baycountyfl.gov TEST_Parcels)";
  try {
    const attrs =
      (await queryBayFlByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(BAY_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Bay County parcel matched this address/point.",
      };
    }
    const market =
      num(readAttr(attrs, "VASJUST")) ?? num(readAttr(attrs, "VAPTOTAL"));
    const taxable = num(readAttr(attrs, "VASTAXABLE"));
    const land = num(readAttr(attrs, "VAPLNDMRK"));
    const bldg = num(readAttr(attrs, "VAPBLDG"));
    const parcelId =
      readAttr(attrs, "A1RENUM") != null
        ? String(readAttr(attrs, "A1RENUM")).trim()
        : null;
    const situsParts = [
      readAttr(attrs, "DSITEADDR"),
      readAttr(attrs, "DSITEZIP"),
    ]
      .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
      .filter(Boolean);
    const owner =
      pickOwnerName(attrs) ||
      (readAttr(attrs, "A2OWNAME") != null
        ? String(readAttr(attrs, "A2OWNAME")).trim()
        : null);
    const legal = pickLegalDescription(attrs);
    const sales = baySaleSlots(attrs);
    const last = sales[0];
    const yearBuilt = num(readAttr(attrs, "S1YRBLTACT"));
    const sqft = num(readAttr(attrs, "S1AREAHEAT"));
    const landUse = readAttr(attrs, "DORAPPDESC");
    return {
      status: "ok",
      source,
      data: {
        county: "Bay",
        regionCode: "FL",
        parcelId,
        situsAddress: situsParts.join(", ") || null,
        assessedUsd: market,
        taxableUsd: taxable != null && taxable > 0 ? taxable : null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: market,
            taxableUsd: taxable != null && taxable > 0 ? taxable : null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null || bldg != null
                ? `Land $${land?.toLocaleString() ?? "—"} · building $${bldg?.toLocaleString() ?? "—"} (Bay VASJUST).`
                : "Bay VASJUST / taxable — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "DTAXACRES")),
        landUse:
          landUse != null && String(landUse).trim()
            ? String(landUse).trim()
            : null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: sqft && sqft > 0 ? sqft : null,
        lastSalePriceUsd: last?.amountUsd ?? null,
        lastSaleDate: last?.dateLabel ?? null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://qpublic.schneidercorp.com/Application.aspx?AppID=605&LayerID=9948&PageTypeID=2",
        imapLabel: parcelId
          ? `Bay County Property Appraiser (${parcelId})`
          : "Bay County Property Appraiser",
        method:
          "Address (AHSENO + ASTNAME) then point query on Bay TEST_Parcels (owner, legal, VASJUST, three sale slots).",
        disclaimer:
          "Bay County values and sale fields are educational public records — not a tax bill or listing price. Some SALE#PRADJ amounts are multi-parcel; confirm on Bay PA.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: sales.length
          ? sales
          : owner
            ? [
                {
                  id: "bay-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Bay A2OWNAME",
                },
              ]
            : [],
        priorSaleHistory: sales,
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Bay parcel request failed",
    };
  }
}

/** El Paso TX city parcels (ownership/legal; market values not published). */
const EL_PASO_PARCELS_URL =
  "https://gis.elpasotexas.gov/arcgis/rest/services/EPParcels/FeatureServer/0/query";
const EL_PASO_OUT_FIELDS =
  "PIDN,PropID,LOCADDRESS,NAMEREAL,LEGAL_DESC,LEGDES1,LEGDES2,STRNUM,STREET,TYPE,HOMESTEAD,Subdivision";

async function queryElPasoByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `UPPER(LOCADDRESS) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(EL_PASO_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", EL_PASO_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupElPasoTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source =
    "El Paso city EPParcels (ownership/legal; market values not on layer)";
  try {
    const attrs =
      (await queryElPasoByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(EL_PASO_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No El Paso parcel matched this address/point.",
      };
    }
    const parcelIdRaw = readAttr(attrs, "PIDN") ?? readAttr(attrs, "PropID");
    const parcelId = parcelIdRaw != null ? String(parcelIdRaw).trim() : null;
    const situs =
      readAttr(attrs, "LOCADDRESS") != null
        ? String(readAttr(attrs, "LOCADDRESS")).replace(/\s+/g, " ").trim()
        : null;
    const owner =
      pickOwnerName(attrs) ||
      (readAttr(attrs, "NAMEREAL") != null
        ? String(readAttr(attrs, "NAMEREAL")).trim()
        : null);
    const legal =
      pickLegalDescription(attrs) ||
      [readAttr(attrs, "LEGAL_DESC"), readAttr(attrs, "LEGDES1"), readAttr(attrs, "LEGDES2")]
        .map((x) => (x != null ? String(x).trim() : ""))
        .filter(Boolean)
        .join(" ") ||
      null;
    return {
      status: "ok",
      source,
      data: {
        county: "El Paso",
        regionCode: "TX",
        parcelId,
        situsAddress: situs,
        assessedUsd: null,
        taxableUsd: null,
        marketOrJustUsd: null,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: null,
            taxableUsd: null,
            marketOrJustUsd: null,
            taxAmountUsd: null,
            note:
              "El Paso city EPParcels publishes owner/legal/situs; assessed/market values are not on this public layer — confirm on EPCAD.",
          },
        ],
        acres: null,
        landUse:
          readAttr(attrs, "Subdivision") != null
            ? String(readAttr(attrs, "Subdivision")).trim() || null
            : null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.epcad.org/",
        imapLabel: parcelId
          ? `El Paso CAD / city parcel ${parcelId}`
          : "El Paso Central Appraisal District",
        method:
          "Address (LOCADDRESS) then point query on city EPParcels (NAMEREAL, LEGAL_DESC). Values not published.",
        disclaimer:
          "El Paso city parcel layer is educational for ownership/legal only — assessed values and sale history are not published here. Confirm on EPCAD.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: owner
          ? [
              {
                id: "elpaso-owner",
                dateLabel: null,
                amountUsd: null,
                grantor: null,
                grantee: owner,
                deedRef: null,
                source: "El Paso EPParcels NAMEREAL",
              },
            ]
          : [],
        priorSaleHistory: [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "El Paso parcel request failed",
    };
  }
}



async function lookupSeminoleFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  // FL_Parcels attribute filters often time out; prefer point then short address try.
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Seminole",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Seminole",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Seminole County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.scpafl.org/",
    imapLabel: "Seminole County Property Appraiser",
  });
}

async function lookupOsceolaFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Osceola",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Osceola",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Osceola County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.property-appraiser.org/osceola/",
    imapLabel: "Osceola County Property Appraiser",
  });
}


async function lookupEscambiaFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Escambia",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Escambia",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Escambia County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.escpa.org/",
    imapLabel: "Escambia County Property Appraiser",
  });
}

async function lookupStLucieFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Saint Lucie",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Saint Lucie",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "St. Lucie County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.paslc.org/",
    imapLabel: "St. Lucie County Property Appraiser",
  });
}

async function lookupMartinFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Martin",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Martin",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Martin County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.pa.martin.fl.us/",
    imapLabel: "Martin County Property Appraiser",
  });
}

async function lookupSantaRosaFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Santa Rosa",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Santa Rosa",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Santa Rosa County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.srcpa.org/",
    imapLabel: "Santa Rosa County Property Appraiser",
  });
}

async function lookupStJohnsFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Saint Johns",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Saint Johns",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "St. Johns County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.sjcpa.us/",
    imapLabel: "St. Johns County Property Appraiser",
  });
}

async function lookupIndianRiverFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Indian River",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Indian River",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Indian River County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.ircpa.org/",
    imapLabel: "Indian River County Property Appraiser",
  });
}


async function lookupClayFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Clay",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Clay",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Clay County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.ccpao.com/",
    imapLabel: "Clay County Property Appraiser",
  });
}


async function lookupOkaloosaFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Okaloosa",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Okaloosa",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Okaloosa County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.okaloosapa.com/",
    imapLabel: "Okaloosa County Property Appraiser",
  });
}


async function lookupWaltonFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Walton",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Walton",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Walton County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.waltonpa.com/",
    imapLabel: "Walton County Property Appraiser",
  });
}


async function lookupCitrusFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Citrus",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Citrus",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Citrus County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.citruspa.org/",
    imapLabel: "Citrus County Property Appraiser",
  });
}


async function lookupHernandoFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Hernando",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Hernando",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Hernando County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.hernandocounty.us/departments/departments-f-m/property-appraiser",
    imapLabel: "Hernando County Property Appraiser",
  });
}


async function lookupSumterFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Sumter",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Sumter",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Sumter County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.sumterpa.com/",
    imapLabel: "Sumter County Property Appraiser",
  });
}


async function lookupHighlandsFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Highlands",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Highlands",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Highlands County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.hcpao.org/",
    imapLabel: "Highlands County Property Appraiser",
  });
}


async function lookupJacksonFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Jackson",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Jackson",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Jackson County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.jacksonpa.com/",
    imapLabel: "Jackson County Property Appraiser",
  });
}


async function lookupPutnamFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Putnam",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Putnam",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Putnam County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.putnam-fl.com/appraiser/",
    imapLabel: "Putnam County Property Appraiser",
  });
}


async function lookupColumbiaFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Columbia",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Columbia",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Columbia County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.columbiapa.com/",
    imapLabel: "Columbia County Property Appraiser",
  });
}


async function lookupLevyFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Levy",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Levy",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Levy County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.levyappraiser.com/",
    imapLabel: "Levy County Property Appraiser",
  });
}


async function lookupBakerFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Baker",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Baker",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Baker County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.bakerpa.com/",
    imapLabel: "Baker County Property Appraiser",
  });
}


async function lookupBradfordFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Bradford",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Bradford",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Bradford County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.bradfordappraiser.com/",
    imapLabel: "Bradford County Property Appraiser",
  });
}


async function lookupCalhounFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Calhoun",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Calhoun",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Calhoun County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.calhounpa.com/",
    imapLabel: "Calhoun County Property Appraiser",
  });
}


async function lookupDeSotoFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "DeSoto",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "DeSoto",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "DeSoto County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.desotopa.com/",
    imapLabel: "DeSoto County Property Appraiser",
  });
}


async function lookupDixieFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Dixie",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Dixie",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Dixie County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.dixiepa.com/",
    imapLabel: "Dixie County Property Appraiser",
  });
}


async function lookupFranklinFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Franklin",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Franklin",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Franklin County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.franklinpa.com/",
    imapLabel: "Franklin County Property Appraiser",
  });
}


async function lookupGadsdenFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Gadsden",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Gadsden",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Gadsden County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.gadsdenpa.com/",
    imapLabel: "Gadsden County Property Appraiser",
  });
}


async function lookupGilchristFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Gilchrist",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Gilchrist",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Gilchrist County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.gilchristpa.com/",
    imapLabel: "Gilchrist County Property Appraiser",
  });
}


async function lookupGladesFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Glades",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Glades",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Glades County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.gladespa.com/",
    imapLabel: "Glades County Property Appraiser",
  });
}


async function lookupGulfFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Gulf",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Gulf",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Gulf County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.gulfpa.com/",
    imapLabel: "Gulf County Property Appraiser",
  });
}


async function lookupHamiltonFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Hamilton",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Hamilton",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Hamilton County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.hamiltonpa.com/",
    imapLabel: "Hamilton County Property Appraiser",
  });
}


async function lookupHardeeFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Hardee",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Hardee",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Hardee County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.hardeepa.com/",
    imapLabel: "Hardee County Property Appraiser",
  });
}


async function lookupHendryFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Hendry",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Hendry",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Hendry County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.hendrypa.com/",
    imapLabel: "Hendry County Property Appraiser",
  });
}


async function lookupHolmesFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Holmes",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Holmes",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Holmes County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.holmespa.com/",
    imapLabel: "Holmes County Property Appraiser",
  });
}


async function lookupJeffersonFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Jefferson",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Jefferson",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Jefferson County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.jeffersonpa.com/",
    imapLabel: "Jefferson County Property Appraiser",
  });
}


async function lookupLafayetteFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Lafayette",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Lafayette",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Lafayette County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.lafayettepa.com/",
    imapLabel: "Lafayette County Property Appraiser",
  });
}


async function lookupLibertyFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Liberty",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Liberty",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Liberty County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.libertypa.com/",
    imapLabel: "Liberty County Property Appraiser",
  });
}


async function lookupMadisonFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Madison",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Madison",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Madison County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.madisonpa.com/",
    imapLabel: "Madison County Property Appraiser",
  });
}


async function lookupMonroeFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Monroe",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Monroe",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Monroe County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.mcpafl.org/",
    imapLabel: "Monroe County Property Appraiser",
  });
}


async function lookupOkeechobeeFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Okeechobee",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Okeechobee",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Okeechobee County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.okeechobeepa.com/",
    imapLabel: "Okeechobee County Property Appraiser",
  });
}


async function lookupSuwanneeFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Suwannee",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Suwannee",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Suwannee County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.suwanneepa.com/",
    imapLabel: "Suwannee County Property Appraiser",
  });
}


async function lookupTaylorFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Taylor",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Taylor",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Taylor County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.taylorpa.com/",
    imapLabel: "Taylor County Property Appraiser",
  });
}


async function lookupUnionFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Union",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Union",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Union County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.unionpa.com/",
    imapLabel: "Union County Property Appraiser",
  });
}


async function lookupWakullaFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Wakulla",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Wakulla",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Wakulla County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.wakullapa.com/",
    imapLabel: "Wakulla County Property Appraiser",
  });
}


async function lookupWashingtonFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupFdorCadastralCounty({
    lat,
    lng,
    address,
    county: "Washington",
    queryUrl: FL_PARCELS_URL,
    coNo: null,
    countyName: "Washington",
    preferPoint: true,
    addressTimeoutMs: 8000,
    source: "Washington County via FL_Parcels public extract (point-first)",
    imapUrl: "https://www.washingtonpa.com/",
    imapLabel: "Washington County Property Appraiser",
  });
}

/** Charlotte County FL Prior Year Certified Just Values (includes last-sale epoch). */
const CHARLOTTE_PARCELS_URL =
  "https://agis.charlottecountyfl.gov/arcgis/rest/services/Essentials/CCGIS_Web_Layers2022/MapServer/32/query";

function charlotteSaleDate(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const ms = raw > 1e12 ? raw : raw * 1000;
    if (ms < Date.UTC(1950, 0, 1) || ms > Date.UTC(2100, 0, 1)) return null;
    return new Date(ms).toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  return s ? s.slice(0, 10) : null;
}

async function queryCharlotteFlByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `streetnumber='${parts.num}' AND UPPER(propertyaddress) LIKE '%${stem}%'`;
  const url = new URL(CHARLOTTE_PARCELS_URL);
  url.searchParams.set("where", where);
  // Layer rejects curated outFields lists; use *.
  url.searchParams.set("outFields", "*");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "totvalue DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupCharlotteFl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source =
    "Charlotte County Prior Year Certified Just Values (agis CCGIS layer 32)";
  try {
    const attrs =
      (await queryCharlotteFlByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        CHARLOTTE_PARCELS_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Charlotte County parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "totvalue"));
    const assessed = num(readAttr(attrs, "assessedvalue"));
    const land = num(readAttr(attrs, "totlandvalue"));
    const bldg = num(readAttr(attrs, "totbuildvalue"));
    const priorJv = num(readAttr(attrs, "prioryearcertjv"));
    const saleDate = charlotteSaleDate(readAttr(attrs, "lastsaleno70cent"));
    const parcelId =
      readAttr(attrs, "ACCOUNT") != null
        ? String(readAttr(attrs, "ACCOUNT")).trim()
        : null;
    const situs =
      (readAttr(attrs, "FullPropertyAddress") != null
        ? String(readAttr(attrs, "FullPropertyAddress")).replace(/\s+/g, " ").trim()
        : null) ||
      [
        readAttr(attrs, "streetnumber"),
        readAttr(attrs, "propertyaddress"),
        readAttr(attrs, "city"),
      ]
        .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
        .filter(Boolean)
        .join(" ") ||
      null;
    const owner =
      pickOwnerName(attrs) ||
      (readAttr(attrs, "ownersname") != null
        ? String(readAttr(attrs, "ownersname")).replace(/\s+/g, " ").trim()
        : null);
    const legal =
      pickLegalDescription(attrs) ||
      (readAttr(attrs, "shortlegal") != null
        ? String(readAttr(attrs, "shortlegal")).trim()
        : null);
    const localSales = saleDate
      ? [
          {
            id: "charlotte-last-sale",
            dateLabel: saleDate,
            amountUsd: null as number | null,
            grantor: null as null,
            grantee: owner,
            deedRef: null as string | null,
            source:
              "Charlotte lastsaleno70cent (sale amount not published on layer)",
          },
        ]
      : [];
    const flSalesAttrs = await queryFlParcelsSalesByCounty(
      "Charlotte",
      address,
      lat,
      lng,
    );
    const flSales = flSalesAttrs
      ? fdorSaleSlots(flSalesAttrs, "Charlotte FL_Parcels SALE_PRC1/2 / OR_BOOK")
      : [];
    const sales = flSales.length ? flSales : localSales;
    const latest = sales[0] ?? null;
    return {
      status: "ok",
      source: flSales.length
        ? "Charlotte CCGIS + FL_Parcels sale slots (public)"
        : source,
      data: {
        county: "Charlotte",
        regionCode: "FL",
        parcelId,
        situsAddress: situs,
        assessedUsd: assessed != null && assessed > 0 ? assessed : market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed != null && assessed > 0 ? assessed : market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              priorJv != null
                ? `Prior-year cert JV $${priorJv.toLocaleString()}. Land $${land?.toLocaleString() ?? "—"} · building $${bldg?.toLocaleString() ?? "—"} (Charlotte totvalue).`
                : land != null || bldg != null
                  ? `Land $${land?.toLocaleString() ?? "—"} · building $${bldg?.toLocaleString() ?? "—"} (Charlotte totvalue).`
                  : "Charlotte totvalue / assessedvalue — educational, not a listing price.",
          },
        ],
        acres: null,
        landUse:
          readAttr(attrs, "landuse") != null
            ? String(readAttr(attrs, "landuse")).replace(/\s+/g, " ").trim() ||
              null
            : null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: latest?.amountUsd ?? null,
        lastSaleDate: latest?.dateLabel ?? saleDate,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.ccappraiser.com/",
        imapLabel: parcelId
          ? `Charlotte County Property Appraiser (${parcelId})`
          : "Charlotte County Property Appraiser",
        method:
          "Charlotte CCGIS for owner/totvalue; FL_Parcels SALE_PRC1/2 multi-sale deepen by CountyName=Charlotte.",
        disclaimer:
          "Charlotte values and FL_Parcels sale slots are educational public records — not a tax bill or listing price. Confirm on Charlotte PA.",
        ownerName: owner,
        legalDescription:
          legal || (flSalesAttrs ? pickLegalDescription(flSalesAttrs) : null),
        ownershipHistory: sales.length
          ? sales
          : owner
            ? [
                {
                  id: "charlotte-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Charlotte ownersname",
                },
              ]
            : [],
        priorSaleHistory: sales,
        sourceLabel: flSales.length
          ? "Charlotte CCGIS + FL_Parcels sale slots (public)"
          : source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Charlotte parcel request failed",
    };
  }
}

/** Cameron CAD TX public parcels (CCAD_Parcels_View). */
const CAMERON_CAD_URL =
  "https://services2.arcgis.com/6oaLMZEZlktbQpyi/arcgis/rest/services/CCAD_Parcels_View/FeatureServer/0/query";
const CAMERON_OUT_FIELDS =
  "pID,geoID,owner,legal1,market,assessed,appraised,situsNo,sitStr,situsDispl,sitCity,sitZip,deedDt,deedRecDt,deedType,volume,page,docNum,yrBuilt,lvgArea,acres";

function cameronDeedDate(raw: unknown): string | null {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return s.slice(0, 10);
}

async function queryCameronByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `situsNo='${parts.num}' AND UPPER(situsDispl) LIKE '%${stem}%'`;
  const url = new URL(CAMERON_CAD_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", CAMERON_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "market DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupCameronTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Cameron CAD parcels (CCAD_Parcels_View public)";
  try {
    const attrs =
      (await queryCameronByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(CAMERON_CAD_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Cameron CAD parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "market"));
    const assessed = num(readAttr(attrs, "assessed"));
    const appraised = num(readAttr(attrs, "appraised"));
    const marketOrNull = market != null && market > 0 ? market : appraised;
    const parcelIdRaw = readAttr(attrs, "geoID") ?? readAttr(attrs, "pID");
    const parcelId = parcelIdRaw != null ? String(parcelIdRaw).trim() : null;
    const situs =
      readAttr(attrs, "situsDispl") != null
        ? String(readAttr(attrs, "situsDispl")).replace(/\s+/g, " ").trim()
        : null;
    const owner =
      pickOwnerName(attrs) ||
      (readAttr(attrs, "owner") != null
        ? String(readAttr(attrs, "owner")).replace(/\s+/g, " ").trim()
        : null);
    const legal =
      pickLegalDescription(attrs) ||
      (readAttr(attrs, "legal1") != null
        ? String(readAttr(attrs, "legal1")).trim()
        : null);
    const deedDate = cameronDeedDate(readAttr(attrs, "deedDt"));
    const vol = readAttr(attrs, "volume");
    const page = readAttr(attrs, "page");
    const docNum = readAttr(attrs, "docNum");
    const deedRef =
      vol != null || page != null
        ? `Vol ${vol != null ? String(vol).trim() : "—"} / Pg ${page != null ? String(page).trim() : "—"}`
        : docNum != null && String(docNum).trim()
          ? String(docNum).trim()
          : null;
    const sales =
      deedDate || deedRef
        ? [
            {
              id: "cameron-deed",
              dateLabel: deedDate,
              amountUsd: null as number | null,
              grantor: null as null,
              grantee: owner,
              deedRef,
              source: "Cameron CAD deedDt / volume / page (sale amount not published)",
            },
          ]
        : [];
    const yearBuilt = num(readAttr(attrs, "yrBuilt"));
    const sqft = num(readAttr(attrs, "lvgArea"));
    return {
      status: "ok",
      source,
      data: {
        county: "Cameron",
        regionCode: "TX",
        parcelId,
        situsAddress: situs,
        assessedUsd: assessed != null && assessed > 0 ? assessed : marketOrNull,
        taxableUsd: null,
        marketOrJustUsd: marketOrNull != null && marketOrNull > 0 ? marketOrNull : null,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed != null && assessed > 0 ? assessed : marketOrNull,
            taxableUsd: null,
            marketOrJustUsd: marketOrNull != null && marketOrNull > 0 ? marketOrNull : null,
            taxAmountUsd: null,
            note: "Cameron CAD market / assessed — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "acres")),
        landUse: null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: sqft && sqft > 0 ? sqft : null,
        lastSalePriceUsd: null,
        lastSaleDate: deedDate,
        deedBook: vol != null ? String(vol).trim() : null,
        deedPage: page != null ? String(page).trim() : null,
        imapUrl: "https://www.cameroncad.org/",
        imapLabel: parcelId
          ? `Cameron CAD (${parcelId})`
          : "Cameron Central Appraisal District",
        method:
          "Address (situsNo + situsDispl) then point query on CCAD_Parcels_View (owner, legal, market/assessed, deed date).",
        disclaimer:
          "Cameron CAD values and deed dates are educational public records — sale amounts are not published on this layer. Confirm on Cameron CAD.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: sales.length
          ? sales
          : owner
            ? [
                {
                  id: "cameron-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Cameron CAD owner",
                },
              ]
            : [],
        priorSaleHistory: sales,
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Cameron CAD request failed",
    };
  }
}



/** Brazoria County TX Parcel Information (maps.brazoriacountytx.gov). */
const BRAZORIA_PARCELS_URL =
  "https://maps.brazoriacountytx.gov/arcgis/rest/services/general/Parcels/MapServer/1/query";
const BRAZORIA_OUT_FIELDS =
  "prop_id,py_owner_name,legal_desc,legal_desc2,appraised_val,SITUS,situs_num,situs_street_prefx,situs_street,situs_street_suffix,situs_city,situs_zip,legal_acreage";

async function queryBrazoriaByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `situs_num='${parts.num}' AND UPPER(situs_street) LIKE '%${stem}%'`;
  const url = new URL(BRAZORIA_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", BRAZORIA_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "appraised_val DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupBrazoriaTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  // Prefer BrazoriaCADWebService (market + Deed_Date/Volume/Page). County maps
  // Parcel Information lacks sale attrs; keep it as silent fallback via shared helper miss.
  const cad = await lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Brazoria",
    queryUrl:
      "https://services6.arcgis.com/j94FvPaik4etwHFk/arcgis/rest/services/BrazoriaCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Brazoria CAD WebService",
    imapUrl: "https://www.brazoriacad.org/",
    imapLabel: "Brazoria Central Appraisal District",
  });
  if (cad.status === "ok") return cad;

  const source =
    "Brazoria County Parcel Information (maps.brazoriacountytx.gov)";
  try {
    const attrs =
      (await queryBrazoriaByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        BRAZORIA_PARCELS_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return cad.status === "unavailable"
        ? cad
        : {
            status: "unavailable",
            source,
            note: "No Brazoria County parcel matched this address/point.",
          };
    }
    // Point hits can return empty attribute shells — require owner or value.
    const market = num(readAttr(attrs, "appraised_val"));
    const owner =
      pickOwnerName(attrs) ||
      (readAttr(attrs, "py_owner_name") != null
        ? String(readAttr(attrs, "py_owner_name")).replace(/\s+/g, " ").trim()
        : null);
    if ((market == null || market <= 0) && !owner) {
      return {
        status: "unavailable",
        source,
        note: "Brazoria parcel geometry matched but appraisal attributes were empty.",
      };
    }
    const parcelId =
      readAttr(attrs, "prop_id") != null
        ? String(readAttr(attrs, "prop_id")).trim()
        : null;
    const situs =
      (readAttr(attrs, "SITUS") != null
        ? String(readAttr(attrs, "SITUS")).replace(/\s+/g, " ").trim()
        : null) ||
      [
        readAttr(attrs, "situs_num"),
        readAttr(attrs, "situs_street_prefx"),
        readAttr(attrs, "situs_street"),
        readAttr(attrs, "situs_street_suffix"),
        readAttr(attrs, "situs_city"),
        readAttr(attrs, "situs_zip"),
      ]
        .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
        .filter(Boolean)
        .join(" ") ||
      null;
    const legal =
      pickLegalDescription(attrs) ||
      [readAttr(attrs, "legal_desc"), readAttr(attrs, "legal_desc2")]
        .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
        .filter(Boolean)
        .join(" ") ||
      null;
    return {
      status: "ok",
      source,
      data: {
        county: "Brazoria",
        regionCode: "TX",
        parcelId,
        situsAddress: situs,
        assessedUsd: market != null && market > 0 ? market : null,
        taxableUsd: null,
        marketOrJustUsd: market != null && market > 0 ? market : null,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: market != null && market > 0 ? market : null,
            taxableUsd: null,
            marketOrJustUsd: market != null && market > 0 ? market : null,
            taxAmountUsd: null,
            note: "Brazoria appraised_val — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "legal_acreage")),
        landUse: null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.brazoriacad.org/",
        imapLabel: parcelId
          ? `Brazoria CAD (prop ${parcelId})`
          : "Brazoria Central Appraisal District",
        method:
          "CAD WebService preferred; fallback address/point on Brazoria Parcel Information (owner, legal, appraised_val).",
        disclaimer:
          "Brazoria values are educational public records. CAD layer supplies Deed_Date when available; confirm on Brazoria CAD.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: owner
          ? [
              {
                id: "brazoria-owner",
                dateLabel: null,
                amountUsd: null,
                grantor: null,
                grantee: owner,
                deedRef: null,
                source: "Brazoria py_owner_name",
              },
            ]
          : [],
        priorSaleHistory: [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Brazoria parcel request failed",
    };
  }
}



/** Comal County TX parcels (ArcGIS Online Comal_County_Parcels). */
const COMAL_PARCELS_URL =
  "https://services6.arcgis.com/eNPJk90aMrXNOKF8/arcgis/rest/services/Comal_County_Parcels/FeatureServer/40/query";
const COMAL_OUT_FIELDS =
  "PROP_ID,GEO_ID,OWNER_NAME,LEGAL_DESC,LAND_VALUE,IMP_VALUE,MKT_VALUE,SITUS_ADDR,SITUS_NUM,SITUS_STRE,SITUS_ST_1,SITUS_ST_2,SITUS_CITY,SITUS_ZIP,DATE_ACQ,YEAR_BUILT,GIS_AREA,TAX_YEAR";

function comalAcqDate(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const s = String(Math.trunc(raw));
    if (s.length === 6) {
      const yyyy = Number(s.slice(0, 4));
      const mm = Number(s.slice(4, 6));
      if (yyyy >= 1950 && yyyy <= 2100 && mm >= 1 && mm <= 12) {
        return `${yyyy}-${String(mm).padStart(2, "0")}-01`;
      }
    }
  }
  const s = String(raw).trim();
  if (/^\d{6}$/.test(s)) {
    const yyyy = Number(s.slice(0, 4));
    const mm = Number(s.slice(4, 6));
    if (yyyy >= 1950 && yyyy <= 2100 && mm >= 1 && mm <= 12) {
      return `${yyyy}-${String(mm).padStart(2, "0")}-01`;
    }
  }
  return null;
}

async function queryComalByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `SITUS_NUM='${parts.num}' AND UPPER(SITUS_ST_1) LIKE '%${stem}%'`;
  const url = new URL(COMAL_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", COMAL_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "MKT_VALUE DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupComalTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Comal County parcels (ArcGIS Online Comal_County_Parcels)";
  try {
    const attrs =
      (await queryComalByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(COMAL_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Comal County parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "MKT_VALUE"));
    const land = num(readAttr(attrs, "LAND_VALUE"));
    const impr = num(readAttr(attrs, "IMP_VALUE"));
    const parcelIdRaw = readAttr(attrs, "PROP_ID") ?? readAttr(attrs, "GEO_ID");
    const parcelId = parcelIdRaw != null ? String(parcelIdRaw).trim() : null;
    const situs =
      readAttr(attrs, "SITUS_ADDR") != null
        ? String(readAttr(attrs, "SITUS_ADDR")).replace(/\s+/g, " ").trim()
        : null;
    const owner =
      pickOwnerName(attrs) ||
      (readAttr(attrs, "OWNER_NAME") != null
        ? String(readAttr(attrs, "OWNER_NAME")).trim()
        : null);
    const legal =
      pickLegalDescription(attrs) ||
      (readAttr(attrs, "LEGAL_DESC") != null
        ? String(readAttr(attrs, "LEGAL_DESC")).trim()
        : null);
    const saleDate = comalAcqDate(readAttr(attrs, "DATE_ACQ"));
    const sales = saleDate
      ? [
          {
            id: "comal-acq",
            dateLabel: saleDate,
            amountUsd: null as number | null,
            grantor: null as null,
            grantee: owner,
            deedRef: null as string | null,
            source: "Comal DATE_ACQ (sale amount not published)",
          },
        ]
      : [];
    const yearBuilt = num(readAttr(attrs, "YEAR_BUILT"));
    const taxYear = num(readAttr(attrs, "TAX_YEAR"));
    return {
      status: "ok",
      source,
      data: {
        county: "Comal",
        regionCode: "TX",
        parcelId,
        situsAddress: situs,
        assessedUsd: market != null && market > 0 ? market : null,
        taxableUsd: null,
        marketOrJustUsd: market != null && market > 0 ? market : null,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: taxYear && taxYear > 1900 ? taxYear : null,
        history: [
          {
            year: taxYear && taxYear > 1900 ? taxYear : null,
            assessedUsd: market != null && market > 0 ? market : null,
            taxableUsd: null,
            marketOrJustUsd: market != null && market > 0 ? market : null,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${impr?.toLocaleString() ?? "—"} (Comal MKT_VALUE).`
                : "Comal MKT_VALUE — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "GIS_AREA")),
        landUse: null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: saleDate,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.comalcad.org/",
        imapLabel: parcelId
          ? `Comal CAD (prop ${parcelId})`
          : "Comal Central Appraisal District",
        method:
          "Address (SITUS_NUM + SITUS_ST_1) then point query on Comal_County_Parcels (owner, legal, MKT_VALUE, DATE_ACQ).",
        disclaimer:
          "Comal values and acquisition month are educational public records — sale amounts not published on this layer. Confirm on Comal CAD.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: sales.length
          ? sales
          : owner
            ? [
                {
                  id: "comal-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Comal OWNER_NAME",
                },
              ]
            : [],
        priorSaleHistory: sales,
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Comal parcel request failed",
    };
  }
}



function txCadDeedDate(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const ms = raw > 1e12 ? raw : raw * 1000;
    if (ms < Date.UTC(1950, 0, 1)) return null;
    return new Date(ms).toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  if (!s) return null;
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    const mm = Number(m[1]);
    const dd = Number(m[2]);
    const yyyy = Number(m[3]);
    if (yyyy >= 1950 && yyyy <= 2100 && mm >= 1 && mm <= 12) {
      return `${yyyy}-${String(mm).padStart(2, "0")}-${String(Math.min(28, Math.max(1, dd))).padStart(2, "0")}`;
    }
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return null;
}

async function lookupTxCadMarketCounty(input: {
  lat: number;
  lng: number;
  address: string;
  county: string;
  queryUrl: string;
  outFields: string;
  streetField: string; // e.g. situs_street or situs_st_1
  ownerField: string; // file_as_name or file_as_na
  source: string;
  imapUrl: string;
  imapLabel: string;
}): Promise<SourceResult<ParcelTaxRecord>> {
  try {
    const parts = parseStreetParts(input.address);
    let attrs: Record<string, unknown> | null = null;
    if (parts) {
      const stem = parts.name.split(" ")[0].replace(/'/g, "''");
      const where = `situs_num='${parts.num}' AND UPPER(${input.streetField}) LIKE '%${stem}%'`;
      const url = new URL(input.queryUrl);
      url.searchParams.set("where", where);
      url.searchParams.set("outFields", input.outFields);
      url.searchParams.set("returnGeometry", "false");
      url.searchParams.set("resultRecordCount", "8");
      url.searchParams.set("orderByFields", "market DESC");
      url.searchParams.set("f", "json");
      const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
      if (res.ok) {
        const json = (await res.json()) as {
          features?: Array<{ attributes: Record<string, unknown> }>;
        };
        attrs = json.features?.[0]?.attributes ?? null;
      }
    }
    if (!attrs) {
      attrs = await queryArcGisPoint<Record<string, unknown>>(
        input.queryUrl,
        input.lat,
        input.lng,
      );
    }
    if (!attrs) {
      return {
        status: "unavailable",
        source: input.source,
        note: `No ${input.county} CAD parcel matched this address/point.`,
      };
    }
    const market = num(readAttr(attrs, "market"));
    const land = num(readAttr(attrs, "land_val"));
    const impr = num(readAttr(attrs, "imprv_val"));
    const propId = readAttr(attrs, "prop_id") ?? readAttr(attrs, "prop_id_text");
    const parcelId = propId != null ? String(propId).trim() : null;
    const owner =
      pickOwnerName(attrs) ||
      (readAttr(attrs, input.ownerField) != null
        ? String(readAttr(attrs, input.ownerField)).replace(/\s+/g, " ").trim()
        : null);
    const legal =
      pickLegalDescription(attrs) ||
      [
        readAttr(attrs, "legal_desc"),
        readAttr(attrs, "legal_desc2"),
        readAttr(attrs, "legal_de_1"),
        readAttr(attrs, "legal_de_2"),
      ]
        .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
        .filter(Boolean)
        .join(" ") ||
      null;
    const situsParts = [
      readAttr(attrs, "situs_num"),
      readAttr(attrs, "situs_street_prefx"),
      readAttr(attrs, "situs_stre"),
      readAttr(attrs, "situs_street"),
      readAttr(attrs, "situs_st_1"),
      readAttr(attrs, "situs_street_sufix"),
      readAttr(attrs, "situs_st_2"),
      readAttr(attrs, "situs_city"),
      readAttr(attrs, "situs_zip"),
    ]
      .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
      .filter(Boolean);
    const deedDate = txCadDeedDate(readAttr(attrs, "Deed_Date"));
    const vol = readAttr(attrs, "Volume");
    const page = readAttr(attrs, "Page");
    const deedRef =
      vol != null || page != null
        ? `Vol ${vol != null ? String(vol).trim() : "—"} / Pg ${page != null ? String(page).trim() : "—"}`
        : null;
    const sales =
      deedDate || deedRef
        ? [
            {
              id: `${input.county.toLowerCase().replace(/\s+/g, "-")}-deed`,
              dateLabel: deedDate,
              amountUsd: null as number | null,
              grantor: null as null,
              grantee: owner,
              deedRef,
              source: `${input.county} Deed_Date / Volume / Page (sale amount not published)`,
            },
          ]
        : [];
    return {
      status: "ok",
      source: input.source,
      data: {
        county: input.county,
        regionCode: "TX",
        parcelId,
        situsAddress: situsParts.join(" ") || null,
        assessedUsd: market != null && market > 0 ? market : null,
        taxableUsd: null,
        marketOrJustUsd: market != null && market > 0 ? market : null,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: market != null && market > 0 ? market : null,
            taxableUsd: null,
            marketOrJustUsd: market != null && market > 0 ? market : null,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${impr?.toLocaleString() ?? "—"} (${input.county} market).`
                : `${input.county} market value — educational, not a listing price.`,
          },
        ],
        acres: num(readAttr(attrs, "legal_acreage") ?? readAttr(attrs, "legal_acre")),
        landUse: null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: deedDate,
        deedBook: vol != null ? String(vol).trim() : null,
        deedPage: page != null ? String(page).trim() : null,
        imapUrl: input.imapUrl,
        imapLabel: input.imapLabel,
        method: `Address (situs_num + ${input.streetField}) then point query on ${input.county} CAD public parcels.`,
        disclaimer: `${input.county} CAD values and deed dates are educational public records — sale amounts not published on this layer. Confirm with the CAD.`,
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: sales.length
          ? sales
          : owner
            ? [
                {
                  id: `${input.county.toLowerCase().replace(/\s+/g, "-")}-owner`,
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: `${input.county} ${input.ownerField}`,
                },
              ]
            : [],
        priorSaleHistory: sales,
        sourceLabel: input.source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source: input.source,
      note:
        e instanceof Error
          ? e.message
          : `${input.county} CAD request failed`,
    };
  }
}

async function lookupGuadalupeTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Guadalupe",
    queryUrl:
      "https://services3.arcgis.com/AxfXTLmFbw12ZjU8/arcgis/rest/services/Guadalupe_County_Parcels/FeatureServer/6/query",
    outFields:
      "prop_id,file_as_na,legal_desc,legal_de_1,land_val,imprv_val,market,situs_num,situs_stre,situs_st_1,situs_st_2,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acre",
    streetField: "situs_st_1",
    ownerField: "file_as_na",
    source: "Guadalupe County Parcels (ArcGIS Online public)",
    imapUrl: "https://www.guadalupead.org/",
    imapLabel: "Guadalupe Appraisal District",
  });
}

async function lookupVictoriaTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Victoria",
    queryUrl:
      "https://services6.arcgis.com/TFRbpkUZXMMkfhmY/arcgis/rest/services/VictoriaCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Victoria CAD WebService (public)",
    imapUrl: "https://www.victoriacad.org/",
    imapLabel: "Victoria Central Appraisal District",
  });
}

async function lookupKaufmanTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Kaufman",
    queryUrl:
      "https://services9.arcgis.com/26s7bQ5Q51Gt4J2Q/arcgis/rest/services/KaufmanCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Kaufman CAD WebService (public)",
    imapUrl: "https://www.kaufman-cad.org/",
    imapLabel: "Kaufman Central Appraisal District",
  });
}

async function lookupEllisTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Ellis County Parcel Ownership (public ArcGIS Online)";
  const queryUrl =
    "https://services7.arcgis.com/URKkSE6MsjA926qB/arcgis/rest/services/Ellis_County_Parcel_Ownership/FeatureServer/0/query";
  try {
    const parts = parseStreetParts(address);
    let attrs: Record<string, unknown> | null = null;
    if (parts) {
      const stem = parts.name.split(" ")[0].replace(/'/g, "''");
      const where = `streetnum='${parts.num}' AND UPPER(streetnam) LIKE '%${stem}%'`;
      const url = new URL(queryUrl);
      url.searchParams.set("where", where);
      url.searchParams.set("outFields", "*");
      url.searchParams.set("returnGeometry", "false");
      url.searchParams.set("resultRecordCount", "8");
      url.searchParams.set("orderByFields", "ownermarke DESC");
      url.searchParams.set("f", "json");
      const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
      if (res.ok) {
        const json = (await res.json()) as {
          features?: Array<{ attributes: Record<string, unknown> }>;
        };
        attrs = json.features?.[0]?.attributes ?? null;
      }
    }
    if (!attrs) {
      attrs = await queryArcGisPoint<Record<string, unknown>>(queryUrl, lat, lng);
    }
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Ellis County parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "ownermarke"));
    const land = num(readAttr(attrs, "ownerland"));
    const impr = num(readAttr(attrs, "ownerimpro"));
    const parcelId =
      readAttr(attrs, "pid") != null
        ? String(readAttr(attrs, "pid")).trim()
        : readAttr(attrs, "geoid") != null
          ? String(readAttr(attrs, "geoid")).trim()
          : null;
    const owner =
      pickOwnerName(attrs) ||
      (readAttr(attrs, "fileasname") != null
        ? String(readAttr(attrs, "fileasname")).replace(/\s+/g, " ").trim()
        : null);
    const legal =
      pickLegalDescription(attrs) ||
      [readAttr(attrs, "legaldesc"), readAttr(attrs, "legaldesc2")]
        .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
        .filter(Boolean)
        .join(" ") ||
      null;
    const situs = [
      readAttr(attrs, "streetnum"),
      readAttr(attrs, "streetpre"),
      readAttr(attrs, "streetnam"),
      readAttr(attrs, "streetsuf"),
      readAttr(attrs, "streetcity"),
      readAttr(attrs, "streetzip"),
    ]
      .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
      .filter(Boolean)
      .join(" ") || null;
    const deedDate = txCadDeedDate(readAttr(attrs, "deeddt"));
    const vol = readAttr(attrs, "volume");
    const page = readAttr(attrs, "page");
    const deedRef =
      vol != null || page != null
        ? `Vol ${vol != null ? String(vol).trim() : "—"} / Pg ${page != null ? String(page).trim() : "—"}`
        : null;
    const sales =
      deedDate || deedRef
        ? [
            {
              id: "ellis-deed",
              dateLabel: deedDate,
              amountUsd: null as number | null,
              grantor: null as null,
              grantee: owner,
              deedRef,
              source: "Ellis deeddt / volume / page (sale amount not published)",
            },
          ]
        : [];
    return {
      status: "ok",
      source,
      data: {
        county: "Ellis",
        regionCode: "TX",
        parcelId,
        situsAddress: situs,
        assessedUsd: market != null && market > 0 ? market : null,
        taxableUsd: null,
        marketOrJustUsd: market != null && market > 0 ? market : null,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: num(readAttr(attrs, "valueyear")),
        history: [
          {
            year: num(readAttr(attrs, "valueyear")),
            assessedUsd: market != null && market > 0 ? market : null,
            taxableUsd: null,
            marketOrJustUsd: market != null && market > 0 ? market : null,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${impr?.toLocaleString() ?? "—"} (Ellis ownermarke).`
                : "Ellis ownermarke — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "legalacre")),
        landUse: null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: deedDate,
        deedBook: vol != null ? String(vol).trim() : null,
        deedPage: page != null ? String(page).trim() : null,
        imapUrl: "https://www.elliscad.com/",
        imapLabel: parcelId
          ? `Ellis CAD (${parcelId})`
          : "Ellis Central Appraisal District",
        method:
          "Address (streetnum + streetnam) then point query on Ellis County Parcel Ownership.",
        disclaimer:
          "Ellis values and deed dates are educational public records — sale amounts not published. Confirm on Ellis CAD.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: sales.length
          ? sales
          : owner
            ? [
                {
                  id: "ellis-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Ellis fileasname",
                },
              ]
            : [],
        priorSaleHistory: sales,
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Ellis parcel request failed",
    };
  }
}



async function lookupNuecesTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source =
    "Nueces County Parcels (ArcGIS Online) + NuecesCADWebService fallback";
  const parcelsUrl =
    "https://services.arcgis.com/QiFO0pStAs0GCOKW/arcgis/rest/services/Nueces_County_Parcels/FeatureServer/0/query";
  const cadUrl =
    "https://services6.arcgis.com/j94FvPaik4etwHFk/arcgis/rest/services/NuecesCADWebService/FeatureServer/0/query";
  try {
    const parts = parseStreetParts(address);
    let attrs: Record<string, unknown> | null = null;
    if (parts) {
      const stem = parts.name.split(" ")[0].replace(/'/g, "''");
      const where = `UPPER(situs_disp) LIKE '${parts.num} %${stem}%'`;
      const url = new URL(parcelsUrl);
      url.searchParams.set("where", where);
      url.searchParams.set(
        "outFields",
        "PROP_ID,file_as_na,legal_desc,market,assessed_v,sl_price,sl_dt,situs_disp,deed_num,legal_acre,prop_val_y",
      );
      url.searchParams.set("returnGeometry", "false");
      url.searchParams.set("resultRecordCount", "8");
      url.searchParams.set("orderByFields", "market DESC");
      url.searchParams.set("f", "json");
      const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
      if (res.ok) {
        const json = (await res.json()) as {
          features?: Array<{ attributes: Record<string, unknown> }>;
        };
        attrs = json.features?.[0]?.attributes ?? null;
      }
    }
    if (!attrs) {
      attrs =
        (await queryArcGisPoint<Record<string, unknown>>(parcelsUrl, lat, lng)) ||
        null;
    }
    // Fallback to standard CAD webservice when County_Parcels misses.
    if (!attrs) {
      return lookupTxCadMarketCounty({
        lat,
        lng,
        address,
        county: "Nueces",
        queryUrl: cadUrl,
        outFields:
          "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
        streetField: "situs_street",
        ownerField: "file_as_name",
        source: "NuecesCADWebService (public)",
        imapUrl: "https://www.nuecescad.net/",
        imapLabel: "Nueces Central Appraisal District",
      });
    }
    const market = num(readAttr(attrs, "market"));
    const assessed = num(readAttr(attrs, "assessed_v"));
    const saleRaw = num(readAttr(attrs, "sl_price"));
    // Multi-parcel portfolio sales can be orders of magnitude above single-parcel market.
    const saleAmount =
      saleRaw != null &&
      saleRaw > 100 &&
      (market == null || market <= 0 || saleRaw <= market * 20)
        ? saleRaw
        : null;
    const saleDate = txCadDeedDate(readAttr(attrs, "sl_dt"));
    const parcelId =
      readAttr(attrs, "PROP_ID") != null
        ? String(readAttr(attrs, "PROP_ID")).trim()
        : null;
    const owner =
      pickOwnerName(attrs) ||
      (readAttr(attrs, "file_as_na") != null
        ? String(readAttr(attrs, "file_as_na")).replace(/\s+/g, " ").trim()
        : null);
    const legal =
      pickLegalDescription(attrs) ||
      (readAttr(attrs, "legal_desc") != null
        ? String(readAttr(attrs, "legal_desc")).trim()
        : null);
    const situs =
      readAttr(attrs, "situs_disp") != null
        ? String(readAttr(attrs, "situs_disp")).replace(/\s+/g, " ").trim()
        : null;
    const deedNum = readAttr(attrs, "deed_num");
    const sales =
      saleDate || saleAmount != null || deedNum != null
        ? [
            {
              id: "nueces-sale",
              dateLabel: saleDate,
              amountUsd: saleAmount,
              grantor: null as null,
              grantee: owner,
              deedRef:
                deedNum != null && String(deedNum).trim()
                  ? String(deedNum).trim()
                  : null,
              source:
                saleAmount == null && saleRaw != null && saleRaw > 0
                  ? "Nueces sl_price/sl_dt (amount looks multi-parcel; date retained)"
                  : "Nueces County Parcels sl_price / sl_dt / deed_num",
            },
          ]
        : [];
    return {
      status: "ok",
      source,
      data: {
        county: "Nueces",
        regionCode: "TX",
        parcelId,
        situsAddress: situs,
        assessedUsd:
          assessed != null && assessed > 0
            ? assessed
            : market != null && market > 0
              ? market
              : null,
        taxableUsd: null,
        marketOrJustUsd: market != null && market > 0 ? market : null,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: num(readAttr(attrs, "prop_val_y")),
        history: [
          {
            year: num(readAttr(attrs, "prop_val_y")),
            assessedUsd:
              assessed != null && assessed > 0
                ? assessed
                : market != null && market > 0
                  ? market
                  : null,
            taxableUsd: null,
            marketOrJustUsd: market != null && market > 0 ? market : null,
            taxAmountUsd: null,
            note: "Nueces market/assessed — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "legal_acre")),
        landUse: null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: saleAmount,
        lastSaleDate: saleDate,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.nuecescad.net/",
        imapLabel: parcelId
          ? `Nueces CAD (prop ${parcelId})`
          : "Nueces Central Appraisal District",
        method:
          "Address on Nueces_County_Parcels (situs_disp, market, sl_price/sl_dt); CAD WebService fallback.",
        disclaimer:
          "Nueces values and sale fields are educational public records — some sl_price rows are multi-parcel. Confirm on Nueces CAD.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: sales.length
          ? sales
          : owner
            ? [
                {
                  id: "nueces-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Nueces file_as_na",
                },
              ]
            : [],
        priorSaleHistory: sales,
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Nueces parcel request failed",
    };
  }
}

async function lookupKlebergTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Kleberg",
    queryUrl:
      "https://services6.arcgis.com/j94FvPaik4etwHFk/arcgis/rest/services/KlebergCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Kleberg CAD WebService",
    imapUrl: "https://www.klebergcad.org/",
    imapLabel: "Kleberg Central Appraisal District",
  });
}

async function lookupGreggTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Gregg",
    queryUrl:
      "https://services7.arcgis.com/GGLRLGImTaR7VQAH/arcgis/rest/services/GreggCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Gregg CAD WebService",
    imapUrl: "https://www.gcad.org/",
    imapLabel: "Gregg Central Appraisal District",
  });
}

async function lookupMidlandTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Midland",
    queryUrl:
      "https://services5.arcgis.com/1pOc2HE5GDuzMESK/arcgis/rest/services/MidlandCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Midland CAD WebService",
    imapUrl: "https://www.midlandcad.org/",
    imapLabel: "Midland Central Appraisal District",
  });
}

async function lookupMedinaTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Medina",
    queryUrl:
      "https://services6.arcgis.com/j94FvPaik4etwHFk/arcgis/rest/services/MedinaCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Medina CAD WebService",
    imapUrl: "https://www.medinacad.org/",
    imapLabel: "Medina Central Appraisal District",
  });
}

async function lookupKerrTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Kerr",
    queryUrl:
      "https://services6.arcgis.com/j94FvPaik4etwHFk/arcgis/rest/services/KerrCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Kerr CAD WebService",
    imapUrl: "https://www.kerrcad.org/",
    imapLabel: "Kerr Central Appraisal District",
  });
}

async function lookupWhartonTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Wharton",
    queryUrl:
      "https://services6.arcgis.com/j94FvPaik4etwHFk/arcgis/rest/services/WhartonCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Wharton CAD WebService",
    imapUrl: "https://www.whartoncad.net/",
    imapLabel: "Wharton Central Appraisal District",
  });
}

async function lookupParkerTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Parker",
    queryUrl:
      "https://services.arcgis.com/79g1H99xInKSRRK3/arcgis/rest/services/ParkerCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Parker CAD WebService",
    imapUrl: "https://www.parkercad.org/",
    imapLabel: "Parker Central Appraisal District",
  });
}

async function lookupHuntTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Hunt",
    queryUrl:
      "https://services3.arcgis.com/GIIiqmeq0npieHV9/arcgis/rest/services/HuntCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Hunt CAD WebService",
    imapUrl: "https://www.hunt-cad.org/",
    imapLabel: "Hunt Central Appraisal District",
  });
}



async function lookupPolkTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Polk",
    queryUrl:
      "https://services6.arcgis.com/j94FvPaik4etwHFk/arcgis/rest/services/PolkCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Polk CAD WebService (TX)",
    imapUrl: "https://www.polkcad.org/",
    imapLabel: "Polk Central Appraisal District (TX)",
  });
}

async function lookupShelbyTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Shelby",
    queryUrl:
      "https://services6.arcgis.com/j94FvPaik4etwHFk/arcgis/rest/services/ShelbyCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Shelby CAD WebService",
    imapUrl: "https://www.shelbycad.org/",
    imapLabel: "Shelby Central Appraisal District",
  });
}

async function lookupTylerTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Tyler",
    queryUrl:
      "https://services6.arcgis.com/j94FvPaik4etwHFk/arcgis/rest/services/TylerCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Tyler CAD WebService",
    imapUrl: "https://www.tylercad.org/",
    imapLabel: "Tyler Central Appraisal District",
  });
}

async function lookupUvaldeTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Uvalde",
    queryUrl:
      "https://services6.arcgis.com/j94FvPaik4etwHFk/arcgis/rest/services/UvaldeCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Uvalde CAD WebService",
    imapUrl: "https://www.uvaldecad.org/",
    imapLabel: "Uvalde Central Appraisal District",
  });
}

async function lookupSomervellTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Somervell",
    queryUrl:
      "https://services6.arcgis.com/j94FvPaik4etwHFk/arcgis/rest/services/SomervellCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Somervell CAD WebService",
    imapUrl: "https://www.somervellcad.org/",
    imapLabel: "Somervell Central Appraisal District",
  });
}



async function lookupReevesTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Reeves",
    queryUrl:
      "https://services6.arcgis.com/j94FvPaik4etwHFk/arcgis/rest/services/ReevesCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Reeves CAD WebService",
    imapUrl: "https://www.reevescad.org/",
    imapLabel: "Reeves Central Appraisal District",
  });
}

async function lookupLampasasTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Lampasas",
    queryUrl:
      "https://services6.arcgis.com/j94FvPaik4etwHFk/arcgis/rest/services/LampasasCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Lampasas CAD WebService",
    imapUrl: "https://www.lampasascad.org/",
    imapLabel: "Lampasas Central Appraisal District",
  });
}

async function lookupNewtonTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Newton",
    queryUrl:
      "https://services6.arcgis.com/j94FvPaik4etwHFk/arcgis/rest/services/NewtonCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Newton CAD WebService",
    imapUrl: "https://www.newtoncad.org/",
    imapLabel: "Newton Central Appraisal District",
  });
}

async function lookupDeltaTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Delta",
    queryUrl:
      "https://services6.arcgis.com/j94FvPaik4etwHFk/arcgis/rest/services/DeltaCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Delta CAD WebService",
    imapUrl: "https://www.deltacad.org/",
    imapLabel: "Delta Central Appraisal District",
  });
}

async function lookupBurlesonTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Burleson",
    queryUrl:
      "https://services8.arcgis.com/0uWFXDEpQd9NFiad/arcgis/rest/services/BurlesonCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Burleson CAD WebService (TX)",
    imapUrl: "https://www.burlesoncad.com/",
    imapLabel: "Burleson Central Appraisal District",
  });
}

async function lookupBastropTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Bastrop",
    queryUrl:
      "https://services.arcgis.com/aS4XD9PgZha28y8P/arcgis/rest/services/BastropCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Bastrop CAD WebService (TX)",
    imapUrl: "https://www.bastropcad.org/",
    imapLabel: "Bastrop Central Appraisal District",
  });
}

async function lookupFallsTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Falls",
    queryUrl:
      "https://services7.arcgis.com/imOmRN2vd4Vxuep1/arcgis/rest/services/FallsCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Falls CAD WebService (TX)",
    imapUrl: "https://www.fallscad.com/",
    imapLabel: "Falls Central Appraisal District",
  });
}

async function lookupCoryellTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Coryell",
    queryUrl:
      "https://services3.arcgis.com/qmqVEYNCt8dhXqHl/arcgis/rest/services/CoryellCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Coryell CAD WebService (TX)",
    imapUrl: "https://www.coryellcad.org/",
    imapLabel: "Coryell Central Appraisal District",
  });
}

async function lookupHoodTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Hood",
    queryUrl:
      "https://services.arcgis.com/n4964dyKb7h58xBo/arcgis/rest/services/HoodCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Hood CAD WebService (TX)",
    imapUrl: "https://www.hoodcad.net/",
    imapLabel: "Hood Central Appraisal District",
  });
}

async function lookupErathTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Erath",
    queryUrl:
      "https://services7.arcgis.com/gIWyxqmQ0YHPVqA2/arcgis/rest/services/ErathCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Erath CAD WebService (TX)",
    imapUrl: "https://www.erathcad.com/",
    imapLabel: "Erath Central Appraisal District",
  });
}

async function lookupBosqueTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Bosque",
    queryUrl:
      "https://services7.arcgis.com/9fwv8ViFcx3zYmIW/arcgis/rest/services/BosqueCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Bosque CAD WebService (TX)",
    imapUrl: "https://www.bosquecad.com/",
    imapLabel: "Bosque Central Appraisal District",
  });
}

async function lookupHamiltonTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Hamilton",
    queryUrl:
      "https://services5.arcgis.com/pzFcYh1n3tCig21y/arcgis/rest/services/HamiltonCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Hamilton CAD WebService (TX)",
    imapUrl: "https://www.hamiltoncad.org/",
    imapLabel: "Hamilton Central Appraisal District",
  });
}

async function lookupComancheTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Comanche",
    queryUrl:
      "https://services6.arcgis.com/gshWNaFhUNegaQZA/arcgis/rest/services/ComancheCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Comanche CAD WebService (TX)",
    imapUrl: "https://www.comanchecad.org/",
    imapLabel: "Comanche Central Appraisal District",
  });
}

async function lookupLimestoneTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Limestone",
    queryUrl:
      "https://services3.arcgis.com/ApXmrXrf4zi88eKu/arcgis/rest/services/LimestoneCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Limestone CAD WebService (TX)",
    imapUrl: "https://www.limestonecad.com/",
    imapLabel: "Limestone Central Appraisal District",
  });
}

async function lookupHillTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Hill",
    queryUrl:
      "https://services6.arcgis.com/c1IEzrw0UDP7bzay/arcgis/rest/services/HillCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Hill CAD WebService (TX)",
    imapUrl: "https://www.hillcad.org/",
    imapLabel: "Hill Central Appraisal District",
  });
}

async function lookupBrazosTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Brazos",
    queryUrl:
      "https://services5.arcgis.com/ZgRzAvgtfHgf0HWs/arcgis/rest/services/BrazosCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Brazos CAD WebService (TX)",
    imapUrl: "https://www.brazoscad.org/",
    imapLabel: "Brazos Central Appraisal District",
  });
}

async function lookupWalkerTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Walker",
    queryUrl:
      "https://services6.arcgis.com/hEVWOxh6v1J8BInI/arcgis/rest/services/WalkerCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Walker CAD WebService (TX)",
    imapUrl: "https://www.walkercad.org/",
    imapLabel: "Walker Central Appraisal District",
  });
}

async function lookupGrimesTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Grimes",
    queryUrl:
      "https://services8.arcgis.com/fpr21jaV02YtR7tv/arcgis/rest/services/GrimesCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Grimes CAD WebService (TX)",
    imapUrl: "https://www.grimescad.com/",
    imapLabel: "Grimes Central Appraisal District",
  });
}

async function lookupWashingtonTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Washington",
    queryUrl:
      "https://services3.arcgis.com/42lb4t0mpCcD1zg8/arcgis/rest/services/WashingtonCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Washington CAD WebService (TX)",
    imapUrl: "https://www.washingtoncad.org/",
    imapLabel: "Washington Central Appraisal District (TX)",
  });
}

async function lookupBurnetTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Burnet",
    queryUrl:
      "https://services8.arcgis.com/WB9lDuPLSvoToaB9/arcgis/rest/services/BurnetCADWebService1/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Burnet CAD WebService (TX)",
    imapUrl: "https://www.burnetcad.com/",
    imapLabel: "Burnet Central Appraisal District",
  });
}

async function lookupGillespieTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Gillespie",
    queryUrl:
      "https://services.arcgis.com/Jt5Ms9iSpiRKiydw/arcgis/rest/services/GillespieCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Gillespie CAD WebService (TX)",
    imapUrl: "https://www.gillespiecad.org/",
    imapLabel: "Gillespie Central Appraisal District",
  });
}

async function lookupBlancoTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Blanco",
    queryUrl:
      "https://services7.arcgis.com/GsFOwV8KcywEbxTn/arcgis/rest/services/BlancoCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Blanco CAD WebService (TX)",
    imapUrl: "https://www.blancocad.com/",
    imapLabel: "Blanco Central Appraisal District",
  });
}

async function lookupCaldwellTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Caldwell",
    queryUrl:
      "https://services.arcgis.com/rVxY74DxxIDrDbc0/arcgis/rest/services/CaldwellCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Caldwell CAD WebService (TX)",
    imapUrl: "https://www.caldwellcad.org/",
    imapLabel: "Caldwell Central Appraisal District",
  });
}

async function lookupFayetteTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Fayette",
    queryUrl:
      "https://services7.arcgis.com/INOomfRKQGxc9OW4/arcgis/rest/services/FayetteCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Fayette CAD WebService (TX)",
    imapUrl: "https://www.fayettecad.org/",
    imapLabel: "Fayette Central Appraisal District",
  });
}

async function lookupLavacaTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Lavaca",
    queryUrl:
      "https://services.arcgis.com/NIfETzIj7kHquibp/arcgis/rest/services/LavacaCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Lavaca CAD WebService (TX)",
    imapUrl: "https://www.lavacacad.com/",
    imapLabel: "Lavaca Central Appraisal District",
  });
}

async function lookupColoradoTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Colorado",
    queryUrl:
      "https://services8.arcgis.com/kLPk1FdZyvjjB3o2/arcgis/rest/services/ColoradoCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Colorado CAD WebService (TX)",
    imapUrl: "https://www.coloradocad.org/",
    imapLabel: "Colorado Central Appraisal District (TX)",
  });
}

async function lookupAustinCountyTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Austin",
    queryUrl:
      "https://services7.arcgis.com/rNakmFefTO1XjYg4/arcgis/rest/services/AustinCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Austin County CAD WebService (TX)",
    imapUrl: "https://www.austincad.org/",
    imapLabel: "Austin County Central Appraisal District",
  });
}

async function lookupMadisonTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Madison",
    queryUrl:
      "https://services.arcgis.com/sJX80aHNsEoY9Kif/arcgis/rest/services/MadisonCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Madison CAD WebService (TX)",
    imapUrl: "https://www.madisoncad.org/",
    imapLabel: "Madison Central Appraisal District (TX)",
  });
}

async function lookupCherokeeTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Cherokee",
    queryUrl:
      "https://services5.arcgis.com/tyTfZP6fpe41IyyO/arcgis/rest/services/CherokeeCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Cherokee CAD WebService (TX)",
    imapUrl: "https://www.cherokeecad.com/",
    imapLabel: "Cherokee Central Appraisal District",
  });
}

async function lookupAngelinaTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Angelina",
    queryUrl:
      "https://services3.arcgis.com/Ku30AWcUhD95wd6b/arcgis/rest/services/AngelinaCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Angelina CAD WebService (TX)",
    imapUrl: "https://www.angelinacad.org/",
    imapLabel: "Angelina Central Appraisal District",
  });
}

async function lookupHarrisonTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Harrison",
    queryUrl:
      "https://services5.arcgis.com/9EzFuq4pvjRgSIO3/arcgis/rest/services/HarrisonCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Harrison CAD WebService (TX)",
    imapUrl: "https://www.harrisoncad.org/",
    imapLabel: "Harrison Central Appraisal District",
  });
}

async function lookupTrinityTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Trinity",
    queryUrl:
      "https://services6.arcgis.com/hLftBSoB3mrzkhE4/arcgis/rest/services/TrinityCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Trinity CAD WebService (TX)",
    imapUrl: "https://www.trinitycad.org/",
    imapLabel: "Trinity Central Appraisal District",
  });
}

async function lookupJasperTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Jasper",
    queryUrl:
      "https://services3.arcgis.com/8W4ZPPjIzqjTNZWj/arcgis/rest/services/JasperCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Jasper CAD WebService (TX)",
    imapUrl: "https://www.jaspercad.org/",
    imapLabel: "Jasper Central Appraisal District",
  });
}

async function lookupOrangeTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Orange",
    queryUrl:
      "https://services3.arcgis.com/HiTjmoyc4HjgiceA/arcgis/rest/services/OrangeCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Orange CAD WebService (TX)",
    imapUrl: "https://www.orangecad.net/",
    imapLabel: "Orange Central Appraisal District (TX)",
  });
}

async function lookupHardinTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Hardin",
    queryUrl:
      "https://services9.arcgis.com/8oveauLo4lI1NjDp/arcgis/rest/services/HardinCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Hardin CAD WebService (TX)",
    imapUrl: "https://www.hardincad.org/",
    imapLabel: "Hardin Central Appraisal District",
  });
}

async function lookupWallerTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Waller",
    queryUrl:
      "https://services3.arcgis.com/KKhSlBnH1Rm0YK62/arcgis/rest/services/WallerCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Waller CAD WebService (TX)",
    imapUrl: "https://www.wallercad.org/",
    imapLabel: "Waller Central Appraisal District",
  });
}

async function lookupMatagordaTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Matagorda",
    queryUrl:
      "https://services7.arcgis.com/pOoGFPnvGO2DVZ5T/arcgis/rest/services/MatagordaCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Matagorda CAD WebService (TX)",
    imapUrl: "https://www.matagordacad.org/",
    imapLabel: "Matagorda Central Appraisal District",
  });
}

async function lookupCalhounTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Calhoun",
    queryUrl:
      "https://services6.arcgis.com/nEraHEKblzwMBYQ3/arcgis/rest/services/CalhounCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Calhoun CAD WebService (TX)",
    imapUrl: "https://www.calhouncad.org/",
    imapLabel: "Calhoun Central Appraisal District",
  });
}

async function lookupWilsonTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Wilson",
    queryUrl:
      "https://services6.arcgis.com/k8X7ZqKHDjdLxW50/arcgis/rest/services/WilsonCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Wilson CAD WebService (TX)",
    imapUrl: "https://www.wilson-cad.org/",
    imapLabel: "Wilson Central Appraisal District",
  });
}

async function lookupAtascosaTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Atascosa",
    queryUrl:
      "https://services8.arcgis.com/q1dyPay4QViMab9g/arcgis/rest/services/AtascosaCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Atascosa CAD WebService (TX)",
    imapUrl: "https://www.atascosacad.com/",
    imapLabel: "Atascosa Central Appraisal District",
  });
}

async function lookupBanderaTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Bandera",
    queryUrl:
      "https://services7.arcgis.com/ZbeB5GO8asJXJb2R/arcgis/rest/services/BanderaCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Bandera CAD WebService (TX)",
    imapUrl: "https://www.banderacad.com/",
    imapLabel: "Bandera Central Appraisal District",
  });
}

async function lookupKendallTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Kendall",
    queryUrl:
      "https://services9.arcgis.com/AugxDVA2CqlsdRYC/arcgis/rest/services/KendallCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Kendall CAD WebService (TX)",
    imapUrl: "https://www.kendallcad.org/",
    imapLabel: "Kendall Central Appraisal District",
  });
}

async function lookupBeeTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Bee",
    queryUrl:
      "https://services3.arcgis.com/UCyyWODS30HHeveq/arcgis/rest/services/BeeCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Bee CAD WebService (TX)",
    imapUrl: "https://www.beecad.org/",
    imapLabel: "Bee Central Appraisal District",
  });
}

async function lookupAransasTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Aransas",
    queryUrl:
      "https://services8.arcgis.com/91dtIBbR8eaxrmHR/arcgis/rest/services/AransasCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Aransas CAD WebService (TX)",
    imapUrl: "https://www.aransascad.org/",
    imapLabel: "Aransas Central Appraisal District",
  });
}

async function lookupSanPatricioTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "San Patricio",
    queryUrl:
      "https://services8.arcgis.com/EPyTHdGc5BhnbNty/arcgis/rest/services/SanPatricioCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "San Patricio CAD WebService (TX)",
    imapUrl: "https://www.sanpatriciocad.com/",
    imapLabel: "San Patricio Central Appraisal District",
  });
}

async function lookupKlebergTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Kleberg",
    queryUrl:
      "https://services6.arcgis.com/j94FvPaik4etwHFk/arcgis/rest/services/KlebergCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Kleberg CAD WebService (TX)",
    imapUrl: "https://www.klebergcad.org/",
    imapLabel: "Kleberg Central Appraisal District",
  });
}

/** Duval County TX CAD (not Duval/Jacksonville FL) — TX region routing only. */
async function lookupDuvalTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Duval",
    queryUrl:
      "https://services8.arcgis.com/RAxb9SOLfINbVMkC/arcgis/rest/services/DuvalCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Duval CAD WebService (TX)",
    imapUrl: "https://www.duvalcad.org/",
    imapLabel: "Duval Central Appraisal District (TX)",
  });
}

async function lookupWillacyTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Willacy",
    queryUrl:
      "https://services7.arcgis.com/HXKJeileNKFB6FPd/arcgis/rest/services/WillacyCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Willacy CAD WebService (TX)",
    imapUrl: "https://www.willacycad.org/",
    imapLabel: "Willacy Central Appraisal District",
  });
}

async function lookupStarrTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Starr",
    queryUrl:
      "https://services.arcgis.com/eeOR7tCg5imWJmGV/arcgis/rest/services/StarrCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Starr CAD WebService (TX)",
    imapUrl: "https://www.starrcad.org/",
    imapLabel: "Starr Central Appraisal District",
  });
}

async function lookupZapataTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Zapata",
    queryUrl:
      "https://services6.arcgis.com/poXnfPDnR34RXAaR/arcgis/rest/services/ZapataCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Zapata CAD WebService (TX)",
    imapUrl: "https://www.zapatacad.com/",
    imapLabel: "Zapata Central Appraisal District",
  });
}

async function lookupBrooksTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Brooks",
    queryUrl:
      "https://services8.arcgis.com/wC6vDMSje0egetVY/arcgis/rest/services/BrooksCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Brooks CAD WebService (TX)",
    imapUrl: "https://www.brookscad.org/",
    imapLabel: "Brooks Central Appraisal District",
  });
}

async function lookupDimmitTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Dimmit",
    queryUrl:
      "https://services8.arcgis.com/LnmYQjpj3hrjkj1L/arcgis/rest/services/DimmitCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Dimmit CAD WebService (TX)",
    imapUrl: "https://www.dimmitcad.org/",
    imapLabel: "Dimmit Central Appraisal District",
  });
}

async function lookupLaSalleTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "La Salle",
    queryUrl:
      "https://services1.arcgis.com/bpzdxsiZxgumiUwi/arcgis/rest/services/LaSalleCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "La Salle CAD WebService (TX)",
    imapUrl: "https://www.lasallecad.com/",
    imapLabel: "La Salle Central Appraisal District",
  });
}

async function lookupMcMullenTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "McMullen",
    queryUrl:
      "https://services5.arcgis.com/Z5ivCgJjcmkyFIuw/arcgis/rest/services/McMullenCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "McMullen CAD WebService (TX)",
    imapUrl: "https://www.mcmullencad.org/",
    imapLabel: "McMullen Central Appraisal District",
  });
}

async function lookupKinneyTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Kinney",
    queryUrl:
      "https://services9.arcgis.com/TltnQBadFEhlQvkR/arcgis/rest/services/KinneyCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Kinney CAD WebService (TX)",
    imapUrl: "https://www.kinneycad.org/",
    imapLabel: "Kinney Central Appraisal District",
  });
}

async function lookupEdwardsTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Edwards",
    queryUrl:
      "https://services6.arcgis.com/VtGdG6zirc9oUs4j/arcgis/rest/services/EdwardsCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Edwards CAD WebService (TX)",
    imapUrl: "https://www.edwardscad.org/",
    imapLabel: "Edwards Central Appraisal District",
  });
}

async function lookupRealTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Real",
    queryUrl:
      "https://services5.arcgis.com/zYWSy8EH4fp8Icmp/arcgis/rest/services/RealCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Real CAD WebService (TX)",
    imapUrl: "https://www.realcad.org/",
    imapLabel: "Real Central Appraisal District",
  });
}

async function lookupMillsTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Mills",
    queryUrl:
      "https://services3.arcgis.com/0xwlcKhzh0RpcMH8/arcgis/rest/services/MillsCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Mills CAD WebService (TX)",
    imapUrl: "https://www.millscad.org/",
    imapLabel: "Mills Central Appraisal District",
  });
}

async function lookupMasonTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Mason",
    queryUrl:
      "https://services5.arcgis.com/AKlIcTAXzzKLNWkD/arcgis/rest/services/MasonCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Mason CAD WebService (TX)",
    imapUrl: "https://www.masoncad.org/",
    imapLabel: "Mason Central Appraisal District",
  });
}

async function lookupKimbleTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Kimble",
    queryUrl:
      "https://services.arcgis.com/DNlZo36viNjkzTpZ/arcgis/rest/services/KimbleCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Kimble CAD WebService (TX)",
    imapUrl: "https://www.kimblecad.org/",
    imapLabel: "Kimble Central Appraisal District",
  });
}

async function lookupSchleicherTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Schleicher",
    queryUrl:
      "https://services.arcgis.com/ygP2nTN7mgjm8uRV/arcgis/rest/services/SchleicherCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Schleicher CAD WebService (TX)",
    imapUrl: "https://www.schleichercad.org/",
    imapLabel: "Schleicher Central Appraisal District",
  });
}

async function lookupSuttonTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Sutton",
    queryUrl:
      "https://services5.arcgis.com/lNDBBxMu9YPq0R2u/arcgis/rest/services/SuttonCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Sutton CAD WebService (TX)",
    imapUrl: "https://www.suttoncad.org/",
    imapLabel: "Sutton Central Appraisal District",
  });
}

async function lookupTerrellTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Terrell",
    queryUrl:
      "https://services3.arcgis.com/g3gXc91BCpz3M4tF/arcgis/rest/services/TerrellCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Terrell CAD WebService (TX)",
    imapUrl: "https://www.terrellcad.org/",
    imapLabel: "Terrell Central Appraisal District",
  });
}

async function lookupBrewsterTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Brewster",
    queryUrl:
      "https://services6.arcgis.com/rQ0f7V2sPSbAKMbv/arcgis/rest/services/BrewsterCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Brewster CAD WebService (TX)",
    imapUrl: "https://www.brewstercad.com/",
    imapLabel: "Brewster Central Appraisal District",
  });
}

async function lookupPresidioTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Presidio",
    queryUrl:
      "https://services3.arcgis.com/olwlVbUZZ1LTljgD/arcgis/rest/services/PresidioCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Presidio CAD WebService (TX)",
    imapUrl: "https://www.presidiocad.org/",
    imapLabel: "Presidio Central Appraisal District",
  });
}

async function lookupHudspethTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Hudspeth",
    queryUrl:
      "https://services6.arcgis.com/TCoMB3SwAXtBwSdM/arcgis/rest/services/HudspethCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Hudspeth CAD WebService (TX)",
    imapUrl: "https://www.hudspethcad.org/",
    imapLabel: "Hudspeth Central Appraisal District",
  });
}

async function lookupAndrewsTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Andrews",
    queryUrl:
      "https://services7.arcgis.com/ihDsRGnlJz5F4xyl/arcgis/rest/services/AndrewsCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Andrews CAD WebService (TX)",
    imapUrl: "https://www.andrewscad.org/",
    imapLabel: "Andrews Central Appraisal District",
  });
}

async function lookupGainesTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Gaines",
    queryUrl:
      "https://services8.arcgis.com/nHWyvEneKvyPn23C/arcgis/rest/services/GainesCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Gaines CAD WebService (TX)",
    imapUrl: "https://www.gainescad.org/",
    imapLabel: "Gaines Central Appraisal District",
  });
}

/** Howard County TX CAD (not Howard County MD) — TX region routing only. */
async function lookupHowardTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Howard",
    queryUrl:
      "https://services6.arcgis.com/T3dTslR6IXXsd0JO/arcgis/rest/services/HowardCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Howard CAD WebService (TX)",
    imapUrl: "https://www.howardcad.org/",
    imapLabel: "Howard Central Appraisal District (TX)",
  });
}

async function lookupCokeTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Coke",
    queryUrl:
      "https://services3.arcgis.com/ffBxoPN79nRAYU6E/arcgis/rest/services/CokeCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Coke CAD WebService (TX)",
    imapUrl: "https://www.cokecad.org/",
    imapLabel: "Coke Central Appraisal District",
  });
}

async function lookupTomGreenTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Tom Green",
    queryUrl:
      "https://services5.arcgis.com/3KYdtBnAMnav1mt9/arcgis/rest/services/TomGreenCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Tom Green CAD WebService (TX)",
    imapUrl: "https://www.tomgreencad.com/",
    imapLabel: "Tom Green Central Appraisal District",
  });
}

async function lookupConchoTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Concho",
    queryUrl:
      "https://services7.arcgis.com/fDDjckc5AviunneV/arcgis/rest/services/ConchoCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Concho CAD WebService (TX)",
    imapUrl: "https://www.conchocad.org/",
    imapLabel: "Concho Central Appraisal District",
  });
}

async function lookupColemanTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Coleman",
    queryUrl:
      "https://services3.arcgis.com/OgPvbw2eXM4rhmEX/arcgis/rest/services/ColemanCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Coleman CAD WebService (TX)",
    imapUrl: "https://www.colemancad.org/",
    imapLabel: "Coleman Central Appraisal District",
  });
}

async function lookupBrownTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Brown",
    queryUrl:
      "https://services3.arcgis.com/GDTvqYSV5kJg6ilh/arcgis/rest/services/BrownCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Brown CAD WebService (TX)",
    imapUrl: "https://www.browncad.org/",
    imapLabel: "Brown Central Appraisal District",
  });
}

async function lookupCallahanTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Callahan",
    queryUrl:
      "https://services8.arcgis.com/W7qqCKXBmbtc0d4r/arcgis/rest/services/CallahanCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Callahan CAD WebService (TX)",
    imapUrl: "https://www.callahancad.org/",
    imapLabel: "Callahan Central Appraisal District",
  });
}

async function lookupStephensTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Stephens",
    queryUrl:
      "https://services.arcgis.com/uIMunOkV6KNGlZzT/arcgis/rest/services/StephensCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Stephens CAD WebService (TX)",
    imapUrl: "https://www.stephenscad.org/",
    imapLabel: "Stephens Central Appraisal District",
  });
}

async function lookupYoungTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Young",
    queryUrl:
      "https://services.arcgis.com/XkhWnpXLglOI9qps/arcgis/rest/services/YoungCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Young CAD WebService (TX)",
    imapUrl: "https://www.youngcad.org/",
    imapLabel: "Young Central Appraisal District",
  });
}

async function lookupWilbargerTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Wilbarger",
    queryUrl:
      "https://services6.arcgis.com/XORm2dmqucrRUHcY/arcgis/rest/services/WilbargerCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Wilbarger CAD WebService (TX)",
    imapUrl: "https://www.wilbargercad.org/",
    imapLabel: "Wilbarger Central Appraisal District",
  });
}

async function lookupKnoxTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Knox",
    queryUrl:
      "https://services2.arcgis.com/Ju5vg9anco2Yv2af/arcgis/rest/services/KnoxCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Knox CAD WebService (TX)",
    imapUrl: "https://www.knoxcad.org/",
    imapLabel: "Knox Central Appraisal District",
  });
}

async function lookupShackelfordTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Shackelford",
    queryUrl:
      "https://services6.arcgis.com/OmXFyVE6f9Flbdu7/arcgis/rest/services/ShackelfordCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Shackelford CAD WebService (TX)",
    imapUrl: "https://www.shackelfordcad.org/",
    imapLabel: "Shackelford Central Appraisal District",
  });
}

async function lookupScurryTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Scurry",
    queryUrl:
      "https://services7.arcgis.com/JFlw2pRIhV8pU9ke/arcgis/rest/services/ScurryCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Scurry CAD WebService (TX)",
    imapUrl: "https://www.scurrycad.org/",
    imapLabel: "Scurry Central Appraisal District",
  });
}

async function lookupMitchellTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Mitchell",
    queryUrl:
      "https://services5.arcgis.com/GLd5zlieI7IBJJ6U/arcgis/rest/services/MitchellCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Mitchell CAD WebService (TX)",
    imapUrl: "https://www.mitchellcad.org/",
    imapLabel: "Mitchell Central Appraisal District",
  });
}

async function lookupYoakumTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Yoakum",
    queryUrl:
      "https://services6.arcgis.com/9OUuANKRTlIFdUUK/arcgis/rest/services/YoakumCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Yoakum CAD WebService (TX)",
    imapUrl: "https://www.yoakumcad.org/",
    imapLabel: "Yoakum Central Appraisal District",
  });
}

async function lookupCochranTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Cochran",
    queryUrl:
      "https://services2.arcgis.com/d7f5jhAosYNYotdL/arcgis/rest/services/CochranCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Cochran CAD WebService (TX)",
    imapUrl: "https://www.cochrancad.org/",
    imapLabel: "Cochran Central Appraisal District",
  });
}

async function lookupHockleyTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Hockley",
    queryUrl:
      "https://services6.arcgis.com/PaxwrMmTVp4WH7Xr/arcgis/rest/services/HockleyCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Hockley CAD WebService (TX)",
    imapUrl: "https://www.hockleycad.org/",
    imapLabel: "Hockley Central Appraisal District",
  });
}

async function lookupHaleTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Hale",
    queryUrl:
      "https://services6.arcgis.com/MsKAwpqiJD1YHM2q/arcgis/rest/services/HaleCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Hale CAD WebService (TX)",
    imapUrl: "https://www.halecad.org/",
    imapLabel: "Hale Central Appraisal District",
  });
}

async function lookupLambTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Lamb",
    queryUrl:
      "https://services.arcgis.com/RMWDKEBWPrvUSf0r/arcgis/rest/services/LambCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Lamb CAD WebService (TX)",
    imapUrl: "https://www.lambcad.org/",
    imapLabel: "Lamb Central Appraisal District",
  });
}

async function lookupBaileyTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Bailey",
    queryUrl:
      "https://services7.arcgis.com/UpQN8IYpnCYHn7nk/arcgis/rest/services/BaileyCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Bailey CAD WebService (TX)",
    imapUrl: "https://www.baileycad.org/",
    imapLabel: "Bailey Central Appraisal District",
  });
}

async function lookupParmerTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Parmer",
    queryUrl:
      "https://services6.arcgis.com/VFKV32Si4tVahTQv/arcgis/rest/services/ParmerCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Parmer CAD WebService (TX)",
    imapUrl: "https://www.parmercad.org/",
    imapLabel: "Parmer Central Appraisal District",
  });
}

async function lookupCastroTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Castro",
    queryUrl:
      "https://services5.arcgis.com/iunrO5vjpmI1MJJA/arcgis/rest/services/CastroCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Castro CAD WebService (TX)",
    imapUrl: "https://www.castrocad.org/",
    imapLabel: "Castro Central Appraisal District",
  });
}

async function lookupSwisherTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Swisher",
    queryUrl:
      "https://services5.arcgis.com/iHlGUy6wTsOU69bC/arcgis/rest/services/SwisherCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Swisher CAD WebService (TX)",
    imapUrl: "https://www.swishercad.org/",
    imapLabel: "Swisher Central Appraisal District",
  });
}

/** Bell CAD non-Public WebService (~169k) — Public mirror is empty; unlocks Temple/Belton/Killeen. */
async function lookupBellTxCad(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  return lookupTxCadMarketCounty({
    lat,
    lng,
    address,
    county: "Bell",
    queryUrl:
      "https://services7.arcgis.com/EHW2HuuyZNO7DZct/arcgis/rest/services/BellCADWebService/FeatureServer/0/query",
    outFields:
      "prop_id,file_as_name,legal_desc,legal_desc2,land_val,imprv_val,market,situs_num,situs_street_prefx,situs_street,situs_street_sufix,situs_city,situs_zip,Deed_Date,Volume,Page,legal_acreage",
    streetField: "situs_street",
    ownerField: "file_as_name",
    source: "Bell CAD WebService (TX)",
    imapUrl: "https://www.bellcad.org/",
    imapLabel: "Bell Central Appraisal District",
  });
}

async function queryTarrantByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `STREET_NO='${parts.num}' AND UPPER(STREET_NAM) LIKE '${stem}%'`;
  const url = new URL(
    "https://mapit.tarrantcounty.com/arcgis/rest/services/Dynamic/TADParcels/FeatureServer/0/query",
  );
  url.searchParams.set("where", where);
  url.searchParams.set(
    "outFields",
    "TAXPIN,ACCOUNT,OWNER_NAME,SITUS_ADDR,STREET_NO,STREET_NAM,LEGAL_1,LEGAL_2,LEGAL_3,LEGAL_4,DEED_DATE,DEED_BOOK,DEED_PAGE,INSTRUMENT_NO,APPRAISEDV,TOTAL_VALU,LAND_VALUE,IMPR_VALUE,YEAR_BUILT,LIVING_ARE,LAND_ACRES,ZIPCODE",
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "APPRAISEDV DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupTarrantTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Tarrant Appraisal District parcels (mapit.tarrantcounty.com TADParcels)";
  try {
    const attrs =
      (await queryTarrantByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        "https://mapit.tarrantcounty.com/arcgis/rest/services/Dynamic/TADParcels/FeatureServer/0/query",
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Tarrant / TAD parcel matched this address/point.",
      };
    }
    const appraised = num(readAttr(attrs, "APPRAISEDV"));
    const total = num(readAttr(attrs, "TOTAL_VALU"));
    const market =
      total != null && total > 0
        ? total
        : appraised != null && appraised > 0
          ? appraised
          : null;
    const land = num(readAttr(attrs, "LAND_VALUE"));
    const impr = num(readAttr(attrs, "IMPR_VALUE"));
    const parcelId =
      readAttr(attrs, "TAXPIN") != null
        ? String(readAttr(attrs, "TAXPIN")).trim()
        : readAttr(attrs, "ACCOUNT") != null
          ? String(readAttr(attrs, "ACCOUNT")).trim()
          : null;
    const situs =
      readAttr(attrs, "SITUS_ADDR") != null
        ? String(readAttr(attrs, "SITUS_ADDR")).replace(/\s+/g, " ").trim()
        : null;
    const owner =
      pickOwnerName(attrs) ||
      (readAttr(attrs, "OWNER_NAME") != null
        ? String(readAttr(attrs, "OWNER_NAME")).replace(/\s+/g, " ").trim()
        : null);
    const legal =
      pickLegalDescription(attrs) ||
      [1, 2, 3, 4]
        .map((i) => readAttr(attrs, `LEGAL_${i}`))
        .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
        .filter(Boolean)
        .join(" ") ||
      null;
    const deedMs = num(readAttr(attrs, "DEED_DATE"));
    const deedDate =
      deedMs != null && deedMs > Date.UTC(1950, 0, 1)
        ? new Date(deedMs).toISOString().slice(0, 10)
        : null;
    const bookRaw =
      readAttr(attrs, "DEED_BOOK") != null
        ? String(readAttr(attrs, "DEED_BOOK")).trim()
        : "";
    const pageRaw =
      readAttr(attrs, "DEED_PAGE") != null
        ? String(readAttr(attrs, "DEED_PAGE")).trim()
        : "";
    const book =
      bookRaw && bookRaw.replace(/0/g, "") ? bookRaw : null;
    const page =
      pageRaw && pageRaw.replace(/0/g, "") ? pageRaw : null;
    const instrument =
      readAttr(attrs, "INSTRUMENT_NO") != null
        ? String(readAttr(attrs, "INSTRUMENT_NO")).trim()
        : null;
    const deedRef =
      instrument ||
      (book || page
        ? `OR ${book ?? "—"}/${page ?? "—"}`
        : null);
    const sales =
      deedDate || deedRef
        ? [
            {
              id: "tarrant-deed",
              dateLabel: deedDate,
              amountUsd: null as null,
              grantor: null as null,
              grantee: owner,
              deedRef,
              source: "TADParcels DEED_DATE / INSTRUMENT_NO (sale amount not published)",
            },
          ]
        : [];
    return {
      status: "ok",
      source,
      data: {
        county: "Tarrant",
        regionCode: "TX",
        parcelId,
        situsAddress: situs,
        assessedUsd: appraised != null && appraised > 0 ? appraised : market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: appraised != null && appraised > 0 ? appraised : market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvement $${impr?.toLocaleString() ?? "—"} (TAD APPRAISEDV/TOTAL_VALU).`
                : "Tarrant APPRAISEDV/TOTAL_VALU — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "LAND_ACRES")),
        landUse: null,
        yearBuilt: (() => {
          const y = num(readAttr(attrs, "YEAR_BUILT"));
          return y != null && y > 1800 ? Math.round(y) : null;
        })(),
        livingAreaSqft: (() => {
          const s = num(readAttr(attrs, "LIVING_ARE"));
          return s != null && s > 0 ? s : null;
        })(),
        lastSalePriceUsd: null,
        lastSaleDate: deedDate,
        deedBook: book,
        deedPage: page,
        imapUrl: parcelId
          ? `https://www.tad.org/`
          : "https://www.tad.org/",
        imapLabel: parcelId
          ? `Tarrant Appraisal District (${parcelId})`
          : "Tarrant Appraisal District",
        method:
          "Address (STREET_NO + STREET_NAM) then point on mapit Dynamic/TADParcels FeatureServer (owner, legal, appraised, deed).",
        disclaimer:
          "Tarrant appraisal values are educational public records — sale amount is not on this layer. Confirm on TAD.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: sales.length
          ? sales
          : owner
            ? [
                {
                  id: "tarrant-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "TADParcels OWNER_NAME",
                },
              ]
            : [],
        priorSaleHistory: sales,
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Tarrant parcel request failed",
    };
  }
}



async function queryKilleenByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `HOUSE_NUM='${parts.num}' AND UPPER(STREET_NAM) LIKE '${stem}%'`;
  const url = new URL(
    "https://services6.arcgis.com/1UWmeVkkResmC9lR/arcgis/rest/services/Killeen_Parcels/FeatureServer/0/query",
  );
  url.searchParams.set("where", where);
  url.searchParams.set(
    "outFields",
    "PROP_ID,ParcelOwne,PRIMARYADD,LEGALDESCR,HOUSE_NUM,STREET_NAM,STREET_TYP,STREET_DIR",
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "5");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupKilleenTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source =
    "City of Killeen Parcels (Bell County workaround — owner/legal; values not published)";
  try {
    const attrs =
      (await queryKilleenByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        "https://services6.arcgis.com/1UWmeVkkResmC9lR/arcgis/rest/services/Killeen_Parcels/FeatureServer/0/query",
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Killeen parcel matched this address/point. Bell CAD public FeatureServer remains empty.",
      };
    }
    const parcelId =
      readAttr(attrs, "PROP_ID") != null
        ? String(readAttr(attrs, "PROP_ID")).trim()
        : null;
    const situs =
      readAttr(attrs, "PRIMARYADD") != null
        ? String(readAttr(attrs, "PRIMARYADD")).replace(/\s+/g, " ").trim()
        : null;
    const owner =
      pickOwnerName(attrs) ||
      (readAttr(attrs, "ParcelOwne") != null
        ? String(readAttr(attrs, "ParcelOwne")).replace(/\s+/g, " ").trim()
        : null);
    const legal =
      pickLegalDescription(attrs) ||
      (readAttr(attrs, "LEGALDESCR") != null
        ? String(readAttr(attrs, "LEGALDESCR")).replace(/\s+/g, " ").trim()
        : null);
    return {
      status: "ok",
      source,
      data: {
        county: "Bell",
        regionCode: "TX",
        parcelId,
        situsAddress: situs,
        assessedUsd: null,
        taxableUsd: null,
        marketOrJustUsd: null,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [],
        acres: null,
        landUse: null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.bellcad.org/",
        imapLabel: parcelId
          ? `Bell CAD / Killeen parcel ${parcelId}`
          : "Bell Central Appraisal District",
        method:
          "Killeen city parcels (HOUSE_NUM + STREET_NAM) — BellCADWebService_Public is empty; city layer supplies owner/legal only.",
        disclaimer:
          "Bell County CAD appraisal values are not on the Killeen public parcel layer. Confirm assessed values on Bell CAD.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: owner
          ? [
              {
                id: "killeen-owner",
                dateLabel: null,
                amountUsd: null,
                grantor: null,
                grantee: owner,
                deedRef: null,
                source: "Killeen ParcelOwne",
              },
            ]
          : [],
        priorSaleHistory: [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Killeen parcel request failed",
    };
  }
}

async function queryJoshuaTxByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `STREET_NUM=${parts.num} AND UPPER(SITUS) LIKE '%${stem}%'`;
  const url = new URL(
    "https://services8.arcgis.com/MkUfAWaYm2SQf4Qa/arcgis/rest/services/JO2635_Parcels_05272025_Joshua_JCAD_Parcels_05_01_25/FeatureServer/0/query",
  );
  url.searchParams.set("where", where);
  url.searchParams.set(
    "outFields",
    "ACCOUNT_NU,GEO_ACCOUN,NAME,SITUS,DEED_DATE,INSTRUMENT,VOLUME_NUM,PAGE_NUM,DEED_CHANG,DESCRIPTIO,DESCRIPT_1,DESCRIPT_2,DESCRIPT_3,EFF_ACRES_,STREET_NUM,CITY_JURIS,COUNTY_JUR",
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "5");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupJoshuaJohnsonTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source =
    "Joshua JCAD parcels (Johnson County city extract — owner/deed; values not on layer)";
  try {
    const attrs =
      (await queryJoshuaTxByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        "https://services8.arcgis.com/MkUfAWaYm2SQf4Qa/arcgis/rest/services/JO2635_Parcels_05272025_Joshua_JCAD_Parcels_05_01_25/FeatureServer/0/query",
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Joshua/JCAD parcel matched. Johnson CAD WebService attrs remain blank countywide.",
      };
    }
    const parcelId =
      readAttr(attrs, "ACCOUNT_NU") != null
        ? String(readAttr(attrs, "ACCOUNT_NU")).trim()
        : readAttr(attrs, "GEO_ACCOUN") != null
          ? String(readAttr(attrs, "GEO_ACCOUN")).trim()
          : null;
    const situs =
      readAttr(attrs, "SITUS") != null
        ? String(readAttr(attrs, "SITUS")).replace(/\s+/g, " ").trim()
        : null;
    const owner =
      pickOwnerName(attrs) ||
      (readAttr(attrs, "NAME") != null
        ? String(readAttr(attrs, "NAME")).replace(/\s+/g, " ").trim()
        : null);
    const legal =
      pickLegalDescription(attrs) ||
      ["DESCRIPTIO", "DESCRIPT_1", "DESCRIPT_2", "DESCRIPT_3"]
        .map((k) => readAttr(attrs, k))
        .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
        .filter(Boolean)
        .join(" ") ||
      null;
    const deedMs = num(readAttr(attrs, "DEED_DATE"));
    const deedDate =
      deedMs != null && deedMs > Date.UTC(1950, 0, 1)
        ? new Date(deedMs).toISOString().slice(0, 10)
        : null;
    const instrument =
      readAttr(attrs, "INSTRUMENT") != null
        ? String(readAttr(attrs, "INSTRUMENT")).trim()
        : null;
    const sales =
      deedDate || instrument
        ? [
            {
              id: "joshua-deed",
              dateLabel: deedDate,
              amountUsd: null as null,
              grantor: null as null,
              grantee: owner,
              deedRef: instrument
                ? `Instrument ${instrument}`
                : null,
              source: "Joshua JCAD DEED_DATE / INSTRUMENT",
            },
          ]
        : [];
    return {
      status: "ok",
      source,
      data: {
        county: "Johnson",
        regionCode: "TX",
        parcelId,
        situsAddress: situs,
        assessedUsd: null,
        taxableUsd: null,
        marketOrJustUsd: null,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [],
        acres: num(readAttr(attrs, "EFF_ACRES_")),
        landUse: null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: deedDate,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.johnsoncad.com/",
        imapLabel: parcelId
          ? `Johnson CAD / Joshua (${parcelId})`
          : "Johnson Central Appraisal District",
        method:
          "Joshua city JCAD parcel extract (STREET_NUM + SITUS). Countywide JohnsonCADWebService has blank appraisal attrs.",
        disclaimer:
          "Johnson County appraisal values are not on this Joshua extract. Confirm assessed values on Johnson CAD.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: sales.length
          ? sales
          : owner
            ? [
                {
                  id: "joshua-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Joshua JCAD NAME",
                },
              ]
            : [],
        priorSaleHistory: sales,
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Joshua JCAD parcel request failed",
    };
  }
}

/** Cleburne city publishes Johnson CAD parcel attrs (values + deed) — county CAD blank. */
const CLEBURNE_JOHNSON_PARCELS_URL =
  "https://services8.arcgis.com/wA850KJUatPOsOp2/arcgis/rest/services/CityParcels/FeatureServer/0/query";
const CLEBURNE_JOHNSON_OUT_FIELDS =
  "AccountNumber,GIS,OwnerName,OwnerName2,SiteAddress,DeedDate,InstrumentNumber,VolumeNumber,PageNumber,DeedChange,Description,Description1,Description2,Description3,LandValue,ImprovementValue,TotalMarketValue,EffectiveAcres,Acres,PrimaryStructureSquareFootage,AppraisalOfficeHyperlink";

async function queryCleburneJohnsonByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `UPPER(SiteAddress) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(CLEBURNE_JOHNSON_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", CLEBURNE_JOHNSON_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "TotalMarketValue DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupCleburneJohnsonTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source =
    "Cleburne CityParcels (Johnson CAD extract — appraised + deed)";
  try {
    const attrs =
      (await queryCleburneJohnsonByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        CLEBURNE_JOHNSON_PARCELS_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Cleburne / Johnson CAD parcel matched this address/point.",
      };
    }
    const parcelId =
      readAttr(attrs, "AccountNumber") != null
        ? String(readAttr(attrs, "AccountNumber")).trim()
        : readAttr(attrs, "GIS") != null
          ? String(readAttr(attrs, "GIS")).trim()
          : null;
    const situs =
      readAttr(attrs, "SiteAddress") != null
        ? String(readAttr(attrs, "SiteAddress")).replace(/\s+/g, " ").trim()
        : null;
    const owner =
      pickOwnerName(attrs) ||
      [readAttr(attrs, "OwnerName"), readAttr(attrs, "OwnerName2")]
        .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
        .filter(Boolean)
        .join("; ") ||
      null;
    const legal =
      pickLegalDescription(attrs) ||
      ["Description", "Description1", "Description2", "Description3"]
        .map((k) => readAttr(attrs, k))
        .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
        .filter(Boolean)
        .join(" ") ||
      null;
    const land = num(readAttr(attrs, "LandValue"));
    const impr = num(readAttr(attrs, "ImprovementValue"));
    const market = num(readAttr(attrs, "TotalMarketValue"));
    const marketOrNull = market != null && market > 0 ? market : null;
    const deedMs = num(readAttr(attrs, "DeedDate"));
    const deedDate =
      deedMs != null && deedMs > Date.UTC(1950, 0, 1)
        ? new Date(deedMs).toISOString().slice(0, 10)
        : null;
    const instrument =
      readAttr(attrs, "InstrumentNumber") != null
        ? String(readAttr(attrs, "InstrumentNumber")).trim()
        : null;
    const vol = readAttr(attrs, "VolumeNumber");
    const page = readAttr(attrs, "PageNumber");
    const deedRef =
      instrument ||
      (vol || page
        ? `Vol ${vol != null ? String(vol) : "—"}/${page != null ? String(page) : "—"}`
        : null);
    const sales =
      deedDate || deedRef || owner
        ? [
            {
              id: "cleburne-deed",
              dateLabel: deedDate,
              amountUsd: null as null,
              grantor: null as null,
              grantee: owner,
              deedRef,
              source: "Cleburne CityParcels DeedDate / InstrumentNumber",
            },
          ]
        : [];
    const imap =
      readAttr(attrs, "AppraisalOfficeHyperlink") != null
        ? String(readAttr(attrs, "AppraisalOfficeHyperlink")).trim()
        : "https://www.johnsoncad.com/";
    return {
      status: "ok",
      source,
      data: {
        county: "Johnson",
        regionCode: "TX",
        parcelId,
        situsAddress: situs,
        assessedUsd: marketOrNull,
        taxableUsd: null,
        marketOrJustUsd: marketOrNull,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: marketOrNull,
            taxableUsd: null,
            marketOrJustUsd: marketOrNull,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · impr $${impr?.toLocaleString() ?? "—"} (Cleburne TotalMarketValue).`
                : "Cleburne TotalMarketValue — educational, not a listing price.",
          },
        ],
        acres:
          num(readAttr(attrs, "Acres")) ??
          num(readAttr(attrs, "EffectiveAcres")),
        landUse: null,
        yearBuilt: null,
        livingAreaSqft: num(readAttr(attrs, "PrimaryStructureSquareFootage")),
        lastSalePriceUsd: null,
        lastSaleDate: deedDate,
        deedBook: vol != null ? String(vol) : null,
        deedPage: page != null ? String(page) : null,
        imapUrl: imap || "https://www.johnsoncad.com/",
        imapLabel: parcelId
          ? `Johnson CAD / Cleburne (${parcelId})`
          : "Johnson Central Appraisal District",
        method:
          "Cleburne CityParcels (SiteAddress) — Johnson CAD countywide WebService attrs blank; city extract has TotalMarketValue + DeedDate.",
        disclaimer:
          "Johnson CAD values via Cleburne city extract are educational — not a listing price. Confirm on Johnson CAD. Sale amount not on this layer.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: sales,
        priorSaleHistory: deedDate || deedRef ? sales : [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note:
        e instanceof Error
          ? e.message
          : "Cleburne Johnson CAD parcel request failed",
    };
  }
}

/** Harker Heights publishes Bell CAD parcel attrs (values + deed) — county CAD public FS empty. */
const HARKER_HEIGHTS_BELL_CAD_URL =
  "https://services1.arcgis.com/qPRPoKDqQxUx8Mun/arcgis/rest/services/HH_City_Webmap_WFL1/FeatureServer/12/query";

function harkerHeightsDeedDate(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw) && raw > Date.UTC(1950, 0, 1)) {
    return new Date(raw).toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  if (!s) return null;
  const m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) {
    return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  }
  const d = Date.parse(s);
  return Number.isFinite(d) ? new Date(d).toISOString().slice(0, 10) : null;
}

async function queryHarkerHeightsBellByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''").toUpperCase();
  if (!stem) return null;
  const where = `situs_num='${parts.num.replace(/'/g, "''")}' AND UPPER(situs_st_1) LIKE '${stem}%'`;
  const url = new URL(HARKER_HEIGHTS_BELL_CAD_URL);
  url.searchParams.set("where", where);
  url.searchParams.set(
    "outFields",
    "PROP_ID,FILE_AS_NA,appraised_,land_hstd_,imprv_hstd,deed_dt,deed_num,situs_num,situs_st_1,situs_st_2,situs_city,legal_desc,ACRES,effective_,LINK",
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "5");
  url.searchParams.set("orderByFields", "appraised_ DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupHarkerHeightsBellTx(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source =
    "Harker Heights Bell CAD Parcels (city extract — appraised + deed)";
  try {
    const attrs =
      (await queryHarkerHeightsBellByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        HARKER_HEIGHTS_BELL_CAD_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Harker Heights / Bell CAD parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "appraised_"));
    const land = num(readAttr(attrs, "land_hstd_"));
    const impr = num(readAttr(attrs, "imprv_hstd"));
    const parcelId =
      readAttr(attrs, "PROP_ID") != null
        ? String(readAttr(attrs, "PROP_ID")).trim()
        : null;
    const situs = [
      readAttr(attrs, "situs_num"),
      readAttr(attrs, "situs_st_1"),
      readAttr(attrs, "situs_st_2"),
      readAttr(attrs, "situs_city"),
    ]
      .filter((x) => x != null && String(x).trim())
      .map((x) => String(x).trim())
      .join(" ");
    const owner =
      pickOwnerName(attrs) ||
      (readAttr(attrs, "FILE_AS_NA") != null
        ? String(readAttr(attrs, "FILE_AS_NA")).replace(/\s+/g, " ").trim()
        : null);
    const legal =
      pickLegalDescription(attrs) ||
      (readAttr(attrs, "legal_desc") != null
        ? String(readAttr(attrs, "legal_desc")).replace(/\s+/g, " ").trim()
        : null);
    const deedDate = harkerHeightsDeedDate(readAttr(attrs, "deed_dt"));
    const deedNum =
      readAttr(attrs, "deed_num") != null
        ? String(readAttr(attrs, "deed_num")).trim()
        : null;
    const yearBuilt = num(readAttr(attrs, "effective_"));
    const sales =
      deedDate || deedNum || owner
        ? [
            {
              id: "harker-heights-deed",
              dateLabel: deedDate,
              amountUsd: null as number | null,
              grantor: null as string | null,
              grantee: owner,
              deedRef: deedNum ? `Deed ${deedNum}` : null,
              source: "Harker Heights Bell CAD FILE_AS_NA / deed_dt / deed_num",
            },
          ]
        : [];
    const link =
      readAttr(attrs, "LINK") != null
        ? String(readAttr(attrs, "LINK")).trim()
        : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Bell",
        regionCode: "TX",
        parcelId,
        situsAddress: situs || null,
        assessedUsd: market != null && market > 0 ? market : null,
        taxableUsd: null,
        marketOrJustUsd: market != null && market > 0 ? market : null,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: market != null && market > 0 ? market : null,
            taxableUsd: null,
            marketOrJustUsd: market != null && market > 0 ? market : null,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land (hstd) $${land?.toLocaleString() ?? "—"} · impr $${impr?.toLocaleString() ?? "—"} (Harker Heights Bell CAD appraised_).`
                : "Harker Heights Bell CAD appraised_ — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "ACRES")),
        landUse: null,
        yearBuilt:
          yearBuilt != null && yearBuilt > 1800
            ? Math.round(yearBuilt)
            : null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: deedDate,
        deedBook: null,
        deedPage: null,
        imapUrl: link || "https://www.bellcad.org/",
        imapLabel: parcelId
          ? `Bell CAD / Harker Heights (${parcelId})`
          : "Bell Central Appraisal District",
        method:
          "Harker Heights HH_City_Webmap Bell CAD Parcels layer (situs_num + situs_st_1) — county BellCADWebService_Public empty; city extract has appraised_ + deed.",
        disclaimer:
          "Bell CAD values via Harker Heights city extract are educational — not a listing price. Confirm on Bell CAD. Sale amount not on this layer.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: sales,
        priorSaleHistory: deedDate || deedNum ? sales : [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note:
        e instanceof Error
          ? e.message
          : "Harker Heights Bell CAD parcel request failed",
    };
  }
}

async function lookupAlleghenyPa(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source =
    "Allegheny County property assessments (WPRDC public datastore)";
  try {
    const parts = parseStreetParts(address);
    if (!parts) {
      return {
        status: "unavailable",
        source,
        note: "Could not parse street number/name for Allegheny WPRDC query.",
      };
    }
    const stem = parts.name.split(" ")[0].replace(/'/g, "''").toUpperCase();
    const sql = `SELECT "PARID","PROPERTYHOUSENUM","PROPERTYADDRESS","PROPERTYCITY","PROPERTYZIP","OWNERDESC","LEGAL1","LEGAL2","LEGAL3","SALEDATE","SALEPRICE","PREVSALEDATE","PREVSALEPRICE","PREVSALEDATE2","PREVSALEPRICE2","DEEDBOOK","DEEDPAGE","FAIRMARKETTOTAL","COUNTYTOTAL","LOCALTOTAL","YEARBLT","TAXYEAR","USEDESC","CHANGENOTICEADDRESS1" FROM "9a1c60bd-f9f7-4aba-aeb7-af8c3aaa44e5" WHERE "PROPERTYHOUSENUM"=${parts.num} AND UPPER("PROPERTYADDRESS") LIKE '${stem}%' LIMIT 5`;
    const url = new URL("https://data.wprdc.org/api/3/action/datastore_search_sql");
    url.searchParams.set("sql", sql);
    const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
    if (!res.ok) {
      return {
        status: "unavailable",
        source,
        note: `WPRDC datastore HTTP ${res.status}`,
      };
    }
    const json = (await res.json()) as {
      success?: boolean;
      result?: { records?: Array<Record<string, unknown>> };
      error?: { message?: string };
    };
    if (!json.success) {
      return {
        status: "unavailable",
        source,
        note: json.error?.message || "WPRDC SQL query failed",
      };
    }
    const rows = json.result?.records ?? [];
    if (!rows.length) {
      return {
        status: "unavailable",
        source,
        note: "No Allegheny assessment row matched this address.",
      };
    }
    const attrs = rows[0];
    const market = num(readAttr(attrs, "FAIRMARKETTOTAL"));
    const countyTot = num(readAttr(attrs, "COUNTYTOTAL"));
    const localTot = num(readAttr(attrs, "LOCALTOTAL"));
    const assessed =
      countyTot != null && countyTot > 0
        ? countyTot
        : localTot != null && localTot > 0
          ? localTot
          : market;
    const parcelId =
      readAttr(attrs, "PARID") != null
        ? String(readAttr(attrs, "PARID")).trim()
        : null;
    const situs = [
      readAttr(attrs, "PROPERTYHOUSENUM"),
      readAttr(attrs, "PROPERTYADDRESS"),
      readAttr(attrs, "PROPERTYCITY"),
      readAttr(attrs, "PROPERTYZIP"),
    ]
      .filter((x) => x != null && String(x).trim())
      .map((x) => String(x).replace(/\s+/g, " ").trim())
      .join(" ");
    const legal = [1, 2, 3]
      .map((i) => readAttr(attrs, `LEGAL${i}`))
      .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
      .filter(Boolean)
      .join(" ");
    const book =
      readAttr(attrs, "DEEDBOOK") != null
        ? String(readAttr(attrs, "DEEDBOOK")).trim()
        : null;
    const page =
      readAttr(attrs, "DEEDPAGE") != null
        ? String(readAttr(attrs, "DEEDPAGE")).trim()
        : null;
    const deedRef =
      book || page ? `DB ${book ?? "—"}/${page ?? "—"}` : null;
    const sales: Array<{
      id: string;
      dateLabel: string | null;
      amountUsd: number | null;
      grantor: null;
      grantee: string | null;
      deedRef: string | null;
      source: string;
    }> = [];
    const pushSale = (
      id: string,
      dateRaw: unknown,
      priceRaw: unknown,
      label: string,
    ) => {
      const amount = num(priceRaw);
      const dateLabel =
        dateRaw != null && String(dateRaw).trim()
          ? String(dateRaw).trim().slice(0, 10)
          : null;
      if ((amount != null && amount > 100) || dateLabel) {
        sales.push({
          id,
          dateLabel,
          amountUsd: amount != null && amount > 100 ? amount : null,
          grantor: null,
          grantee: null,
          deedRef: id === "allegheny-sale" ? deedRef : null,
          source: label,
        });
      }
    };
    pushSale(
      "allegheny-sale",
      attrs.SALEDATE,
      attrs.SALEPRICE,
      "WPRDC SALEPRICE / SALEDATE",
    );
    pushSale(
      "allegheny-prev-sale",
      attrs.PREVSALEDATE,
      attrs.PREVSALEPRICE,
      "WPRDC PREVSALEPRICE / PREVSALEDATE",
    );
    pushSale(
      "allegheny-prev-sale-2",
      attrs.PREVSALEDATE2,
      attrs.PREVSALEPRICE2,
      "WPRDC PREVSALEPRICE2 / PREVSALEDATE2",
    );
    const year = num(readAttr(attrs, "TAXYEAR"));
    const lastSale = sales[0] ?? null;
    return {
      status: "ok",
      source,
      data: {
        county: "Allegheny",
        regionCode: "PA",
        parcelId,
        situsAddress: situs || null,
        assessedUsd: assessed != null && assessed > 0 ? assessed : null,
        taxableUsd: null,
        marketOrJustUsd: market != null && market > 0 ? market : assessed,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: year != null ? Math.round(year) : null,
        history: [
          {
            year: year != null ? Math.round(year) : null,
            assessedUsd: assessed != null && assessed > 0 ? assessed : null,
            taxableUsd: null,
            marketOrJustUsd: market != null && market > 0 ? market : assessed,
            taxAmountUsd: null,
            note: "Allegheny FAIRMARKETTOTAL / COUNTYTOTAL (WPRDC) — educational, not a listing price.",
          },
        ],
        acres: null,
        landUse:
          readAttr(attrs, "USEDESC") != null
            ? String(readAttr(attrs, "USEDESC")).trim()
            : null,
        yearBuilt: (() => {
          const y = num(readAttr(attrs, "YEARBLT"));
          return y != null && y > 1800 ? Math.round(y) : null;
        })(),
        livingAreaSqft: null,
        lastSalePriceUsd: lastSale?.amountUsd ?? null,
        lastSaleDate: lastSale?.dateLabel ?? null,
        deedBook: book,
        deedPage: page,
        imapUrl: parcelId
          ? `https://www2.alleghenycounty.us/RealEstate/GeneralInfo.aspx?ParcelID=${encodeURIComponent(parcelId)}`
          : "https://www2.alleghenycounty.us/RealEstate/search.aspx",
        imapLabel: parcelId
          ? `Allegheny Real Estate (PIN ${parcelId})`
          : "Allegheny County Real Estate",
        method:
          "WPRDC CKAN datastore_search_sql on Allegheny property assessments (house# + street stem).",
        disclaimer:
          "Allegheny assessment/sale fields are educational public records from WPRDC — owner personal names are not in this extract. Confirm on the county Real Estate portal.",
        ownerName: null,
        legalDescription: legal || null,
        ownershipHistory: sales,
        priorSaleHistory: sales,
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Allegheny WPRDC request failed",
    };
  }
}


const LA_COUNTY_PARCELS_URL =
  "https://public.gis.lacounty.gov/public/rest/services/LACounty_Cache/LACounty_Parcel/MapServer/0/query";
const LA_COUNTY_OUT_FIELDS =
  "AIN,APN,SitusHouseNo,SitusDirection,SitusStreet,SitusAddress,SitusFullAddress,SitusCity,SitusZIP,Roll_LandValue,Roll_ImpValue,Roll_PersPropValue,Roll_FixtureValue,Roll_Year,UseType,YearBuilt1,SQFTmain1";

async function queryLaCountyByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  // Skip leading N/S/E/W so "200 N SPRING" stems on SPRING, not N
  const tokens = parts.name.split(" ").filter((t) => !/^[NSEW]$/.test(t));
  const stem = (tokens[0] || parts.name.split(" ")[0] || "").replace(/'/g, "''");
  if (!stem || stem.length < 2) return null;
  // Prefer SitusFullAddress LIKE — house# + street stem filters are flaky on this layer
  const where = `UPPER(SitusFullAddress) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(LA_COUNTY_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", LA_COUNTY_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = (json.features ?? []).filter((f) => {
    const land = num(readAttr(f.attributes, "Roll_LandValue")) ?? 0;
    const imp = num(readAttr(f.attributes, "Roll_ImpValue")) ?? 0;
    const street = String(
      readAttr(f.attributes, "SitusStreet") ?? readAttr(f.attributes, "SitusFullAddress") ?? "",
    ).toUpperCase();
    return land + imp > 0 && street.includes(stem);
  });
  if (feats.length === 0) return null;
  const want = `${parts.num} `;
  const ranked = [...feats].sort((a, b) => {
    const sa = String(a.attributes.SitusFullAddress ?? "").toUpperCase();
    const sb = String(b.attributes.SitusFullAddress ?? "").toUpperCase();
    const score = (s: string) => (s.startsWith(want) && s.includes(stem) ? 0 : 1);
    const landA =
      (num(readAttr(a.attributes, "Roll_LandValue")) ?? 0) +
      (num(readAttr(a.attributes, "Roll_ImpValue")) ?? 0);
    const landB =
      (num(readAttr(b.attributes, "Roll_LandValue")) ?? 0) +
      (num(readAttr(b.attributes, "Roll_ImpValue")) ?? 0);
    return score(sa) - score(sb) || landB - landA;
  });
  return ranked[0]?.attributes ?? null;
}

async function lookupLaCounty(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Los Angeles County Parcel (public GIS roll values)";
  try {
    const attrs =
      (await queryLaCountyByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(LA_COUNTY_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Los Angeles County parcel matched this address/point.",
      };
    }
    const land = num(readAttr(attrs, "Roll_LandValue"));
    const imp = num(readAttr(attrs, "Roll_ImpValue"));
    const pers = num(readAttr(attrs, "Roll_PersPropValue"));
    const fix = num(readAttr(attrs, "Roll_FixtureValue"));
    const sum =
      (land != null && land > 0 ? land : 0) +
      (imp != null && imp > 0 ? imp : 0) +
      (pers != null && pers > 0 ? pers : 0) +
      (fix != null && fix > 0 ? fix : 0);
    const market = sum > 0 ? sum : null;
    const ain = readAttr(attrs, "AIN") ?? readAttr(attrs, "APN");
    const site =
      readAttr(attrs, "SitusFullAddress") ?? readAttr(attrs, "SitusAddress");
    const year = num(readAttr(attrs, "Roll_Year"));
    const yearBuilt = num(readAttr(attrs, "YearBuilt1"));
    const sqft = num(readAttr(attrs, "SQFTmain1"));
    const use = readAttr(attrs, "UseType");
    const idStr = ain != null ? String(ain).trim() : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Los Angeles",
        regionCode: "CA",
        parcelId: idStr,
        situsAddress: site != null ? String(site).replace(/\s+/g, " ").trim() : null,
        assessedUsd: market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: year && year > 1990 ? year : null,
        history: [
          {
            year: year && year > 1990 ? year : null,
            assessedUsd: market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null || imp != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${imp?.toLocaleString() ?? "—"} (LA County roll).`
                : "LA County roll land+improvement total — educational Assessed Just Value headline.",
          },
        ],
        acres: null,
        landUse: use != null ? String(use) : null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: sqft && sqft > 0 ? sqft : null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: idStr
          ? `https://portal.assessor.lacounty.gov/parceldetail/${encodeURIComponent(idStr)}`
          : "https://assessor.lacounty.gov/",
        imapLabel: idStr
          ? `LA County Assessor (AIN ${idStr})`
          : "Los Angeles County Assessor",
        method:
          "Address (SitusFullAddress) then point query on public.gis.lacounty.gov LACounty_Parcel (Roll_LandValue + Roll_ImpValue).",
        disclaimer:
          "LA County roll values are assessed land/improvement totals for tax purposes — not a listing price or appraisal. Confirm on the Assessor portal for certified values.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "LA County parcel request failed",
    };
  }
}

const SF_ASSESSOR_URL = "https://data.sfgov.org/resource/wv5m-vpq2.json";

async function querySfAssessorByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  // SF pads house numbers inside property_location; LIKE on "NUM STEM" works
  const where = `upper(property_location) like '%${parts.num} ${stem}%'`;
  const url = new URL(SF_ASSESSOR_URL);
  url.searchParams.set("$where", where);
  url.searchParams.set("$order", "closed_roll_year DESC");
  url.searchParams.set("$limit", "12");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const rows = (await res.json()) as Array<Record<string, unknown>>;
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const scored = rows
    .map((r) => {
      const loc = String(r.property_location ?? "")
        .toUpperCase()
        .replace(/\s+/g, " ")
        .trim();
      const land = num(r.assessed_land_value) ?? 0;
      const imp = num(r.assessed_improvement_value) ?? 0;
      const total = land + imp;
      const houseHit = new RegExp(`(?:^|\\s)0*${parts.num}\\s+`).test(loc);
      const stemHit = loc.includes(stem);
      return { r, total, rank: houseHit && stemHit ? 0 : stemHit ? 1 : 2 };
    })
    .filter((x) => x.total > 0)
    .sort((a, b) => a.rank - b.rank || b.total - a.total);
  return scored[0]?.r ?? null;
}

async function lookupSfAssessor(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "San Francisco Assessor-Recorder (open data closed roll)";
  try {
    // Prefer address; fall back to nearest open-data row by lat/lng when present
    let row = await querySfAssessorByAddress(address);
    if (!row && Number.isFinite(lat) && Number.isFinite(lng)) {
      const url = new URL(SF_ASSESSOR_URL);
      url.searchParams.set(
        "$where",
        `within_circle(the_geom,${lat},${lng},80)`,
      );
      url.searchParams.set("$order", "closed_roll_year DESC");
      url.searchParams.set("$limit", "5");
      const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
      if (res.ok) {
        const rows = (await res.json()) as Array<Record<string, unknown>>;
        row =
          rows
            .map((r) => ({
              r,
              total:
                (num(r.assessed_land_value) ?? 0) +
                (num(r.assessed_improvement_value) ?? 0),
            }))
            .filter((x) => x.total > 0)
            .sort((a, b) => b.total - a.total)[0]?.r ?? null;
      }
    }
    if (!row) {
      return {
        status: "unavailable",
        source,
        note: "No San Francisco Assessor closed-roll row matched this address/point.",
      };
    }
    const land = num(row.assessed_land_value);
    const imp = num(row.assessed_improvement_value);
    const fixtures = num(row.assessed_fixtures_value);
    const pers = num(row.assessed_personal_property_value);
    const sum =
      (land != null && land > 0 ? land : 0) +
      (imp != null && imp > 0 ? imp : 0) +
      (fixtures != null && fixtures > 0 ? fixtures : 0) +
      (pers != null && pers > 0 ? pers : 0);
    const market = sum > 0 ? sum : null;
    const parcel = row.parcel_number != null ? String(row.parcel_number).trim() : null;
    const loc = row.property_location != null
      ? String(row.property_location).replace(/\s+/g, " ").trim()
      : null;
    const year = num(row.closed_roll_year);
    const yearBuilt = num(row.year_property_built);
    const sqft = num(row.property_area);
    const use =
      row.use_definition != null
        ? String(row.use_definition)
        : row.property_class_code_definition != null
          ? String(row.property_class_code_definition)
          : null;
    return {
      status: "ok",
      source,
      data: {
        county: "San Francisco",
        regionCode: "CA",
        parcelId: parcel,
        situsAddress: loc,
        assessedUsd: market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: year && year > 1990 ? year : null,
        history: [
          {
            year: year && year > 1990 ? year : null,
            assessedUsd: market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null || imp != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${imp?.toLocaleString() ?? "—"} (SF closed roll).`
                : "SF Assessor closed-roll assessed total — educational, not a listing price.",
          },
        ],
        acres: null,
        landUse: use,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: sqft && sqft > 0 ? sqft : null,
        lastSalePriceUsd: null,
        lastSaleDate:
          row.current_sales_date != null
            ? String(row.current_sales_date).slice(0, 10)
            : null,
        deedBook: null,
        deedPage: null,
        imapUrl: parcel
          ? `https://sfplanninggis.org/pim/?search=${encodeURIComponent(parcel)}`
          : "https://sfassessor.org/",
        imapLabel: parcel
          ? `SF Assessor parcel ${parcel}`
          : "San Francisco Assessor-Recorder",
        method:
          "SF open data Assessor Historic Secured Property Tax Rolls (wv5m-vpq2) by property_location / within_circle.",
        disclaimer:
          "San Francisco closed-roll assessed values are for tax purposes — not a listing price or appraisal. Confirm with the Assessor-Recorder.",
      ownerName: pickOwnerName(row as Record<string, unknown>),
      legalDescription: pickLegalDescription(row as Record<string, unknown>),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "SF Assessor request failed",
    };
  }
}

const MOBILE_AL_PARCELS_URL =
  "https://maps.cityofmobile.org/arcgis/rest/services/EG_Data_MS/MapServer/1/query";
const MOBILE_AL_ADDRESS_URL =
  "https://maps.cityofmobile.org/arcgis/rest/services/Address_Points_MS/MapServer/0/query";
const MOBILE_AL_PARCEL_FIELDS =
  "parcel,ptext,keyx,land_value,structs_value,feature_value,fmkt_value,improv_value,yr_built,sq_feet,landuse,mail_addr1,streetno,streetname";

async function queryMobileAlByAddress(
  address: string,
): Promise<{ attrs: Record<string, unknown>; situs: string | null } | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const tokens = parts.name.split(" ").filter((t) => !/^[NSEW]$/.test(t));
  const stem = (tokens[0] || "").replace(/'/g, "''");
  if (!stem) return null;
  const addrUrl = new URL(MOBILE_AL_ADDRESS_URL);
  addrUrl.searchParams.set(
    "where",
    `hsn=${Number(parts.num)} AND UPPER(roadname) LIKE '%${stem}%'`,
  );
  addrUrl.searchParams.set("outFields", "address,hsn,roadname,keyx,zipcode,city");
  addrUrl.searchParams.set("returnGeometry", "false");
  addrUrl.searchParams.set("resultRecordCount", "5");
  addrUrl.searchParams.set("f", "json");
  const addrRes = await fetch(addrUrl.toString(), { next: { revalidate: 86400 } });
  if (!addrRes.ok) return null;
  const addrJson = (await addrRes.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const addrFeat = addrJson.features?.[0]?.attributes;
  const keyx = addrFeat?.keyx != null ? String(addrFeat.keyx).trim() : "";
  if (!keyx) return null;
  const parcelUrl = new URL(MOBILE_AL_PARCELS_URL);
  parcelUrl.searchParams.set("where", `keyx='${keyx.replace(/'/g, "''")}'`);
  parcelUrl.searchParams.set("outFields", MOBILE_AL_PARCEL_FIELDS);
  parcelUrl.searchParams.set("returnGeometry", "false");
  parcelUrl.searchParams.set("resultRecordCount", "1");
  parcelUrl.searchParams.set("f", "json");
  const parcelRes = await fetch(parcelUrl.toString(), { next: { revalidate: 86400 } });
  if (!parcelRes.ok) return null;
  const parcelJson = (await parcelRes.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const attrs = parcelJson.features?.[0]?.attributes;
  if (!attrs) return null;
  const situs =
    addrFeat?.address != null
      ? `${String(addrFeat.address).trim()}, ${String(addrFeat.city ?? "Mobile")} AL ${String(addrFeat.zipcode ?? "").trim()}`.trim()
      : null;
  return { attrs, situs };
}

function mobileAlMarket(attrs: Record<string, unknown>): number | null {
  const fmkt = num(readAttr(attrs, "fmkt_value"));
  if (fmkt != null && fmkt > 0) return fmkt;
  const sum =
    (num(readAttr(attrs, "land_value")) ?? 0) +
    (num(readAttr(attrs, "improv_value")) ?? 0) +
    (num(readAttr(attrs, "structs_value")) ?? 0) +
    (num(readAttr(attrs, "feature_value")) ?? 0);
  return sum > 0 ? sum : null;
}

async function lookupMobileAl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "City of Mobile AL parcels (EG_Data_MS via address-point keyx)";
  try {
    const joined = await queryMobileAlByAddress(address);
    const attrs =
      joined?.attrs ||
      (await queryArcGisPoint<Record<string, unknown>>(MOBILE_AL_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Mobile AL parcel matched this address/point.",
      };
    }
    const market = mobileAlMarket(attrs);
    const land = num(readAttr(attrs, "land_value"));
    const improv = num(readAttr(attrs, "improv_value"));
    const parcel = readAttr(attrs, "parcel") ?? readAttr(attrs, "ptext");
    const idStr = parcel != null ? String(parcel).trim() : null;
    const yearBuilt = num(readAttr(attrs, "yr_built"));
    const sqft = num(readAttr(attrs, "sq_feet"));
    const use = readAttr(attrs, "landuse");
    return {
      status: "ok",
      source,
      data: {
        county: "Mobile",
        regionCode: "AL",
        parcelId: idStr,
        situsAddress: joined?.situs ?? null,
        assessedUsd: market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null || improv != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${improv?.toLocaleString() ?? "—"} (Mobile EG parcels).`
                : "Mobile AL fair-market / land+improvement total — educational, not a listing price.",
          },
        ],
        acres: null,
        landUse: use != null ? String(use) : null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: sqft && sqft > 100 ? Math.round(sqft) : null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://maps.cityofmobile.org/",
        imapLabel: idStr ? `Mobile parcel ${idStr}` : "City of Mobile GIS",
        method:
          "Address_Points_MS (hsn+roadname→keyx) joined to EG_Data_MS Parcels; point fallback. Values: fmkt_value or land+improv.",
        disclaimer:
          "Mobile parcel values are county/city assessment sketches for tax purposes — not a listing price or appraisal.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Mobile AL parcel request failed",
    };
  }
}

/** Jefferson County AL (Birmingham metro) public Basemap Parcels — AssdValue / owner / legal. */
const JEFFERSON_AL_PARCELS_URL =
  "https://jccgis.jccal.org/server/rest/services/Basemap/Parcels/MapServer/0/query";
const JEFFERSON_AL_OUT_FIELDS =
  "PARCELID,OWNERNAME,Name2,Legal_Desc,Bldg_Number,Street_Name,Street_Type,Street_Dir,ADDR_APR,ZIP,AssdValue,PrevParcelLand,PrevParcelImp,PrevParcelTotal,TotalMHValue,ACRES_APR,GIS_ACRES,Ownership";

async function queryJeffersonAlByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `Bldg_Number=${parts.num} AND UPPER(Street_Name) LIKE '%${stem}%'`;
  const url = new URL(JEFFERSON_AL_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", JEFFERSON_AL_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "AssdValue DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = json.features ?? [];
  const valued = feats.find((f) => {
    const v = num(readAttr(f.attributes, "AssdValue"));
    return v != null && v > 0;
  });
  return valued?.attributes ?? feats[0]?.attributes ?? null;
}

async function lookupJeffersonAl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Jefferson County AL Basemap Parcels (AssdValue)";
  try {
    const attrs =
      (await queryJeffersonAlByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        JEFFERSON_AL_PARCELS_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Jefferson County AL parcel matched this address/point.",
      };
    }
    const assessed = num(readAttr(attrs, "AssdValue"));
    const prevTot = num(readAttr(attrs, "PrevParcelTotal"));
    const market =
      assessed != null && assessed > 0
        ? assessed
        : prevTot != null && prevTot > 0
          ? prevTot
          : null;
    const land = num(readAttr(attrs, "PrevParcelLand"));
    const impr = num(readAttr(attrs, "PrevParcelImp"));
    const parcelId =
      readAttr(attrs, "PARCELID") != null
        ? String(readAttr(attrs, "PARCELID")).trim()
        : null;
    const situs =
      readAttr(attrs, "ADDR_APR") != null
        ? `${String(readAttr(attrs, "ADDR_APR")).replace(/\s+/g, " ").trim()}, AL`
        : (() => {
            const n = readAttr(attrs, "Bldg_Number");
            const st = readAttr(attrs, "Street_Name");
            if (n == null || st == null) return null;
            const typ = readAttr(attrs, "Street_Type");
            return `${String(n).trim()} ${String(st).replace(/\s+/g, " ").trim()}${typ != null ? ` ${String(typ).trim()}` : ""}, AL`;
          })();
    const owner =
      pickOwnerName(attrs) ||
      [readAttr(attrs, "OWNERNAME"), readAttr(attrs, "Name2")]
        .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
        .filter(Boolean)
        .join("; ") ||
      null;
    const legal =
      pickLegalDescription(attrs) ||
      (readAttr(attrs, "Legal_Desc") != null
        ? String(readAttr(attrs, "Legal_Desc")).replace(/\s+/g, " ").trim()
        : null);
    return {
      status: "ok",
      source,
      data: {
        county: "Jefferson",
        regionCode: "AL",
        parcelId,
        situsAddress: situs,
        assessedUsd: market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · impr $${impr?.toLocaleString() ?? "—"} (Jefferson AssdValue).`
                : "Jefferson County AssdValue — educational, not a listing price.",
          },
        ],
        acres:
          num(readAttr(attrs, "ACRES_APR")) ?? num(readAttr(attrs, "GIS_ACRES")),
        landUse: null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.jccal.org/",
        imapLabel: parcelId
          ? `Jefferson AL Assessor (${parcelId})`
          : "Jefferson County AL Assessor",
        method:
          "Address (Bldg_Number + Street_Name) then point query on Jefferson Basemap Parcels (AssdValue / OWNERNAME / Legal_Desc).",
        disclaimer:
          "Jefferson AL AssdValue is for tax assessment — not a listing price or appraisal. Sale history not on this layer; confirm with the Jefferson County Assessor.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: owner
          ? [
              {
                id: "jefferson-al-owner",
                dateLabel: null,
                amountUsd: null,
                grantor: null,
                grantee: owner,
                deedRef: null,
                source: "Jefferson AL Basemap Parcels OWNERNAME",
              },
            ]
          : [],
        priorSaleHistory: [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Jefferson AL parcel request failed",
    };
  }
}

const DC_OWNER_POLYGONS_URL =
  "https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Property_and_Land_WebMercator/MapServer/40/query";
const DC_OWNER_OUT_FIELDS =
  "SSL,PREMISEADD,NEWTOTAL,NEWLAND,NEWIMPR,ASSESSMENT,ANNUALTAX,LANDAREA,PROPTYPE,SALEPRICE,SALEDATE,LOWNUMBER,STREETNAME,QUADRANT";

async function queryDcByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const tokens = parts.name.split(" ").filter((t) => !/^[NSEW]$/.test(t));
  const stem = (tokens[0] || "").replace(/'/g, "''");
  if (!stem) return null;
  const where = `UPPER(PREMISEADD) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(DC_OWNER_POLYGONS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", DC_OWNER_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "NEWTOTAL DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = (json.features ?? []).filter((f) => {
    const v =
      num(readAttr(f.attributes, "NEWTOTAL")) ??
      num(readAttr(f.attributes, "ASSESSMENT"));
    return v != null && v > 0;
  });
  if (feats.length === 0) return null;
  const want = `${parts.num} `;
  const ranked = [...feats].sort((a, b) => {
    const sa = String(a.attributes.PREMISEADD ?? "").toUpperCase();
    const sb = String(b.attributes.PREMISEADD ?? "").toUpperCase();
    const score = (s: string) => (s.startsWith(want) && s.includes(stem) ? 0 : 1);
    return score(sa) - score(sb);
  });
  return ranked[0]?.attributes ?? null;
}

async function lookupDcAssessor(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "DC OTR Owner Polygons (NEWTOTAL / ASSESSMENT via DCGIS)";
  try {
    const attrs =
      (await queryDcByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(DC_OWNER_POLYGONS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No DC Owner Polygon matched this address/point.",
      };
    }
    const newTotal = num(readAttr(attrs, "NEWTOTAL"));
    const assessment = num(readAttr(attrs, "ASSESSMENT"));
    const market =
      newTotal != null && newTotal > 0
        ? newTotal
        : assessment != null && assessment > 0
          ? assessment
          : null;
    const land = num(readAttr(attrs, "NEWLAND"));
    const impr = num(readAttr(attrs, "NEWIMPR"));
    const tax = num(readAttr(attrs, "ANNUALTAX"));
    const ssl = readAttr(attrs, "SSL");
    const site = readAttr(attrs, "PREMISEADD");
    const sale = num(readAttr(attrs, "SALEPRICE"));
    const saleDate = readAttr(attrs, "SALEDATE");
    const landArea = num(readAttr(attrs, "LANDAREA"));
    const use = readAttr(attrs, "PROPTYPE");
    const idStr = ssl != null ? String(ssl).replace(/\s+/g, " ").trim() : null;
    return {
      status: "ok",
      source,
      data: {
        county: "District of Columbia",
        regionCode: "DC",
        parcelId: idStr,
        situsAddress: site != null ? String(site).replace(/\s+/g, " ").trim() : null,
        assessedUsd: assessment != null && assessment > 0 ? assessment : market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: tax != null && tax > 0 ? tax : null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessment != null && assessment > 0 ? assessment : market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: tax != null && tax > 0 ? tax : null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${impr?.toLocaleString() ?? "—"} (DC OTR NEWTOTAL).`
                : "DC OTR NEWTOTAL / ASSESSMENT — educational, not a listing price.",
          },
        ],
        acres: landArea != null && landArea > 0 ? landArea / 43560 : null,
        landUse: use != null ? String(use) : null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: sale && sale > 1000 ? sale : null,
        lastSaleDate:
          saleDate == null
            ? null
            : typeof saleDate === "number"
              ? new Date(saleDate).toISOString().slice(0, 10)
              : String(saleDate).slice(0, 10),
        deedBook: null,
        deedPage: null,
        imapUrl: idStr
          ? `https://www.taxpayerservicecenter.com/RP_Search.jsp?search_type=Assessment`
          : "https://otr.cfo.dc.gov/",
        imapLabel: idStr ? `DC OTR SSL ${idStr}` : "DC Office of Tax and Revenue",
        method:
          "Address (PREMISEADD) then point query on DCGIS Owner Polygons (NEWTOTAL / ASSESSMENT).",
        disclaimer:
          "DC OTR assessed values are for tax purposes — not a listing price or appraisal. Confirm on the Taxpayer Service Center.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "DC assessor request failed",
    };
  }
}

const NYC_PLUTO_URL = "https://data.cityofnewyork.us/resource/64uk-42ks.json";

function nycStreetQuery(address: string): { num: string; mid: string } | null {
  // Keep WEST/EAST on numbered streets ("246 WEST 61 STREET") — do not collapse to "61"
  const street = address
    .split(",")[0]
    ?.trim()
    .toUpperCase()
    .replace(/\./g, "")
    .replace(/\s+/g, " ");
  if (!street) return null;
  const m = street.match(/^(\d+)\s+(.+)$/);
  if (!m) return null;
  const mid = m[2]
    .replace(/\bSTREET\b/g, "ST")
    .replace(/\bAVENUE\b/g, "AVE")
    .replace(/\bBOULEVARD\b/g, "BLVD")
    .replace(/\bDRIVE\b/g, "DR")
    .replace(/\bLANE\b/g, "LN")
    .replace(/\bROAD\b/g, "RD")
    .replace(/\bCOURT\b/g, "CT")
    .replace(/\bPLACE\b/g, "PL")
    .replace(/\b(ST|AVE|BLVD|DR|LN|RD|CT|PL|HWY|PKWY|CIR)\b$/g, "")
    .trim();
  if (!mid) return null;
  return { num: m[1], mid };
}

async function queryNycPlutoByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = nycStreetQuery(address);
  if (!parts) return null;
  const mid = parts.mid.replace(/'/g, "''");
  const where = `upper(address) like '${parts.num} ${mid}%'`;
  const url = new URL(NYC_PLUTO_URL);
  url.searchParams.set("$where", where);
  url.searchParams.set(
    "$select",
    "address,borough,bbl,assesstot,assessland,yearbuilt,zonedist1,lotarea,bldgarea,ownername",
  );
  url.searchParams.set("$limit", "12");
  url.searchParams.set("$order", "assesstot DESC");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const rows = (await res.json()) as Array<Record<string, unknown>>;
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const want = `${parts.num} ${parts.mid}`.toUpperCase();
  const addrUpper = address.toUpperCase();
  const preferBoro =
    /\bBROOKLYN\b|\bBK\b|\b112\d{2}\b/.test(addrUpper)
      ? "BK"
      : /\bQUEENS\b|\bQN\b|\b11[13-4]\d{2}\b/.test(addrUpper)
        ? "QN"
        : /\bBRONX\b|\bBX\b|\b104\d{2}\b/.test(addrUpper)
          ? "BX"
          : /\bSTATEN\b|\bSI\b|\b103\d{2}\b/.test(addrUpper)
            ? "SI"
            : /\bMANHATTAN\b|\bNEW YORK\b|\b100\d{2}\b|\b101\d{2}\b|\b102\d{2}\b/.test(
                  addrUpper,
                )
              ? "MN"
              : null;
  const ranked = [...rows]
    .map((r) => {
      const addr = String(r.address ?? "")
        .toUpperCase()
        .replace(/\s+/g, " ")
        .trim();
      const boro = String(r.borough ?? "").toUpperCase();
      const tot = num(r.assesstot) ?? 0;
      const boroRank = preferBoro ? (boro === preferBoro ? 0 : 1) : 0;
      const addrRank = addr.startsWith(want) ? 0 : 1;
      return { r, tot, rank: boroRank * 10 + addrRank };
    })
    .filter((x) => x.tot > 0)
    .sort((a, b) => a.rank - b.rank || b.tot - a.tot);
  return ranked[0]?.r ?? null;
}

async function lookupNycPluto(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "NYC PLUTO / DOF assessed values (open data)";
  try {
    let row = await queryNycPlutoByAddress(address);
    if (!row && Number.isFinite(lat) && Number.isFinite(lng)) {
      // PLUTO SODA lacks reliable lat/lng filter on this view — skip empty
      row = null;
    }
    if (!row) {
      return {
        status: "unavailable",
        source,
        note: "No NYC PLUTO row matched this address.",
      };
    }
    const assessed = num(row.assesstot);
    const land = num(row.assessland);
    const market = assessed != null && assessed > 0 ? assessed : null;
    const bbl = row.bbl != null ? String(row.bbl).replace(/\.0+$/, "") : null;
    const site = row.address != null ? String(row.address).replace(/\s+/g, " ").trim() : null;
    const borough = row.borough != null ? String(row.borough) : null;
    const yearBuilt = num(row.yearbuilt);
    const lot = num(row.lotarea);
    const bldg = num(row.bldgarea);
    const zone = row.zonedist1 != null ? String(row.zonedist1) : null;
    return {
      status: "ok",
      source,
      data: {
        county: borough ? `NYC (${borough})` : "New York City",
        regionCode: "NY",
        parcelId: bbl,
        situsAddress: site
          ? `${site}${borough ? `, ${borough}` : ""}, NY`
          : null,
        assessedUsd: market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null
                ? `DOF AssessTot $${assessed?.toLocaleString() ?? "—"} · land $${land.toLocaleString()} (fractional assessment — not full market).`
                : "NYC DOF AssessTot from PLUTO — educational assessed value, not a listing price.",
          },
        ],
        acres: lot != null && lot > 0 ? lot / 43560 : null,
        landUse: zone,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: bldg && bldg > 0 ? bldg : null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: bbl
          ? `https://zola.planning.nyc.gov/l/lot/${encodeURIComponent(bbl)}`
          : "https://www.nyc.gov/site/finance/taxes/property-taxes.page",
        imapLabel: bbl ? `NYC ZoLa BBL ${bbl}` : "NYC DOF property",
        method:
          "NYC Open Data PLUTO (64uk-42ks) by address; AssessTot / AssessLand as educational assessed values.",
        disclaimer:
          "NYC DOF assessed totals are fractional assessments for tax purposes — not full market value or a listing price. Confirm on DOF / ZoLa.",
      ownerName: pickOwnerName(row as Record<string, unknown>),
      legalDescription: pickLegalDescription(row as Record<string, unknown>),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "NYC PLUTO request failed",
    };
  }
}

/** Monroe County NY (Rochester metro) public parcels — assessed + owner/legal. */
const MONROE_NY_PARCELS_URL =
  "https://services1.arcgis.com/yisUfwZZ4fyubK3R/arcgis/rest/services/Monroe_County_Parcels/FeatureServer/0/query";
const MONROE_NY_OUT_FIELDS =
  "PRINTKEY,COUNTYSBL,PARCELADDRESS,PARCELADDRESSNUMBER,PARCELADDRESSSTREETNAME,PARCELADDRESSSTREETSUFFIX,PARCELADDRESSCITY,PARCELADDRESSZIPCODE,TOTALASSESSEDVALUE,LANDASSESSEDVALUE,OWNERNAME1,OWNERNAME2,DESCRIPTION1,DESCRIPTION2,DESCRIPTION3,YEARBUILT,SQUAREFEETLIVINGAREA,ACRES,PROPERTYCLASSDESCRIPTION,ROLLYEAR";

async function queryMonroeNyByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''");
  const where = `PARCELADDRESSNUMBER='${parts.num}' AND UPPER(PARCELADDRESSSTREETNAME) LIKE '%${stem}%'`;
  const url = new URL(MONROE_NY_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", MONROE_NY_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "TOTALASSESSEDVALUE DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupMonroeNy(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Monroe County NY Parcels (TOTALASSESSEDVALUE)";
  try {
    const attrs =
      (await queryMonroeNyByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        MONROE_NY_PARCELS_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Monroe County NY parcel matched this address/point.",
      };
    }
    const assessed = num(readAttr(attrs, "TOTALASSESSEDVALUE"));
    const land = num(readAttr(attrs, "LANDASSESSEDVALUE"));
    const market = assessed != null && assessed > 0 ? assessed : null;
    const parcelId =
      readAttr(attrs, "PRINTKEY") != null
        ? String(readAttr(attrs, "PRINTKEY")).trim()
        : readAttr(attrs, "COUNTYSBL") != null
          ? String(readAttr(attrs, "COUNTYSBL")).trim()
          : null;
    const situs =
      readAttr(attrs, "PARCELADDRESS") != null
        ? `${String(readAttr(attrs, "PARCELADDRESS")).replace(/\s+/g, " ").trim()}, NY`
        : null;
    const owner =
      pickOwnerName(attrs) ||
      [readAttr(attrs, "OWNERNAME1"), readAttr(attrs, "OWNERNAME2")]
        .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
        .filter(Boolean)
        .join("; ") ||
      null;
    const legal =
      pickLegalDescription(attrs) ||
      ["DESCRIPTION1", "DESCRIPTION2", "DESCRIPTION3"]
        .map((k) => readAttr(attrs, k))
        .map((x) => (x != null ? String(x).replace(/\s+/g, " ").trim() : ""))
        .filter(Boolean)
        .join(" ") ||
      null;
    const year = num(readAttr(attrs, "ROLLYEAR"));
    const yearBuilt = num(readAttr(attrs, "YEARBUILT"));
    return {
      status: "ok",
      source,
      data: {
        county: "Monroe",
        regionCode: "NY",
        parcelId,
        situsAddress: situs,
        assessedUsd: market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: year != null && year > 1990 ? Math.trunc(year) : null,
        history: [
          {
            year: year != null && year > 1990 ? Math.trunc(year) : null,
            assessedUsd: market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null
                ? `Land assessed $${land.toLocaleString()} · total $${market?.toLocaleString() ?? "—"} (Monroe TOTALASSESSEDVALUE).`
                : "Monroe County TOTALASSESSEDVALUE — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "ACRES")),
        landUse:
          readAttr(attrs, "PROPERTYCLASSDESCRIPTION") != null
            ? String(readAttr(attrs, "PROPERTYCLASSDESCRIPTION")).replace(
                /\s+/g,
                " ",
              ).trim()
            : null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: num(readAttr(attrs, "SQUAREFEETLIVINGAREA")),
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.monroecounty.gov/property",
        imapLabel: parcelId
          ? `Monroe NY parcel ${parcelId}`
          : "Monroe County NY Property",
        method:
          "Address (PARCELADDRESSNUMBER + PARCELADDRESSSTREETNAME) then point query on Monroe County Parcels (owner, assessed, legal).",
        disclaimer:
          "Monroe NY assessed values are for tax purposes — not a listing price or appraisal. Sale history not on this layer; confirm with Monroe County.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: owner
          ? [
              {
                id: "monroe-ny-owner",
                dateLabel: null,
                amountUsd: null,
                grantor: null,
                grantee: owner,
                deedRef: null,
                source: "Monroe NY OWNERNAME1/2",
              },
            ]
          : [],
        priorSaleHistory: [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Monroe County NY parcel request failed",
    };
  }
}

const ALEXANDRIA_VA_PARCELS_URL =
  "https://maps.alexandriava.gov/arcgis/rest/services/alxParcelsWm/MapServer/0/query";
const ALEXANDRIA_VA_OUT_FIELDS =
  "PID_GIS,ADDRESS_GIS,LAND_CYR,IMP_CYR,TOT_CYR,LAND_SF,ZONING,ACCOUNTNO";

async function queryAlexandriaVaByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const tokens = parts.name.split(" ").filter((t) => !/^[NSEW]$/.test(t));
  const stem = (tokens[0] || "").replace(/'/g, "''");
  if (!stem) return null;
  const where = `UPPER(ADDRESS_GIS) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(ALEXANDRIA_VA_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", ALEXANDRIA_VA_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "5");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = (json.features ?? []).filter((f) => {
    const v = num(readAttr(f.attributes, "TOT_CYR"));
    return v != null && v > 0;
  });
  return feats[0]?.attributes ?? null;
}

async function lookupAlexandriaVa(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "City of Alexandria VA parcels (TOT_CYR current-year total)";
  try {
    const attrs =
      (await queryAlexandriaVaByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(ALEXANDRIA_VA_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Alexandria VA parcel matched this address/point.",
      };
    }
    const tot = num(readAttr(attrs, "TOT_CYR"));
    const land = num(readAttr(attrs, "LAND_CYR"));
    const imp = num(readAttr(attrs, "IMP_CYR"));
    const market = tot != null && tot > 0 ? tot : null;
    const pid = readAttr(attrs, "PID_GIS") ?? readAttr(attrs, "ACCOUNTNO");
    const site = readAttr(attrs, "ADDRESS_GIS");
    const sf = num(readAttr(attrs, "LAND_SF"));
    const zone = readAttr(attrs, "ZONING");
    const idStr = pid != null ? String(pid).trim() : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Alexandria (independent city)",
        regionCode: "VA",
        parcelId: idStr,
        situsAddress: site != null ? `${String(site).trim()}, Alexandria VA` : null,
        assessedUsd: market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null || imp != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${imp?.toLocaleString() ?? "—"} (Alexandria TOT_CYR).`
                : "Alexandria current-year total assessed value — educational, not a listing price.",
          },
        ],
        acres: sf != null && sf > 0 ? sf / 43560 : null,
        landUse: zone != null ? String(zone) : null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.alexandriava.gov/real-estate-assessments",
        imapLabel: idStr ? `Alexandria parcel ${idStr}` : "Alexandria Real Estate Assessments",
        method:
          "Address (ADDRESS_GIS) then point query on maps.alexandriava.gov alxParcelsWm (LAND_CYR / IMP_CYR / TOT_CYR).",
        disclaimer:
          "Alexandria TOT_CYR is the city assessor's current-year total — not a listing price or appraisal. Confirm with Real Estate Assessments.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Alexandria VA parcel request failed",
    };
  }
}

const ADA_ID_PARCELS_URL =
  "https://gis.achdidaho.org/server/rest/services/OpenGov/OG_parcelbase2/FeatureServer/2/query";

async function queryAdaIdByAddress(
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
  const url = new URL(ADA_ID_PARCELS_URL);
  url.searchParams.set(
    "where",
    `UPPER(ADDRESS) LIKE '${safe}%' OR UPPER(ADDRESS) LIKE '%${safe}%'`,
  );
  url.searchParams.set("outFields", "*");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = json.features ?? [];
  const valued = [...feats].sort((a, b) => {
    const av = num(readAttr(a.attributes, "TOTALVALUE")) ?? 0;
    const bv = num(readAttr(b.attributes, "TOTALVALUE")) ?? 0;
    return bv - av;
  });
  return (
    valued.find((f) => {
      const v = num(readAttr(f.attributes, "TOTALVALUE"));
      return v != null && v > 0;
    })?.attributes ?? valued[0]?.attributes ?? null
  );
}

async function queryAdaIdValuedNearPoint(
  lat: number,
  lng: number,
): Promise<Record<string, unknown> | null> {
  for (const extra of [
    {},
    { distance: "100", units: "esriSRUnit_Meter" },
    { distance: "300", units: "esriSRUnit_Meter" },
  ] as Array<Record<string, string>>) {
    const url = new URL(ADA_ID_PARCELS_URL);
    url.searchParams.set("geometry", `${lng},${lat}`);
    url.searchParams.set("geometryType", "esriGeometryPoint");
    url.searchParams.set("inSR", "4326");
    url.searchParams.set("spatialRel", "esriSpatialRelIntersects");
    url.searchParams.set("where", "TOTALVALUE > 0");
    url.searchParams.set("outFields", "*");
    url.searchParams.set("returnGeometry", "false");
    url.searchParams.set("resultRecordCount", "5");
    url.searchParams.set("f", "json");
    for (const [k, v] of Object.entries(extra)) url.searchParams.set(k, v);
    const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
    if (!res.ok) continue;
    const json = (await res.json()) as {
      error?: { message?: string };
      features?: Array<{ attributes: Record<string, unknown> }>;
    };
    if (json.error?.message) continue;
    const hit = (json.features ?? []).find((f) => {
      const v = num(readAttr(f.attributes, "TOTALVALUE"));
      return v != null && v > 0;
    });
    if (hit) return hit.attributes;
  }
  return null;
}

const DUPAGE_IL_PARCELS_URL =
  "https://services.arcgis.com/neJvtQ4PXvnQ86MJ/arcgis/rest/services/AssessmentParcels2024_RealEstateFile2024/FeatureServer/1/query";

async function queryDuPageIlByAddress(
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
  const url = new URL(DUPAGE_IL_PARCELS_URL);
  url.searchParams.set(
    "where",
    `UPPER(PROPSTNAME) LIKE '%${safe}%' OR UPPER(CONCAT(PROPSTNUM, ' ', PROPSTNAME)) LIKE '%${safe}%'`,
  );
  url.searchParams.set("outFields", "*");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "5");
  url.searchParams.set("orderByFields", "FCVTOTAL DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = json.features ?? [];
  const valued = feats.find((f) => {
    const v = num(readAttr(f.attributes, "FCVTOTAL"));
    return v != null && v > 0;
  });
  return valued?.attributes ?? feats[0]?.attributes ?? null;
}

async function lookupDuPageIl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "DuPage County IL Assessment parcels (FCVTOTAL)";
  try {
    const attrs =
      (await queryDuPageIlByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(DUPAGE_IL_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No DuPage County parcel with FCVTOTAL matched this address/point.",
      };
    }
    const tot = num(readAttr(attrs, "FCVTOTAL"));
    const market = tot != null && tot > 0 ? tot : null;
    const bill = num(readAttr(attrs, "BILLVALUE"));
    const taxAmt = num(readAttr(attrs, "TAXAMOUNT"));
    const pid = readAttr(attrs, "PIN");
    const stnum = readAttr(attrs, "PROPSTNUM");
    const stname = readAttr(attrs, "PROPSTNAME");
    const city = readAttr(attrs, "PROPCITY") ?? readAttr(attrs, "MUNICIPALITY");
    const acres = num(readAttr(attrs, "ACREAGE"));
    const idStr = pid != null ? String(pid).trim() : null;
    const streetLine =
      stname != null
        ? `${stnum != null ? String(stnum).trim() + " " : ""}${String(stname).replace(/\s+/g, " ").trim()}`
        : null;
    const situs =
      streetLine != null
        ? `${streetLine}${city != null ? `, ${String(city).trim()}, IL` : ", IL"}`
        : null;
    return {
      status: "ok",
      source,
      data: {
        county: "DuPage",
        regionCode: "IL",
        parcelId: idStr,
        situsAddress: situs,
        assessedUsd: market,
        taxableUsd: bill != null && bill > 0 ? bill : null,
        marketOrJustUsd: market,
        taxAmountUsd: taxAmt != null && taxAmt > 0 ? taxAmt : null,
        taxAmountEstimated: false,
        valuationYear: 2024,
        history: [
          {
            year: 2024,
            assessedUsd: market,
            taxableUsd: bill != null && bill > 0 ? bill : null,
            marketOrJustUsd: market,
            taxAmountUsd: taxAmt != null && taxAmt > 0 ? taxAmt : null,
            note: "DuPage FCVTOTAL fair cash value total — educational, not a listing price.",
          },
        ],
        acres: acres != null && acres > 0 ? acres : null,
        landUse: (() => {
          const propClass = readAttr(attrs, "PROPCLASS");
          if (propClass == null || !String(propClass).trim()) return null;
          const raw = String(propClass).trim();
          return /^EX$/i.test(raw) || /^\d{3}$/.test(raw)
            ? `Class ${raw}`
            : raw;
        })(),
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.dupagecounty.gov/government/departments/supervisor_of_assessments/",
        imapLabel: idStr ? `DuPage PIN ${idStr}` : "DuPage Assessment",
        method:
          "PROPSTNAME address then point query on AssessmentParcels2024_RealEstateFile2024 (FCVTOTAL + PROPCLASS).",
        disclaimer:
          "DuPage FCVTOTAL is fair cash value for assessment — not a listing price or appraisal quote. Confirm with the Supervisor of Assessments. Cook County Assessor open-data (Socrata) covers City of Chicago when GIS times out.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "DuPage County parcel request failed",
    };
  }
}

/** Cook County Assessor open data (Socrata) — gis12 MapServer remains timeout-blocked. */
const COOK_IL_PARCEL_UNIVERSE_URL =
  "https://datacatalog.cookcountyil.gov/resource/pabr-t5kh.json";
const COOK_IL_ASSESSED_VALUES_URL =
  "https://datacatalog.cookcountyil.gov/resource/uzyt-m557.json";
const COOK_IL_PARCEL_SALES_URL =
  "https://datacatalog.cookcountyil.gov/resource/wvhk-k5uv.json";

function cookIlClassLandUse(classCode: string | null | undefined): string | null {
  if (!classCode?.trim()) return null;
  const raw = classCode.trim().toUpperCase();
  return `Class ${raw}`;
}

type CookSaleRow = {
  id: string;
  dateLabel: string | null;
  amountUsd: number | null;
  grantor: string | null;
  grantee: string | null;
  deedRef: string | null;
  source: string;
};

async function queryCookIlSalesByPin(pin: string): Promise<CookSaleRow[]> {
  const url = new URL(COOK_IL_PARCEL_SALES_URL);
  url.searchParams.set("$where", `pin='${pin.replace(/'/g, "''")}'`);
  url.searchParams.set("$order", "sale_date DESC");
  url.searchParams.set("$limit", "12");
  url.searchParams.set(
    "$select",
    "pin,sale_date,sale_price,seller_name,buyer_name,doc_no,deed_type,is_multisale,num_parcels_sale,row_id",
  );
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return [];
  const rows = (await res.json()) as Array<{
    sale_date?: string;
    sale_price?: string;
    seller_name?: string;
    buyer_name?: string;
    doc_no?: string;
    deed_type?: string;
    is_multisale?: boolean;
    num_parcels_sale?: string;
    row_id?: string;
  }>;
  if (!Array.isArray(rows)) return [];
  const out: CookSaleRow[] = [];
  for (const row of rows) {
    const amount = num(row.sale_price);
    // Multi-parcel sales can inflate amount; keep but note in deedRef.
    const multi =
      row.is_multisale === true ||
      (num(row.num_parcels_sale) != null && (num(row.num_parcels_sale) as number) > 1);
    const dateLabel = row.sale_date
      ? String(row.sale_date).slice(0, 10)
      : null;
    const grantor = row.seller_name?.replace(/\s+/g, " ").trim() || null;
    const grantee = row.buyer_name?.replace(/\s+/g, " ").trim() || null;
    const deedParts = [
      row.doc_no ? `Doc ${row.doc_no.trim()}` : null,
      row.deed_type ? String(row.deed_type).trim() : null,
      multi ? "multi-parcel sale" : null,
    ].filter(Boolean);
    if (!dateLabel && !(amount != null && amount > 0) && !grantor && !grantee) {
      continue;
    }
    out.push({
      id: `cook-sale-${row.row_id ?? out.length}`,
      dateLabel,
      amountUsd: amount != null && amount > 0 ? Math.round(amount) : null,
      grantor,
      grantee,
      deedRef: deedParts.length ? deedParts.join(" · ") : null,
      source: "Cook Assessor Parcel Sales (wvhk-k5uv)",
    });
  }
  return out;
}

async function lookupCookIl(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source =
    "Cook County Assessor Parcel Universe + Assessed Values + Parcel Sales (Socrata)";
  try {
    const delta = 0.00045; // ~50m box around geocode
    const universeUrl = new URL(COOK_IL_PARCEL_UNIVERSE_URL);
    universeUrl.searchParams.set(
      "$select",
      "pin,class,lat,lon,chicago_community_area_name,township_name,year",
    );
    universeUrl.searchParams.set(
      "$where",
      `lat between ${lat - delta} and ${lat + delta} and lon between ${lng - delta} and ${lng + delta}`,
    );
    universeUrl.searchParams.set("$limit", "12");
    const universeRes = await fetch(universeUrl.toString(), {
      next: { revalidate: 86400 },
    });
    if (!universeRes.ok) {
      return {
        status: "unavailable",
        source,
        note: `Cook Assessor Socrata universe HTTP ${universeRes.status}.`,
      };
    }
    const universe = (await universeRes.json()) as Array<{
      pin?: string;
      class?: string;
      lat?: string;
      lon?: string;
      chicago_community_area_name?: string;
      township_name?: string;
      year?: string;
    }>;
    if (!Array.isArray(universe) || universe.length === 0) {
      return {
        status: "unavailable",
        source,
        note: "No Cook County Assessor parcel matched this point (Socrata universe).",
      };
    }
    const scored = universe
      .map((row) => {
        const rLat = Number(row.lat);
        const rLng = Number(row.lon);
        const dist =
          Number.isFinite(rLat) && Number.isFinite(rLng)
            ? (rLat - lat) ** 2 + (rLng - lng) ** 2
            : Number.POSITIVE_INFINITY;
        return { row, dist };
      })
      .sort((a, b) => a.dist - b.dist);
    const best = scored[0]?.row;
    const pin = best?.pin?.trim() || null;
    if (!pin) {
      return {
        status: "unavailable",
        source,
        note: "Cook Assessor universe row missing PIN.",
      };
    }

    const valuesUrl = new URL(COOK_IL_ASSESSED_VALUES_URL);
    valuesUrl.searchParams.set("$where", `pin='${pin.replace(/'/g, "''")}'`);
    valuesUrl.searchParams.set("$order", "year DESC");
    valuesUrl.searchParams.set("$limit", "1");
    const valuesRes = await fetch(valuesUrl.toString(), {
      next: { revalidate: 86400 },
    });
    let assessed: number | null = null;
    let valuationYear: number | null = null;
    let classCode = best.class ?? null;
    if (valuesRes.ok) {
      const values = (await valuesRes.json()) as Array<{
        year?: string;
        class?: string;
        mailed_tot?: string;
        certified_tot?: string;
        board_tot?: string;
      }>;
      const v = values[0];
      if (v) {
        classCode = v.class ?? classCode;
        valuationYear = num(v.year);
        assessed =
          num(v.board_tot) ?? num(v.certified_tot) ?? num(v.mailed_tot);
      }
    }

    const sales = await queryCookIlSalesByPin(pin);
    const latest = sales[0] ?? null;
    const owner =
      pickOwnerName(best as Record<string, unknown>) ||
      latest?.grantee ||
      null;

    const market =
      assessed != null && assessed > 0 ? Math.round(assessed) : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Cook",
        regionCode: "IL",
        parcelId: pin,
        situsAddress: address.split(",").slice(0, 3).join(",").trim() || null,
        assessedUsd: market,
        taxableUsd: market,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: valuationYear != null ? Math.round(valuationYear) : null,
        history: [
          {
            year: valuationYear != null ? Math.round(valuationYear) : null,
            assessedUsd: market,
            taxableUsd: market,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              market != null
                ? `Cook Assessor mailed/certified/board total for PIN ${pin} (class ${classCode ?? "—"}) — educational, not a listing price.`
                : `Cook Assessor PIN ${pin} matched (class ${classCode ?? "—"}); assessed total unavailable or $0 (often exempt).`,
          },
        ],
        acres: null,
        landUse: cookIlClassLandUse(classCode),
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: latest?.amountUsd ?? null,
        lastSaleDate: latest?.dateLabel ?? null,
        deedBook: null,
        deedPage: null,
        imapUrl: `https://www.cookcountyassessor.com/pin/${encodeURIComponent(pin)}`,
        imapLabel: `Cook County Assessor PIN ${pin}`,
        method:
          "Cook Assessor Socrata: Parcel Universe (pabr-t5kh) by lat/lon, Assessed Values (uzyt-m557) by PIN, Parcel Sales (wvhk-k5uv) multi-sale seller/buyer.",
        disclaimer:
          "Cook Assessor open-data assessed totals and parcel sales are for tax/public-record education — not a listing price or appraisal quote. Confirm with the Cook County Assessor. Multi-parcel sale amounts may cover more than one PIN.",
        ownerName: owner,
        legalDescription: pickLegalDescription(best as Record<string, unknown>),
        ownershipHistory: sales.length
          ? sales
          : owner
            ? [
                {
                  id: "cook-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Cook Assessor parcel fields",
                },
              ]
            : [],
        priorSaleHistory: sales,
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Cook County Assessor request failed",
    };
  }
}

async function lookupAdaId(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Ada County ID Assessor parcels (TOTALVALUE)";
  try {
    const attrs =
      (await queryAdaIdByAddress(address)) ||
      (await queryAdaIdValuedNearPoint(lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Ada County parcel with TOTALVALUE matched this address/point.",
      };
    }
    const tot = num(readAttr(attrs, "TOTALVALUE"));
    const market = tot != null && tot > 0 ? tot : null;
    const pid = readAttr(attrs, "PARCEL");
    const site = readAttr(attrs, "ADDRESS");
    const year = num(readAttr(attrs, "PROPYEAR"));
    const acres = num(readAttr(attrs, "ACRES"));
    const idStr = pid != null ? String(pid).trim() : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Ada",
        regionCode: "ID",
        parcelId: idStr,
        situsAddress: site != null ? `${String(site).trim()}, ID` : null,
        assessedUsd: market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: year != null ? Math.trunc(year) : null,
        history: [
          {
            year: year != null ? Math.trunc(year) : null,
            assessedUsd: market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note: "Ada County TOTALVALUE assessed total — educational, not a listing price.",
          },
        ],
        acres: acres != null && acres > 0 ? acres : null,
        landUse: readAttr(attrs, "PROPCODE") != null ? String(readAttr(attrs, "PROPCODE")) : null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://adacounty.id.gov/assessor/",
        imapLabel: idStr ? `Ada parcel ${idStr}` : "Ada County Assessor",
        method:
          "Address (ADDRESS) then valued point query on ACHD OG_parcelbase2 (TOTALVALUE / PRIMOWNER).",
        disclaimer:
          "Ada TOTALVALUE is for tax assessment — not a listing price or appraisal quote. Confirm with Ada County Assessor. Sale history not on this layer.",
        ownerName:
          pickOwnerName(attrs) ||
          (readAttr(attrs, "PRIMOWNER") != null
            ? String(readAttr(attrs, "PRIMOWNER")).replace(/\s+/g, " ").trim()
            : null),
        legalDescription: pickLegalDescription(attrs),
        ownershipHistory: (() => {
          const owner =
            pickOwnerName(attrs) ||
            (readAttr(attrs, "PRIMOWNER") != null
              ? String(readAttr(attrs, "PRIMOWNER")).replace(/\s+/g, " ").trim()
              : null);
          if (!owner) return [];
          return [
            {
              id: "ada-owner",
              dateLabel: null,
              amountUsd: null,
              grantor: null,
              grantee: owner,
              deedRef: null,
              source: "Ada OG_parcelbase2 PRIMOWNER",
            },
          ];
        })(),
        priorSaleHistory: [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Ada County parcel request failed",
    };
  }
}

const BERNALILLO_NM_PARCELS_URL =
  "https://assessormap.bernco.gov/server/rest/services/Bernalillo_County_TIDDS_Map/MapServer/22/query";

async function queryBernalilloNmByAddress(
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
  const url = new URL(BERNALILLO_NM_PARCELS_URL);
  url.searchParams.set(
    "where",
    `UPPER(SITUSADD) LIKE '${safe}%' OR UPPER(SITUSADD) LIKE '%${safe}%'`,
  );
  url.searchParams.set("outFields", "*");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "5");
  url.searchParams.set("orderByFields", "TOTVALUE DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = json.features ?? [];
  const valued = feats.find((f) => {
    const v = num(readAttr(f.attributes, "TOTVALUE"));
    return v != null && v > 0;
  });
  return valued?.attributes ?? feats[0]?.attributes ?? null;
}

async function lookupBernalilloNm(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Bernalillo County NM Assessor parcels (TOTVALUE)";
  try {
    const attrs =
      (await queryBernalilloNmByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(BERNALILLO_NM_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Bernalillo County parcel matched this address/point.",
      };
    }
    const tot = num(readAttr(attrs, "TOTVALUE"));
    const land = num(readAttr(attrs, "LANDVALUE"));
    const improv = num(readAttr(attrs, "IMPTVALUE"));
    const taxable = num(readAttr(attrs, "TOTTXBLE"));
    const market = tot != null && tot > 0 ? tot : null;
    const upc = readAttr(attrs, "UPC");
    const site = readAttr(attrs, "SITUSADD");
    const yearRaw = readAttr(attrs, "TAXYR");
    const year =
      typeof yearRaw === "number"
        ? yearRaw
        : typeof yearRaw === "string" && yearRaw.trim()
          ? Number(yearRaw.trim())
          : null;
    const idStr = upc != null ? String(upc).trim() : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Bernalillo",
        regionCode: "NM",
        parcelId: idStr,
        situsAddress:
          site != null && String(site).trim()
            ? `${String(site).trim()}, NM`
            : null,
        assessedUsd: market,
        taxableUsd: taxable != null && taxable > 0 ? taxable : null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: year != null && Number.isFinite(year) ? Math.trunc(year) : null,
        history: [
          {
            year: year != null && Number.isFinite(year) ? Math.trunc(year) : null,
            assessedUsd: market,
            taxableUsd: taxable != null && taxable > 0 ? taxable : null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null || improv != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${improv?.toLocaleString() ?? "—"} (Bernalillo TOTVALUE).`
                : "Bernalillo County total assessed value — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "PAR_CALCAC")),
        landUse: readAttr(attrs, "PROPCLASS") != null ? String(readAttr(attrs, "PROPCLASS")) : null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.bernco.gov/assessor/",
        imapLabel: idStr ? `Bernalillo UPC ${idStr}` : "Bernalillo County Assessor",
        method:
          "Address (SITUSADD) then point query on Bernalillo_County_TIDDS_Map Assessor Parcels (LANDVALUE / IMPTVALUE / TOTVALUE).",
        disclaimer:
          "Bernalillo TOTVALUE is for tax assessment — not a listing price or appraisal quote. Confirm with Bernalillo County Assessor.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Bernalillo County parcel request failed",
    };
  }
}

const AR_CAMP_PARCELS_URL =
  "https://gis.arkansas.gov/arcgis/rest/services/FEATURESERVICES/Planning_Cadastre/FeatureServer/6/query";

async function queryArkansasCampByAddress(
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
  const url = new URL(AR_CAMP_PARCELS_URL);
  url.searchParams.set(
    "where",
    `totalvalue > 0 AND (UPPER(adrlabel) LIKE '${safe}%' OR UPPER(adrlabel) LIKE '%${safe}%')`,
  );
  url.searchParams.set(
    "outFields",
    "parcelid,adrlabel,adrcity,adrzip5,county,countyfips,totalvalue,assessvalue,landvalue,impvalue,camadate,pubdate,parceltype",
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "totalvalue DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = json.features ?? [];
  const valued = feats.find((f) => {
    const v = num(readAttr(f.attributes, "totalvalue"));
    return v != null && v > 0;
  });
  return valued?.attributes ?? feats[0]?.attributes ?? null;
}

async function lookupArkansasCamp(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Arkansas GIS CAMP parcels (statewide totalvalue)";
  try {
    const attrs =
      (await queryArkansasCampByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(AR_CAMP_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Arkansas CAMP parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "totalvalue"));
    const assessed = num(readAttr(attrs, "assessvalue"));
    const land = num(readAttr(attrs, "landvalue"));
    const improv = num(readAttr(attrs, "impvalue"));
    const pid = readAttr(attrs, "parcelid");
    const site = readAttr(attrs, "adrlabel");
    const city = readAttr(attrs, "adrcity");
    const zip = readAttr(attrs, "adrzip5");
    const countyName = readAttr(attrs, "county");
    const idStr = pid != null ? String(pid).trim() : null;
    const situs =
      site != null
        ? [
            String(site).trim(),
            city != null ? String(city).trim() : null,
            "AR",
            zip != null ? String(zip).trim() : null,
          ]
            .filter(Boolean)
            .join(", ")
        : null;
    const marketUsd = market != null && market > 0 ? market : null;
    return {
      status: "ok",
      source,
      data: {
        county: countyName != null ? String(countyName).trim() : "Arkansas",
        regionCode: "AR",
        parcelId: idStr,
        situsAddress: situs,
        assessedUsd: assessed != null && assessed > 0 ? assessed : marketUsd,
        taxableUsd: null,
        marketOrJustUsd: marketUsd,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed != null && assessed > 0 ? assessed : marketUsd,
            taxableUsd: null,
            marketOrJustUsd: marketUsd,
            taxAmountUsd: null,
            note:
              land != null || improv != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${improv?.toLocaleString() ?? "—"} (AR CAMP totalvalue).`
                : "Arkansas statewide CAMP totalvalue — educational, not a listing price.",
          },
        ],
        acres: null,
        landUse: (() => {
          const parcelType = readAttr(attrs, "parceltype");
          return parcelType != null && String(parcelType).trim()
            ? `Parcel type ${String(parcelType).trim()}`
            : null;
        })(),
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://gis.arkansas.gov/",
        imapLabel: idStr ? `AR parcel ${idStr}` : "Arkansas CAMP parcels",
        method:
          "Address (adrlabel) then point query on AGISO Planning_Cadastre FeatureServer/6 (totalvalue / assessvalue).",
        disclaimer:
          "Arkansas CAMP values are county CAMA snapshots published by AGISO — not a listing price or appraisal. Confirm with the county assessor.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Arkansas CAMP parcel request failed",
    };
  }
}

// ParcelsAscendRelate MapServer/2 ignores WHERE (returns wrong rows); use PointsAscendBackup.
const JACKSON_MO_ASCEND_QUERY =
  "https://jcgis.jacksongov.org/arcgis/rest/services/ParcelViewer/ParcelsPointsAscendBackup/MapServer/2/query";
const JACKSON_MO_ADDR_POINTS_QUERY =
  "https://jcgis.jacksongov.org/arcgis/rest/services/ParcelViewer/ParcelsPointsAscendBackup/MapServer/0/query";

async function queryJacksonMoAscend(
  where: string,
): Promise<Record<string, unknown> | null> {
  const url = new URL(JACKSON_MO_ASCEND_QUERY);
  url.searchParams.set("where", where);
  url.searchParams.set(
    "outFields",
    "parcel_number,situs_address,situs_city,situs_zip,Market_Value_Total,Assessed_Value_Total,Taxable_Value_Total,tax_year,year_built,total_sqft,property_id,landuse_cd,landuse_cd_descr",
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "Market_Value_Total DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    error?: { message?: string };
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  if (json.error?.message) return null;
  const feats = json.features ?? [];
  return (
    feats.find((f) => {
      const v = num(readAttr(f.attributes, "Market_Value_Total"));
      return v != null && v > 0;
    })?.attributes ?? feats[0]?.attributes ?? null
  );
}

async function queryJacksonMoByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const tokens = parts.name.split(" ").filter((t) => !/^[NSEW]$/.test(t));
  const stem = (tokens[0] || "").replace(/'/g, "''");
  if (!stem) return null;
  const where = `situs_address LIKE '${parts.num}%${stem}%'`;
  return queryJacksonMoAscend(where);
}

async function queryJacksonMoByPoint(
  lat: number,
  lng: number,
): Promise<Record<string, unknown> | null> {
  const url = new URL(JACKSON_MO_ADDR_POINTS_QUERY);
  url.searchParams.set("geometry", `${lng},${lat}`);
  url.searchParams.set("geometryType", "esriGeometryPoint");
  url.searchParams.set("inSR", "4326");
  url.searchParams.set("spatialRel", "esriSpatialRelIntersects");
  url.searchParams.set("distance", "40");
  url.searchParams.set("units", "esriSRUnit_Meter");
  url.searchParams.set("outFields", "ADDPTKEY,FULLADDR,ADDRNUM,FULLNAME");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "5");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  for (const feat of json.features ?? []) {
    const key = readAttr(feat.attributes, "ADDPTKEY");
    if (key == null) continue;
    const safe = String(key).replace(/'/g, "''");
    const attrs = await queryJacksonMoAscend(`parcel_number = '${safe}'`);
    if (attrs) return attrs;
  }
  return null;
}

async function lookupJacksonMo(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Jackson County MO Ascend parcels (Market_Value_Total)";
  try {
    const attrs =
      (await queryJacksonMoByAddress(address)) ||
      (await queryJacksonMoByPoint(lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Jackson County MO Ascend parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "Market_Value_Total"));
    const assessed = num(readAttr(attrs, "Assessed_Value_Total"));
    const taxable = num(readAttr(attrs, "Taxable_Value_Total"));
    const pid = readAttr(attrs, "parcel_number");
    const site = readAttr(attrs, "situs_address");
    const city = readAttr(attrs, "situs_city");
    const zip = readAttr(attrs, "situs_zip");
    const yearRaw = readAttr(attrs, "tax_year");
    const year =
      typeof yearRaw === "number"
        ? yearRaw
        : typeof yearRaw === "string" && yearRaw.trim()
          ? Number(yearRaw.trim())
          : null;
    const idStr = pid != null ? String(pid).trim() : null;
    const marketUsd = market != null && market > 0 ? market : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Jackson",
        regionCode: "MO",
        parcelId: idStr,
        situsAddress:
          site != null
            ? [
                String(site).trim(),
                city != null ? String(city).trim() : null,
                "MO",
                zip != null ? String(zip).trim() : null,
              ]
                .filter(Boolean)
                .join(", ")
            : null,
        assessedUsd: assessed != null && assessed > 0 ? assessed : marketUsd,
        taxableUsd: taxable != null && taxable > 0 ? taxable : null,
        marketOrJustUsd: marketUsd,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: year != null && Number.isFinite(year) ? Math.trunc(year) : null,
        history: [
          {
            year: year != null && Number.isFinite(year) ? Math.trunc(year) : null,
            assessedUsd: assessed != null && assessed > 0 ? assessed : marketUsd,
            taxableUsd: taxable != null && taxable > 0 ? taxable : null,
            marketOrJustUsd: marketUsd,
            taxAmountUsd: null,
            note: "Jackson County Ascend market / assessed totals — educational, not a listing price.",
          },
        ],
        acres: null,
        landUse: (() => {
          const descr = readAttr(attrs, "landuse_cd_descr");
          if (descr != null && String(descr).trim()) return String(descr).trim();
          const code = readAttr(attrs, "landuse_cd");
          return code != null && String(code).trim()
            ? `Land use ${String(code).trim()}`
            : null;
        })(),
        yearBuilt: num(readAttr(attrs, "year_built")),
        livingAreaSqft: num(readAttr(attrs, "total_sqft")),
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://jcgis.jacksongov.org/parcelviewer/",
        imapLabel: idStr ? `Jackson parcel ${idStr}` : "Jackson County Parcel Viewer",
        method:
          "ParcelsPointsAscendBackup Ascend_GisInfo situs_address LIKE, with address-point ADDPTKEY → parcel_number fallback (Market_Value_Total).",
        disclaimer:
          "Jackson County assessed/market values are for tax purposes — not a listing price or appraisal. Confirm with Jackson County Assessment.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Jackson County parcel request failed",
    };
  }
}

/** Belton MO (Cass County) city parcels — TotVal / DeedHold / SaleDate / BookPage. */
const BELTON_MO_PARCELS_URL =
  "https://services6.arcgis.com/ZxotJxQo35Sx0jNg/arcgis/rest/services/Belton_Parcels/FeatureServer/49/query";

async function queryBeltonMoByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const stem = parts.name.split(" ")[0].replace(/'/g, "''").toUpperCase();
  if (!stem) return null;
  const where = `HseNum='${parts.num.replace(/'/g, "''")}' AND UPPER(Address) LIKE '%${stem}%'`;
  const url = new URL(BELTON_MO_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set(
    "outFields",
    "PARCELID,TaxID,Address,HseNum,City,Zip,DeedHold,Legal,SaleDate,TotVal,BookPage,GROSSACRES,Class",
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "5");
  url.searchParams.set("orderByFields", "TotVal DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function lookupBeltonMo(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Belton MO city parcels (TotVal / DeedHold / SaleDate)";
  try {
    const attrs =
      (await queryBeltonMoByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        BELTON_MO_PARCELS_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Belton MO parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "TotVal"));
    const parcelId =
      readAttr(attrs, "PARCELID") != null
        ? String(readAttr(attrs, "PARCELID")).trim()
        : readAttr(attrs, "TaxID") != null
          ? String(readAttr(attrs, "TaxID")).trim()
          : null;
    const site =
      readAttr(attrs, "Address") != null
        ? String(readAttr(attrs, "Address")).replace(/\s+/g, " ").trim()
        : null;
    const hse = readAttr(attrs, "HseNum");
    const city = readAttr(attrs, "City");
    const zip = readAttr(attrs, "Zip");
    const situs = [
      hse != null && String(hse).trim() && site && !site.startsWith(String(hse).trim())
        ? `${String(hse).trim()} ${site}`
        : site,
      city != null ? String(city).trim() : "Belton",
      "MO",
      zip != null ? String(zip).trim().split("-")[0] : null,
    ]
      .filter(Boolean)
      .join(", ");
    const owner =
      pickOwnerName(attrs) ||
      (readAttr(attrs, "DeedHold") != null
        ? String(readAttr(attrs, "DeedHold")).replace(/\s+/g, " ").trim()
        : null);
    const legal =
      pickLegalDescription(attrs) ||
      (readAttr(attrs, "Legal") != null
        ? String(readAttr(attrs, "Legal")).replace(/\s+/g, " ").trim()
        : null);
    const saleMs = num(readAttr(attrs, "SaleDate"));
    const saleDate =
      saleMs != null && saleMs > Date.UTC(1950, 0, 1)
        ? new Date(saleMs).toISOString().slice(0, 10)
        : null;
    const bookPage =
      readAttr(attrs, "BookPage") != null
        ? String(readAttr(attrs, "BookPage")).trim()
        : null;
    const sales =
      saleDate || bookPage || owner
        ? [
            {
              id: "belton-mo-sale",
              dateLabel: saleDate,
              amountUsd: null as number | null,
              grantor: null as string | null,
              grantee: owner,
              deedRef: bookPage ? `Book/Page ${bookPage}` : null,
              source: "Belton MO DeedHold / SaleDate / BookPage",
            },
          ]
        : [];
    return {
      status: "ok",
      source,
      data: {
        county: "Cass",
        regionCode: "MO",
        parcelId,
        situsAddress: situs || null,
        assessedUsd: market != null && market > 0 ? market : null,
        taxableUsd: null,
        marketOrJustUsd: market != null && market > 0 ? market : null,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: market != null && market > 0 ? market : null,
            taxableUsd: null,
            marketOrJustUsd: market != null && market > 0 ? market : null,
            taxAmountUsd: null,
            note: "Belton MO TotVal — educational city assessment total, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "GROSSACRES")),
        landUse:
          readAttr(attrs, "Class") != null
            ? String(readAttr(attrs, "Class")).trim()
            : null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: saleDate,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.belton.org/",
        imapLabel: parcelId
          ? `Belton MO parcel ${parcelId}`
          : "Belton MO parcels",
        method:
          "Belton_Parcels FeatureServer/49 (HseNum + Address) — DeedHold owner, TotVal, SaleDate, BookPage.",
        disclaimer:
          "Belton MO TotVal and deed fields are educational public records — not a listing price. Confirm with Cass County Assessor / Belton.",
        ownerName: owner,
        legalDescription: legal,
        ownershipHistory: sales,
        priorSaleHistory: saleDate || bookPage ? sales : [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Belton MO parcel request failed",
    };
  }
}

const POLK_IA_SITUS_URL =
  "https://gis4.polkcountyiowa.gov/server/rest/services/Public/Polk_County_Parcels/FeatureServer/3/query";
const POLK_IA_VALUE_URL =
  "https://gis4.polkcountyiowa.gov/server/rest/services/Public/Polk_County_Parcels/FeatureServer/4/query";

async function queryPolkIaValueByParcel(
  parcelNumber: string,
): Promise<Record<string, unknown> | null> {
  const safe = parcelNumber.replace(/'/g, "''");
  const url = new URL(POLK_IA_VALUE_URL);
  url.searchParams.set("where", `ParcelNumber='${safe}'`);
  url.searchParams.set(
    "outFields",
    "ParcelNumber,AssessedTotalValue,TaxableTotalValue,FullTotalValue,AssessedLandValue,AssessedBuildingValue,AssessedDwellingValue,ClassCode,ClassDescription",
  );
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

async function queryPolkIaByAddress(
  address: string,
): Promise<{ situs: Record<string, unknown>; value: Record<string, unknown> } | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const tokens = parts.name.split(" ").filter((t) => !/^[NSEW]$/.test(t));
  const stem = (tokens[0] || "").replace(/'/g, "''");
  if (!stem) return null;
  // Polk's situs table often 403s on multi-predicate WHERE; query StreetName then filter StreetNumber client-side.
  const url = new URL(POLK_IA_SITUS_URL);
  url.searchParams.set("where", `StreetName='${stem}'`);
  url.searchParams.set(
    "outFields",
    "ParcelNumber,StreetNumber,PreDirection,StreetName,StreetType,PostDirection,CityName,PostalCode",
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "50");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = (json.features ?? []).filter((f) => {
    const sn = readAttr(f.attributes, "StreetNumber");
    return sn != null && String(sn).trim() === parts.num;
  });
  const candidates = feats.length ? feats : json.features ?? [];
  for (const feat of candidates) {
    const pn = readAttr(feat.attributes, "ParcelNumber");
    if (pn == null) continue;
    const value = await queryPolkIaValueByParcel(String(pn));
    if (!value) continue;
    const tot = num(readAttr(value, "AssessedTotalValue")) ?? num(readAttr(value, "FullTotalValue"));
    if (tot != null && tot > 0) return { situs: feat.attributes, value };
  }
  const first = candidates[0]?.attributes;
  if (!first) return null;
  const pn = readAttr(first, "ParcelNumber");
  if (pn == null) return null;
  const value = await queryPolkIaValueByParcel(String(pn));
  return value ? { situs: first, value } : null;
}

async function lookupPolkIa(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Polk County IA Auditor parcels (AssessedTotalValue)";
  try {
    const hit = await queryPolkIaByAddress(address);
    if (!hit) {
      return {
        status: "unavailable",
        source,
        note: "No Polk County IA parcel with AssessedTotalValue matched this address.",
      };
    }
    const { situs, value } = hit;
    const market =
      num(readAttr(value, "FullTotalValue")) ??
      num(readAttr(value, "AssessedTotalValue"));
    const assessed = num(readAttr(value, "AssessedTotalValue"));
    const taxable = num(readAttr(value, "TaxableTotalValue"));
    const land = num(readAttr(value, "AssessedLandValue"));
    const bldg =
      (num(readAttr(value, "AssessedBuildingValue")) ?? 0) +
      (num(readAttr(value, "AssessedDwellingValue")) ?? 0);
    const pid = readAttr(situs, "ParcelNumber") ?? readAttr(value, "ParcelNumber");
    const numStr = readAttr(situs, "StreetNumber");
    const pre = readAttr(situs, "PreDirection");
    const name = readAttr(situs, "StreetName");
    const typ = readAttr(situs, "StreetType");
    const post = readAttr(situs, "PostDirection");
    const city = readAttr(situs, "CityName");
    const zip = readAttr(situs, "PostalCode");
    const streetLine = [numStr, pre, name, typ, post]
      .map((x) => (x != null ? String(x).trim() : ""))
      .filter(Boolean)
      .join(" ");
    const idStr = pid != null ? String(pid).trim() : null;
    const marketUsd = market != null && market > 0 ? market : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Polk",
        regionCode: "IA",
        parcelId: idStr,
        situsAddress: streetLine
          ? [streetLine, city != null ? String(city).trim() : "Des Moines", "IA", zip != null ? String(zip).trim() : ""]
              .filter(Boolean)
              .join(", ")
              .replace(/,\s*$/, "")
          : null,
        assessedUsd: assessed != null && assessed > 0 ? assessed : marketUsd,
        taxableUsd: taxable != null && taxable > 0 ? taxable : null,
        marketOrJustUsd: marketUsd,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed != null && assessed > 0 ? assessed : marketUsd,
            taxableUsd: taxable != null && taxable > 0 ? taxable : null,
            marketOrJustUsd: marketUsd,
            taxAmountUsd: null,
            note:
              land != null || bldg > 0
                ? `Land $${land?.toLocaleString() ?? "—"} · building/dwelling $${bldg.toLocaleString()} (Polk AssessedTotalValue).`
                : "Polk County assessed total — educational, not a listing price.",
          },
        ],
        acres: null,
        landUse: (() => {
          const descr = readAttr(value, "ClassDescription");
          if (descr != null && String(descr).trim()) return String(descr).trim();
          const code = readAttr(value, "ClassCode");
          return code != null && String(code).trim()
            ? `Class ${String(code).trim()}`
            : null;
        })(),
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.assess.co.polk.ia.us/",
        imapLabel: idStr ? `Polk parcel ${idStr}` : "Polk County Auditor",
        method:
          "Situs Address table (StreetNumber/StreetName) joined to Value table AssessedTotalValue / FullTotalValue on ParcelNumber.",
        disclaimer:
          "Polk County assessed values are for tax purposes — not a listing price or appraisal. Confirm with the Polk County Auditor.",
      ownerName: pickOwnerName(value as Record<string, unknown>),
      legalDescription: pickLegalDescription(value as Record<string, unknown>),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Polk County parcel request failed",
    };
  }
}

const SHAWNEE_KS_PARCELS_URL =
  "https://gis.sncoapps.us/arcgis2/rest/services/Appraiser/AppraisalDataPro/MapServer/4/query";

async function queryShawneeKsByAddress(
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
  const url = new URL(SHAWNEE_KS_PARCELS_URL);
  url.searchParams.set(
    "where",
    `TOTVAL > 0 AND (UPPER(PADDRESS) LIKE '${safe}%' OR UPPER(PADDRESS) LIKE '%${safe}%')`,
  );
  url.searchParams.set(
    "outFields",
    "PID,PARCELNUM,QUICKREFID,PADDRESS,PADDRESS2,LDVAL,BLDGVAL,TOTVAL,ACRES,LBCSFUNCTION,LBCSACTIVITY",
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "TOTVAL DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = json.features ?? [];
  return (
    feats.find((f) => {
      const v = num(readAttr(f.attributes, "TOTVAL"));
      return v != null && v > 0;
    })?.attributes ?? feats[0]?.attributes ?? null
  );
}

async function lookupShawneeKs(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Shawnee County KS Appraiser parcels (TOTVAL)";
  try {
    const attrs =
      (await queryShawneeKsByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(SHAWNEE_KS_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Shawnee County KS parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "TOTVAL"));
    const land = num(readAttr(attrs, "LDVAL"));
    const bldg = num(readAttr(attrs, "BLDGVAL"));
    const pid = readAttr(attrs, "PID") ?? readAttr(attrs, "QUICKREFID");
    const site = readAttr(attrs, "PADDRESS");
    const site2 = readAttr(attrs, "PADDRESS2");
    const idStr = pid != null ? String(pid).trim() : null;
    const marketUsd = market != null && market > 0 ? market : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Shawnee",
        regionCode: "KS",
        parcelId: idStr,
        situsAddress:
          site != null
            ? `${String(site).trim()}${site2 != null ? `, ${String(site2).trim()}` : ""}, KS`
                .replace(/\s+,/g, ",")
                .replace(/,\s*,/g, ",")
            : null,
        assessedUsd: marketUsd,
        taxableUsd: null,
        marketOrJustUsd: marketUsd,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: marketUsd,
            taxableUsd: null,
            marketOrJustUsd: marketUsd,
            taxAmountUsd: null,
            note:
              land != null || bldg != null
                ? `Land $${land?.toLocaleString() ?? "—"} · building $${bldg?.toLocaleString() ?? "—"} (Shawnee TOTVAL).`
                : "Shawnee County appraised total — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "ACRES")),
        landUse: (() => {
          const fn = readAttr(attrs, "LBCSFUNCTION");
          const act = readAttr(attrs, "LBCSACTIVITY");
          if (fn != null && String(fn).trim()) return String(fn).trim();
          if (act != null && String(act).trim()) return String(act).trim();
          return null;
        })(),
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.snco.us/ap/",
        imapLabel: idStr ? `Shawnee PID ${idStr}` : "Shawnee County Appraiser",
        method:
          "Address (PADDRESS) then point query on AppraisalDataPro MapServer/4 (LDVAL / BLDGVAL / TOTVAL; LBCSFUNCTION land-use).",
        disclaimer:
          "Shawnee TOTVAL is county appraised value for tax purposes — not a listing price or appraisal quote. Confirm with the Shawnee County Appraiser.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Shawnee County parcel request failed",
    };
  }
}

const DOUGLAS_NE_PARCELS_URL =
  "https://dcgis.org/server/rest/services/vector/SmartGov_Parcels/MapServer/0/query";

async function queryDouglasNeByAddress(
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
  const url = new URL(DOUGLAS_NE_PARCELS_URL);
  url.searchParams.set(
    "where",
    `TOTAL_VALU > 0 AND (UPPER(PROPERTY_A) LIKE '${safe}%' OR UPPER(PROPERTY_A) LIKE '%${safe}%')`,
  );
  url.searchParams.set(
    "outFields",
    "PIN,PROPERTY_A,LAND_VALUE,IMPROVEMEN,TOTAL_VALU,CLASS,BLDG_DESC,DCAACCTYPE",
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "TOTAL_VALU DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = json.features ?? [];
  return (
    feats.find((f) => {
      const v = num(readAttr(f.attributes, "TOTAL_VALU"));
      return v != null && v > 0;
    })?.attributes ?? feats[0]?.attributes ?? null
  );
}

async function lookupDouglasNe(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Douglas County NE Assessor SmartGov parcels (TOTAL_VALU)";
  try {
    const attrs =
      (await queryDouglasNeByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(DOUGLAS_NE_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Douglas County NE parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "TOTAL_VALU"));
    const land = num(readAttr(attrs, "LAND_VALUE"));
    const improv = num(readAttr(attrs, "IMPROVEMEN"));
    const pid = readAttr(attrs, "PIN");
    const site = readAttr(attrs, "PROPERTY_A");
    const idStr = pid != null ? String(pid).trim() : null;
    const marketUsd = market != null && market > 0 ? market : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Douglas",
        regionCode: "NE",
        parcelId: idStr,
        situsAddress: site != null ? `${String(site).trim()}, NE` : null,
        assessedUsd: marketUsd,
        taxableUsd: null,
        marketOrJustUsd: marketUsd,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: marketUsd,
            taxableUsd: null,
            marketOrJustUsd: marketUsd,
            taxAmountUsd: null,
            note:
              land != null || improv != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${improv?.toLocaleString() ?? "—"} (Douglas TOTAL_VALU).`
                : "Douglas County total value — educational, not a listing price.",
          },
        ],
        acres: null,
        landUse: (() => {
          const bldg = readAttr(attrs, "BLDG_DESC");
          if (bldg != null && String(bldg).trim()) return String(bldg).trim();
          const acct = readAttr(attrs, "DCAACCTYPE");
          if (acct != null && String(acct).trim()) return String(acct).trim();
          const cls = readAttr(attrs, "CLASS");
          return cls != null && String(cls).trim()
            ? `Class ${String(cls).trim()}`
            : null;
        })(),
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.douglascountyassessor.org/",
        imapLabel: idStr ? `Douglas PIN ${idStr}` : "Douglas County Assessor",
        method:
          "Address (PROPERTY_A) then point query on SmartGov_Parcels MapServer (TOTAL_VALU + CLASS/BLDG_DESC).",
        disclaimer:
          "Douglas TOTAL_VALU is for tax assessment — not a listing price or appraisal quote. Confirm with the Douglas County Assessor.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Douglas County parcel request failed",
    };
  }
}

const MINNEHAHA_SD_PARCELS_URL =
  "https://gis.minnehahacounty.gov/minnemap/rest/services/Equalization/AssessedValues/MapServer/0/query";

async function queryMinnehahaSdByAddress(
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
  const url = new URL(MINNEHAHA_SD_PARCELS_URL);
  url.searchParams.set(
    "where",
    `TOTAL > 0 AND (UPPER(FULL_ADDRE) LIKE '${safe}%' OR UPPER(FULL_ADDRE) LIKE '%${safe}%')`,
  );
  url.searchParams.set(
    "outFields",
    "TAG,MRRDID,FULL_ADDRE,TOTAL,AGVALUE,NAVALUE,MRALVL,MRABVL,TOTAL_ACRE,MRZON1",
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "TOTAL DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), {
    next: { revalidate: 86400 },
    headers: { "User-Agent": "ParcelFloodCheck/1.0 (educational; +https://florida-flood-brief.vercel.app)" },
  });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = json.features ?? [];
  return (
    feats.find((f) => {
      const v = num(readAttr(f.attributes, "TOTAL"));
      return v != null && v > 0;
    })?.attributes ?? feats[0]?.attributes ?? null
  );
}

async function lookupMinnehahaSd(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Minnehaha County SD Equalization AssessedValues (TOTAL)";
  try {
    const attrs =
      (await queryMinnehahaSdByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(MINNEHAHA_SD_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Minnehaha County SD parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "TOTAL"));
    const ag = num(readAttr(attrs, "AGVALUE"));
    const na = num(readAttr(attrs, "NAVALUE"));
    const pid = readAttr(attrs, "TAG") ?? readAttr(attrs, "MRRDID");
    const site = readAttr(attrs, "FULL_ADDRE");
    const idStr = pid != null ? String(pid).trim() : null;
    const marketUsd = market != null && market > 0 ? market : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Minnehaha",
        regionCode: "SD",
        parcelId: idStr,
        situsAddress: site != null ? `${String(site).trim()}, SD` : null,
        assessedUsd: marketUsd,
        taxableUsd: null,
        marketOrJustUsd: marketUsd,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: marketUsd,
            taxableUsd: null,
            marketOrJustUsd: marketUsd,
            taxAmountUsd: null,
            note:
              ag != null || na != null
                ? `Ag $${ag?.toLocaleString() ?? "—"} · non-ag $${na?.toLocaleString() ?? "—"} (Minnehaha TOTAL).`
                : "Minnehaha assessed total — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "TOTAL_ACRE")),
        landUse: (() => {
          const z = readAttr(attrs, "MRZON1");
          if (z == null) return null;
          const s = String(z).trim();
          return s ? `Zoning ${s}` : null;
        })(),
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.minnehahacounty.gov/dept/eq/eq.php",
        imapLabel: idStr ? `Minnehaha TAG ${idStr}` : "Minnehaha County Equalization",
        method:
          "Address (FULL_ADDRE) then point query on Equalization/AssessedValues MapServer (TOTAL / AGVALUE / NAVALUE; MRZON1 zoning as land-use).",
        disclaimer:
          "Minnehaha assessed values are for tax equalization — not a listing price or appraisal. Confirm with Minnehaha County Equalization.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Minnehaha County parcel request failed",
    };
  }
}

const MONTANA_CADASTRAL_URL =
  "https://gis.dnrc.mt.gov/arcgis/rest/services/DNRALL/Cadastral/FeatureServer/0/query";

async function queryMontanaByAddress(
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
  const url = new URL(MONTANA_CADASTRAL_URL);
  url.searchParams.set(
    "where",
    `TotalValue > 0 AND (UPPER(AddressLine1) LIKE '${safe}%' OR UPPER(AddressLine1) LIKE '%${safe}%')`,
  );
  url.searchParams.set(
    "outFields",
    "PARCELID,AddressLine1,CityStateZip,TotalValue,TotalLandValue,TotalBuildingValue,TaxYear,COUNTYCD,TotalAcres,PropType",
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "TotalValue DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = json.features ?? [];
  return (
    feats.find((f) => {
      const v = num(readAttr(f.attributes, "TotalValue"));
      return v != null && v > 0;
    })?.attributes ?? feats[0]?.attributes ?? null
  );
}

async function lookupMontanaCadastral(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Montana DNRC cadastral (TotalValue)";
  try {
    const attrs =
      (await queryMontanaByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(MONTANA_CADASTRAL_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Montana cadastral parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "TotalValue"));
    const land = num(readAttr(attrs, "TotalLandValue"));
    const bldg = num(readAttr(attrs, "TotalBuildingValue"));
    const year = num(readAttr(attrs, "TaxYear"));
    const pid = readAttr(attrs, "PARCELID");
    const site = readAttr(attrs, "AddressLine1");
    const cityZip = readAttr(attrs, "CityStateZip");
    const idStr = pid != null ? String(pid).trim() : null;
    const marketUsd = market != null && market > 0 ? market : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Montana",
        regionCode: "MT",
        parcelId: idStr,
        situsAddress:
          site != null
            ? `${String(site).trim()}${cityZip != null ? `, ${String(cityZip).trim()}` : ""}, MT`
                .replace(/\s+,/g, ",")
                .replace(/,\s*,/g, ",")
            : null,
        assessedUsd: marketUsd,
        taxableUsd: null,
        marketOrJustUsd: marketUsd,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: year != null ? Math.trunc(year) : null,
        history: [
          {
            year: year != null ? Math.trunc(year) : null,
            assessedUsd: marketUsd,
            taxableUsd: null,
            marketOrJustUsd: marketUsd,
            taxAmountUsd: null,
            note:
              land != null || bldg != null
                ? `Land $${land?.toLocaleString() ?? "—"} · building $${bldg?.toLocaleString() ?? "—"} (MT TotalValue).`
                : "Montana cadastral TotalValue — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "TotalAcres")),
        landUse: (() => {
          const propType = readAttr(attrs, "PropType");
          return propType != null && String(propType).trim()
            ? String(propType).trim()
            : null;
        })(),
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://svc.mt.gov/msl/mtcadastral/",
        imapLabel: idStr ? `MT parcel ${idStr}` : "Montana Cadastral",
        method:
          "Address (AddressLine1) then point query on DNRC DNRALL/Cadastral FeatureServer (TotalLandValue / TotalBuildingValue / TotalValue).",
        disclaimer:
          "Montana cadastral values come from DOR ORION snapshots — not a listing price or appraisal. Confirm with the county or MT Department of Revenue.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Montana cadastral request failed",
    };
  }
}

const WYOMING_PARCELS_URL =
  "https://services3.arcgis.com/r0iJ85SKZ4zAzz3P/arcgis/rest/services/Wyoming_Parcels_for_2026/FeatureServer/0/query";

async function queryWyomingByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const street = address
    .split(",")[0]
    ?.trim()
    .toUpperCase()
    .replace(/\./g, "")
    .replace(/\s+/g, " ");
  if (!street || street.length < 5) return null;
  // WY locationad often has doubled spaces; normalize query with flexible LIKE stem.
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const tokens = parts.name.split(" ").filter((t) => !/^[NSEW]$/.test(t));
  const stem = (tokens[0] || "").replace(/'/g, "''");
  if (!stem) return null;
  const url = new URL(WYOMING_PARCELS_URL);
  url.searchParams.set(
    "where",
    `actualvalu > 0 AND UPPER(locationad) LIKE '${parts.num}%${stem}%'`,
  );
  url.searchParams.set(
    "outFields",
    "parcelnb,accountno,jurisdicti,locationad,actualvalu,assessedva,taxyear,landgrossa",
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "actualvalu DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = json.features ?? [];
  return (
    feats.find((f) => {
      const v = num(readAttr(f.attributes, "actualvalu"));
      return v != null && v > 0;
    })?.attributes ?? feats[0]?.attributes ?? null
  );
}

const HI_ALL_PARCELS_URL =
  "https://services.arcgis.com/tNJpAOha4mODLkXz/arcgis/rest/services/All_Parcels/FeatureServer/0/query";
const HI_LEGDAT_ADDRESS_URL =
  "https://services.arcgis.com/tNJpAOha4mODLkXz/arcgis/rest/services/LEGDAT_ADDRESS/FeatureServer/1/query";
const HI_ASMTGIS_URL =
  "https://services.arcgis.com/tNJpAOha4mODLkXz/arcgis/rest/services/CadastralTables/FeatureServer/9/query";
const HI_FULL_ADDRESS_URL =
  "https://services.arcgis.com/tNJpAOha4mODLkXz/arcgis/rest/services/Full_Address/FeatureServer/29/query";
const HI_ZONING_URL =
  "https://services.arcgis.com/tNJpAOha4mODLkXz/arcgis/rest/services/Zoning/FeatureServer/0/query";
const EBR_ZONING_URL =
  "https://maps.brla.gov/gis/rest/services/Cadastral/Zoning/MapServer/0/query";
const HINDS_JACKSON_EXLU_URL =
  "https://gis.cmpdd.org/arcgis/rest/services/Hosted/City_of_Jackson_Feature_Layer/FeatureServer/19/query";
const WY_LARAMIE_ZONING_URL =
  "https://maps.laramiecounty.com/arcgis/rest/services/features/CommonFeatures/FeatureServer/10/query";

async function landUseFromZoningOverlay(
  queryUrl: string,
  lat: number,
  lng: number,
  pick: (attrs: Record<string, unknown>) => string | null,
  opts?: { insecureTls?: boolean },
): Promise<string | null> {
  try {
    const attrs = await queryArcGisPoint<Record<string, unknown>>(
      queryUrl,
      lat,
      lng,
      opts,
    );
    if (!attrs) return null;
    const label = pick(attrs);
    return label && label.trim() ? label.trim() : null;
  } catch {
    return null;
  }
}

function pickJacksonExlu(attrs: Record<string, unknown>): string | null {
  const exlu = readAttr(attrs, "exlu2019");
  const bldg = readAttr(attrs, "bm_bld_typ");
  const useCod = readAttr(attrs, "lv_use_cod");
  const zone = readAttr(attrs, "zoneclass");
  if (exlu != null && String(exlu).trim()) return String(exlu).trim();
  if (bldg != null && String(bldg).trim()) return `Building ${String(bldg).trim()}`;
  if (useCod != null && String(useCod).trim()) return `Use code ${String(useCod).trim()}`;
  if (zone != null && String(zone).trim()) return `Zoning ${String(zone).trim()}`;
  return null;
}

async function queryHindsJacksonExluByAddress(
  address: string,
): Promise<string | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const tokens = parts.name
    .split(" ")
    .map((t) => t.trim())
    .filter(
      (t) =>
        t &&
        !/^(AVE|AVENUE|ST|STREET|RD|ROAD|BLVD|DR|DRIVE|LN|LANE|HWY|WAY|CT|PL|PLACE|CIR|MS|MISSISSIPPI|JACKSON)$/.test(
          t,
        ),
    );
  const stem = (tokens[0] || "").replace(/'/g, "''");
  if (!stem || !/^\d+$/.test(parts.num)) return null;
  const url = new URL(HINDS_JACKSON_EXLU_URL);
  url.searchParams.set(
    "where",
    `loc_num LIKE '%${parts.num}%' AND UPPER(loc_alpha) LIKE '%${stem}%'`,
  );
  url.searchParams.set(
    "outFields",
    "exlu2019,bm_bld_typ,lv_use_cod,zoneclass,loc_num,loc_alpha",
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("f", "json");
  try {
    const json = await fetchArcGisJson<{
      features?: Array<{ attributes: Record<string, unknown> }>;
    }>(url.toString(), { insecureTls: true });
    for (const f of json.features ?? []) {
      const label = pickJacksonExlu(f.attributes);
      if (label) return label;
    }
  } catch {
    return null;
  }
  return null;
}

function normalizeHiTmk(raw: unknown): string | null {
  if (raw == null) return null;
  const digits = String(raw).replace(/\D/g, "");
  if (digits.length >= 8) return digits.slice(-8);
  if (digits.length > 0) return digits.padStart(8, "0");
  return null;
}

async function queryHiAsmtByTmk(
  tmk: string,
): Promise<Record<string, unknown> | null> {
  const safe = tmk.replace(/'/g, "''");
  const url = new URL(HI_ASMTGIS_URL);
  url.searchParams.set("where", `tmk='${safe}'`);
  url.searchParams.set("outFields", "*");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "tnettaxval DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = json.features ?? [];
  const valued = feats.find((f) => {
    const net = num(readAttr(f.attributes, "tnettaxval"));
    const land = num(readAttr(f.attributes, "landvalue"));
    const bldg = num(readAttr(f.attributes, "buildingvalue"));
    const sum = (land ?? 0) + (bldg ?? 0);
    return (net != null && net > 0) || sum > 0;
  });
  return valued?.attributes ?? feats[0]?.attributes ?? null;
}

async function queryHiLegdatTmks(address: string): Promise<string[]> {
  const parts = parseStreetParts(address);
  if (!parts) return [];
  const tokens = parts.name
    .split(" ")
    .map((t) => t.trim())
    .filter((t) => t && !/^(AVE|AVENUE|ST|STREET|RD|ROAD|BLVD|DR|DRIVE|LN|LANE|HWY|WAY|CT|PL|PLACE|CIR|HI|HAWAII|HONOLULU)$/.test(t));
  const stem = (tokens[0] || "").replace(/'/g, "''");
  if (!stem || !/^\d+$/.test(parts.num)) return [];
  const url = new URL(HI_LEGDAT_ADDRESS_URL);
  url.searchParams.set(
    "where",
    `adrno=${parts.num} AND UPPER(adrstr) LIKE '%${stem}%'`,
  );
  url.searchParams.set("outFields", "tmk,parid,merged_address,adrno,adrstr");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "12");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return [];
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const tmks: string[] = [];
  for (const f of json.features ?? []) {
    const tmk = normalizeHiTmk(readAttr(f.attributes, "tmk"));
    if (tmk && !tmks.includes(tmk)) tmks.push(tmk);
  }
  return tmks;
}

async function queryHiFullAddressPoint(
  address: string,
): Promise<{ lat: number; lng: number } | null> {
  const street = address
    .split(",")[0]
    ?.trim()
    .toUpperCase()
    .replace(/\./g, "")
    .replace(/\s+/g, " ");
  if (!street || street.length < 5) return null;
  const safe = street.replace(/'/g, "''");
  const url = new URL(HI_FULL_ADDRESS_URL);
  url.searchParams.set("where", `UPPER(fulladdr) LIKE '${safe}%'`);
  url.searchParams.set("outFields", "fulladdr");
  url.searchParams.set("returnGeometry", "true");
  url.searchParams.set("outSR", "4326");
  url.searchParams.set("resultRecordCount", "1");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ geometry?: { x?: number; y?: number } }>;
  };
  const g = json.features?.[0]?.geometry;
  if (g && typeof g.x === "number" && typeof g.y === "number") {
    return { lat: g.y, lng: g.x };
  }
  return null;
}

async function queryHiParcelTmkAtPoint(
  lat: number,
  lng: number,
): Promise<{ tmk: string; attrs: Record<string, unknown> } | null> {
  const attrs = await queryArcGisPoint<Record<string, unknown>>(
    HI_ALL_PARCELS_URL,
    lat,
    lng,
  );
  if (!attrs) return null;
  const tmk = normalizeHiTmk(readAttr(attrs, "tmk"));
  if (!tmk) return null;
  return { tmk, attrs };
}

async function lookupHonoluluHi(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Honolulu County ASMTGIS (landvalue + buildingvalue via TMK)";
  try {
    let tmk: string | null = null;
    let parcelAttrs: Record<string, unknown> | null = null;
    let situs: string | null = null;
    let method =
      "Point query All_Parcels → ASMTGIS (CadastralTables/9) by TMK.";

    const legdatTmks = await queryHiLegdatTmks(address);
    if (legdatTmks.length > 0) {
      method =
        "LEGDAT_ADDRESS (adrno/adrstr) → ASMTGIS (CadastralTables/9) by TMK.";
      let best: { tmk: string; asmt: Record<string, unknown>; net: number } | null =
        null;
      for (const candidate of legdatTmks) {
        const asmt = await queryHiAsmtByTmk(candidate);
        if (!asmt) continue;
        const land = num(readAttr(asmt, "landvalue")) ?? 0;
        const bldg = num(readAttr(asmt, "buildingvalue")) ?? 0;
        const net =
          num(readAttr(asmt, "tnettaxval")) ?? (land > 0 || bldg > 0 ? land + bldg : 0);
        if (!best || net > best.net) best = { tmk: candidate, asmt, net };
      }
      if (best) {
        tmk = best.tmk;
        const asmt = best.asmt;
        const land = num(readAttr(asmt, "landvalue"));
        const bldg = num(readAttr(asmt, "buildingvalue"));
        const market =
          num(readAttr(asmt, "tnettaxval")) ??
          (land != null || bldg != null ? (land ?? 0) + (bldg ?? 0) : null);
        const year = num(readAttr(asmt, "taxyr"));
        const parid = readAttr(asmt, "parid");
        const idStr = tmk;
        situs = address.split(",")[0]?.trim() || null;
        const zoningLandUse = await landUseFromZoningOverlay(
          HI_ZONING_URL,
          lat,
          lng,
          (z) => {
            const desc = readAttr(z, "zoning_description");
            const label = readAttr(z, "zoning_label");
            const cls = readAttr(z, "zone_class");
            if (desc != null && String(desc).trim()) return String(desc).trim();
            if (label != null && String(label).trim()) return String(label).trim();
            if (cls != null && String(cls).trim()) return String(cls).trim();
            return null;
          },
        );
        return {
          status: "ok",
          source,
          data: {
            county: "Honolulu",
            regionCode: "HI",
            parcelId: idStr,
            situsAddress: situs ? `${situs}, HI` : null,
            assessedUsd: market != null && market > 0 ? market : null,
            taxableUsd: null,
            marketOrJustUsd: market != null && market > 0 ? market : null,
            taxAmountUsd: null,
            taxAmountEstimated: false,
            valuationYear: year != null && Number.isFinite(year) ? Math.trunc(year) : null,
            history: [
              {
                year: year != null && Number.isFinite(year) ? Math.trunc(year) : null,
                assessedUsd: market != null && market > 0 ? market : null,
                taxableUsd: null,
                marketOrJustUsd: market != null && market > 0 ? market : null,
                taxAmountUsd: null,
                note: "Honolulu ASMTGIS landvalue+buildingvalue / tnettaxval — educational, not a listing price.",
              },
            ],
            acres: null,
            landUse: zoningLandUse,
            yearBuilt: null,
            livingAreaSqft: null,
            lastSalePriceUsd: null,
            lastSaleDate: null,
            deedBook: null,
            deedPage: null,
            imapUrl: parid
              ? `https://qpublic.schneidercorp.com/Application.aspx?AppID=1045&LayerID=23618&PageTypeID=4&PageID=9951&KeyValue=${encodeURIComponent(String(parid))}`
              : "https://qpublic.schneidercorp.com/Application.aspx?AppID=1045&LayerID=23618&PageTypeID=2&PageID=9947",
            imapLabel: idStr ? `HI TMK ${idStr}` : "Honolulu qPublic",
            method: `${method} Honolulu Zoning overlay for land-use.`,
            disclaimer:
              "Honolulu County Real Property Assessment values are for property tax — not a listing price or appraisal. Confirm on qPublic.",
          ownerName: pickOwnerName(asmt as Record<string, unknown>),
          legalDescription: pickLegalDescription(asmt as Record<string, unknown>),
          },
        };
      }
    }

    const addrPoint = await queryHiFullAddressPoint(address);
    const point = addrPoint ?? { lat, lng };
    if (addrPoint) {
      method =
        "Full_Address point → All_Parcels TMK → ASMTGIS (CadastralTables/9).";
    }
    const parcel = await queryHiParcelTmkAtPoint(point.lat, point.lng);
    if (parcel) {
      tmk = parcel.tmk;
      parcelAttrs = parcel.attrs;
    }
    if (!tmk) {
      return {
        status: "unavailable",
        source,
        note: "No Honolulu parcel TMK matched this address/point.",
      };
    }
    const asmt = await queryHiAsmtByTmk(tmk);
    if (!asmt) {
      return {
        status: "unavailable",
        source,
        note: `Parcel TMK ${tmk} found but ASMTGIS values unavailable.`,
      };
    }
    const land = num(readAttr(asmt, "landvalue"));
    const bldg = num(readAttr(asmt, "buildingvalue"));
    const market =
      num(readAttr(asmt, "tnettaxval")) ??
      (land != null || bldg != null ? (land ?? 0) + (bldg ?? 0) : null);
    const year = num(readAttr(asmt, "taxyr"));
    const parid = readAttr(asmt, "parid");
    const acres = num(readAttr(parcelAttrs, "rec_area_ac"));
    return {
      status: "ok",
      source,
      data: {
        county: "Honolulu",
        regionCode: "HI",
        parcelId: tmk,
        situsAddress: situs
          ? `${situs}, HI`
          : address.split(",")[0]
            ? `${address.split(",")[0]!.trim()}, HI`
            : null,
        assessedUsd: market != null && market > 0 ? market : null,
        taxableUsd: null,
        marketOrJustUsd: market != null && market > 0 ? market : null,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: year != null && Number.isFinite(year) ? Math.trunc(year) : null,
        history: [
          {
            year: year != null && Number.isFinite(year) ? Math.trunc(year) : null,
            assessedUsd: market != null && market > 0 ? market : null,
            taxableUsd: null,
            marketOrJustUsd: market != null && market > 0 ? market : null,
            taxAmountUsd: null,
            note: "Honolulu ASMTGIS landvalue+buildingvalue / tnettaxval — educational, not a listing price.",
          },
        ],
        acres: acres != null && acres > 0 ? acres : null,
        landUse: await landUseFromZoningOverlay(HI_ZONING_URL, point.lat, point.lng, (z) => {
          const desc = readAttr(z, "zoning_description");
          const label = readAttr(z, "zoning_label");
          const cls = readAttr(z, "zone_class");
          if (desc != null && String(desc).trim()) return String(desc).trim();
          if (label != null && String(label).trim()) return String(label).trim();
          if (cls != null && String(cls).trim()) return String(cls).trim();
          return null;
        }),
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: parid
          ? `https://qpublic.schneidercorp.com/Application.aspx?AppID=1045&LayerID=23618&PageTypeID=4&PageID=9951&KeyValue=${encodeURIComponent(String(parid))}`
          : "https://qpublic.schneidercorp.com/Application.aspx?AppID=1045&LayerID=23618&PageTypeID=2&PageID=9947",
        imapLabel: `HI TMK ${tmk}`,
        method: `${method} Honolulu Zoning overlay for land-use.`,
        disclaimer:
          "Honolulu County Real Property Assessment values are for property tax — not a listing price or appraisal. Confirm on qPublic.",
      ownerName: pickOwnerName(asmt as Record<string, unknown>),
      legalDescription: pickLegalDescription(asmt as Record<string, unknown>),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Honolulu parcel request failed",
    };
  }
}

const KANAWHA_WV_PARCELS_URL =
  "https://kanawhacountyassessorgis.com/server/rest/services/Parcel_Line_Layer/MapServer/1/query";

async function queryKanawhaWvByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const tokens = parts.name
    .split(" ")
    .map((t) => t.trim())
    .filter(
      (t) =>
        t &&
        !/^(AVE|AVENUE|ST|STREET|RD|ROAD|BLVD|DR|DRIVE|LN|LANE|HWY|WAY|CT|PL|PLACE|CIR|WV|WEST|VIRGINIA|CHARLESTON)$/.test(
          t,
        ),
    );
  const stem = (tokens[0] || "").replace(/'/g, "''");
  if (!stem || !/^\d+$/.test(parts.num)) return null;
  const url = new URL(KANAWHA_WV_PARCELS_URL);
  url.searchParams.set(
    "where",
    `(UPPER(Prop_Location) LIKE '${parts.num} %${stem}%' OR UPPER(Street_Address) LIKE '${parts.num} %${stem}%' OR UPPER(Prop_Location) LIKE '%${parts.num} %${stem}%')`,
  );
  url.searchParams.set("outFields", "*");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "Total_Appraised DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = (json.features ?? []).filter((f) => {
    const v = num(readAttr(f.attributes, "Total_Appraised"));
    return v != null && v > 0;
  });
  return feats[0]?.attributes ?? null;
}

async function lookupKanawhaWv(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Kanawha County WV Assessor Tax_Parcels (Total_Appraised)";
  try {
    const attrs =
      (await queryKanawhaWvByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(KANAWHA_WV_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Kanawha County parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "Total_Appraised"));
    const pid = readAttr(attrs, "PARID") ?? readAttr(attrs, "Account");
    const site =
      readAttr(attrs, "Prop_Location") ?? readAttr(attrs, "Street_Address");
    const sale = readAttr(attrs, "Last_Sales_Date");
    const idStr = pid != null ? String(pid).replace(/\s+/g, " ").trim() : null;
    const marketUsd = market != null && market > 0 ? market : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Kanawha",
        regionCode: "WV",
        parcelId: idStr,
        situsAddress: site != null ? `${String(site).replace(/\s+/g, " ").trim()}, WV` : null,
        assessedUsd: marketUsd,
        taxableUsd: null,
        marketOrJustUsd: marketUsd,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: marketUsd,
            taxableUsd: null,
            marketOrJustUsd: marketUsd,
            taxAmountUsd: null,
            note: "Kanawha Total_Appraised (land+building+mineral) — educational, not a listing price.",
          },
        ],
        acres: null,
        landUse: readAttr(attrs, "Land_Use") != null ? String(readAttr(attrs, "Land_Use")) : null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: sale != null ? String(sale) : null,
        deedBook: readAttr(attrs, "Deed_Book") != null ? String(readAttr(attrs, "Deed_Book")) : null,
        deedPage: readAttr(attrs, "Deed_Page") != null ? String(readAttr(attrs, "Deed_Page")) : null,
        imapUrl: "https://kanawhacountyassessorgis.com/portal/apps/experiencebuilder/experience/?id=90f2f9462a4c4812b814577fdf6e7565",
        imapLabel: idStr ? `Kanawha PARID ${idStr}` : "Kanawha Assessor GIS",
        method:
          "Prop_Location/Street_Address then point query on Kanawha Parcel_Line_Layer Tax_Parcels (Total_Appraised).",
        disclaimer:
          "Kanawha County Assessor appraised values are for property tax — not a listing price or appraisal. Confirm with the Assessor.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Kanawha parcel request failed",
    };
  }
}

const BOONE_KY_PARCELS_URL =
  "https://services1.arcgis.com/kleO5B3qko1eLO4Z/arcgis/rest/services/Tax_Parcels/FeatureServer/0/query";

async function queryBooneKyByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const tokens = parts.name
    .split(" ")
    .map((t) => t.trim())
    .filter(
      (t) =>
        t &&
        !/^(AVE|AVENUE|ST|STREET|RD|ROAD|BLVD|DR|DRIVE|LN|LANE|HWY|WAY|CT|PL|PLACE|CIR|KY|KENTUCKY|FLORENCE|BURLINGTON|UNION|HEBRON)$/.test(
          t,
        ),
    );
  const stem = (tokens[0] || "").replace(/'/g, "''");
  if (!stem || !/^\d+$/.test(parts.num)) return null;
  const url = new URL(BOONE_KY_PARCELS_URL);
  url.searchParams.set(
    "where",
    `SITENUM='${parts.num}' AND UPPER(STREETNAME) LIKE '%${stem}%'`,
  );
  url.searchParams.set("outFields", "*");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "ASSESSVALU DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = (json.features ?? []).filter((f) => {
    const v = num(readAttr(f.attributes, "ASSESSVALU"));
    return v != null && v > 0;
  });
  if (feats.length === 0) {
    // Fallback: SITEADD1 contains full situs
    const url2 = new URL(BOONE_KY_PARCELS_URL);
    url2.searchParams.set(
      "where",
      `UPPER(SITEADD1) LIKE '${parts.num} %${stem}%'`,
    );
    url2.searchParams.set("outFields", "*");
    url2.searchParams.set("returnGeometry", "false");
    url2.searchParams.set("resultRecordCount", "8");
    url2.searchParams.set("orderByFields", "ASSESSVALU DESC");
    url2.searchParams.set("f", "json");
    const res2 = await fetch(url2.toString(), { next: { revalidate: 86400 } });
    if (!res2.ok) return null;
    const json2 = (await res2.json()) as {
      features?: Array<{ attributes: Record<string, unknown> }>;
    };
    const feats2 = (json2.features ?? []).filter((f) => {
      const v = num(readAttr(f.attributes, "ASSESSVALU"));
      return v != null && v > 0;
    });
    return feats2[0]?.attributes ?? null;
  }
  return feats[0]?.attributes ?? null;
}

async function lookupBooneKy(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Boone County KY PVA Tax_Parcels (ASSESSVALU)";
  try {
    const attrs =
      (await queryBooneKyByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(BOONE_KY_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Boone County PVA parcel matched this address/point.",
      };
    }
    const assessed = num(readAttr(attrs, "ASSESSVALU"));
    const pid = readAttr(attrs, "PIDN");
    const site = readAttr(attrs, "SITEADD1");
    const city = readAttr(attrs, "SITEPOST");
    const sale = num(readAttr(attrs, "SALEPRICE1"));
    const saleDate = readAttr(attrs, "SALEDATE1");
    const deed = readAttr(attrs, "DEEDBKPG1");
    const acres = num(readAttr(attrs, "GMDACRE"));
    const idStr = pid != null ? String(pid).trim() : null;
    const assessedUsd = assessed != null && assessed > 0 ? assessed : null;
    const situs =
      site != null
        ? `${String(site).replace(/\s+/g, " ").trim()}${city != null ? `, ${String(city).trim()}` : ""}, KY`
        : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Boone",
        regionCode: "KY",
        parcelId: idStr,
        situsAddress: situs,
        assessedUsd,
        taxableUsd: null,
        marketOrJustUsd: assessedUsd,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd,
            taxableUsd: null,
            marketOrJustUsd: assessedUsd,
            taxAmountUsd: null,
            note: "Boone County PVA ASSESSVALU — educational, not a listing price.",
          },
        ],
        acres: acres != null && acres > 0 ? acres : null,
        landUse: (() => {
          const assessType = readAttr(attrs, "ASSESSTYPE");
          const zoning = readAttr(attrs, "ZONINGTX");
          if (assessType != null && String(assessType).trim()) {
            return String(assessType).trim();
          }
          if (zoning != null && String(zoning).trim()) {
            return `Zoning ${String(zoning).trim()}`;
          }
          return null;
        })(),
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: sale != null && sale > 1 ? sale : null,
        lastSaleDate: saleDate != null ? String(saleDate) : null,
        deedBook: deed != null ? String(deed) : null,
        deedPage: null,
        imapUrl: "https://www.boonecountypva.com/",
        imapLabel: idStr ? `Boone PIDN ${idStr}` : "Boone County PVA",
        method:
          "SITENUM/STREETNAME (or SITEADD1) then point query on Boone Tax_Parcels FeatureServer (ASSESSVALU; ASSESSTYPE land-use).",
        disclaimer:
          "Boone County PVA assessed values are for property tax — not a listing price or appraisal. Confirm with the PVA.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Boone County PVA request failed",
    };
  }
}

const FARGO_ND_PARCELS_URL =
  "https://gis.cityoffargo.com/arcgis/rest/services/Basemap/FargoParcels/FeatureServer/0/query";

async function queryFargoNdByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts || !/^\d+$/.test(parts.num)) return null;
  const tokens = parts.name
    .split(" ")
    .map((t) => t.trim())
    .filter(
      (t) =>
        t &&
        !/^(AVE|AVENUE|ST|STREET|RD|ROAD|BLVD|DR|DRIVE|LN|LANE|HWY|WAY|CT|PL|PLACE|CIR|ND|NORTH|DAKOTA|FARGO|N|S|E|W)$/.test(
          t,
        ),
    );
  const stem = (tokens[0] || "").replace(/'/g, "''");
  if (!stem) return null;
  const url = new URL(FARGO_ND_PARCELS_URL);
  url.searchParams.set(
    "where",
    `UPPER(LandAddr) LIKE '${parts.num} %${stem}%'`,
  );
  url.searchParams.set("outFields", "*");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "TotalValue DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = (json.features ?? []).filter((f) => {
    const v = num(readAttr(f.attributes, "TotalValue"));
    return v != null && v > 0;
  });
  return feats[0]?.attributes ?? null;
}

async function lookupFargoNd(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "City of Fargo parcels (TotalValue / LandValue+BldgValue)";
  try {
    const attrs =
      (await queryFargoNdByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(FARGO_ND_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Fargo parcel matched this address/point.",
      };
    }
    const total = num(readAttr(attrs, "TotalValue"));
    const land = num(readAttr(attrs, "LandValue"));
    const bldg = num(readAttr(attrs, "BldgValue"));
    const market =
      total != null && total > 0
        ? total
        : land != null || bldg != null
          ? (land ?? 0) + (bldg ?? 0)
          : null;
    const pid = readAttr(attrs, "ParcelNo") ?? readAttr(attrs, "GISPIN");
    const site = readAttr(attrs, "LandAddr");
    const idStr = pid != null ? String(pid).trim() : null;
    const marketUsd = market != null && market > 0 ? market : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Cass",
        regionCode: "ND",
        parcelId: idStr,
        situsAddress: site != null ? `${String(site).replace(/\s+/g, " ").trim()}, Fargo, ND` : null,
        assessedUsd: marketUsd,
        taxableUsd: null,
        marketOrJustUsd: marketUsd,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: marketUsd,
            taxableUsd: null,
            marketOrJustUsd: marketUsd,
            taxAmountUsd: null,
            note: "Fargo TotalValue (LandValue+BldgValue) — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "ACRES")),
        landUse: (() => {
          const useDesc = readAttr(attrs, "UseCodeDesc");
          if (useDesc != null && String(useDesc).trim()) return String(useDesc).trim();
          const typeDesc = readAttr(attrs, "TypeDesc");
          if (typeDesc != null && String(typeDesc).trim()) return String(typeDesc).trim();
          const landDes = readAttr(attrs, "LandUseDesignation");
          return landDes != null && String(landDes).trim()
            ? String(landDes).trim()
            : null;
        })(),
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://gis.cityoffargo.com/",
        imapLabel: idStr ? `Fargo parcel ${idStr}` : "Fargo parcels",
        method:
          "LandAddr then point query on City of Fargo Basemap/FargoParcels FeatureServer (TotalValue).",
        disclaimer:
          "Fargo/Cass assessor values are for property tax — not a listing price or appraisal. Confirm with the City Assessor.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Fargo parcel request failed",
    };
  }
}

const ME_PARCELS_POLY_URL =
  "https://services1.arcgis.com/RbMX0mRVOFNTdLzd/arcgis/rest/services/Maine_Parcels_Organized_Towns/FeatureServer/10/query";
const ME_PARCELS_ADB_URL =
  "https://services1.arcgis.com/RbMX0mRVOFNTdLzd/arcgis/rest/services/Maine_Parcels_Organized_Towns/FeatureServer/9/query";

async function queryMeAdbByKeys(
  geocode: string,
  mapBkLot: string,
): Promise<Record<string, unknown> | null> {
  const g = geocode.replace(/'/g, "''");
  const m = mapBkLot.replace(/'/g, "''");
  const url = new URL(ME_PARCELS_ADB_URL);
  url.searchParams.set("where", `GEOCODE='${g}' AND MAP_BK_LOT='${m}'`);
  url.searchParams.set("outFields", "*");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "4");
  url.searchParams.set("orderByFields", "BLDG_VAL DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = json.features ?? [];
  const valued = feats.find((f) => {
    const land = num(readAttr(f.attributes, "LAND_VAL")) ?? 0;
    const bldg = num(readAttr(f.attributes, "BLDG_VAL")) ?? 0;
    return land > 0 || bldg > 0;
  });
  return valued?.attributes ?? feats[0]?.attributes ?? null;
}

async function queryMeParcelPolyByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts || !/^\d+$/.test(parts.num)) return null;
  const tokens = parts.name
    .split(" ")
    .map((t) => t.trim())
    .filter(
      (t) =>
        t &&
        !/^(AVE|AVENUE|ST|STREET|RD|ROAD|BLVD|DR|DRIVE|LN|LANE|HWY|WAY|CT|PL|PLACE|CIR|ME|MAINE|PORTLAND)$/.test(
          t,
        ),
    );
  const stem = (tokens[0] || "").replace(/'/g, "''");
  if (!stem) return null;
  // PROP_LOC often zero-pads house numbers (e.g. 00396 CONGRESS ST)
  const url = new URL(ME_PARCELS_POLY_URL);
  url.searchParams.set(
    "where",
    `UPPER(PROP_LOC) LIKE '%${parts.num} %${stem}%' OR UPPER(PROP_LOC) LIKE '%${parts.num.padStart(5, "0")} %${stem}%'`,
  );
  url.searchParams.set("outFields", "*");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = json.features ?? [];
  const want = parts.num;
  const ranked = [...feats].sort((a, b) => {
    const sa = String(a.attributes.PROP_LOC ?? "").toUpperCase();
    const sb = String(b.attributes.PROP_LOC ?? "").toUpperCase();
    const score = (s: string) => {
      const m = s.match(/^0*(\d+)/);
      return m && m[1] === want && s.includes(stem) ? 0 : 1;
    };
    return score(sa) - score(sb);
  });
  return ranked[0]?.attributes ?? null;
}

async function lookupMaineOrganizedTowns(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Maine GeoLibrary Organized Towns ADB (LAND_VAL+BLDG_VAL)";
  try {
    const poly =
      (await queryMeParcelPolyByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(ME_PARCELS_POLY_URL, lat, lng));
    if (!poly) {
      return {
        status: "unavailable",
        source,
        note: "No Maine organized-town parcel matched this address/point.",
      };
    }
    const geocode = readAttr(poly, "GEOCODE");
    const mapBkLot = readAttr(poly, "MAP_BK_LOT");
    const stateId = readAttr(poly, "STATE_ID");
    const town = readAttr(poly, "TOWN");
    const county = readAttr(poly, "COUNTY");
    const site = readAttr(poly, "PROP_LOC");
    if (geocode == null || mapBkLot == null) {
      return {
        status: "unavailable",
        source,
        note: "Maine parcel keys missing for ADB value join.",
      };
    }
    const adb = await queryMeAdbByKeys(String(geocode), String(mapBkLot));
    if (!adb) {
      return {
        status: "unavailable",
        source,
        note: "Maine parcel found but assessor ADB values unavailable for this town.",
      };
    }
    const land = num(readAttr(adb, "LAND_VAL"));
    const bldg = num(readAttr(adb, "BLDG_VAL"));
    const market =
      land != null || bldg != null ? (land ?? 0) + (bldg ?? 0) : null;
    const marketUsd = market != null && market > 0 ? market : null;
    const idStr =
      stateId != null
        ? String(stateId).trim()
        : `${String(geocode)}_${String(mapBkLot)}`.trim();
    const sale = num(readAttr(adb, "LS_PRICE"));
    const acresRaw = num(readAttr(adb, "LOT_SIZE"));
    const lotUnits = readAttr(adb, "LOT_UNITS");
    const acres =
      acresRaw != null && acresRaw > 0
        ? String(lotUnits ?? "").toUpperCase().includes("SF") ||
          String(lotUnits ?? "") === "0"
          ? acresRaw / 43560
          : acresRaw
        : null;
    return {
      status: "ok",
      source,
      data: {
        county: county != null ? String(county) : "Maine",
        regionCode: "ME",
        parcelId: idStr,
        situsAddress:
          site != null
            ? `${String(site).replace(/\s+/g, " ").trim()}${town != null ? `, ${String(town)}` : ""}, ME`
            : null,
        assessedUsd: marketUsd,
        taxableUsd: null,
        marketOrJustUsd: marketUsd,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: marketUsd,
            taxableUsd: null,
            marketOrJustUsd: marketUsd,
            taxAmountUsd: null,
            note: "Maine GeoLibrary ADB LAND_VAL+BLDG_VAL (voluntary town submissions) — educational.",
          },
        ],
        acres: acres != null && acres > 0 ? acres : null,
        landUse: readAttr(adb, "LAND_USE_D") != null ? String(readAttr(adb, "LAND_USE_D")) : null,
        yearBuilt: null,
        livingAreaSqft: num(readAttr(adb, "BLDG_SIZE")),
        lastSalePriceUsd: sale != null && sale > 0 ? sale : null,
        lastSaleDate: null,
        deedBook: readAttr(adb, "LS_BOOK") != null ? String(readAttr(adb, "LS_BOOK")) : null,
        deedPage: readAttr(adb, "LS_PAGE") != null ? String(readAttr(adb, "LS_PAGE")) : null,
        imapUrl: "https://www.maine.gov/megis/",
        imapLabel: idStr ? `ME ${idStr}` : "Maine GeoLibrary parcels",
        method:
          "PROP_LOC/point on Organized Towns polygons (layer 10) → ADB table (layer 9) join on GEOCODE+MAP_BK_LOT for LAND_VAL+BLDG_VAL.",
        disclaimer:
          "Maine organized-town assessor values are voluntary municipal submissions — not a listing price. Confirm with the local assessor.",
      ownerName: pickOwnerName(adb as Record<string, unknown>),
      legalDescription: pickLegalDescription(adb as Record<string, unknown>),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Maine parcel request failed",
    };
  }
}

const MANCHESTER_NH_PARCELS_URL =
  "https://ags.manchesternh.gov/agsgis7/rest/services/BaseMaps/BaseMapB_WM/MapServer/3/query";

async function queryManchesterNhByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts || !/^\d+$/.test(parts.num)) return null;
  const tokens = parts.name
    .split(" ")
    .map((t) => t.trim())
    .filter(
      (t) =>
        t &&
        !/^(AVE|AVENUE|ST|STREET|RD|ROAD|BLVD|DR|DRIVE|LN|LANE|HWY|WAY|CT|PL|PLACE|CIR|NH|NEW|HAMPSHIRE|MANCHESTER)$/.test(
          t,
        ),
    );
  const stem = (tokens[0] || "").replace(/'/g, "''");
  if (!stem) return null;
  const url = new URL(MANCHESTER_NH_PARCELS_URL);
  url.searchParams.set(
    "where",
    `StreetNumberN=${parts.num} AND UPPER(StreetNameOnly) LIKE '%${stem}%'`,
  );
  url.searchParams.set("outFields", "*");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "TotalValuation DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  let feats = (json.features ?? []).filter((f) => {
    const v = num(readAttr(f.attributes, "TotalValuation"));
    return v != null && v > 0;
  });
  if (feats.length === 0) {
    const url2 = new URL(MANCHESTER_NH_PARCELS_URL);
    url2.searchParams.set(
      "where",
      `UPPER(StreetAddress) LIKE '${parts.num} %${stem}%'`,
    );
    url2.searchParams.set("outFields", "*");
    url2.searchParams.set("returnGeometry", "false");
    url2.searchParams.set("resultRecordCount", "8");
    url2.searchParams.set("orderByFields", "TotalValuation DESC");
    url2.searchParams.set("f", "json");
    const res2 = await fetch(url2.toString(), { next: { revalidate: 86400 } });
    if (!res2.ok) return null;
    const json2 = (await res2.json()) as {
      features?: Array<{ attributes: Record<string, unknown> }>;
    };
    feats = (json2.features ?? []).filter((f) => {
      const v = num(readAttr(f.attributes, "TotalValuation"));
      return v != null && v > 0;
    });
  }
  return feats[0]?.attributes ?? null;
}

const GUAM_PARCEL26_URL =
  "https://services2.arcgis.com/FPJlJZYRsD8OhCWA/arcgis/rest/services/Parcel26/FeatureServer/0/query";

async function queryGuamByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const street = address
    .split(",")[0]
    ?.trim()
    .toUpperCase()
    .replace(/\./g, "")
    .replace(/\s+/g, " ");
  if (!street || street.length < 5) return null;
  const parts = parseStreetParts(address);
  const safeStreet = street.replace(/'/g, "''");
  const clauses = [`UPPER(Address) LIKE '%${safeStreet}%'`];
  if (parts && /^\d+$/.test(parts.num)) {
    const tokens = parts.name
      .split(" ")
      .map((t) => t.trim())
      .filter(
        (t) =>
          t &&
          !/^(AVE|AVENUE|ST|STREET|RD|ROAD|BLVD|DR|DRIVE|LN|LANE|HWY|WAY|CT|PL|PLACE|CIR|GU|GUAM|TAMUNING|HAGATNA|TUMON)$/.test(
            t,
          ),
      );
    const stem = (tokens[0] || "").replace(/'/g, "''");
    if (stem) {
      clauses.push(`UPPER(Address) LIKE '${parts.num} %${stem}%'`);
      clauses.push(`UPPER(Address) LIKE '%${parts.num} %${stem}%'`);
    }
  }
  const url = new URL(GUAM_PARCEL26_URL);
  url.searchParams.set("where", clauses.join(" OR "));
  url.searchParams.set("outFields", "*");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "Total_Assessed_Value DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = (json.features ?? []).filter((f) => {
    const v =
      num(readAttr(f.attributes, "Total_Assessed_Value")) ??
      num(readAttr(f.attributes, "Total_Appraised_Value")) ??
      num(readAttr(f.attributes, "Total_Assd_Value"));
    return v != null && v > 0;
  });
  return feats[0]?.attributes ?? null;
}

/** Guam Parcel26 rejects many 4326 point SRIDs; use a small envelope instead. */
async function queryGuamByEnvelope(
  lat: number,
  lng: number,
): Promise<Record<string, unknown> | null> {
  const delta = 0.001;
  const url = new URL(GUAM_PARCEL26_URL);
  url.searchParams.set(
    "geometry",
    JSON.stringify({
      xmin: lng - delta,
      ymin: lat - delta,
      xmax: lng + delta,
      ymax: lat + delta,
      spatialReference: { wkid: 4326 },
    }),
  );
  url.searchParams.set("geometryType", "esriGeometryEnvelope");
  url.searchParams.set("inSR", "4326");
  url.searchParams.set("spatialRel", "esriSpatialRelIntersects");
  url.searchParams.set("outFields", "*");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "5");
  url.searchParams.set("orderByFields", "Total_Assessed_Value DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = (json.features ?? []).filter((f) => {
    const v =
      num(readAttr(f.attributes, "Total_Assessed_Value")) ??
      num(readAttr(f.attributes, "Total_Appraised_Value"));
    return v != null && v > 0;
  });
  return feats[0]?.attributes ?? null;
}

const USVI_PARCELS_URL =
  "https://maps.capturecama.com/arcgis/rest/services/USVI/USVI10212021/MapServer/0/query";

async function queryUsviByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts || !/^\d+$/.test(parts.num)) return null;
  const tokens = parts.name
    .split(" ")
    .map((t) => t.trim())
    .filter(
      (t) =>
        t &&
        !/^(AVE|AVENUE|ST|STREET|RD|ROAD|BLVD|DR|DRIVE|LN|LANE|HWY|WAY|CT|PL|PLACE|CIR|VI|VIRGIN|ISLANDS|THOMAS|CROIX|JOHN)$/.test(
          t,
        ),
    );
  const stem = (tokens[0] || "").replace(/'/g, "''");
  if (!stem) return null;
  // CaptureCAMA MapServer rejects pagination / orderBy — filter client-side.
  const url = new URL(USVI_PARCELS_URL);
  url.searchParams.set(
    "where",
    `UPPER(ADDRESS_1) LIKE '${parts.num} %${stem}%' OR UPPER(ADDRESS_1) LIKE '%${parts.num} %${stem}%'`,
  );
  url.searchParams.set("outFields", "*");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = (json.features ?? []).filter((f) => {
    const v = num(readAttr(f.attributes, "TotalValue"));
    return v != null && v > 0;
  });
  feats.sort((a, b) => {
    const va = num(readAttr(a.attributes, "TotalValue")) ?? 0;
    const vb = num(readAttr(b.attributes, "TotalValue")) ?? 0;
    return vb - va;
  });
  return feats[0]?.attributes ?? null;
}

async function lookupUsviCaptureCama(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "USVI CaptureCAMA parcels (TotalValue)";
  try {
    const attrs =
      (await queryUsviByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(USVI_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No USVI CaptureCAMA parcel matched this address/point.",
      };
    }
    const total = num(readAttr(attrs, "TotalValue"));
    const land = num(readAttr(attrs, "LandValu_1"));
    const impr = num(readAttr(attrs, "Improved_1"));
    const market =
      total != null && total > 0
        ? total
        : land != null || impr != null
          ? (land ?? 0) + (impr ?? 0)
          : null;
    const marketUsd = market != null && market > 0 ? market : null;
    const pid = readAttr(attrs, "TAX_ID__");
    const site = readAttr(attrs, "ADDRESS_1");
    const city = readAttr(attrs, "CITY_1");
    const idStr = pid != null ? String(pid).trim() : null;
    return {
      status: "ok",
      source,
      data: {
        county: city != null ? String(city) : "U.S. Virgin Islands",
        regionCode: "VI",
        parcelId: idStr,
        situsAddress:
          site != null
            ? `${String(site).replace(/\s+/g, " ").trim()}${city != null ? `, ${String(city)}` : ""}, VI`
            : null,
        assessedUsd: marketUsd,
        taxableUsd: null,
        marketOrJustUsd: marketUsd,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: marketUsd,
            taxableUsd: null,
            marketOrJustUsd: marketUsd,
            taxAmountUsd: null,
            note: "USVI CaptureCAMA TotalValue (LandValu_1+Improved_1) — educational, not a listing price.",
          },
        ],
        acres: null,
        landUse: readAttr(attrs, "DPNR_ZONE") != null ? String(readAttr(attrs, "DPNR_ZONE")) : null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://propertytax.vi.gov/",
        imapLabel: idStr ? `VI TAX_ID ${idStr}` : "USVI Tax Assessor",
        method:
          "ADDRESS_1 then point query on CaptureCAMA USVI10212021 parcels (TotalValue). Server rejects pagination.",
        disclaimer:
          "USVI Tax Assessor values are for property tax — not a listing price or appraisal. Confirm on the citizen portal.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "USVI parcel request failed",
    };
  }
}

const CRIM_PARCELAS_QUERY =
  "https://catastro.crimpr.net/server/rest/services/Parcelario/Parcelas/MapServer/654/query";
const CRIM_PORTAL_ORIGIN = "https://catastro.crimpr.net";
const CRIM_OUT_FIELDS =
  "NUM_CATASTRO,CATASTRO,TIPO,MUNICIPIO,CONTACT,DIRECCION_FISICA,DIRECCION_POSTAL,CABIDA,LAND,STRUCTURE,MACHINERY,TOTALVAL,EXEMP,TAXABLE,SALESAMT,SALESDTTM,INSIDE_X,INSIDE_Y";

/** CRIM Catastro Digital layer 654 requires a portal proxy (direct REST → Token Required). */
async function queryCrimParcelasViaProxy(
  params: Record<string, string>,
): Promise<Record<string, unknown> | null> {
  const qs = new URLSearchParams(params);
  const target = `${CRIM_PARCELAS_QUERY}?${qs.toString()}`;
  const proxy = `${CRIM_PORTAL_ORIGIN}/proxy/proxy.ashx?${encodeURIComponent(target)}`;
  const res = await fetch(proxy, {
    headers: {
      Referer: `${CRIM_PORTAL_ORIGIN}/cdprpc/`,
      Accept: "application/json,text/plain,*/*",
    },
    next: { revalidate: 86400 },
  });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    error?: { message?: string };
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  if (json.error?.message) throw new Error(json.error.message);
  return json.features?.[0]?.attributes ?? null;
}

async function queryCrimByCatastroOrAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const raw = address.split(",")[0]?.trim() ?? "";
  const digits = raw.replace(/[^0-9]/g, "");
  if (digits.length === 11 || digits.length === 14) {
    const cat =
      digits.length === 11
        ? `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6, 9)}-${digits.slice(9, 11)}`
        : `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6, 9)}-${digits.slice(9, 11)}-${digits.slice(11, 14)}`;
    return queryCrimParcelasViaProxy({
      where: `NUM_CATASTRO='${cat.replace(/'/g, "''")}' OR CATASTRO LIKE '${cat.replace(/'/g, "''")}%'`,
      outFields: CRIM_OUT_FIELDS,
      returnGeometry: "false",
      resultRecordCount: "1",
      f: "json",
    });
  }
  const street = raw
    .toUpperCase()
    .replace(/\./g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (street.length < 5) return null;
  const safe = street.replace(/'/g, "''");
  return queryCrimParcelasViaProxy({
    where: `UPPER(DIRECCION_FISICA) LIKE '%${safe}%'`,
    outFields: CRIM_OUT_FIELDS,
    returnGeometry: "false",
    resultRecordCount: "1",
    f: "json",
  });
}

async function queryCrimByPoint(
  lat: number,
  lng: number,
): Promise<Record<string, unknown> | null> {
  const attempts: Array<Record<string, string>> = [
    {},
    { distance: "250", units: "esriSRUnit_Meter" },
    { distance: "2000", units: "esriSRUnit_Meter" },
  ];
  for (const extra of attempts) {
    const attrs = await queryCrimParcelasViaProxy({
      geometry: `${lng},${lat}`,
      geometryType: "esriGeometryPoint",
      inSR: "4326",
      spatialRel: "esriSpatialRelIntersects",
      outFields: CRIM_OUT_FIELDS,
      returnGeometry: "false",
      resultRecordCount: "1",
      f: "json",
      ...extra,
    });
    if (attrs) return attrs;
  }
  return null;
}

async function lookupCrimPr(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "CRIM Catastro Digital (TOTALVAL / LAND+STRUCTURE)";
  try {
    const attrs =
      (await queryCrimByCatastroOrAddress(address)) ||
      (await queryCrimByPoint(lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No CRIM Catastro parcel matched this address/point.",
      };
    }
    const land = num(readAttr(attrs, "LAND"));
    const structure = num(readAttr(attrs, "STRUCTURE"));
    const machinery = num(readAttr(attrs, "MACHINERY"));
    const total = num(readAttr(attrs, "TOTALVAL"));
    const taxable = num(readAttr(attrs, "TAXABLE"));
    const assessed =
      total != null && total > 0
        ? total
        : land != null || structure != null || machinery != null
          ? (land ?? 0) + (structure ?? 0) + (machinery ?? 0)
          : null;
    const pid =
      readAttr(attrs, "CATASTRO") ?? readAttr(attrs, "NUM_CATASTRO");
    const site = readAttr(attrs, "DIRECCION_FISICA");
    const muni = readAttr(attrs, "MUNICIPIO");
    const idStr = pid != null ? String(pid).trim() : null;
    const cabida = num(readAttr(attrs, "CABIDA"));
    const sale = num(readAttr(attrs, "SALESAMT"));
    const saleMs = readAttr(attrs, "SALESDTTM");
    const saleDate =
      typeof saleMs === "number" && saleMs > 0
        ? new Date(saleMs).toISOString().slice(0, 10)
        : null;
    return {
      status: "ok",
      source,
      data: {
        county: muni != null ? String(muni) : "Puerto Rico",
        regionCode: "PR",
        parcelId: idStr,
        situsAddress:
          site != null
            ? String(site).replace(/\n/g, ", ").replace(/\s+/g, " ").trim()
            : null,
        assessedUsd: assessed != null && assessed > 0 ? assessed : null,
        taxableUsd: taxable != null && taxable > 0 ? taxable : null,
        marketOrJustUsd: assessed != null && assessed > 0 ? assessed : null,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed != null && assessed > 0 ? assessed : null,
            taxableUsd: taxable != null && taxable > 0 ? taxable : null,
            marketOrJustUsd: assessed != null && assessed > 0 ? assessed : null,
            taxAmountUsd: null,
            note: "CRIM TOTALVAL (LAND+STRUCTURE+MACHINERY) — tax base, not a market listing price.",
          },
        ],
        acres: cabida != null && cabida > 0 ? cabida / 4046.8564224 : null,
        landUse: readAttr(attrs, "TIPO") != null ? String(readAttr(attrs, "TIPO")) : null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: sale != null && sale > 0 ? sale : null,
        lastSaleDate: saleDate,
        deedBook: null,
        deedPage: null,
        imapUrl:
          lat != null && lng != null
            ? `${CRIM_PORTAL_ORIGIN}/cdprpc/?find=${lng},${lat}`
            : `${CRIM_PORTAL_ORIGIN}/cdprpc/`,
        imapLabel: idStr ? `CRIM catastro ${idStr}` : "CRIM Catastro Digital",
        method:
          "Address/catastro then point query via Catastro Digital portal proxy on Parcelario/Parcelas/MapServer/654 (TOTALVAL).",
        disclaimer:
          "CRIM assessed values (valor tasado) are a municipal tax base — typically far below market. Not a listing price, appraisal, or insurance quote. Confirm with CRIM.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "CRIM Catastro request failed",
    };
  }
}

async function lookupGuamParcel26(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Guam DLM Parcel26 (Total_Assessed_Value / appraised)";
  try {
    const attrs =
      (await queryGuamByAddress(address)) || (await queryGuamByEnvelope(lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Guam Parcel26 feature matched this address/point.",
      };
    }
    const assessed =
      num(readAttr(attrs, "Total_Assessed_Value")) ??
      num(readAttr(attrs, "Total_Assd_Value"));
    const landApp = num(readAttr(attrs, "Land_Appraised_Value"));
    const bldgApp = num(readAttr(attrs, "Bldg_Appraised_Value"));
    const appraisedSum =
      landApp != null || bldgApp != null ? (landApp ?? 0) + (bldgApp ?? 0) : null;
    const appraised =
      num(readAttr(attrs, "Total_Appraised_Value")) ??
      (appraisedSum != null && appraisedSum > 0 ? appraisedSum : null);
    const market =
      appraised != null && appraised > 0
        ? appraised
        : assessed != null && assessed > 0
          ? assessed
          : null;
    const tax = num(readAttr(attrs, "Tax_Amount")) ?? num(readAttr(attrs, "Total_Tax"));
    const pid = readAttr(attrs, "Parcel__") ?? readAttr(attrs, "PIN") ?? readAttr(attrs, "Parcel_Sea");
    const site = readAttr(attrs, "Address");
    const village = readAttr(attrs, "Village");
    const idStr = pid != null ? String(pid).trim() : null;
    const acres = num(readAttr(attrs, "LandArea"));
    return {
      status: "ok",
      source,
      data: {
        county: village != null ? String(village) : "Guam",
        regionCode: "GU",
        parcelId: idStr,
        situsAddress:
          site != null
            ? String(site).replace(/\n/g, ", ").replace(/\s+/g, " ").trim()
            : null,
        assessedUsd: assessed != null && assessed > 0 ? assessed : market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: tax != null && tax > 0 ? tax : null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: assessed != null && assessed > 0 ? assessed : market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: tax != null && tax > 0 ? tax : null,
            note: "Guam Parcel26 assessed/appraised values — educational, not a listing price.",
          },
        ],
        acres: acres != null && acres > 0 ? acres : null,
        landUse: readAttr(attrs, "ZONE") != null ? String(readAttr(attrs, "ZONE")) : null,
        yearBuilt: null,
        livingAreaSqft: num(readAttr(attrs, "Building_Area")),
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://dlm.guam.gov/",
        imapLabel: idStr ? `Guam parcel ${idStr}` : "Guam DLM parcels",
        method:
          "Address then envelope query on Guam Parcel26 FeatureServer (Total_Assessed_Value / Total_Appraised_Value).",
        disclaimer:
          "Guam DLM/assessor values are for property tax — not a listing price or appraisal. Confirm with DLM.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Guam parcel request failed",
    };
  }
}

async function lookupManchesterNh(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "City of Manchester NH parcels (TotalValuation)";
  try {
    const attrs =
      (await queryManchesterNhByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(MANCHESTER_NH_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Manchester NH parcel matched this address/point.",
      };
    }
    const total = num(readAttr(attrs, "TotalValuation"));
    const land = num(readAttr(attrs, "LandValuation"));
    const bldg = num(readAttr(attrs, "BuildingsImprovementsValuation"));
    const market =
      total != null && total > 0
        ? total
        : land != null || bldg != null
          ? (land ?? 0) + (bldg ?? 0)
          : null;
    const marketUsd = market != null && market > 0 ? market : null;
    const pid = readAttr(attrs, "ParcelID") ?? readAttr(attrs, "ParcelSearchID");
    const site = readAttr(attrs, "StreetAddress");
    const idStr = pid != null ? String(pid).trim() : null;
    const sale = num(readAttr(attrs, "SalePrice"));
    const saleDate = readAttr(attrs, "SaleDate");
    const living = num(readAttr(attrs, "TotalLivingAreaSqFt"));
    const yearBuilt = num(readAttr(attrs, "YearBuilt"));
    const landSqft = num(readAttr(attrs, "TotalLandAreaSqFt"));
    return {
      status: "ok",
      source,
      data: {
        county: "Hillsborough",
        regionCode: "NH",
        parcelId: idStr,
        situsAddress:
          site != null ? `${String(site).replace(/\s+/g, " ").trim()}, Manchester, NH` : null,
        assessedUsd: marketUsd,
        taxableUsd: null,
        marketOrJustUsd: marketUsd,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: marketUsd,
            taxableUsd: null,
            marketOrJustUsd: marketUsd,
            taxAmountUsd: null,
            note: "Manchester TotalValuation (land + buildings/improvements) — educational, not a listing price.",
          },
        ],
        acres: landSqft != null && landSqft > 0 ? landSqft / 43560 : null,
        landUse: readAttr(attrs, "LandUse") != null ? String(readAttr(attrs, "LandUse")) : null,
        yearBuilt: yearBuilt != null && yearBuilt > 0 ? Math.trunc(yearBuilt) : null,
        livingAreaSqft: living != null && living > 0 ? living : null,
        lastSalePriceUsd: sale != null && sale > 0 ? sale : null,
        lastSaleDate: saleDate != null ? String(saleDate) : null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.manchesternh.gov/",
        imapLabel: idStr ? `Manchester ParcelID ${idStr}` : "Manchester parcels",
        method:
          "StreetNumberN/StreetNameOnly (or StreetAddress) then point query on Manchester BaseMapB_WM parcels (TotalValuation).",
        disclaimer:
          "Manchester NH assessed valuations are for property tax — not a listing price or appraisal. Confirm with the Assessing Department.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Manchester NH parcel request failed",
    };
  }
}

async function lookupWyomingParcels(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Wyoming DOR statewide parcels 2026 (actualvalu)";
  try {
    const attrs =
      (await queryWyomingByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(WYOMING_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Wyoming statewide parcel matched this address/point.",
      };
    }
    const market = num(readAttr(attrs, "actualvalu"));
    const assessed = num(readAttr(attrs, "assessedva"));
    const yearRaw = readAttr(attrs, "taxyear");
    const year =
      typeof yearRaw === "number"
        ? yearRaw
        : typeof yearRaw === "string" && yearRaw.trim()
          ? Number(yearRaw.trim())
          : null;
    const pid = readAttr(attrs, "parcelnb") ?? readAttr(attrs, "accountno");
    const site = readAttr(attrs, "locationad");
    const county = readAttr(attrs, "jurisdicti");
    const idStr = pid != null ? String(pid).trim() : null;
    const marketUsd = market != null && market > 0 ? market : null;
    return {
      status: "ok",
      source,
      data: {
        county: county != null ? String(county).trim() : "Wyoming",
        regionCode: "WY",
        parcelId: idStr,
        situsAddress: site != null ? `${String(site).replace(/\s+/g, " ").trim()}, WY` : null,
        assessedUsd: assessed != null && assessed > 0 ? assessed : marketUsd,
        taxableUsd: null,
        marketOrJustUsd: marketUsd,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: year != null && Number.isFinite(year) ? Math.trunc(year) : null,
        history: [
          {
            year: year != null && Number.isFinite(year) ? Math.trunc(year) : null,
            assessedUsd: assessed != null && assessed > 0 ? assessed : marketUsd,
            taxableUsd: null,
            marketOrJustUsd: marketUsd,
            taxAmountUsd: null,
            note: "Wyoming actualvalu (market) / assessedva — educational, not a listing price.",
          },
        ],
        acres: num(readAttr(attrs, "landgrossa")),
        landUse: await landUseFromZoningOverlay(
          WY_LARAMIE_ZONING_URL,
          lat,
          lng,
          (z) => {
            const zone = readAttr(z, "zone");
            const code = readAttr(z, "code");
            if (zone != null && String(zone).trim()) {
              return code != null && String(code).trim()
                ? `${String(zone).trim()} (${String(code).trim()})`
                : String(zone).trim();
            }
            if (code != null && String(code).trim()) return String(code).trim();
            return null;
          },
        ),
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://wyo-prop-tax.wyo.gov/",
        imapLabel: idStr ? `WY parcel ${idStr}` : "Wyoming DOR parcels",
        method:
          "Address (locationad) then point query on Wyoming_Parcels_for_2026; Laramie County zoning overlay (code/zone) for land-use when available.",
        disclaimer:
          "Wyoming DOR parcel values are for property tax — not a listing price or appraisal. Confirm with the county assessor.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Wyoming parcel request failed",
    };
  }
}

const SALT_LAKE_UT_PARCELS_URL =
  "https://services1.arcgis.com/99lidPhWCzftIe9K/arcgis/rest/services/Parcels_SaltLake_LIR/FeatureServer/0/query";
const SALT_LAKE_ASSESSOR_URL =
  "https://apps.saltlakecounty.gov/slcogis/rest/services/Assessor/Parcel_Viewer_external/MapServer/5/query";

async function querySaltLakeAssessorByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const tokens = parts.name.split(" ").filter((t) => !/^[NSEW]$/.test(t));
  const stem = (tokens[0] || "").replace(/'/g, "''").toUpperCase();
  if (!stem || stem.length < 2) return null;
  const where = `HouseNum='${parts.num}' AND UPPER(StreetName) LIKE '${stem}%'`;
  const url = new URL(SALT_LAKE_ASSESSOR_URL);
  url.searchParams.set("where", where);
  url.searchParams.set(
    "outFields",
    "parcel_id,own_name,prop_location,HouseNum,StreetName,StreetType,total_full_mkt,total_assessed,taxable_value,full_mkt_total_land,full_mkt_total_bldg,year_built,total_sq_ft,parcel_acres,tax_year,last_vesting,property_type",
  );
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("orderByFields", "total_full_mkt DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  return json.features?.[0]?.attributes ?? null;
}

async function querySaltLakeUtByAddress(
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
  const url = new URL(SALT_LAKE_UT_PARCELS_URL);
  url.searchParams.set(
    "where",
    `UPPER(PARCEL_ADD) LIKE '${safe}%' OR UPPER(PARCEL_ADD) LIKE '%${safe}%'`,
  );
  url.searchParams.set("outFields", "*");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "5");
  url.searchParams.set("orderByFields", "TOTAL_MKT_VALUE DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = json.features ?? [];
  const valued = feats.find((f) => {
    const v = num(readAttr(f.attributes, "TOTAL_MKT_VALUE"));
    return v != null && v > 0;
  });
  return valued?.attributes ?? feats[0]?.attributes ?? null;
}

async function lookupSaltLakeUt(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source =
    "Salt Lake County Assessor ParcelsTaxYear (+ AGRC LIR fallback)";
  try {
    const assessorAttrs =
      (await querySaltLakeAssessorByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        SALT_LAKE_ASSESSOR_URL,
        lat,
        lng,
      ));
    if (assessorAttrs) {
      const market = num(readAttr(assessorAttrs, "total_full_mkt"));
      const assessed = num(readAttr(assessorAttrs, "total_assessed"));
      const taxable = num(readAttr(assessorAttrs, "taxable_value"));
      const land = num(readAttr(assessorAttrs, "full_mkt_total_land"));
      const bldg = num(readAttr(assessorAttrs, "full_mkt_total_bldg"));
      const parcelId =
        readAttr(assessorAttrs, "parcel_id") != null
          ? String(readAttr(assessorAttrs, "parcel_id")).trim()
          : null;
      const situs =
        readAttr(assessorAttrs, "prop_location") != null
          ? String(readAttr(assessorAttrs, "prop_location"))
              .replace(/\s+/g, " ")
              .trim()
          : null;
      const owner =
        pickOwnerName(assessorAttrs) ||
        (readAttr(assessorAttrs, "own_name") != null
          ? String(readAttr(assessorAttrs, "own_name"))
              .replace(/\s+/g, " ")
              .trim()
          : null);
      const year = num(readAttr(assessorAttrs, "tax_year"));
      const yearBuilt = num(readAttr(assessorAttrs, "year_built"));
      const vestingRaw = readAttr(assessorAttrs, "last_vesting");
      const vestingRef =
        vestingRaw != null && String(vestingRaw).trim()
          ? String(vestingRaw).trim()
          : null;
      return {
        status: "ok",
        source,
        data: {
          county: "Salt Lake",
          regionCode: "UT",
          parcelId,
          situsAddress: situs,
          assessedUsd:
            assessed != null && assessed > 0
              ? assessed
              : market != null && market > 0
                ? market
                : null,
          taxableUsd: taxable != null && taxable > 0 ? taxable : null,
          marketOrJustUsd: market != null && market > 0 ? market : null,
          taxAmountUsd: null,
          taxAmountEstimated: false,
          valuationYear: year != null ? Math.round(year) : null,
          history: [
            {
              year: year != null ? Math.round(year) : null,
              assessedUsd:
                assessed != null && assessed > 0
                  ? assessed
                  : market != null && market > 0
                    ? market
                    : null,
              taxableUsd: taxable != null && taxable > 0 ? taxable : null,
              marketOrJustUsd: market != null && market > 0 ? market : null,
              taxAmountUsd: null,
              note:
                land != null || bldg != null
                  ? `Land $${land?.toLocaleString() ?? "—"} · building $${bldg?.toLocaleString() ?? "—"} (Salt Lake Assessor).`
                  : "Salt Lake total_full_mkt / total_assessed — educational, not a listing price.",
            },
          ],
          acres: num(readAttr(assessorAttrs, "parcel_acres")),
          landUse:
            readAttr(assessorAttrs, "property_type") != null
              ? String(readAttr(assessorAttrs, "property_type")).trim()
              : null,
          yearBuilt:
            yearBuilt != null && yearBuilt > 1800
              ? Math.round(yearBuilt)
              : null,
          livingAreaSqft: (() => {
            const s = num(readAttr(assessorAttrs, "total_sq_ft"));
            return s != null && s > 0 ? s : null;
          })(),
          lastSalePriceUsd: null,
          lastSaleDate: null,
          deedBook: null,
          deedPage: null,
          imapUrl: "https://slco.org/assessor/",
          imapLabel: parcelId
            ? `Salt Lake Assessor (${parcelId})`
            : "Salt Lake County Assessor",
          method:
            "Address (HouseNum + StreetName) on Assessor ParcelsTaxYear; AGRC LIR fallback.",
          disclaimer:
            "Salt Lake assessed/market values are educational public records — parcel sale amounts are not on this layer. Confirm on the Salt Lake County Assessor.",
          ownerName: owner,
          legalDescription: pickLegalDescription(assessorAttrs),
          ownershipHistory: owner
            ? [
                {
                  id: "salt-lake-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: vestingRef,
                  source: vestingRef
                    ? "Salt Lake own_name / last_vesting (instrument id)"
                    : "Salt Lake own_name",
                },
              ]
            : [],
          priorSaleHistory: [],
          sourceLabel: source,
          fetchedAt: new Date().toISOString(),
        },
      };
    }

    const attrs =
      (await querySaltLakeUtByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(
        SALT_LAKE_UT_PARCELS_URL,
        lat,
        lng,
      ));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Salt Lake County parcel matched this address/point.",
      };
    }
    const tot = num(readAttr(attrs, "TOTAL_MKT_VALUE"));
    const land = num(readAttr(attrs, "LAND_MKT_VALUE"));
    const market = tot != null && tot > 0 ? tot : null;
    const pid = readAttr(attrs, "PARCEL_ID");
    const site = readAttr(attrs, "PARCEL_ADD");
    const city = readAttr(attrs, "PARCEL_CITY");
    const acres = num(readAttr(attrs, "PARCEL_ACRES"));
    const sqft = num(readAttr(attrs, "BLDG_SQFT"));
    const idStr = pid != null ? String(pid).trim() : null;
    const situs =
      site != null
        ? `${String(site).trim()}${city != null ? `, ${String(city).trim()} UT` : ", UT"}`
        : null;
    return {
      status: "ok",
      source: "Salt Lake County UT parcels LIR (TOTAL_MKT_VALUE)",
      data: {
        county: "Salt Lake",
        regionCode: "UT",
        parcelId: idStr,
        situsAddress: situs,
        assessedUsd: market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null
                ? `Land $${land.toLocaleString()} · total market $${market?.toLocaleString() ?? "—"} (Salt Lake LIR).`
                : "Salt Lake County total market value — educational, not a listing price.",
          },
        ],
        acres: acres != null && acres > 0 ? acres : null,
        landUse: (() => {
          const propType = readAttr(attrs, "PROP_TYPE");
          if (propType != null && String(propType).trim())
            return String(propType).trim();
          const propClass = readAttr(attrs, "PROP_CLASS");
          return propClass != null && String(propClass).trim()
            ? `Class ${String(propClass).trim()}`
            : null;
        })(),
        yearBuilt: null,
        livingAreaSqft: sqft != null && sqft > 0 ? sqft : null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://slco.org/assessor/",
        imapLabel: idStr
          ? `Salt Lake parcel ${idStr}`
          : "Salt Lake County Assessor",
        method:
          "Assessor ParcelsTaxYear preferred; fallback AGRC Parcels_SaltLake_LIR (TOTAL_MKT_VALUE).",
        disclaimer:
          "Salt Lake TOTAL_MKT_VALUE is for tax assessment — not a listing price or appraisal quote. Confirm with Salt Lake County Assessor.",
        ownerName: pickOwnerName(attrs),
        legalDescription: pickLegalDescription(attrs),
        ownershipHistory: pickOwnerName(attrs)
          ? [
              {
                id: "salt-lake-lir-owner",
                dateLabel: null,
                amountUsd: null,
                grantor: null,
                grantee: pickOwnerName(attrs),
                deedRef: null,
                source: "Salt Lake LIR owner fields",
              },
            ]
          : [],
        priorSaleHistory: [],
        sourceLabel: "Salt Lake County UT parcels LIR (TOTAL_MKT_VALUE)",
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Salt Lake County parcel request failed",
    };
  }
}

const ANCHORAGE_AK_PARCELS_URL =
  "https://services2.arcgis.com/Ce3DhLRthdwbHlfF/ArcGIS/rest/services/PropertyInformation_Hosted/FeatureServer/0/query";

async function queryAnchorageAkByAddress(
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
  const url = new URL(ANCHORAGE_AK_PARCELS_URL);
  url.searchParams.set(
    "where",
    `UPPER(Parcel_Address) LIKE '${safe}%' OR UPPER(Parcel_Address) LIKE '%${safe}%'`,
  );
  url.searchParams.set("outFields", "*");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "5");
  url.searchParams.set("orderByFields", "Appraised_Total_Value DESC");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = json.features ?? [];
  const valued = feats.find((f) => {
    const v = num(readAttr(f.attributes, "Appraised_Total_Value"));
    return v != null && v > 0;
  });
  return valued?.attributes ?? feats[0]?.attributes ?? null;
}

async function lookupAnchorageAk(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Municipality of Anchorage PropertyInformation (Appraised_Total_Value)";
  try {
    const attrs =
      (await queryAnchorageAkByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(ANCHORAGE_AK_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Anchorage parcel matched this address/point.",
      };
    }
    const tot = num(readAttr(attrs, "Appraised_Total_Value"));
    const land = num(readAttr(attrs, "Appraised_Land_Value"));
    const bldg = num(readAttr(attrs, "Appraised_Building_Value"));
    const taxable = num(readAttr(attrs, "Taxable_Value"));
    const market = tot != null && tot > 0 ? tot : null;
    const pid = readAttr(attrs, "Parcel_ID");
    const site = readAttr(attrs, "Parcel_Address");
    const year = num(readAttr(attrs, "Appraisal_Year"));
    const idStr = pid != null ? String(pid).trim() : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Anchorage Municipality",
        regionCode: "AK",
        parcelId: idStr,
        situsAddress: site != null ? `${String(site).trim()}, Anchorage AK` : null,
        assessedUsd: market,
        taxableUsd: taxable != null && taxable > 0 ? taxable : null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: year != null ? Math.trunc(year) : null,
        history: [
          {
            year: year != null ? Math.trunc(year) : null,
            assessedUsd: market,
            taxableUsd: taxable != null && taxable > 0 ? taxable : null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null || bldg != null
                ? `Land $${land?.toLocaleString() ?? "—"} · building $${bldg?.toLocaleString() ?? "—"} (Anchorage appraised).`
                : "Anchorage appraised total — educational, not a listing price.",
          },
        ],
        acres: null,
        landUse: readAttr(attrs, "Land_Use") != null ? String(readAttr(attrs, "Land_Use")) : null,
        yearBuilt: num(readAttr(attrs, "YearBuilt")),
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.muni.org/Departments/OCPD/Planning/GIS/Pages/default.aspx",
        imapLabel: idStr ? `Anchorage parcel ${idStr}` : "Anchorage Property Appraisal",
        method:
          "Address (Parcel_Address) then point query on PropertyInformation_Hosted (Appraised_Land/Building/Total_Value).",
        disclaimer:
          "Anchorage Appraised_Total_Value is for tax assessment — not a listing price or appraisal quote. Confirm with MOA Property Appraisal.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Anchorage parcel request failed",
    };
  }
}

const CHARLESTON_SC_PARCELS_URL =
  "https://gisccapps.charlestoncounty.org/arcgis/rest/services/ENERGOV/energov_css/MapServer/4/query";

async function queryCharlestonScValuedNearPoint(
  lat: number,
  lng: number,
): Promise<Record<string, unknown> | null> {
  // ENERGOV often returns $0 ROW / shell polygons first — prefer APPRAISAL > 0.
  for (const extra of [
    {},
    { distance: "75", units: "esriSRUnit_Meter" },
    { distance: "250", units: "esriSRUnit_Meter" },
  ] as Array<Record<string, string>>) {
    const url = new URL(CHARLESTON_SC_PARCELS_URL);
    url.searchParams.set("geometry", `${lng},${lat}`);
    url.searchParams.set("geometryType", "esriGeometryPoint");
    url.searchParams.set("inSR", "4326");
    url.searchParams.set("spatialRel", "esriSpatialRelIntersects");
    url.searchParams.set("where", "APPRAISAL > 0");
    url.searchParams.set("outFields", "*");
    url.searchParams.set("returnGeometry", "false");
    url.searchParams.set("orderByFields", "APPRAISAL DESC");
    url.searchParams.set("resultRecordCount", "5");
    url.searchParams.set("f", "json");
    for (const [k, v] of Object.entries(extra)) url.searchParams.set(k, v);
    const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
    if (!res.ok) continue;
    const json = (await res.json()) as {
      error?: { message?: string };
      features?: Array<{ attributes: Record<string, unknown> }>;
    };
    if (json.error?.message) continue;
    const hit = (json.features ?? []).find((f) => {
      const v = num(readAttr(f.attributes, "APPRAISAL"));
      return v != null && v > 0;
    });
    if (hit) return hit.attributes;
  }
  return null;
}

async function lookupCharlestonSc(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Charleston County SC ENERGOV parcels (APPRAISAL)";
  try {
    // Public Manatron join exposes mail address, not situs — rely on valued point-in-parcel.
    void address;
    const attrs = await queryCharlestonScValuedNearPoint(lat, lng);
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Charleston County SC parcel with APPRAISAL matched this point.",
      };
    }
    const appraisal = num(readAttr(attrs, "APPRAISAL"));
    const land = num(readAttr(attrs, "LAND_APPR"));
    const improv = num(readAttr(attrs, "IMP_APPR"));
    const market = appraisal != null && appraisal > 0 ? appraisal : null;
    const pid = readAttr(attrs, "PID");
    const idStr = pid != null ? String(pid).trim() : null;
    const sale = num(readAttr(attrs, "SALE_PRICE"));
    const acres = num(readAttr(attrs, "ACREAGE"));
    const landUse = readAttr(attrs, "CLASS_CODE");
    return {
      status: "ok",
      source,
      data: {
        county: "Charleston",
        regionCode: "SC",
        parcelId: idStr,
        situsAddress: null,
        assessedUsd: market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null || improv != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${improv?.toLocaleString() ?? "—"} (Charleston APPRAISAL).`
                : "Charleston County appraisal total — educational, not a listing price.",
          },
        ],
        acres: acres != null && acres > 0 ? acres : null,
        landUse: landUse != null ? String(landUse).trim() : null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: sale != null && sale > 0 ? sale : null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.charlestoncounty.org/departments/assessor/",
        imapLabel: idStr ? `Charleston PID ${idStr}` : "Charleston County Assessor",
        method:
          "Point query on gisccapps.charlestoncounty.org ENERGOV/energov_css MapServer/4 (LAND_APPR / IMP_APPR / APPRAISAL / SALE_PRICE).",
        disclaimer:
          "Charleston APPRAISAL is the county assessor total — not a listing price or appraisal quote. Confirm with Charleston County Assessor.",
        ownerName: pickOwnerName(attrs),
        legalDescription: pickLegalDescription(attrs),
        ownershipHistory: (() => {
          const owner = pickOwnerName(attrs);
          if (sale != null && sale > 0) {
            return [
              {
                id: "charleston-sale",
                dateLabel: null,
                amountUsd: sale,
                grantor: null,
                grantee: owner,
                deedRef: null,
                source: "Charleston ENERGOV SALE_PRICE",
              },
            ];
          }
          return owner
            ? [
                {
                  id: "charleston-owner",
                  dateLabel: null,
                  amountUsd: null,
                  grantor: null,
                  grantee: owner,
                  deedRef: null,
                  source: "Charleston ENERGOV owner fields",
                },
              ]
            : [];
        })(),
        priorSaleHistory:
          sale != null && sale > 0
            ? [
                {
                  id: "charleston-prior-sale",
                  dateLabel: null,
                  amountUsd: sale,
                  grantor: null,
                  grantee: pickOwnerName(attrs),
                  deedRef: null,
                  source: "Charleston ENERGOV SALE_PRICE",
                },
              ]
            : [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Charleston County SC parcel request failed",
    };
  }
}

const EBR_TAX_PARCELS_URL =
  "https://services.arcgis.com/KYvXadMcgf0K1EzK/arcgis/rest/services/Tax_Parcels_2026/FeatureServer/0/query";
const EBR_OUT_FIELDS =
  "ASSESSMENT_NUM,PHYSICAL_ADDRESS,SUM_FAIR_MARKET_VALUE,SUM_ASSESSED_VALUE,SUM_LAND_VALUE,SUM_IMPROVEMENT_VALUE,OWNER";

async function queryEbrByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const tokens = parts.name.split(" ").filter((t) => !/^[NSEW]$/.test(t));
  const stem = (tokens[0] || "").replace(/'/g, "''");
  if (!stem) return null;
  const where = `UPPER(PHYSICAL_ADDRESS) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(EBR_TAX_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", EBR_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const want = `${parts.num} `;
  const feats = (json.features ?? [])
    .map((f) => {
      const site = String(readAttr(f.attributes, "PHYSICAL_ADDRESS") ?? "")
        .toUpperCase()
        .replace(/\s+/g, " ")
        .trim();
      const fmv = num(readAttr(f.attributes, "SUM_FAIR_MARKET_VALUE"));
      const assessed = num(readAttr(f.attributes, "SUM_ASSESSED_VALUE"));
      const market = fmv != null && fmv > 0 ? fmv : assessed != null && assessed > 0 ? assessed : 0;
      const exact = site.startsWith(want) && site.includes(stem);
      return { attrs: f.attributes, market, exact };
    })
    .filter((x) => x.market > 0 && x.exact)
    .sort((a, b) => b.market - a.market);
  return feats[0]?.attrs ?? null;
}

async function lookupEbrLa(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "East Baton Rouge Tax Parcels 2026 (SUM_ASSESSED_VALUE)";
  try {
    const attrs =
      (await queryEbrByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(EBR_TAX_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No East Baton Rouge tax parcel matched this address/point.",
      };
    }
    const fmv = num(readAttr(attrs, "SUM_FAIR_MARKET_VALUE"));
    const assessed = num(readAttr(attrs, "SUM_ASSESSED_VALUE"));
    const land = num(readAttr(attrs, "SUM_LAND_VALUE"));
    const improv = num(readAttr(attrs, "SUM_IMPROVEMENT_VALUE"));
    const market =
      fmv != null && fmv > 0 ? fmv : assessed != null && assessed > 0 ? assessed : null;
    const acct = readAttr(attrs, "ASSESSMENT_NUM");
    const site = readAttr(attrs, "PHYSICAL_ADDRESS");
    const idStr = acct != null ? String(acct).trim() : null;
    const zoningLandUse = await landUseFromZoningOverlay(
      EBR_ZONING_URL,
      lat,
      lng,
      (z) => {
        const zt = readAttr(z, "ZONING_TYPE");
        return zt != null && String(zt).trim() ? `Zoning ${String(zt).trim()}` : null;
      },
    );
    return {
      status: "ok",
      source,
      data: {
        county: "East Baton Rouge",
        regionCode: "LA",
        parcelId: idStr,
        situsAddress: site != null ? `${String(site).trim()}, Baton Rouge LA` : null,
        assessedUsd: assessed != null && assessed > 0 ? assessed : market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: 2026,
        history: [
          {
            year: 2026,
            assessedUsd: assessed != null && assessed > 0 ? assessed : market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null || improv != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${improv?.toLocaleString() ?? "—"} (EBR Tax Parcels 2026).`
                : "East Baton Rouge assessed / fair-market totals — educational, not a listing price.",
          },
        ],
        acres: null,
        landUse: zoningLandUse,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.ebrassessor.com/",
        imapLabel: idStr ? `EBR assessment ${idStr}` : "East Baton Rouge Assessor",
        method:
          "Address (PHYSICAL_ADDRESS) then point query on Tax_Parcels_2026; EBR Zoning MapServer ZONING_TYPE for land-use.",
        disclaimer:
          "EBR assessed values are for tax purposes — not a listing price or appraisal. Confirm with the East Baton Rouge Parish Assessor.",
        ownerName: pickOwnerName(attrs),
        legalDescription: pickLegalDescription(attrs),
        ownershipHistory: pickOwnerName(attrs)
          ? [
              {
                id: "ebr-owner",
                dateLabel: null,
                amountUsd: null,
                grantor: null,
                grantee: pickOwnerName(attrs),
                deedRef: null,
                source: "EBR Tax Parcels OWNER",
              },
            ]
          : [],
        priorSaleHistory: [],
        sourceLabel: source,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "East Baton Rouge parcel request failed",
    };
  }
}

const HINDS_MS_PARCELS_URL =
  "https://services8.arcgis.com/dXKNoCSoFLBzx24o/arcgis/rest/services/Parcels/FeatureServer/0/query";
const HINDS_MS_OUT_FIELDS =
  "PARNO,ALTPARNO,SITEADD,SCITY,SZIP,LANDVAL,IMPVAL1,IMPVAL2,TOTVAL,OWNNAME,TAXYEAR,GISACRES";

function hindsMarket(attrs: Record<string, unknown>): number | null {
  const tot = num(readAttr(attrs, "TOTVAL"));
  if (tot != null && tot > 0) return tot;
  const sum =
    (num(readAttr(attrs, "LANDVAL")) ?? 0) +
    (num(readAttr(attrs, "IMPVAL1")) ?? 0) +
    (num(readAttr(attrs, "IMPVAL2")) ?? 0);
  return sum > 0 ? sum : null;
}

async function queryHindsByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const tokens = parts.name.split(" ").filter((t) => !/^[NSEW]$/.test(t));
  const stem = (tokens[0] || "").replace(/'/g, "''");
  if (!stem) return null;
  const where = `UPPER(SITEADD) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(HINDS_MS_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", HINDS_MS_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const feats = (json.features ?? [])
    .map((f) => ({ attrs: f.attributes, market: hindsMarket(f.attributes) }))
    .filter((x) => x.market != null && x.market > 0)
    .sort((a, b) => (b.market ?? 0) - (a.market ?? 0));
  return feats[0]?.attrs ?? null;
}

async function lookupHindsMs(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Hinds County MS parcels (CAMA LANDVAL / IMPVAL / TOTVAL)";
  try {
    const attrs =
      (await queryHindsByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(HINDS_MS_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Hinds County MS parcel matched this address/point.",
      };
    }
    const market = hindsMarket(attrs);
    const land = num(readAttr(attrs, "LANDVAL"));
    const imp1 = num(readAttr(attrs, "IMPVAL1"));
    const imp2 = num(readAttr(attrs, "IMPVAL2"));
    const parno = readAttr(attrs, "PARNO") ?? readAttr(attrs, "ALTPARNO");
    const site = readAttr(attrs, "SITEADD");
    const city = readAttr(attrs, "SCITY");
    const zip = readAttr(attrs, "SZIP");
    const year = num(readAttr(attrs, "TAXYEAR"));
    const acres = num(readAttr(attrs, "GISACRES"));
    const idStr = parno != null ? String(parno).trim() : null;
    const situs =
      site != null
        ? [String(site).trim(), city != null ? String(city).trim() : "Jackson", "MS", zip != null ? String(zip).trim() : ""]
            .filter(Boolean)
            .join(", ")
            .replace(/,\s*$/, "")
        : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Hinds",
        regionCode: "MS",
        parcelId: idStr,
        situsAddress: situs,
        assessedUsd: market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: year && year > 1990 ? year : null,
        history: [
          {
            year: year && year > 1990 ? year : null,
            assessedUsd: market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null || imp1 != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${((imp1 ?? 0) + (imp2 ?? 0)).toLocaleString()} (Hinds CAMA).`
                : "Hinds County CAMA total — educational, not a listing price.",
          },
        ],
        acres: acres != null && acres > 0 ? acres : null,
        landUse:
          (await queryHindsJacksonExluByAddress(address)) ||
          (await landUseFromZoningOverlay(
            HINDS_JACKSON_EXLU_URL,
            lat,
            lng,
            pickJacksonExlu,
            { insecureTls: true },
          )),
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.co.hinds.ms.us/",
        imapLabel: idStr ? `Hinds parcel ${idStr}` : "Hinds County parcels",
        method:
          "Address (SITEADD) then point query on Hinds CAMA values; CMPDD Jackson Existing Land Use (layer 19, exlu2019; TLS-insecure host) for land-use.",
        disclaimer:
          "Hinds CAMA values are for tax purposes — not a listing price or appraisal. Confirm with the county tax assessor.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Hinds County parcel request failed",
    };
  }
}

const BOSTON_MA_PARCELS_URL =
  "https://gisportal.boston.gov/arcgis/rest/services/Assessing/PROPERTY_ASSESSMENT_PARCEL_JOIN_FY26/FeatureServer/0/query";
const BOSTON_MA_OUT_FIELDS =
  "pid,full_address,st_num,st_name,unit_num,city,zipcode,land_value,bldg_value,total_value,gross_tax,lu,yr_built,living_area,land_sf";

async function queryBostonMaByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const tokens = parts.name.split(" ").filter((t) => !/^[NSEW]$/.test(t));
  const stem = (tokens[0] || "").replace(/'/g, "''");
  if (!stem) return null;
  const where = `UPPER(full_address) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(BOSTON_MA_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", BOSTON_MA_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const want = `${parts.num} `;
  const feats = (json.features ?? [])
    .map((f) => {
      const site = String(readAttr(f.attributes, "full_address") ?? "")
        .toUpperCase()
        .replace(/\s+/g, " ")
        .trim();
      const tot = num(readAttr(f.attributes, "total_value")) ?? 0;
      const exact = site.startsWith(want) && site.includes(stem);
      return { attrs: f.attributes, tot, exact };
    })
    .filter((x) => x.tot > 0 && x.exact)
    .sort((a, b) => b.tot - a.tot);
  return feats[0]?.attrs ?? null;
}

async function lookupBostonMa(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "City of Boston Assessing FY26 parcel join (total_value)";
  try {
    const attrs =
      (await queryBostonMaByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(BOSTON_MA_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Boston Assessing parcel matched this address/point.",
      };
    }
    const tot = num(readAttr(attrs, "total_value"));
    const land = num(readAttr(attrs, "land_value"));
    const bldg = num(readAttr(attrs, "bldg_value"));
    const tax = num(readAttr(attrs, "gross_tax"));
    const market = tot != null && tot > 0 ? tot : null;
    const pid = readAttr(attrs, "pid");
    const site = readAttr(attrs, "full_address");
    const yearBuilt = num(readAttr(attrs, "yr_built"));
    const living = num(readAttr(attrs, "living_area"));
    const landSf = num(readAttr(attrs, "land_sf"));
    const lu = readAttr(attrs, "lu");
    const idStr = pid != null ? String(pid).trim() : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Suffolk (Boston)",
        regionCode: "MA",
        parcelId: idStr,
        situsAddress: site != null ? String(site).replace(/\s+/g, " ").trim() : null,
        assessedUsd: market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: tax != null && tax > 0 ? tax : null,
        taxAmountEstimated: false,
        valuationYear: 2026,
        history: [
          {
            year: 2026,
            assessedUsd: market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: tax != null && tax > 0 ? tax : null,
            note:
              land != null || bldg != null
                ? `Land $${land?.toLocaleString() ?? "—"} · building $${bldg?.toLocaleString() ?? "—"} (Boston FY26 total_value).`
                : "Boston Assessing FY26 total_value — educational, not a listing price.",
          },
        ],
        acres: landSf != null && landSf > 0 ? landSf / 43560 : null,
        landUse: lu != null ? String(lu) : null,
        yearBuilt: yearBuilt && yearBuilt > 1800 ? yearBuilt : null,
        livingAreaSqft: living && living > 0 ? living : null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: idStr
          ? `https://www.cityofboston.gov/assessing/search/?pid=${encodeURIComponent(idStr)}`
          : "https://www.boston.gov/departments/assessing",
        imapLabel: idStr ? `Boston Assessing PID ${idStr}` : "Boston Assessing",
        method:
          "Address (full_address) then point query on Boston Assessing PROPERTY_ASSESSMENT_PARCEL_JOIN_FY26 (total_value).",
        disclaimer:
          "Boston Assessing total_value is for tax purposes — not a listing price or appraisal. Confirm with the Assessing Department.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Boston Assessing request failed",
    };
  }
}

const NJ_MODIV_PARCELS_URL =
  "https://services2.arcgis.com/XVOqAjTOJ5P6ngMu/arcgis/rest/services/Parcels_Composite_NJ_WM/FeatureServer/0/query";
const NJ_MODIV_OUT_FIELDS =
  "PAMS_PIN,PROP_LOC,ST_ADDRESS,MUN_NAME,COUNTY,LAND_VAL,IMPRVT_VAL,NET_VALUE,LAST_YR_TX,ZIP_CODE,PROP_CLASS,CALC_ACRE";

async function queryNjModivByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const tokens = parts.name.split(" ").filter((t) => !/^[NSEW]$/.test(t));
  const stem = (tokens[0] || "").replace(/'/g, "''");
  if (!stem) return null;
  const addrUpper = address.toUpperCase().replace(/\./g, "");
  const zipMatch = addrUpper.match(/\b(0\d{4})\b/);
  const zip = zipMatch?.[1] ?? null;
  // City token before ", NJ" when present (e.g. NEWARK)
  const cityMatch = addrUpper.match(/,\s*([A-Z ]+?)\s*,\s*NJ\b/) || addrUpper.match(/,\s*([A-Z ]+?)\s+NJ\b/);
  const cityHint = cityMatch?.[1]?.trim().replace(/\s+/g, " ") || null;
  let where = `UPPER(PROP_LOC) LIKE '${parts.num} %${stem}%'`;
  if (cityHint) {
    const cityStem = cityHint.split(" ")[0].replace(/'/g, "''");
    where = `(${where}) AND UPPER(MUN_NAME) LIKE '%${cityStem}%'`;
  }
  const url = new URL(NJ_MODIV_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", NJ_MODIV_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "12");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const want = `${parts.num} `;
  const feats = (json.features ?? [])
    .map((f) => {
      const site = String(readAttr(f.attributes, "PROP_LOC") ?? "")
        .toUpperCase()
        .replace(/\s+/g, " ")
        .trim();
      const mun = String(readAttr(f.attributes, "MUN_NAME") ?? "").toUpperCase();
      const zipAttr = String(readAttr(f.attributes, "ZIP_CODE") ?? "").slice(0, 5);
      const net = num(readAttr(f.attributes, "NET_VALUE")) ?? 0;
      const exact = site.startsWith(want) && site.includes(stem);
      const zipHit = zip != null && zipAttr === zip;
      return { attrs: f.attributes, net, exact, zipHit, mun };
    })
    .filter((x) => x.net > 0 && x.exact)
    .sort((a, b) => Number(b.zipHit) - Number(a.zipHit) || b.net - a.net);
  return feats[0]?.attrs ?? null;
}

async function lookupNjModiv(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "NJ GIN Parcels / MOD-IV composite (NET_VALUE)";
  try {
    const attrs =
      (await queryNjModivByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(NJ_MODIV_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No New Jersey MOD-IV parcel matched this address/point.",
      };
    }
    const net = num(readAttr(attrs, "NET_VALUE"));
    const land = num(readAttr(attrs, "LAND_VAL"));
    const impr = num(readAttr(attrs, "IMPRVT_VAL"));
    const tax = num(readAttr(attrs, "LAST_YR_TX"));
    const market = net != null && net > 0 ? net : null;
    const pin = readAttr(attrs, "PAMS_PIN");
    const site = readAttr(attrs, "PROP_LOC") ?? readAttr(attrs, "ST_ADDRESS");
    const mun = readAttr(attrs, "MUN_NAME");
    const county = readAttr(attrs, "COUNTY");
    const zip = readAttr(attrs, "ZIP_CODE");
    const acres = num(readAttr(attrs, "CALC_ACRE"));
    const use = readAttr(attrs, "PROP_CLASS");
    const idStr = pin != null ? String(pin).trim() : null;
    const situs =
      site != null
        ? [
            String(site).trim(),
            mun != null ? String(mun).trim() : null,
            county != null ? `${String(county).trim()} County` : null,
            "NJ",
            zip != null ? String(zip).trim().slice(0, 5) : null,
          ]
            .filter(Boolean)
            .join(", ")
        : null;
    return {
      status: "ok",
      source,
      data: {
        county: county != null ? String(county) : "New Jersey",
        regionCode: "NJ",
        parcelId: idStr,
        situsAddress: situs,
        assessedUsd: market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: tax != null && tax > 0 ? tax : null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: tax != null && tax > 0 ? tax : null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${impr?.toLocaleString() ?? "—"} (NJ MOD-IV NET_VALUE).`
                : "NJ MOD-IV net taxable value — educational, not a listing price.",
          },
        ],
        acres: acres != null && acres > 0 ? acres : null,
        landUse: use != null ? String(use) : null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.state.nj.us/treasury/taxation/lpt/lpt-property-tax.shtml",
        imapLabel: idStr ? `NJ MOD-IV PIN ${idStr}` : "NJ Division of Taxation MOD-IV",
        method:
          "Address (PROP_LOC) then point query on NJ GIN Parcels_Composite_NJ_WM MOD-IV (LAND_VAL / IMPRVT_VAL / NET_VALUE).",
        disclaimer:
          "NJ MOD-IV net values are for local property tax purposes — not a listing price or appraisal. Confirm with the municipal assessor.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "NJ MOD-IV parcel request failed",
    };
  }
}

const CT_CAMA_PARCELS_URL =
  "https://services3.arcgis.com/3FL1kr7L4LvwA2Kb/arcgis/rest/services/Connecticut_CAMA_and_Parcel_Layer_2025/FeatureServer/0/query";
const CT_CAMA_OUT_FIELDS =
  "Parcel_ID,Full_Address,Town_Name,Property_City,Assessed_Total,Assessed_Land,Assessed_Building,Appraised_Land,Valuation_Year,Land_Acres,State_Use,State_Use_Description,Occupancy,Parcel_Type,Zone";

async function queryCtCamaByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const tokens = parts.name.split(" ").filter((t) => !/^[NSEW]$/.test(t));
  const stem = (tokens[0] || "").replace(/'/g, "''");
  if (!stem) return null;
  const addrUpper = address.toUpperCase().replace(/\./g, "");
  const cityMatch =
    addrUpper.match(/,\s*([A-Z ]+?)\s*,\s*CT\b/) ||
    addrUpper.match(/,\s*([A-Z ]+?)\s+CT\b/);
  const cityHint = cityMatch?.[1]?.trim().replace(/\s+/g, " ") || null;
  let where = `UPPER(Full_Address) LIKE '${parts.num} %${stem}%'`;
  if (cityHint) {
    const cityStem = cityHint.split(" ")[0].replace(/'/g, "''");
    where = `(${where}) AND (UPPER(Town_Name) LIKE '%${cityStem}%' OR UPPER(Property_City) LIKE '%${cityStem}%')`;
  }
  const url = new URL(CT_CAMA_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", CT_CAMA_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const want = `${parts.num} `;
  const feats = (json.features ?? [])
    .map((f) => {
      const site = String(readAttr(f.attributes, "Full_Address") ?? "")
        .toUpperCase()
        .replace(/\s+/g, " ")
        .trim();
      const assessed = num(readAttr(f.attributes, "Assessed_Total")) ?? 0;
      const exact = site.startsWith(want) && site.includes(stem);
      return { attrs: f.attributes, assessed, exact };
    })
    .filter((x) => x.assessed > 0 && x.exact)
    .sort((a, b) => b.assessed - a.assessed);
  return feats[0]?.attrs ?? null;
}

async function lookupCtCama(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Connecticut statewide CAMA parcel layer 2025 (Assessed_Total)";
  try {
    const attrs =
      (await queryCtCamaByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(CT_CAMA_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Connecticut CAMA parcel matched this address/point.",
      };
    }
    const assessed = num(readAttr(attrs, "Assessed_Total"));
    const land = num(readAttr(attrs, "Assessed_Land"));
    const bldg = num(readAttr(attrs, "Assessed_Building"));
    const market = assessed != null && assessed > 0 ? assessed : null;
    const pid = readAttr(attrs, "Parcel_ID");
    const site = readAttr(attrs, "Full_Address");
    const town = readAttr(attrs, "Town_Name") ?? readAttr(attrs, "Property_City");
    const year = num(readAttr(attrs, "Valuation_Year"));
    const acres = num(readAttr(attrs, "Land_Acres"));
    const idStr = pid != null ? String(pid).trim() : null;
    return {
      status: "ok",
      source,
      data: {
        county: town != null ? String(town) : "Connecticut",
        regionCode: "CT",
        parcelId: idStr,
        situsAddress: site != null ? String(site).replace(/\s+/g, " ").trim() : null,
        assessedUsd: market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: year && year > 1990 ? year : null,
        history: [
          {
            year: year && year > 1990 ? year : null,
            assessedUsd: market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null || bldg != null
                ? `Land $${land?.toLocaleString() ?? "—"} · building $${bldg?.toLocaleString() ?? "—"} (CT CAMA Assessed_Total).`
                : "Connecticut CAMA assessed total — educational, not a listing price.",
          },
        ],
        acres: acres != null && acres > 0 ? acres : null,
        landUse: (() => {
          const useDesc = readAttr(attrs, "State_Use_Description");
          if (useDesc != null && String(useDesc).trim()) return String(useDesc).trim();
          const occ = readAttr(attrs, "Occupancy");
          if (occ != null && String(occ).trim()) return String(occ).trim();
          const stateUse = readAttr(attrs, "State_Use");
          return stateUse != null && String(stateUse).trim()
            ? `State use ${String(stateUse).trim()}`
            : null;
        })(),
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://portal.ct.gov/opm/igpp/services/parcel-and-cama-data",
        imapLabel: idStr ? `CT CAMA parcel ${idStr}` : "Connecticut CAMA / parcel data",
        method:
          "Address (Full_Address + Town_Name) then point query on Connecticut_CAMA_and_Parcel_Layer_2025 (Assessed_Total).",
        disclaimer:
          "Connecticut CAMA assessed values are for tax purposes — not a listing price or appraisal. Confirm with the local assessor.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Connecticut CAMA request failed",
    };
  }
}

const KENT_DE_PARCELS_URL =
  "https://gis.kentcountyde.gov/server/rest/services/Parcels/Parcels/FeatureServer/0/query";
const KENT_DE_OUT_FIELDS =
  "Parent,LOCATION,LOCATIONID,LANDASSESSMENT,IMPROVE,TOTALASSESSMENT,OWNERNAME,PropertyUse,StructureType,StructureDesc";

async function queryKentDeByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const tokens = parts.name.split(" ").filter((t) => !/^[NSEW]$/.test(t));
  const stem = (tokens[0] || "").replace(/'/g, "''");
  if (!stem) return null;
  const where = `UPPER(LOCATION) LIKE '${parts.num} %${stem}%'`;
  const url = new URL(KENT_DE_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", KENT_DE_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const want = `${parts.num} `;
  const feats = (json.features ?? [])
    .map((f) => {
      const site = String(readAttr(f.attributes, "LOCATION") ?? "")
        .toUpperCase()
        .replace(/\s+/g, " ")
        .trim();
      const tot = num(readAttr(f.attributes, "TOTALASSESSMENT")) ?? 0;
      const exact = site.startsWith(want) && site.includes(stem);
      return { attrs: f.attributes, tot, exact };
    })
    .filter((x) => x.tot > 0 && x.exact)
    .sort((a, b) => b.tot - a.tot);
  return feats[0]?.attrs ?? null;
}

async function lookupKentDe(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Kent County DE parcels (TOTALASSESSMENT)";
  try {
    const attrs =
      (await queryKentDeByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(KENT_DE_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Kent County DE parcel matched this address/point.",
      };
    }
    const tot = num(readAttr(attrs, "TOTALASSESSMENT"));
    const land = num(readAttr(attrs, "LANDASSESSMENT"));
    const improv = num(readAttr(attrs, "IMPROVE"));
    const market = tot != null && tot > 0 ? tot : null;
    const locId = readAttr(attrs, "LOCATIONID") ?? readAttr(attrs, "Parent");
    const site = readAttr(attrs, "LOCATION");
    const idStr = locId != null ? String(locId).trim() : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Kent",
        regionCode: "DE",
        parcelId: idStr,
        situsAddress: site != null ? `${String(site).trim()}, Kent County DE` : null,
        assessedUsd: market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null || improv != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${improv?.toLocaleString() ?? "—"} (Kent DE TOTALASSESSMENT).`
                : "Kent County DE total assessment — educational, not a listing price.",
          },
        ],
        acres: null,
        landUse: (() => {
          const use = readAttr(attrs, "PropertyUse");
          if (use != null && String(use).trim()) return String(use).trim();
          const struct = readAttr(attrs, "StructureDesc");
          return struct != null && String(struct).trim()
            ? String(struct).trim()
            : null;
        })(),
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://www.co.kent.de.us/Departments/Assessment.aspx",
        imapLabel: idStr ? `Kent DE location ${idStr}` : "Kent County DE Assessment",
        method:
          "Address (LOCATION) then point query on Kent County Parcels FeatureServer (TOTALASSESSMENT + PropertyUse).",
        disclaimer:
          "Kent County assessments are for tax purposes — not a listing price or appraisal. Confirm with Kent County Assessment.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Kent County DE parcel request failed",
    };
  }
}

const PROVIDENCE_RI_TAXROLL_URL =
  "https://data.providenceri.gov/resource/p9dd-mw2m.json";

async function queryProvidenceRiByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const tokens = parts.name.split(" ").filter((t) => !/^[NSEW]$/.test(t));
  const stem = (tokens[0] || "").replace(/'/g, "''");
  if (!stem) return null;
  const where = `upper(formated_address) like '${parts.num} %${stem}%'`;
  const url = new URL(PROVIDENCE_RI_TAXROLL_URL);
  url.searchParams.set("$where", where);
  url.searchParams.set("$order", "total_assmt DESC");
  url.searchParams.set("$limit", "8");
  url.searchParams.set(
    "$select",
    "p_id,tax_map,plat,lot,civic,street,suffix,formated_address,land_value,bldg_value,total_assmt,total_taxes,class_descrip",
  );
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const rows = (await res.json()) as Array<Record<string, unknown>>;
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const want = `${parts.num} `;
  const ranked = [...rows]
    .map((r) => {
      const site = String(r.formated_address ?? "")
        .toUpperCase()
        .replace(/\s+/g, " ")
        .trim();
      const tot = num(r.total_assmt) ?? 0;
      const exact = site.startsWith(want) && site.includes(stem);
      return { r, tot, exact };
    })
    .filter((x) => x.tot > 0 && x.exact)
    .sort((a, b) => b.tot - a.tot);
  return ranked[0]?.r ?? null;
}

async function lookupProvidenceRi(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "City of Providence RI 2026 Property Tax Roll (total_assmt)";
  try {
    // Open data tax roll is address-keyed; no reliable spatial filter on this view
    const row = await queryProvidenceRiByAddress(address);
    if (!row) {
      return {
        status: "unavailable",
        source,
        note: "No Providence RI tax-roll row matched this address.",
      };
    }
    const tot = num(row.total_assmt);
    const land = num(row.land_value);
    const bldg = num(row.bldg_value);
    const tax = num(row.total_taxes);
    const market = tot != null && tot > 0 ? tot : null;
    const pid = row.p_id ?? row.tax_map;
    const site = row.formated_address;
    const use = row.class_descrip;
    const idStr = pid != null ? String(pid).trim() : null;
    return {
      status: "ok",
      source,
      data: {
        county: "Providence",
        regionCode: "RI",
        parcelId: idStr,
        situsAddress:
          site != null ? `${String(site).trim()}, Providence RI` : null,
        assessedUsd: market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: tax != null && tax > 0 ? tax : null,
        taxAmountEstimated: false,
        valuationYear: 2026,
        history: [
          {
            year: 2026,
            assessedUsd: market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: tax != null && tax > 0 ? tax : null,
            note:
              land != null || bldg != null
                ? `Land $${land?.toLocaleString() ?? "—"} · building $${bldg?.toLocaleString() ?? "—"} (Providence total_assmt).`
                : "Providence 2026 tax-roll total assessment — educational, not a listing price.",
          },
        ],
        acres: null,
        landUse: use != null ? String(use) : null,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://data.providenceri.gov/Finance/2026-Property-Tax-Roll/p9dd-mw2m",
        imapLabel: idStr ? `Providence tax roll ${idStr}` : "Providence Property Tax Roll",
        method:
          "City of Providence open-data 2026 Property Tax Roll (p9dd-mw2m) by formated_address → total_assmt.",
        disclaimer:
          "Providence assessed values are for tax purposes — not a listing price or appraisal. Confirm with the City Tax Assessor.",
      ownerName: pickOwnerName(row as Record<string, unknown>),
      legalDescription: pickLegalDescription(row as Record<string, unknown>),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Providence RI tax-roll request failed",
    };
  }
}

const VT_PARCELS_URL =
  "https://services1.arcgis.com/BkFxaEFNwHqX3tAw/arcgis/rest/services/FS_VCGI_OPENDATA_Cadastral_VTPARCELS_poly_standardized_parcels_SP_v1/FeatureServer/0/query";
const VT_OUT_FIELDS =
  "TOWN,E911ADDR,LOCAPROP,LAND_LV,IMPRV_LV,HSITEVAL,GLVAL_HS,GLVAL_NR,OWNER1,DESCPROP,CAT,RESCODE";

function vtMarket(attrs: Record<string, unknown>): number | null {
  const site = num(readAttr(attrs, "HSITEVAL"));
  if (site != null && site > 0) return site;
  const sum =
    (num(readAttr(attrs, "LAND_LV")) ?? 0) +
    (num(readAttr(attrs, "IMPRV_LV")) ?? 0);
  return sum > 0 ? sum : null;
}

async function queryVtByAddress(
  address: string,
): Promise<Record<string, unknown> | null> {
  const parts = parseStreetParts(address);
  if (!parts) return null;
  const tokens = parts.name.split(" ").filter((t) => !/^[NSEW]$/.test(t));
  const stem = (tokens[0] || "").replace(/'/g, "''");
  if (!stem) return null;
  const addrUpper = address.toUpperCase().replace(/\./g, "");
  const cityMatch =
    addrUpper.match(/,\s*([A-Z ]+?)\s*,\s*VT\b/) ||
    addrUpper.match(/,\s*([A-Z ]+?)\s+VT\b/);
  const cityHint = cityMatch?.[1]?.trim().replace(/\s+/g, " ") || null;
  let where = `UPPER(E911ADDR) LIKE '${parts.num} %${stem}%'`;
  if (cityHint) {
    const town = cityHint.split(" ")[0].replace(/'/g, "''");
    where = `(${where}) AND UPPER(TOWN) LIKE '%${town}%'`;
  }
  const url = new URL(VT_PARCELS_URL);
  url.searchParams.set("where", where);
  url.searchParams.set("outFields", VT_OUT_FIELDS);
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("f", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    features?: Array<{ attributes: Record<string, unknown> }>;
  };
  const want = `${parts.num} `;
  const feats = (json.features ?? [])
    .map((f) => {
      const site = String(readAttr(f.attributes, "E911ADDR") ?? "")
        .toUpperCase()
        .replace(/\s+/g, " ")
        .trim();
      const market = vtMarket(f.attributes) ?? 0;
      const exact = site.startsWith(want) && site.includes(stem);
      return { attrs: f.attributes, market, exact };
    })
    .filter((x) => x.market > 0 && x.exact)
    .sort((a, b) => b.market - a.market);
  return feats[0]?.attrs ?? null;
}

async function lookupVtParcels(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source = "Vermont VCGI standardized parcels (HSITEVAL / LAND_LV+IMPRV_LV)";
  try {
    const attrs =
      (await queryVtByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(VT_PARCELS_URL, lat, lng));
    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Vermont standardized parcel matched this address/point.",
      };
    }
    const market = vtMarket(attrs);
    const land = num(readAttr(attrs, "LAND_LV"));
    const impr = num(readAttr(attrs, "IMPRV_LV"));
    const town = readAttr(attrs, "TOWN");
    const site = readAttr(attrs, "E911ADDR") ?? readAttr(attrs, "LOCAPROP");
    const idStr =
      site != null && town != null
        ? `${String(town).trim()}:${String(site).trim()}`
        : site != null
          ? String(site).trim()
          : null;
    return {
      status: "ok",
      source,
      data: {
        county: town != null ? String(town) : "Vermont",
        regionCode: "VT",
        parcelId: idStr,
        situsAddress:
          site != null
            ? `${String(site).trim()}${town != null ? `, ${String(town).trim()}` : ""}, VT`
            : null,
        assessedUsd: market,
        taxableUsd: null,
        marketOrJustUsd: market,
        taxAmountUsd: null,
        taxAmountEstimated: false,
        valuationYear: null,
        history: [
          {
            year: null,
            assessedUsd: market,
            taxableUsd: null,
            marketOrJustUsd: market,
            taxAmountUsd: null,
            note:
              land != null || impr != null
                ? `Land $${land?.toLocaleString() ?? "—"} · improvements $${impr?.toLocaleString() ?? "—"} (VT HSITEVAL).`
                : "Vermont standardized parcel listed value — educational, not a listing price.",
          },
        ],
        acres: null,
        landUse: (() => {
          const desc = readAttr(attrs, "DESCPROP");
          const cat = readAttr(attrs, "CAT");
          const descStr = desc != null ? String(desc).trim() : "";
          const catStr = cat != null ? String(cat).trim().toUpperCase() : "";
          if (catStr && descStr) return `CAT ${catStr} — ${descStr}`;
          if (descStr) return descStr;
          if (catStr) return `CAT ${catStr}`;
          return null;
        })(),
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd: null,
        lastSaleDate: null,
        deedBook: null,
        deedPage: null,
        imapUrl: "https://geodata.vermont.gov/datasets/VCGI::vt-data-statewide-standardized-parcel-data-parcel-polygons/",
        imapLabel: idStr ? `VT parcel ${idStr}` : "Vermont VCGI parcels",
        method:
          "Address (E911ADDR + TOWN) then point query on VCGI standardized parcels (HSITEVAL; DESCPROP/CAT land-use).",
        disclaimer:
          "Vermont listed values are for tax/equalization context — not a listing price or appraisal. Confirm with the local listers.",
      ownerName: pickOwnerName(attrs),
      legalDescription: pickLegalDescription(attrs),
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Vermont parcel request failed",
    };
  }
}

type ManateeTaxBillYear = {
  year: number;
  amountUsd: number;
  status: string | null;
};

/**
 * Manatee PA GIS has JUSTVAL but no annual tax bill. Uses shared ptaxweb
 * discovery (Manatee Tax Collector on secure.taxcollector.com).
 */
async function fetchManateeTaxCollectorBills(
  parcelId: string,
): Promise<ManateeTaxBillYear[]> {
  const hit = await tryPtaxwebBillSearch(
    "https://secure.taxcollector.com",
    parcelId,
  );
  return hit?.bills ?? [];
}

async function lookupManatee(
  lat: number,
  lng: number,
  address: string,
): Promise<SourceResult<ParcelTaxRecord>> {
  const source =
    "Manatee County open parcels (Property Appraiser GIS) + Tax Collector";
  try {
    const attrs =
      (await queryManateeByAddress(address)) ||
      (await queryArcGisPoint<Record<string, unknown>>(MANATEE_PARCELS_URL, lat, lng));

    if (!attrs) {
      return {
        status: "unavailable",
        source,
        note: "No Manatee County parcel matched this address/point.",
      };
    }

    const parcelId = readAttr(attrs, "PARCEL_ID");
    const parcelIdStr = parcelId != null ? String(parcelId).trim() : null;
    const situs = readAttr(attrs, "PRIMARY_ADDRESS");
    const just = num(readAttr(attrs, "JUSTVAL"));
    const sale = num(readAttr(attrs, "SALEPRICE"));
    const saleDate = readAttr(attrs, "SALEDATE");
    const acres = num(readAttr(attrs, "ACRES"));
    const lucDesc = readAttr(attrs, "LUC_DESCRIPTION");
    const futureLu = readAttr(attrs, "FUTURE_LAND_USE");
    const landUse =
      lucDesc != null && String(lucDesc).trim()
        ? String(lucDesc).trim()
        : futureLu != null && String(futureLu).trim()
          ? String(futureLu).trim()
          : null;

    let taxBills: ManateeTaxBillYear[] = [];
    if (parcelIdStr) {
      try {
        taxBills = await fetchManateeTaxCollectorBills(parcelIdStr);
      } catch {
        taxBills = [];
      }
    }
    const latestBill = taxBills[0] ?? null;
    const owner = pickOwnerName(attrs);
    const saleDateLabel = saleDate != null ? String(saleDate) : null;
    const localTransfer =
      sale || saleDate || owner
        ? [
            {
              id: "manatee-last-sale",
              dateLabel: saleDateLabel,
              amountUsd: sale && sale > 100 ? sale : null,
              grantor: null as null,
              grantee: owner,
              deedRef: null as null,
              source: "Manatee County PA GIS (OWNER / SALEPRICE / SALEDATE)",
            },
          ]
        : [];
    const flSalesAttrs = await queryFlParcelsSalesByCounty(
      "Manatee",
      address,
      lat,
      lng,
    );
    const flSales = flSalesAttrs
      ? fdorSaleSlots(flSalesAttrs, "Manatee FL_Parcels SALE_PRC1/2 / OR_BOOK")
      : [];
    const sales = flSales.length ? flSales : localTransfer;
    const latest = sales[0] ?? null;

    return {
      status: "ok",
      source: flSales.length
        ? "Manatee PA GIS + Tax Collector + FL_Parcels sale slots (public)"
        : source,
      data: {
        county: "Manatee",
        regionCode: "FL",
        parcelId: parcelIdStr,
        situsAddress: situs != null ? String(situs) : null,
        assessedUsd: just,
        taxableUsd: null,
        marketOrJustUsd: just,
        taxAmountUsd: latestBill?.amountUsd ?? null,
        taxAmountEstimated: false,
        valuationYear: latestBill?.year ?? null,
        history: [
          {
            year: latestBill?.year ?? null,
            assessedUsd: just,
            taxableUsd: null,
            marketOrJustUsd: just,
            taxAmountUsd: latestBill?.amountUsd ?? null,
            note:
              latestBill != null
                ? `Manatee Tax Collector ${latestBill.year} bill${
                    latestBill.status ? ` (${latestBill.status})` : ""
                  }; JUSTVAL is assessed just value — educational, not a market listing price.`
                : just != null
                  ? "Manatee JUSTVAL (assessed just value) — educational, not a market listing price. Annual tax bill not published by county on this lookup."
                  : "Manatee parcel matched; JUSTVAL unavailable on this feature.",
          },
          ...taxBills.slice(1, 5).map((b) => ({
            year: b.year,
            assessedUsd: null,
            taxableUsd: null,
            marketOrJustUsd: null,
            taxAmountUsd: b.amountUsd,
            note: `Manatee Tax Collector ${b.year} bill${b.status ? ` (${b.status})` : ""}.`,
          })),
        ],
        acres,
        landUse,
        yearBuilt: null,
        livingAreaSqft: null,
        lastSalePriceUsd:
          latest?.amountUsd ?? (sale && sale > 100 ? sale : null),
        lastSaleDate: latest?.dateLabel ?? saleDateLabel,
        deedBook: null,
        deedPage: null,
        imapUrl: parcelIdStr
          ? `https://www.manateepao.gov/parcel/?parid=${encodeURIComponent(parcelIdStr)}`
          : "https://www.manateepao.gov/",
        imapLabel: "Manatee County Property Appraiser",
        method: latestBill
          ? "PA GIS parcel (PRIMARY_ADDRESS / JUSTVAL) plus Manatee Tax Collector bill; FL_Parcels SALE_PRC1/2 multi-sale deepen."
          : "Manatee open parcels (PRIMARY_ADDRESS / JUSTVAL); FL_Parcels SALE_PRC1/2 multi-sale deepen by CountyName=Manatee.",
        disclaimer:
          "Manatee JUSTVAL is assessed just value — not a listing price or appraisal. Tax amounts come from the Manatee County Tax Collector when published and are educational, not a payoff quote. Confirm with the Property Appraiser / Tax Collector.",
        ownerName: owner,
        legalDescription:
          pickLegalDescription(attrs) ||
          (flSalesAttrs ? pickLegalDescription(flSalesAttrs) : null),
        ownershipHistory: sales,
        priorSaleHistory: sales,
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source,
      note: e instanceof Error ? e.message : "Manatee parcel request failed",
    };
  }
}

/**
 * After a county assessor adapter returns, auto-discover an official tax bill
 * when the GIS layer did not publish one. Fresh on every lookup.
 */
async function enrichParcelTaxWithDiscoveredBill(
  result: SourceResult<ParcelTaxRecord>,
  input: {
    regionCode: string;
    countyHint?: string | null;
  },
): Promise<SourceResult<ParcelTaxRecord>> {
  if (!result.data) return result;
  if (
    result.data.taxAmountUsd != null &&
    Number.isFinite(result.data.taxAmountUsd) &&
    result.data.taxAmountUsd > 0
  ) {
    return result;
  }
  if (!result.data.parcelId) return result;

  try {
    const discovered = await discoverTaxBill({
      regionCode: input.regionCode || result.data.regionCode,
      county: result.data.county || input.countyHint,
      parcelId: result.data.parcelId,
    });
    if (!discovered) return result;
    return {
      ...result,
      source: `${result.source} + ${discovered.sourceLabel}`,
      data: applyDiscoveredTaxBill(result.data, discovered),
    };
  } catch {
    return result;
  }
}

/**
 * Resolve parcel tax / iMap for an address. County adapters expand over time;
 * outside known pilots → skipped with disclosure.
 * Tax bills: GIS amount when published, else nationwide auto-discovery
 * (Manatee ptaxweb template), else UI "tax bill not published by county".
 */
export async function lookupParcelTax(input: {
  lat: number;
  lng: number;
  address: string;
  regionCode: string;
  countyHint?: string | null;
}): Promise<SourceResult<ParcelTaxRecord>> {
  const cacheKey = parcelTaxCacheKey(input);
  const cached = getCachedParcelTax(cacheKey);
  if (cached) {
    return {
      ...cached,
      source: cached.source
        ? `${cached.source} (cached)`
        : "Parcel tax (cached)",
    };
  }
  const raw = await lookupParcelTaxAdapters(input);
  const enriched = await enrichParcelTaxWithDiscoveredBill(raw, input);
  if (enriched.data) {
    enriched.data = {
      ...enriched.data,
      ownerName: enriched.data.ownerName ?? null,
      legalDescription: enriched.data.legalDescription ?? null,
      sourceLabel: enriched.source || enriched.data.sourceLabel || null,
      fetchedAt: new Date().toISOString(),
    };
  }
  setCachedParcelTax(cacheKey, enriched);
  return enriched;
}

async function lookupParcelTaxAdapters(input: {
  lat: number;
  lng: number;
  address: string;
  regionCode: string;
  countyHint?: string | null;
}): Promise<SourceResult<ParcelTaxRecord>> {
  const county = (input.countyHint || "").toUpperCase();
  const addr = input.address.toUpperCase();

  // Manatee before Sarasota — Bradenton Beach / barrier-island points sit near the
  // old Sarasota spatial fallback bbox and must not be stolen.
  const manateeHint =
    input.regionCode === "FL" &&
    (county.includes("MANATEE") ||
      county.includes("BRADENTON") ||
      addr.includes("MANATEE") ||
      addr.includes("BRADENTON") ||
      addr.includes("ANNA MARIA") ||
      addr.includes("HOLMES BEACH") ||
      addr.includes("PALMETTO") ||
      addr.includes("ELLENTON") ||
      /\b3421[7-9]\b/.test(addr) ||
      /\b3420[5-9]\b/.test(addr) ||
      // Coastal Manatee / Bradenton Beach approx (west of -82.65, north of ~27.35)
      (input.lng >= -82.85 &&
        input.lng <= -82.55 &&
        input.lat >= 27.35 &&
        input.lat <= 27.65));
  if (manateeHint) {
    return lookupManatee(input.lat, input.lng, input.address);
  }

  const hillsboroughHint =
    input.regionCode === "FL" &&
    (county.includes("HILLSBOROUGH") ||
      county.includes("TAMPA") ||
      addr.includes("HILLSBOROUGH") ||
      addr.includes("TAMPA") ||
      addr.includes("TEMPLE TERRACE") ||
      addr.includes("PLANT CITY") ||
      /\b336[0-9]{2}\b/.test(addr) ||
      // Hillsborough / Tampa Bay metro approx
      (input.lng >= -82.9 &&
        input.lng <= -82.05 &&
        input.lat >= 27.7 &&
        input.lat <= 28.2));
  if (hillsboroughHint) {
    return lookupHillsborough(input.lat, input.lng, input.address);
  }

  const palmBeachHint =
    input.regionCode === "FL" &&
    (county.includes("PALM BEACH") ||
      county.includes("PALM BEACH COUNTY") ||
      addr.includes("WEST PALM BEACH") ||
      addr.includes("BOCA RATON") ||
      addr.includes("DELRAY BEACH") ||
      addr.includes("BOYNTON BEACH") ||
      addr.includes("JUPITER") ||
      addr.includes("PALM BEACH") ||
      /\b334[0-9]{2}\b/.test(addr) ||
      // Palm Beach County approx bbox
      (input.lng >= -80.45 &&
        input.lng <= -80.0 &&
        input.lat >= 26.3 &&
        input.lat <= 26.98));
  if (palmBeachHint) {
    return lookupPalmBeach(input.lat, input.lng, input.address);
  }

  const browardHint =
    input.regionCode === "FL" &&
    (county.includes("BROWARD") ||
      addr.includes("FORT LAUDERDALE") ||
      addr.includes("FT LAUDERDALE") ||
      addr.includes("HOLLYWOOD") ||
      addr.includes("PEMBROKE PINES") ||
      addr.includes("CORAL SPRINGS") ||
      addr.includes("POMPANO") ||
      addr.includes("DAVIE") ||
      addr.includes("PLANTATION") ||
      /\b333[0-9]{2}\b/.test(addr) ||
      /\b330[0-9]{2}\b/.test(addr) ||
      // Broward County approx bbox
      (input.lng >= -80.45 &&
        input.lng <= -80.05 &&
        input.lat >= 25.95 &&
        input.lat <= 26.35));
  if (browardHint) {
    return lookupBroward(input.lat, input.lng, input.address);
  }

  const pinellasHint =
    input.regionCode === "FL" &&
    (county.includes("PINELLAS") ||
      addr.includes("ST PETERSBURG") ||
      addr.includes("SAINT PETERSBURG") ||
      addr.includes("CLEARWATER") ||
      addr.includes("LARGO") ||
      addr.includes("PINELLAS") ||
      addr.includes("PALM HARBOR") ||
      /\b337[0-9]{2}\b/.test(addr) ||
      // Pinellas peninsula approx
      (input.lng >= -82.85 &&
        input.lng <= -82.55 &&
        input.lat >= 27.6 &&
        input.lat <= 28.2));
  if (pinellasHint) {
    return lookupPinellas(input.lat, input.lng, input.address);
  }

  const sarasotaHint =
    input.regionCode === "FL" &&
    (county.includes("SARASOTA") ||
      addr.includes("SARASOTA") ||
      // Downtown Ringling / coastal Sarasota ZIP band often in Justin samples
      /\b3423[0-9]\b/.test(addr));

  if (sarasotaHint) {
    return lookupSarasota(input.lat, input.lng, input.address);
  }

  // Spatial fallback for FL points inside Sarasota bbox (approx; excludes Manatee strip above)
  if (
    input.regionCode === "FL" &&
    input.lng >= -82.65 &&
    input.lng <= -82.25 &&
    input.lat >= 27.0 &&
    input.lat <= 27.45
  ) {
    return lookupSarasota(input.lat, input.lng, input.address);
  }

  const montgomeryMdHint =
    input.regionCode === "MD" &&
    (county.includes("MONTGOMERY") ||
      addr.includes("ROCKVILLE") ||
      addr.includes("BETHESDA") ||
      addr.includes("SILVER SPRING") ||
      addr.includes("GERMANTOWN") ||
      addr.includes("GAITHERSBURG") ||
      addr.includes("POTOMAC") ||
      /\b208[0-9]{2}\b/.test(addr) ||
      /\b209[0-9]{2}\b/.test(addr) ||
      (input.lng >= -77.55 &&
        input.lng <= -76.9 &&
        input.lat >= 38.9 &&
        input.lat <= 39.35));
  if (montgomeryMdHint) {
    return lookupMontgomeryMd(input.lat, input.lng, input.address);
  }

  const anneArundelMdHint =
    input.regionCode === "MD" &&
    (county.includes("ANNE ARUNDEL") ||
      county.includes("ANNEARUNDEL") ||
      addr.includes("ANNAPOLIS") ||
      addr.includes("GLEN BURNIE") ||
      addr.includes("SEVERNA PARK") ||
      addr.includes("PASADENA") ||
      addr.includes("CROFTON") ||
      addr.includes("ODENTON") ||
      addr.includes("EDGEWATER") ||
      addr.includes("ARNOLD") ||
      /\b214[0-9]{2}\b/.test(addr) ||
      (input.lng >= -76.85 &&
        input.lng <= -76.4 &&
        input.lat >= 38.7 &&
        input.lat <= 39.15));
  if (anneArundelMdHint) {
    return lookupAnneArundelMd(input.lat, input.lng, input.address);
  }

  const princeGeorgesMdHint =
    input.regionCode === "MD" &&
    (county.includes("PRINCE GEORGE") ||
      county.includes("PRINCE GEORGE'S") ||
      addr.includes("BOWIE") ||
      addr.includes("LAUREL") ||
      addr.includes("HYATTSVILLE") ||
      addr.includes("COLLEGE PARK") ||
      addr.includes("UPPER MARLBORO") ||
      addr.includes("OXON HILL") ||
      addr.includes("FORT WASHINGTON") ||
      addr.includes("SUITLAND") ||
      addr.includes("LANDOVER") ||
      /\b207[0-9]{2}\b/.test(addr) ||
      (input.lng >= -77.1 &&
        input.lng <= -76.65 &&
        input.lat >= 38.7 &&
        input.lat <= 39.15));
  if (princeGeorgesMdHint) {
    return lookupPrinceGeorgesMd(input.lat, input.lng, input.address);
  }

  const charlesMdHint =
    input.regionCode === "MD" &&
    (county.includes("CHARLES") ||
      addr.includes("WALDORF") ||
      addr.includes("LA PLATA") ||
      addr.includes("INDIAN HEAD") ||
      addr.includes("PORT TOBACCO") ||
      addr.includes("WHITE PLAINS") ||
      addr.includes("BRYANS ROAD") ||
      /\b2060[13]\b/.test(addr) ||
      /\b2064[06]\b/.test(addr) ||
      /\b2067[57]\b/.test(addr) ||
      /\b2069[35]\b/.test(addr) ||
      (input.lng >= -77.3 &&
        input.lng <= -76.85 &&
        input.lat >= 38.35 &&
        input.lat <= 38.7));
  if (charlesMdHint) {
    return lookupCharlesMd(input.lat, input.lng, input.address);
  }

  const wicomicoMdHint =
    input.regionCode === "MD" &&
    (county.includes("WICOMICO") ||
      addr.includes("SALISBURY") ||
      addr.includes("FRUITLAND") ||
      addr.includes("DELMAR") ||
      addr.includes("PITTSVILLE") ||
      addr.includes("WILLARDS") ||
      /\b2180[1-4]\b/.test(addr) ||
      /\b2182[26]\b/.test(addr) ||
      /\b2183[57]\b/.test(addr) ||
      /\b2184[09]\b/.test(addr) ||
      /\b2187[45]\b/.test(addr) ||
      (input.lng >= -75.9 &&
        input.lng <= -75.45 &&
        input.lat >= 38.2 &&
        input.lat <= 38.55));
  if (wicomicoMdHint) {
    return lookupWicomicoMd(input.lat, input.lng, input.address);
  }

  const stMarysMdHint =
    input.regionCode === "MD" &&
    (county.includes("ST. MARY") ||
      county.includes("ST MARY") ||
      county.includes("SAINT MARY") ||
      addr.includes("LEONARDTOWN") ||
      addr.includes("LEXINGTON PARK") ||
      (addr.includes("CALIFORNIA") && /\bMD\b/.test(addr)) ||
      addr.includes("GREAT MILLS") ||
      addr.includes("MECHANICSVILLE") ||
      /\b2065[0-9]\b/.test(addr) ||
      /\b2061[89]\b/.test(addr) ||
      /\b2062[0-9]\b/.test(addr) ||
      /\b2063[46]\b/.test(addr) ||
      /\b2067[04]\b/.test(addr) ||
      /\b2068[06]\b/.test(addr) ||
      /\b2069[02]\b/.test(addr) ||
      (input.lng >= -76.85 &&
        input.lng <= -76.3 &&
        input.lat >= 38.05 &&
        input.lat <= 38.55));
  if (stMarysMdHint) {
    return lookupStMarysMd(input.lat, input.lng, input.address);
  }

  const baltimoreCountyMdHint =
    input.regionCode === "MD" &&
    ((county.includes("BALTIMORE") && !county.includes("CITY")) ||
      addr.includes("TOWSON") ||
      addr.includes("CATONSVILLE") ||
      addr.includes("DUNDALK") ||
      addr.includes("ESSEX") ||
      addr.includes("OWINGS MILLS") ||
      addr.includes("COCKEYSVILLE") ||
      addr.includes("PARKVILLE") ||
      addr.includes("WHITE MARSH") ||
      /\b210[0-9]{2}\b/.test(addr) ||
      /\b211[0-9]{2}\b/.test(addr) ||
      (input.lng >= -76.9 &&
        input.lng <= -76.35 &&
        input.lat >= 39.2 &&
        input.lat <= 39.75));
  if (baltimoreCountyMdHint) {
    return lookupBaltimoreCountyMd(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "MD") {
    return lookupMarylandImap(input.lat, input.lng, input.address);
  }

  // CA: San Francisco before Los Angeles (SF city is not LA County)
  const sfHint =
    input.regionCode === "CA" &&
    (county.includes("SAN FRANCISCO") ||
      county.includes("SF") ||
      addr.includes("SAN FRANCISCO") ||
      /\b9410[0-9]\b/.test(addr) ||
      /\b9411[0-9]\b/.test(addr) ||
      /\b9412[0-9]\b/.test(addr) ||
      /\b9413[0-4]\b/.test(addr) ||
      (input.lng >= -122.52 &&
        input.lng <= -122.35 &&
        input.lat >= 37.7 &&
        input.lat <= 37.84));
  if (sfHint) {
    return lookupSfAssessor(input.lat, input.lng, input.address);
  }

  const laCountyHint =
    input.regionCode === "CA" &&
    (county.includes("LOS ANGELES") ||
      county.includes("LA COUNTY") ||
      addr.includes("LOS ANGELES") ||
      addr.includes("LONG BEACH") ||
      addr.includes("PASADENA") ||
      addr.includes("GLENDALE") ||
      addr.includes("SANTA MONICA") ||
      addr.includes("BURBANK") ||
      addr.includes("TORRANCE") ||
      addr.includes("INGLEWOOD") ||
      addr.includes("POMONA") ||
      addr.includes("LANCASTER") ||
      addr.includes("PALMDALE") ||
      addr.includes("DOWNEY") ||
      addr.includes("WEST HOLLYWOOD") ||
      addr.includes("BEVERLY HILLS") ||
      addr.includes("CULVER CITY") ||
      addr.includes("MALIBU") ||
      /\b900[0-9]{2}\b/.test(addr) ||
      /\b901[0-9]{2}\b/.test(addr) ||
      /\b902[0-9]{2}\b/.test(addr) ||
      /\b903[0-9]{2}\b/.test(addr) ||
      /\b904[0-9]{2}\b/.test(addr) ||
      /\b905[0-9]{2}\b/.test(addr) ||
      /\b906[0-9]{2}\b/.test(addr) ||
      /\b907[0-9]{2}\b/.test(addr) ||
      /\b908[0-9]{2}\b/.test(addr) ||
      /\b910[0-9]{2}\b/.test(addr) ||
      /\b911[0-9]{2}\b/.test(addr) ||
      /\b912[0-9]{2}\b/.test(addr) ||
      /\b913[0-9]{2}\b/.test(addr) ||
      /\b914[0-9]{2}\b/.test(addr) ||
      /\b915[0-9]{2}\b/.test(addr) ||
      /\b916[0-9]{2}\b/.test(addr) ||
      /\b917[0-9]{2}\b/.test(addr) ||
      /\b918[0-9]{2}\b/.test(addr) ||
      // LA County metro approx (excludes SF bay)
      (input.lng >= -118.95 &&
        input.lng <= -117.65 &&
        input.lat >= 33.7 &&
        input.lat <= 34.85));
  if (laCountyHint) {
    return lookupLaCounty(input.lat, input.lng, input.address);
  }

  const jeffersonAlHint =
    input.regionCode === "AL" &&
    (county.includes("JEFFERSON") ||
      addr.includes("BIRMINGHAM") ||
      addr.includes("HOOVER") ||
      addr.includes("VESTAVIA") ||
      addr.includes("HOMEWOOD") ||
      addr.includes("BESSEMER") ||
      addr.includes("TRUSSVILLE") ||
      /\b352[0-9]{2}\b/.test(addr) ||
      /\b3502[02]\b/.test(addr) ||
      /\b3506[4]\b/.test(addr) ||
      (input.lng >= -87.2 &&
        input.lng <= -86.55 &&
        input.lat >= 33.25 &&
        input.lat <= 33.75));
  if (jeffersonAlHint) {
    return lookupJeffersonAl(input.lat, input.lng, input.address);
  }

  const mobileAlHint =
    input.regionCode === "AL" &&
    (county.includes("MOBILE") ||
      addr.includes("MOBILE") ||
      addr.includes("PRICHARD") ||
      addr.includes("CHICKASAW") ||
      addr.includes("SARALAND") ||
      /\b3660[0-9]\b/.test(addr) ||
      /\b3661[0-9]\b/.test(addr) ||
      (input.lng >= -88.35 &&
        input.lng <= -87.85 &&
        input.lat >= 30.45 &&
        input.lat <= 30.85));
  if (mobileAlHint) {
    return lookupMobileAl(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "DC") {
    return lookupDcAssessor(input.lat, input.lng, input.address);
  }

  const nycHint =
    input.regionCode === "NY" &&
    (county.includes("NEW YORK") ||
      county.includes("KINGS") ||
      county.includes("QUEENS") ||
      county.includes("BRONX") ||
      county.includes("RICHMOND") ||
      county.includes("BROOKLYN") ||
      county.includes("MANHATTAN") ||
      county.includes("STATEN") ||
      addr.includes("NEW YORK") ||
      addr.includes("BROOKLYN") ||
      addr.includes("QUEENS") ||
      addr.includes("BRONX") ||
      addr.includes("STATEN ISLAND") ||
      addr.includes("MANHATTAN") ||
      /\b100[0-9]{2}\b/.test(addr) ||
      /\b101[0-9]{2}\b/.test(addr) ||
      /\b102[0-9]{2}\b/.test(addr) ||
      /\b103[0-9]{2}\b/.test(addr) ||
      /\b104[0-9]{2}\b/.test(addr) ||
      /\b111[0-9]{2}\b/.test(addr) ||
      /\b112[0-9]{2}\b/.test(addr) ||
      /\b113[0-9]{2}\b/.test(addr) ||
      /\b114[0-9]{2}\b/.test(addr) ||
      (input.lng >= -74.26 &&
        input.lng <= -73.7 &&
        input.lat >= 40.49 &&
        input.lat <= 40.92));
  if (nycHint) {
    return lookupNycPluto(input.lat, input.lng, input.address);
  }

  const monroeNyHint =
    input.regionCode === "NY" &&
    (county.includes("MONROE") ||
      addr.includes("ROCHESTER") ||
      addr.includes("GREECE") ||
      addr.includes("IRONDEQUOIT") ||
      addr.includes("SPENCERPORT") ||
      addr.includes("BROCKPORT") ||
      addr.includes("WEBSTER") ||
      /\b146[0-9]{2}\b/.test(addr) ||
      /\b145[0-9]{2}\b/.test(addr) ||
      (input.lng >= -77.95 &&
        input.lng <= -77.35 &&
        input.lat >= 43.0 &&
        input.lat <= 43.35));
  if (monroeNyHint) {
    return lookupMonroeNy(input.lat, input.lng, input.address);
  }

  const alexandriaVaHint =
    input.regionCode === "VA" &&
    (county.includes("ALEXANDRIA") ||
      addr.includes("ALEXANDRIA") ||
      /\b2230[0-9]\b/.test(addr) ||
      /\b2231[0-4]\b/.test(addr) ||
      (input.lng >= -77.15 &&
        input.lng <= -77.03 &&
        input.lat >= 38.79 &&
        input.lat <= 38.86));
  if (alexandriaVaHint) {
    return lookupAlexandriaVa(input.lat, input.lng, input.address);
  }

  const ebrHint =
    input.regionCode === "LA" &&
    (county.includes("EAST BATON ROUGE") ||
      county.includes("BATON ROUGE") ||
      addr.includes("BATON ROUGE") ||
      /\b7080[0-9]\b/.test(addr) ||
      /\b7081[0-9]\b/.test(addr) ||
      (input.lng >= -91.3 &&
        input.lng <= -90.9 &&
        input.lat >= 30.3 &&
        input.lat <= 30.6));
  if (ebrHint) {
    return lookupEbrLa(input.lat, input.lng, input.address);
  }

  const hindsHint =
    input.regionCode === "MS" &&
    (county.includes("HINDS") ||
      county.includes("JACKSON") ||
      addr.includes("JACKSON") ||
      /\b3920[0-9]\b/.test(addr) ||
      /\b3921[0-6]\b/.test(addr) ||
      (input.lng >= -90.4 &&
        input.lng <= -90.05 &&
        input.lat >= 32.15 &&
        input.lat <= 32.45));
  if (hindsHint) {
    return lookupHindsMs(input.lat, input.lng, input.address);
  }

  const bostonHint =
    input.regionCode === "MA" &&
    (county.includes("SUFFOLK") ||
      county.includes("BOSTON") ||
      addr.includes("BOSTON") ||
      addr.includes("EAST BOSTON") ||
      addr.includes("SOUTH BOSTON") ||
      addr.includes("CHARLESTOWN") ||
      addr.includes("ROXBURY") ||
      addr.includes("DORCHESTER") ||
      addr.includes("JAMAICA PLAIN") ||
      /\b021[0-9]{2}\b/.test(addr) ||
      /\b0221[0-5]\b/.test(addr) ||
      (input.lng >= -71.2 &&
        input.lng <= -70.95 &&
        input.lat >= 42.22 &&
        input.lat <= 42.4));
  if (bostonHint) {
    return lookupBostonMa(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "NJ") {
    return lookupNjModiv(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "CT") {
    return lookupCtCama(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "SC") {
    return lookupCharlestonSc(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "AK") {
    return lookupAnchorageAk(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "UT") {
    return lookupSaltLakeUt(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "IL") {
    const cookHint =
      input.address.toUpperCase().includes("CHICAGO") ||
      /\b606\d{2}\b/.test(input.address) ||
      (input.lng >= -88.3 &&
        input.lng <= -87.3 &&
        input.lat >= 41.4 &&
        input.lat <= 42.2);
    if (cookHint) {
      return lookupCookIl(input.lat, input.lng, input.address);
    }
    return lookupDuPageIl(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "ID") {
    return lookupAdaId(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "NM") {
    return lookupBernalilloNm(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "AR") {
    return lookupArkansasCamp(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "MO") {
    const beltonMoHint =
      county.includes("CASS") ||
      addr.includes("BELTON") ||
      /\b64012\b/.test(addr) ||
      (input.lng >= -94.6 &&
        input.lng <= -94.45 &&
        input.lat >= 38.75 &&
        input.lat <= 38.86);
    if (beltonMoHint) {
      return lookupBeltonMo(input.lat, input.lng, input.address);
    }
    return lookupJacksonMo(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "IA") {
    return lookupPolkIa(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "KS") {
    return lookupShawneeKs(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "NE") {
    return lookupDouglasNe(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "SD") {
    return lookupMinnehahaSd(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "MT") {
    return lookupMontanaCadastral(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "WY") {
    return lookupWyomingParcels(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "HI") {
    return lookupHonoluluHi(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "WV") {
    return lookupKanawhaWv(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "KY") {
    return lookupBooneKy(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "ND") {
    return lookupFargoNd(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "ME") {
    return lookupMaineOrganizedTowns(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "NH") {
    return lookupManchesterNh(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "PR") {
    return lookupCrimPr(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "GU") {
    return lookupGuamParcel26(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "VI") {
    return lookupUsviCaptureCama(input.lat, input.lng, input.address);
  }

  const kentDeHint =
    input.regionCode === "DE" &&
    (county.includes("KENT") ||
      addr.includes("DOVER") ||
      addr.includes("SMYRNA") ||
      addr.includes("MILFORD") ||
      /\b1990[0-9]\b/.test(addr) ||
      /\b19901\b/.test(addr) ||
      /\b19904\b/.test(addr) ||
      (input.lng >= -75.8 &&
        input.lng <= -75.3 &&
        input.lat >= 38.9 &&
        input.lat <= 39.3));
  if (kentDeHint || input.regionCode === "DE") {
    // Kent is the live DE flagship; other DE counties fall through to Kent spatial only when hinted,
    // else still attempt Kent address match for Dover-area samples.
    return lookupKentDe(input.lat, input.lng, input.address);
  }

  const providenceRiHint =
    input.regionCode === "RI" &&
    (county.includes("PROVIDENCE") ||
      addr.includes("PROVIDENCE") ||
      /\b0290[0-9]\b/.test(addr) ||
      (input.lng >= -71.48 &&
        input.lng <= -71.35 &&
        input.lat >= 41.78 &&
        input.lat <= 41.87));
  if (providenceRiHint || input.regionCode === "RI") {
    return lookupProvidenceRi(input.lat, input.lng, input.address);
  }

  if (input.regionCode === "VT") {
    return lookupVtParcels(input.lat, input.lng, input.address);
  }

  const orangeFlHint =
    input.regionCode === "FL" &&
    (county.includes("ORANGE") ||
      addr.includes("ORLANDO") ||
      addr.includes("WINTER PARK") ||
      addr.includes("APOPKA") ||
      addr.includes("OCOEE") ||
      addr.includes("WINTER GARDEN") ||
      /\b328[0-9]{2}\b/.test(addr) ||
      /\b327[0-9]{2}\b/.test(addr) ||
      // Orange County FL / Orlando metro approx
      (input.lng >= -81.65 &&
        input.lng <= -81.15 &&
        input.lat >= 28.35 &&
        input.lat <= 28.75));
  if (orangeFlHint) {
    return lookupOrangeFl(input.lat, input.lng, input.address);
  }

  const duvalHint =
    input.regionCode === "FL" &&
    (county.includes("DUVAL") ||
      addr.includes("JACKSONVILLE") ||
      addr.includes("JAX BEACH") ||
      addr.includes("JACKSONVILLE BEACH") ||
      addr.includes("ATLANTIC BEACH") ||
      addr.includes("NEPTUNE BEACH") ||
      /\b322[0-9]{2}\b/.test(addr) ||
      // Duval / Jacksonville metro approx
      (input.lng >= -81.9 &&
        input.lng <= -81.35 &&
        input.lat >= 30.1 &&
        input.lat <= 30.55));
  if (duvalHint) {
    return lookupDuval(input.lat, input.lng, input.address);
  }

  const leeFlHint =
    input.regionCode === "FL" &&
    (county.includes("LEE") ||
      addr.includes("FORT MYERS") ||
      addr.includes("FT MYERS") ||
      addr.includes("CAPE CORAL") ||
      addr.includes("LEHIGH ACRES") ||
      addr.includes("BONITA SPRINGS") ||
      addr.includes("ESTERO") ||
      /\b339[0-9]{2}\b/.test(addr) ||
      // Lee County approx bbox
      (input.lng >= -82.3 &&
        input.lng <= -81.6 &&
        input.lat >= 26.35 &&
        input.lat <= 26.8));
  if (leeFlHint) {
    return lookupLeeFl(input.lat, input.lng, input.address);
  }

  const collierFlHint =
    input.regionCode === "FL" &&
    (county.includes("COLLIER") ||
      addr.includes("NAPLES") ||
      addr.includes("MARCO ISLAND") ||
      addr.includes("IMMOKALEE") ||
      /\b341[0-9]{2}\b/.test(addr) ||
      // Collier County approx bbox
      (input.lng >= -81.85 &&
        input.lng <= -81.3 &&
        input.lat >= 25.85 &&
        input.lat <= 26.35));
  if (collierFlHint) {
    return lookupCollierFl(input.lat, input.lng, input.address);
  }

  const volusiaHint =
    input.regionCode === "FL" &&
    (county.includes("VOLUSIA") ||
      addr.includes("DAYTONA") ||
      addr.includes("DELAND") ||
      addr.includes("ORMOND") ||
      addr.includes("NEW SMYRNA") ||
      addr.includes("PORT ORANGE") ||
      addr.includes("EDGEWATER") ||
      /\b321[0-9]{2}\b/.test(addr) ||
      // Volusia approx bbox
      (input.lng >= -81.45 &&
        input.lng <= -80.85 &&
        input.lat >= 28.75 &&
        input.lat <= 29.35));
  if (volusiaHint) {
    return lookupVolusia(input.lat, input.lng, input.address);
  }

  const pascoHint =
    input.regionCode === "FL" &&
    (county.includes("PASCO") ||
      addr.includes("NEW PORT RICHEY") ||
      addr.includes("PORT RICHEY") ||
      addr.includes("ZEPHYRHILLS") ||
      addr.includes("DADE CITY") ||
      addr.includes("LAND O LAKES") ||
      addr.includes("HOLIDAY") ||
      /\b346[0-9]{2}\b/.test(addr) ||
      // Pasco County approx bbox
      (input.lng >= -82.85 &&
        input.lng <= -82.05 &&
        input.lat >= 28.15 &&
        input.lat <= 28.5));
  if (pascoHint) {
    return lookupPasco(input.lat, input.lng, input.address);
  }

  const brevardHint =
    input.regionCode === "FL" &&
    (county.includes("BREVARD") ||
      addr.includes("MELBOURNE") ||
      addr.includes("PALM BAY") ||
      addr.includes("TITUSVILLE") ||
      addr.includes("COCOA") ||
      addr.includes("MERRITT ISLAND") ||
      addr.includes("CAPE CANAVERAL") ||
      /\b329[0-9]{2}\b/.test(addr) ||
      // Brevard County approx bbox
      (input.lng >= -80.9 &&
        input.lng <= -80.4 &&
        input.lat >= 27.8 &&
        input.lat <= 28.85));
  if (brevardHint) {
    return lookupBrevard(input.lat, input.lng, input.address);
  }

  const lakeFlHint =
    input.regionCode === "FL" &&
    (county.includes("LAKE") ||
      addr.includes("LEESBURG") ||
      addr.includes("CLERMONT") ||
      addr.includes("EUSTIS") ||
      addr.includes("TAVARES") ||
      addr.includes("MOUNT DORA") ||
      addr.includes("GROVELAND") ||
      /\b347[0-9]{2}\b/.test(addr) ||
      // Lake County FL approx bbox
      (input.lng >= -81.95 &&
        input.lng <= -81.35 &&
        input.lat >= 28.35 &&
        input.lat <= 29.15));
  if (lakeFlHint) {
    return lookupLakeFl(input.lat, input.lng, input.address);
  }

  const polkFlHint =
    input.regionCode === "FL" &&
    (county.includes("POLK") ||
      addr.includes("LAKELAND") ||
      addr.includes("WINTER HAVEN") ||
      addr.includes("HAINES CITY") ||
      addr.includes("BARTOW") ||
      addr.includes("AUBURNDALE") ||
      addr.includes("LAKE WALES") ||
      /\b338[0-9]{2}\b/.test(addr) ||
      // Polk County approx bbox
      (input.lng >= -82.15 &&
        input.lng <= -81.35 &&
        input.lat >= 27.55 &&
        input.lat <= 28.35));
  if (polkFlHint) {
    return lookupPolkFl(input.lat, input.lng, input.address);
  }

  const nassauFlHint =
    input.regionCode === "FL" &&
    (county.includes("NASSAU") ||
      addr.includes("FERNANDINA") ||
      addr.includes("YULEE") ||
      addr.includes("CALLAHAN") ||
      /\b3203[0-9]\b/.test(addr) ||
      /\b32034\b/.test(addr) ||
      // Nassau County approx bbox
      (input.lng >= -82.05 &&
        input.lng <= -81.4 &&
        input.lat >= 30.45 &&
        input.lat <= 30.8));
  if (nassauFlHint) {
    return lookupNassauFl(input.lat, input.lng, input.address);
  }

  const marionFlHint =
    input.regionCode === "FL" &&
    (county.includes("MARION") ||
      addr.includes("OCALA") ||
      addr.includes("BELLEVIEW") ||
      addr.includes("DUNNELLON") ||
      addr.includes("SILVER SPRINGS") ||
      /\b3447[0-9]\b/.test(addr) ||
      /\b3448[0-9]\b/.test(addr) ||
      /\b3443[0-9]\b/.test(addr) ||
      // Marion County approx bbox
      (input.lng >= -82.55 &&
        input.lng <= -81.75 &&
        input.lat >= 28.95 &&
        input.lat <= 29.55));
  if (marionFlHint) {
    return lookupMarionFl(input.lat, input.lng, input.address);
  }

  const alachuaFlHint =
    input.regionCode === "FL" &&
    (county.includes("ALACHUA") ||
      addr.includes("GAINESVILLE") ||
      addr.includes("NEWBERRY") ||
      addr.includes("HIGH SPRINGS") ||
      addr.includes("ALACHUA") ||
      /\b3260[0-9]\b/.test(addr) ||
      /\b3261[0-9]\b/.test(addr) ||
      /\b3265[0-9]\b/.test(addr) ||
      /\b3266[0-9]\b/.test(addr) ||
      // Alachua County approx bbox
      (input.lng >= -82.7 &&
        input.lng <= -82.0 &&
        input.lat >= 29.45 &&
        input.lat <= 29.9));
  if (alachuaFlHint) {
    return lookupAlachuaFl(input.lat, input.lng, input.address);
  }

  const leonFlHint =
    input.regionCode === "FL" &&
    (county.includes("LEON") ||
      addr.includes("TALLAHASSEE") ||
      /\b3230[0-9]\b/.test(addr) ||
      /\b3231[0-9]\b/.test(addr) ||
      /\b3239[0-9]\b/.test(addr) ||
      // Leon County approx bbox
      (input.lng >= -84.7 &&
        input.lng <= -83.95 &&
        input.lat >= 30.25 &&
        input.lat <= 30.7));
  if (leonFlHint) {
    return lookupLeonFl(input.lat, input.lng, input.address);
  }

  const flaglerFlHint =
    input.regionCode === "FL" &&
    (county.includes("FLAGLER") ||
      addr.includes("PALM COAST") ||
      addr.includes("FLAGLER BEACH") ||
      addr.includes("BUNNELL") ||
      /\b3213[0-9]\b/.test(addr) ||
      /\b3216[0-9]\b/.test(addr) ||
      // Flagler County approx bbox
      (input.lng >= -81.55 &&
        input.lng <= -81.15 &&
        input.lat >= 29.25 &&
        input.lat <= 29.7));
  if (flaglerFlHint) {
    return lookupFlaglerFl(input.lat, input.lng, input.address);
  }

  const bayFlHint =
    input.regionCode === "FL" &&
    (county.includes("BAY") ||
      addr.includes("PANAMA CITY") ||
      addr.includes("LYNN HAVEN") ||
      addr.includes("CALLAWAY") ||
      addr.includes("MEXICO BEACH") ||
      // Bay ZIPs are primarily 32401–32413 (avoid 3244x Jackson / Marianna)
      /\b3240[0-9]\b/.test(addr) ||
      /\b3241[0-3]\b/.test(addr) ||
      // Bay County approx bbox
      (input.lng >= -86.0 &&
        input.lng <= -85.35 &&
        input.lat >= 30.0 &&
        input.lat <= 30.55));
  if (bayFlHint) {
    return lookupBayFl(input.lat, input.lng, input.address);
  }

  const seminoleFlHint =
    input.regionCode === "FL" &&
    (county.includes("SEMINOLE") ||
      addr.includes("SANFORD") ||
      addr.includes("LAKE MARY") ||
      addr.includes("ALTAMONTE SPRINGS") ||
      addr.includes("CASSELBERRY") ||
      addr.includes("WINTER SPRINGS") ||
      addr.includes("OVIEDO") ||
      /\b327[0-9]{2}\b/.test(addr) ||
      // Seminole County approx bbox
      (input.lng >= -81.5 &&
        input.lng <= -81.05 &&
        input.lat >= 28.6 &&
        input.lat <= 28.9));
  if (seminoleFlHint) {
    return lookupSeminoleFl(input.lat, input.lng, input.address);
  }

  const osceolaFlHint =
    input.regionCode === "FL" &&
    (county.includes("OSCEOLA") ||
      addr.includes("KISSIMMEE") ||
      addr.includes("ST CLOUD") ||
      addr.includes("SAINT CLOUD") ||
      addr.includes("CELEBRATION") ||
      /\b3474[0-9]\b/.test(addr) ||
      /\b3475[0-9]\b/.test(addr) ||
      /\b3476[0-9]\b/.test(addr) ||
      // Osceola County approx bbox
      (input.lng >= -81.55 &&
        input.lng <= -80.85 &&
        input.lat >= 27.85 &&
        input.lat <= 28.45));
  if (osceolaFlHint) {
    return lookupOsceolaFl(input.lat, input.lng, input.address);
  }

  const charlotteFlHint =
    input.regionCode === "FL" &&
    (county.includes("CHARLOTTE") ||
      addr.includes("PUNTA GORDA") ||
      addr.includes("PORT CHARLOTTE") ||
      addr.includes("ENGLEWOOD") ||
      /\b3394[0-9]\b/.test(addr) ||
      /\b3395[0-9]\b/.test(addr) ||
      /\b3398[0-9]\b/.test(addr) ||
      // Charlotte County approx bbox
      (input.lng >= -82.35 &&
        input.lng <= -81.85 &&
        input.lat >= 26.75 &&
        input.lat <= 27.1));
  if (charlotteFlHint) {
    return lookupCharlotteFl(input.lat, input.lng, input.address);
  }

  const escambiaFlHint =
    input.regionCode === "FL" &&
    (county.includes("ESCAMBIA") ||
      addr.includes("PENSACOLA") ||
      addr.includes("CANTONMENT") ||
      /\b3250[0-9]\b/.test(addr) ||
      /\b3251[0-9]\b/.test(addr) ||
      /\b3253[0-9]\b/.test(addr) ||
      (input.lng >= -87.65 &&
        input.lng <= -87.0 &&
        input.lat >= 30.25 &&
        input.lat <= 30.75));
  if (escambiaFlHint) {
    return lookupEscambiaFl(input.lat, input.lng, input.address);
  }

  const stLucieFlHint =
    input.regionCode === "FL" &&
    (county.includes("ST LUCIE") ||
      county.includes("ST. LUCIE") ||
      county.includes("SAINT LUCIE") ||
      addr.includes("FORT PIERCE") ||
      addr.includes("PORT ST LUCIE") ||
      addr.includes("PORT SAINT LUCIE") ||
      /\b3494[0-9]\b/.test(addr) ||
      /\b3495[0-9]\b/.test(addr) ||
      /\b3498[0-9]\b/.test(addr) ||
      (input.lng >= -80.65 &&
        input.lng <= -80.2 &&
        input.lat >= 27.15 &&
        input.lat <= 27.55));
  if (stLucieFlHint) {
    return lookupStLucieFl(input.lat, input.lng, input.address);
  }

  const martinFlHint =
    input.regionCode === "FL" &&
    (county.includes("MARTIN") ||
      addr.includes("STUART") ||
      addr.includes("HOBE SOUND") ||
      addr.includes("JENSEN BEACH") ||
      /\b3499[0-9]\b/.test(addr) ||
      /\b3495[67]\b/.test(addr) ||
      (input.lng >= -80.45 &&
        input.lng <= -80.1 &&
        input.lat >= 26.95 &&
        input.lat <= 27.25));
  if (martinFlHint) {
    return lookupMartinFl(input.lat, input.lng, input.address);
  }

  const santaRosaFlHint =
    input.regionCode === "FL" &&
    (county.includes("SANTA ROSA") ||
      addr.includes("MILTON") ||
      addr.includes("GULF BREEZE") ||
      addr.includes("NAVARRE") ||
      /\b3256[0-9]\b/.test(addr) ||
      /\b3257[0-9]\b/.test(addr) ||
      (input.lng >= -87.35 &&
        input.lng <= -86.7 &&
        input.lat >= 30.35 &&
        input.lat <= 30.95));
  if (santaRosaFlHint) {
    return lookupSantaRosaFl(input.lat, input.lng, input.address);
  }

  const stJohnsFlHint =
    input.regionCode === "FL" &&
    (county.includes("ST JOHNS") ||
      county.includes("ST. JOHNS") ||
      county.includes("SAINT JOHNS") ||
      addr.includes("ST AUGUSTINE") ||
      addr.includes("SAINT AUGUSTINE") ||
      addr.includes("PONTE VEDRA") ||
      /\b3208[0-9]\b/.test(addr) ||
      /\b3209[0-9]\b/.test(addr) ||
      (input.lng >= -81.7 &&
        input.lng <= -81.2 &&
        input.lat >= 29.6 &&
        input.lat <= 30.25));
  if (stJohnsFlHint) {
    return lookupStJohnsFl(input.lat, input.lng, input.address);
  }

  const indianRiverFlHint =
    input.regionCode === "FL" &&
    (county.includes("INDIAN RIVER") ||
      addr.includes("VERO BEACH") ||
      addr.includes("SEBASTIAN") ||
      addr.includes("FELLSMERE") ||
      /\b3296[0-9]\b/.test(addr) ||
      /\b3296[78]\b/.test(addr) ||
      (input.lng >= -80.7 &&
        input.lng <= -80.3 &&
        input.lat >= 27.55 &&
        input.lat <= 27.85));
  if (indianRiverFlHint) {
    return lookupIndianRiverFl(input.lat, input.lng, input.address);
  }

  const clayFlHint =
    input.regionCode === "FL" &&
    (county.includes("CLAY") ||
      addr.includes("ORANGE PARK") ||
      addr.includes("GREEN COVE SPRINGS") ||
      addr.includes("MIDDLEBURG") ||
      /\b3200[0-9]\b/.test(addr) ||
      /\b3206[58]\b/.test(addr) ||
      /\b3207[3]\b/.test(addr) ||
      (input.lng >= -82.05 &&
        input.lng <= -81.6 &&
        input.lat >= 29.85 &&
        input.lat <= 30.25));
  if (clayFlHint) {
    return lookupClayFl(input.lat, input.lng, input.address);
  }

  const okaloosaFlHint =
    input.regionCode === "FL" &&
    (county.includes("OKALOOSA") ||
      addr.includes("FORT WALTON") ||
      addr.includes("DESTIN") ||
      addr.includes("CRESTVIEW") ||
      addr.includes("NICEVILLE") ||
      /\b3254[0-9]\b/.test(addr) ||
      /\b3257[89]\b/.test(addr) ||
      /\b3254[1-8]\b/.test(addr) ||
      (input.lng >= -86.8 &&
        input.lng <= -86.35 &&
        input.lat >= 30.35 &&
        input.lat <= 30.9));
  if (okaloosaFlHint) {
    return lookupOkaloosaFl(input.lat, input.lng, input.address);
  }

  const waltonFlHint =
    input.regionCode === "FL" &&
    (county.includes("WALTON") ||
      addr.includes("DEFUNIAK") ||
      addr.includes("MIRAMAR BEACH") ||
      addr.includes("SANTA ROSA BEACH") ||
      /\b3243[0-9]\b/.test(addr) ||
      /\b3255[0-9]\b/.test(addr) ||
      (input.lng >= -86.4 &&
        input.lng <= -85.85 &&
        input.lat >= 30.3 &&
        input.lat <= 30.95));
  if (waltonFlHint) {
    return lookupWaltonFl(input.lat, input.lng, input.address);
  }

  const citrusFlHint =
    input.regionCode === "FL" &&
    (county.includes("CITRUS") ||
      addr.includes("INVERNESS") ||
      addr.includes("CRYSTAL RIVER") ||
      addr.includes("HOMOSASSA") ||
      /\b3442[0-9]\b/.test(addr) ||
      /\b3445[0-9]\b/.test(addr) ||
      /\b3446[0-9]\b/.test(addr) ||
      (input.lng >= -82.75 &&
        input.lng <= -82.25 &&
        input.lat >= 28.65 &&
        input.lat <= 29.05));
  if (citrusFlHint) {
    return lookupCitrusFl(input.lat, input.lng, input.address);
  }

  const hernandoFlHint =
    input.regionCode === "FL" &&
    (county.includes("HERNANDO") ||
      addr.includes("BROOKSVILLE") ||
      addr.includes("SPRING HILL") ||
      /\b3460[0-9]\b/.test(addr) ||
      /\b3461[0-9]\b/.test(addr) ||
      /\b3461[3-4]\b/.test(addr) ||
      (input.lng >= -82.7 &&
        input.lng <= -82.15 &&
        input.lat >= 28.4 &&
        input.lat <= 28.7));
  if (hernandoFlHint) {
    return lookupHernandoFl(input.lat, input.lng, input.address);
  }

  const sumterFlHint =
    input.regionCode === "FL" &&
    (county.includes("SUMTER") ||
      addr.includes("THE VILLAGES") ||
      addr.includes("WILDWOOD") ||
      addr.includes("BUSHNELL") ||
      /\b3478[0-9]\b/.test(addr) ||
      /\b3351[3-5]\b/.test(addr) ||
      (input.lng >= -82.3 &&
        input.lng <= -81.85 &&
        input.lat >= 28.55 &&
        input.lat <= 28.95));
  if (sumterFlHint) {
    return lookupSumterFl(input.lat, input.lng, input.address);
  }

  const highlandsFlHint =
    input.regionCode === "FL" &&
    (county.includes("HIGHLANDS") ||
      addr.includes("SEBRING") ||
      addr.includes("AVON PARK") ||
      addr.includes("LAKE PLACID") ||
      /\b3385[0-9]\b/.test(addr) ||
      /\b3387[0-9]\b/.test(addr) ||
      (input.lng >= -81.6 &&
        input.lng <= -81.1 &&
        input.lat >= 27.1 &&
        input.lat <= 27.55));
  if (highlandsFlHint) {
    return lookupHighlandsFl(input.lat, input.lng, input.address);
  }

  const jacksonFlHint =
    input.regionCode === "FL" &&
    (county.includes("JACKSON") ||
      addr.includes("MARIANNA") ||
      addr.includes("GRACEVILLE") ||
      /\b3244[0-9]\b/.test(addr) ||
      (input.lng >= -85.55 &&
        input.lng <= -84.85 &&
        input.lat >= 30.55 &&
        input.lat <= 31.05));
  if (jacksonFlHint) {
    return lookupJacksonFl(input.lat, input.lng, input.address);
  }

  const putnamFlHint =
    input.regionCode === "FL" &&
    (county.includes("PUTNAM") ||
      addr.includes("PALATKA") ||
      addr.includes("INTERLACHEN") ||
      /\b3217[0-9]\b/.test(addr) ||
      /\b3214[0-9]\b/.test(addr) ||
      (input.lng >= -81.95 &&
        input.lng <= -81.45 &&
        input.lat >= 29.4 &&
        input.lat <= 29.85));
  if (putnamFlHint) {
    return lookupPutnamFl(input.lat, input.lng, input.address);
  }

  const columbiaFlHint =
    input.regionCode === "FL" &&
    (county.includes("COLUMBIA") ||
      addr.includes("LAKE CITY") ||
      /\b3202[4-5]\b/.test(addr) ||
      /\b3205[5-6]\b/.test(addr) ||
      (input.lng >= -82.85 &&
        input.lng <= -82.35 &&
        input.lat >= 29.95 &&
        input.lat <= 30.5));
  if (columbiaFlHint) {
    return lookupColumbiaFl(input.lat, input.lng, input.address);
  }

  const levyFlHint =
    input.regionCode === "FL" &&
    (county.includes("LEVY") ||
      addr.includes("WILLISTON") ||
      addr.includes("CHIEFLAND") ||
      addr.includes("CEDAR KEY") ||
      /\b3262[6]\b/.test(addr) ||
      /\b3269[6]\b/.test(addr) ||
      /\b3444[9]\b/.test(addr) ||
      (input.lng >= -83.15 &&
        input.lng <= -82.55 &&
        input.lat >= 29.05 &&
        input.lat <= 29.55));
  if (levyFlHint) {
    return lookupLevyFl(input.lat, input.lng, input.address);
  }

  const bakerFlHint =
    input.regionCode === "FL" &&
    (county.includes("BAKER") ||
      addr.includes("MACCLENNY") ||
      addr.includes("GLEN ST MARY") ||
      /\b3206[3]\b/.test(addr) ||
      /\b3204[0]\b/.test(addr) ||
      (input.lng >= -82.45 &&
        input.lng <= -82.05 &&
        input.lat >= 30.15 &&
        input.lat <= 30.55));
  if (bakerFlHint) {
    return lookupBakerFl(input.lat, input.lng, input.address);
  }

  const bradfordFlHint =
    input.regionCode === "FL" &&
    (county.includes("BRADFORD") ||
      addr.includes("STARKE") ||
      addr.includes("LAWTEY") ||
      /\b3209[1]\b/.test(addr) ||
      /\b3205[8]\b/.test(addr) ||
      (input.lng >= -82.3 &&
        input.lng <= -82.0 &&
        input.lat >= 29.8 &&
        input.lat <= 30.1));
  if (bradfordFlHint) {
    return lookupBradfordFl(input.lat, input.lng, input.address);
  }

  const calhounFlHint =
    input.regionCode === "FL" &&
    (county.includes("CALHOUN") ||
      addr.includes("BLOUNTSTOWN") ||
      /\b3242[4]\b/.test(addr) ||
      (input.lng >= -85.35 &&
        input.lng <= -84.85 &&
        input.lat >= 30.3 &&
        input.lat <= 30.6));
  if (calhounFlHint) {
    return lookupCalhounFl(input.lat, input.lng, input.address);
  }

  const deSotoFlHint =
    input.regionCode === "FL" &&
    (county.includes("DESOTO") ||
      county.includes("DE SOTO") ||
      addr.includes("ARCADIA") ||
      /\b3426[6]\b/.test(addr) ||
      /\b3426[9]\b/.test(addr) ||
      (input.lng >= -82.0 &&
        input.lng <= -81.55 &&
        input.lat >= 27.05 &&
        input.lat <= 27.4));
  if (deSotoFlHint) {
    return lookupDeSotoFl(input.lat, input.lng, input.address);
  }

  const dixieFlHint =
    input.regionCode === "FL" &&
    (county.includes("DIXIE") ||
      addr.includes("CROSS CITY") ||
      /\b3262[8]\b/.test(addr) ||
      (input.lng >= -83.5 &&
        input.lng <= -82.95 &&
        input.lat >= 29.4 &&
        input.lat <= 29.8));
  if (dixieFlHint) {
    return lookupDixieFl(input.lat, input.lng, input.address);
  }

  const franklinFlHint =
    input.regionCode === "FL" &&
    (county.includes("FRANKLIN") ||
      addr.includes("APALACHICOLA") ||
      addr.includes("CARRABELLE") ||
      addr.includes("ST GEORGE ISLAND") ||
      /\b3232[0]\b/.test(addr) ||
      /\b3232[2]\b/.test(addr) ||
      /\b3232[8]\b/.test(addr) ||
      (input.lng >= -85.15 &&
        input.lng <= -84.5 &&
        input.lat >= 29.6 &&
        input.lat <= 30.05));
  if (franklinFlHint) {
    return lookupFranklinFl(input.lat, input.lng, input.address);
  }

  const gadsdenFlHint =
    input.regionCode === "FL" &&
    (county.includes("GADSDEN") ||
      addr.includes("QUINCY") ||
      addr.includes("HAVANA") ||
      addr.includes("CHATTAHOOCHEE") ||
      /\b3235[1]\b/.test(addr) ||
      /\b3233[3]\b/.test(addr) ||
      /\b3232[4]\b/.test(addr) ||
      (input.lng >= -84.85 &&
        input.lng <= -84.35 &&
        input.lat >= 30.4 &&
        input.lat <= 30.7));
  if (gadsdenFlHint) {
    return lookupGadsdenFl(input.lat, input.lng, input.address);
  }

  const gilchristFlHint =
    input.regionCode === "FL" &&
    (county.includes("GILCHRIST") ||
      addr.includes("TRENTON") ||
      addr.includes("BELL") ||
      /\b3269[3]\b/.test(addr) ||
      /\b3261[9]\b/.test(addr) ||
      (input.lng >= -82.95 &&
        input.lng <= -82.65 &&
        input.lat >= 29.55 &&
        input.lat <= 29.85));
  if (gilchristFlHint) {
    return lookupGilchristFl(input.lat, input.lng, input.address);
  }

  const gladesFlHint =
    input.regionCode === "FL" &&
    (county.includes("GLADES") ||
      addr.includes("MOORE HAVEN") ||
      /\b3347[1]\b/.test(addr) ||
      (input.lng >= -81.35 &&
        input.lng <= -80.85 &&
        input.lat >= 26.65 &&
        input.lat <= 27.05));
  if (gladesFlHint) {
    return lookupGladesFl(input.lat, input.lng, input.address);
  }

  const gulfFlHint =
    input.regionCode === "FL" &&
    (county.includes("GULF") ||
      addr.includes("PORT ST JOE") ||
      addr.includes("PORT SAINT JOE") ||
      addr.includes("WEWAHITCHKA") ||
      /\b3245[6]\b/.test(addr) ||
      /\b3246[5]\b/.test(addr) ||
      (input.lng >= -85.55 &&
        input.lng <= -85.0 &&
        input.lat >= 29.65 &&
        input.lat <= 30.2));
  if (gulfFlHint) {
    return lookupGulfFl(input.lat, input.lng, input.address);
  }

  const hamiltonFlHint =
    input.regionCode === "FL" &&
    (county.includes("HAMILTON") ||
      addr.includes("JASPER") ||
      addr.includes("JENNINGS") ||
      addr.includes("WHITE SPRINGS") ||
      /\b3205[2]\b/.test(addr) ||
      /\b3205[3]\b/.test(addr) ||
      /\b3209[6]\b/.test(addr) ||
      (input.lng >= -83.1 &&
        input.lng <= -82.7 &&
        input.lat >= 30.35 &&
        input.lat <= 30.65));
  if (hamiltonFlHint) {
    return lookupHamiltonFl(input.lat, input.lng, input.address);
  }

  const hardeeFlHint =
    input.regionCode === "FL" &&
    (county.includes("HARDEE") ||
      addr.includes("WAUCHULA") ||
      addr.includes("BOWLING GREEN") ||
      /\b3387[3]\b/.test(addr) ||
      /\b3383[4]\b/.test(addr) ||
      (input.lng >= -82.05 &&
        input.lng <= -81.65 &&
        input.lat >= 27.35 &&
        input.lat <= 27.65));
  if (hardeeFlHint) {
    return lookupHardeeFl(input.lat, input.lng, input.address);
  }

  const hendryFlHint =
    input.regionCode === "FL" &&
    (county.includes("HENDRY") ||
      addr.includes("CLEWISTON") ||
      addr.includes("LABELLE") ||
      /\b3344[0]\b/.test(addr) ||
      /\b3393[5]\b/.test(addr) ||
      (input.lng >= -81.55 &&
        input.lng <= -80.85 &&
        input.lat >= 26.4 &&
        input.lat <= 26.85));
  if (hendryFlHint) {
    return lookupHendryFl(input.lat, input.lng, input.address);
  }

  const holmesFlHint =
    input.regionCode === "FL" &&
    (county.includes("HOLMES") ||
      addr.includes("BONIFAY") ||
      /\b3242[5]\b/.test(addr) ||
      (input.lng >= -85.9 &&
        input.lng <= -85.45 &&
        input.lat >= 30.7 &&
        input.lat <= 31.05));
  if (holmesFlHint) {
    return lookupHolmesFl(input.lat, input.lng, input.address);
  }

  const jeffersonFlHint =
    input.regionCode === "FL" &&
    (county.includes("JEFFERSON") ||
      addr.includes("MONTICELLO") ||
      /\b3234[4]\b/.test(addr) ||
      (input.lng >= -84.1 &&
        input.lng <= -83.65 &&
        input.lat >= 30.3 &&
        input.lat <= 30.65));
  if (jeffersonFlHint) {
    return lookupJeffersonFl(input.lat, input.lng, input.address);
  }

  const lafayetteFlHint =
    input.regionCode === "FL" &&
    (county.includes("LAFAYETTE") ||
      addr.includes("MAYO") ||
      /\b3206[6]\b/.test(addr) ||
      (input.lng >= -83.35 &&
        input.lng <= -82.95 &&
        input.lat >= 29.9 &&
        input.lat <= 30.25));
  if (lafayetteFlHint) {
    return lookupLafayetteFl(input.lat, input.lng, input.address);
  }

  const libertyFlHint =
    input.regionCode === "FL" &&
    (county.includes("LIBERTY") ||
      addr.includes("BRISTOL") ||
      /\b3232[1]\b/.test(addr) ||
      (input.lng >= -85.1 &&
        input.lng <= -84.65 &&
        input.lat >= 30.05 &&
        input.lat <= 30.4));
  if (libertyFlHint) {
    return lookupLibertyFl(input.lat, input.lng, input.address);
  }

  const madisonFlHint =
    input.regionCode === "FL" &&
    (county.includes("MADISON") ||
      addr.includes("MADISON") ||
      /\b3234[0]\b/.test(addr) ||
      (input.lng >= -83.65 &&
        input.lng <= -83.15 &&
        input.lat >= 30.3 &&
        input.lat <= 30.7));
  if (madisonFlHint) {
    return lookupMadisonFl(input.lat, input.lng, input.address);
  }

  const monroeFlHint =
    input.regionCode === "FL" &&
    (county.includes("MONROE") ||
      addr.includes("KEY WEST") ||
      addr.includes("MARATHON") ||
      addr.includes("ISLAMORADA") ||
      addr.includes("KEY LARGO") ||
      addr.includes("BIG PINE KEY") ||
      /\b3304[0-9]\b/.test(addr) ||
      /\b3303[67]\b/.test(addr) ||
      /\b3307[0]\b/.test(addr) ||
      (input.lng >= -81.85 &&
        input.lng <= -80.3 &&
        input.lat >= 24.5 &&
        input.lat <= 25.55));
  if (monroeFlHint) {
    return lookupMonroeFl(input.lat, input.lng, input.address);
  }

  const okeechobeeFlHint =
    input.regionCode === "FL" &&
    (county.includes("OKEECHOBEE") ||
      addr.includes("OKEECHOBEE") ||
      /\b3497[2-4]\b/.test(addr) ||
      (input.lng >= -81.05 &&
        input.lng <= -80.55 &&
        input.lat >= 27.1 &&
        input.lat <= 27.5));
  if (okeechobeeFlHint) {
    return lookupOkeechobeeFl(input.lat, input.lng, input.address);
  }

  const suwanneeFlHint =
    input.regionCode === "FL" &&
    (county.includes("SUWANNEE") ||
      addr.includes("LIVE OAK") ||
      addr.includes("BRANFORD") ||
      /\b3206[0]\b/.test(addr) ||
      /\b3200[8]\b/.test(addr) ||
      (input.lng >= -83.2 &&
        input.lng <= -82.7 &&
        input.lat >= 30.0 &&
        input.lat <= 30.45));
  if (suwanneeFlHint) {
    return lookupSuwanneeFl(input.lat, input.lng, input.address);
  }

  const taylorFlHint =
    input.regionCode === "FL" &&
    (county.includes("TAYLOR") ||
      addr.includes("PERRY") ||
      /\b3234[7-8]\b/.test(addr) ||
      (input.lng >= -83.85 &&
        input.lng <= -83.35 &&
        input.lat >= 29.85 &&
        input.lat <= 30.3));
  if (taylorFlHint) {
    return lookupTaylorFl(input.lat, input.lng, input.address);
  }

  const unionFlHint =
    input.regionCode === "FL" &&
    (county.includes("UNION") ||
      addr.includes("LAKE BUTLER") ||
      /\b3205[4]\b/.test(addr) ||
      (input.lng >= -82.4 &&
        input.lng <= -82.1 &&
        input.lat >= 29.95 &&
        input.lat <= 30.2));
  if (unionFlHint) {
    return lookupUnionFl(input.lat, input.lng, input.address);
  }

  const wakullaFlHint =
    input.regionCode === "FL" &&
    (county.includes("WAKULLA") ||
      addr.includes("CRAWFORDVILLE") ||
      addr.includes("SOPCHOPPY") ||
      /\b3232[7]\b/.test(addr) ||
      /\b3235[8]\b/.test(addr) ||
      (input.lng >= -84.6 &&
        input.lng <= -84.15 &&
        input.lat >= 29.95 &&
        input.lat <= 30.3));
  if (wakullaFlHint) {
    return lookupWakullaFl(input.lat, input.lng, input.address);
  }

  const washingtonFlHint =
    input.regionCode === "FL" &&
    (county.includes("WASHINGTON") ||
      addr.includes("CHIPLEY") ||
      /\b3242[8]\b/.test(addr) ||
      (input.lng >= -85.8 &&
        input.lng <= -85.35 &&
        input.lat >= 30.45 &&
        input.lat <= 30.8));
  if (washingtonFlHint) {
    return lookupWashingtonFl(input.lat, input.lng, input.address);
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

  if (input.regionCode === "TX") {
    const galvestonHint =
      county.includes("GALVESTON") ||
      addr.includes("GALVESTON") ||
      // Galveston Island / west-end approx
      (input.lng >= -95.2 &&
        input.lng <= -94.7 &&
        input.lat >= 29.05 &&
        input.lat <= 29.45);
    if (galvestonHint) {
      return lookupGalvestonCity(input.lat, input.lng, input.address);
    }
    const harrisHint =
      county.includes("HARRIS") ||
      addr.includes("HOUSTON") ||
      addr.includes("PASADENA") ||
      addr.includes("BAYTOWN") ||
      // Harris County approx bbox
      (input.lng >= -95.95 &&
        input.lng <= -94.9 &&
        input.lat >= 29.5 &&
        input.lat <= 30.2);
    if (harrisHint) {
      return lookupHcad(input.lat, input.lng, input.address);
    }
    const dallasHint =
      county.includes("DALLAS") ||
      addr.includes("DALLAS") ||
      // Dallas County approx bbox (inland TX Wave B flagship)
      (input.lng >= -97.05 &&
        input.lng <= -96.5 &&
        input.lat >= 32.55 &&
        input.lat <= 33.05);
    if (dallasHint) {
      return lookupDallasDcad(input.lat, input.lng, input.address);
    }
    const tarrantHint =
      county.includes("TARRANT") ||
      addr.includes("FORT WORTH") ||
      addr.includes("ARLINGTON") ||
      addr.includes("MANSFIELD") ||
      addr.includes("NORTH RICHLAND") ||
      /\b7601[0-9]\b/.test(addr) ||
      /\b761[0-9]{2}\b/.test(addr) ||
      (input.lng >= -97.55 &&
        input.lng <= -97.0 &&
        input.lat >= 32.55 &&
        input.lat <= 33.0);
    if (tarrantHint) {
      return lookupTarrantTx(input.lat, input.lng, input.address);
    }
    const bellTxHint =
      county.includes("BELL") ||
      addr.includes("TEMPLE") ||
      addr.includes("BELTON") ||
      addr.includes("KILLEEN") ||
      addr.includes("HARKER HEIGHTS") ||
      addr.includes("NOLANVILLE") ||
      addr.includes("SALADO") ||
      /\b7650[1-5]\b/.test(addr) ||
      /\b7650[8]\b/.test(addr) ||
      /\b7651[3]\b/.test(addr) ||
      /\b7654[0-9]\b/.test(addr) ||
      /\b7654[8]\b/.test(addr) ||
      /\b7655[9]\b/.test(addr) ||
      /\b7657[1]\b/.test(addr) ||
      (input.lng >= -97.85 &&
        input.lng <= -97.25 &&
        input.lat >= 30.9 &&
        input.lat <= 31.35);
    if (bellTxHint) {
      return lookupBellTxCad(input.lat, input.lng, input.address);
    }
    const cleburneJohnsonHint =
      addr.includes("CLEBURNE") ||
      /\b7603[13]\b/.test(addr) ||
      (county.includes("JOHNSON") && addr.includes("CLEBURNE")) ||
      (county.includes("JOHNSON") &&
        input.lng >= -97.5 &&
        input.lng <= -97.3 &&
        input.lat >= 32.28 &&
        input.lat <= 32.42);
    if (cleburneJohnsonHint) {
      return lookupCleburneJohnsonTx(input.lat, input.lng, input.address);
    }
    const joshuaJohnsonHint =
      addr.includes("JOSHUA") ||
      (county.includes("JOHNSON") && addr.includes("JOSHUA")) ||
      /\b7605[8]\b/.test(addr) ||
      (county.includes("JOHNSON") &&
        input.lng >= -97.45 &&
        input.lng <= -97.3 &&
        input.lat >= 32.4 &&
        input.lat <= 32.5);
    if (joshuaJohnsonHint) {
      return lookupJoshuaJohnsonTx(input.lat, input.lng, input.address);
    }
    const bexarHint =
      county.includes("BEXAR") ||
      addr.includes("SAN ANTONIO") ||
      addr.includes("BEXAR") ||
      // Bexar / San Antonio metro approx
      (input.lng >= -98.9 &&
        input.lng <= -98.2 &&
        input.lat >= 29.2 &&
        input.lat <= 29.75);
    if (bexarHint) {
      return lookupBexar(input.lat, input.lng, input.address);
    }
    const travisHint =
      county.includes("TRAVIS") ||
      addr.includes("AUSTIN") ||
      addr.includes("TRAVIS") ||
      // Travis / Austin metro approx
      (input.lng >= -98.05 &&
        input.lng <= -97.45 &&
        input.lat >= 30.05 &&
        input.lat <= 30.55);
    if (travisHint) {
      return lookupTravis(input.lat, input.lng, input.address);
    }
    const collinHint =
      county.includes("COLLIN") ||
      addr.includes("PLANO") ||
      addr.includes("MCKINNEY") ||
      addr.includes("FRISCO") ||
      addr.includes("ALLEN") ||
      addr.includes("PROSPER") ||
      addr.includes("WYLIE") ||
      /\b750[0-9]{2}\b/.test(addr) ||
      // Collin County approx bbox
      (input.lng >= -96.85 &&
        input.lng <= -96.35 &&
        input.lat >= 33.0 &&
        input.lat <= 33.35);
    if (collinHint) {
      return lookupCollinTx(input.lat, input.lng, input.address);
    }
    const dentonHint =
      county.includes("DENTON") ||
      addr.includes("DENTON") ||
      addr.includes("LEWISVILLE") ||
      addr.includes("FLOWER MOUND") ||
      addr.includes("HIGHLAND VILLAGE") ||
      addr.includes("CORINTH") ||
      addr.includes("ARGYLE") ||
      // Denton County approx bbox (avoid overlapping Collin/Dallas cores)
      (input.lng >= -97.4 &&
        input.lng <= -96.85 &&
        input.lat >= 33.0 &&
        input.lat <= 33.45);
    if (dentonHint) {
      return lookupDentonTx(input.lat, input.lng, input.address);
    }
    const williamsonHint =
      county.includes("WILLIAMSON") ||
      addr.includes("ROUND ROCK") ||
      addr.includes("GEORGETOWN") ||
      addr.includes("CEDAR PARK") ||
      addr.includes("LEANDER") ||
      addr.includes("HUTTO") ||
      addr.includes("TAYLOR") ||
      // Williamson County approx bbox (north of Travis core)
      (input.lng >= -97.95 &&
        input.lng <= -97.35 &&
        input.lat >= 30.45 &&
        input.lat <= 30.85);
    if (williamsonHint) {
      return lookupWilliamsonTx(input.lat, input.lng, input.address);
    }
    const fortBendHint =
      county.includes("FORT BEND") ||
      county.includes("FT BEND") ||
      addr.includes("SUGAR LAND") ||
      addr.includes("MISSOURI CITY") ||
      addr.includes("ROSENBERG") ||
      addr.includes("RICHMOND") ||
      addr.includes("KATY") ||
      addr.includes("NEEDVILLE") ||
      /\b774[6-9][0-9]\b/.test(addr) ||
      // Fort Bend approx bbox (SW of Houston)
      (input.lng >= -96.05 &&
        input.lng <= -95.4 &&
        input.lat >= 29.35 &&
        input.lat <= 29.75);
    if (fortBendHint) {
      return lookupFortBendTx(input.lat, input.lng, input.address);
    }
    const montgomeryTxHint =
      county.includes("MONTGOMERY") ||
      addr.includes("CONROE") ||
      addr.includes("THE WOODLANDS") ||
      addr.includes("WILLIS") ||
      addr.includes("MAGNOLIA") ||
      addr.includes("NEW CANEY") ||
      /\b773[0-9]{2}\b/.test(addr) ||
      // Montgomery County TX approx bbox (N of Houston)
      (input.lng >= -95.85 &&
        input.lng <= -95.15 &&
        input.lat >= 30.05 &&
        input.lat <= 30.55);
    if (montgomeryTxHint) {
      return lookupMontgomeryTx(input.lat, input.lng, input.address);
    }
    const haysHint =
      county.includes("HAYS") ||
      addr.includes("SAN MARCOS") ||
      addr.includes("BUDA") ||
      addr.includes("KYLE") ||
      addr.includes("DRIPPING SPRINGS") ||
      addr.includes("WIMBERLEY") ||
      /\b786[4-6][0-9]\b/.test(addr) ||
      // Hays County approx bbox (S of Travis / N of San Antonio corridor)
      (input.lng >= -98.25 &&
        input.lng <= -97.7 &&
        input.lat >= 29.85 &&
        input.lat <= 30.2);
    if (haysHint) {
      return lookupHaysTx(input.lat, input.lng, input.address);
    }
    const comalHint =
      county.includes("COMAL") ||
      addr.includes("NEW BRAUNFELS") ||
      addr.includes("CANYON LAKE") ||
      addr.includes("BULVERDE") ||
      /\b7813[0-3]\b/.test(addr) ||
      /\b7816[3]\b/.test(addr) ||
      /\b7807[0]\b/.test(addr) ||
      // Comal County approx bbox (between San Antonio and Austin)
      (input.lng >= -98.45 &&
        input.lng <= -98.0 &&
        input.lat >= 29.6 &&
        input.lat <= 29.95);
    if (comalHint) {
      return lookupComalTx(input.lat, input.lng, input.address);
    }
    const hidalgoHint =
      county.includes("HIDALGO") ||
      addr.includes("MCALLEN") ||
      addr.includes("EDINBURG") ||
      addr.includes("MISSION") ||
      addr.includes("PHARR") ||
      addr.includes("WESLACO") ||
      addr.includes("SAN JUAN") ||
      /\b785[0-9]{2}\b/.test(addr) ||
      // Hidalgo County approx bbox (Lower Rio Grande Valley)
      (input.lng >= -98.6 &&
        input.lng <= -97.85 &&
        input.lat >= 26.0 &&
        input.lat <= 26.65);
    if (hidalgoHint) {
      return lookupHidalgoTx(input.lat, input.lng, input.address);
    }
    const elPasoHint =
      county.includes("EL PASO") ||
      addr.includes("EL PASO") ||
      /\b799[0-9]{2}\b/.test(addr) ||
      // El Paso metro approx bbox
      (input.lng >= -106.7 &&
        input.lng <= -106.2 &&
        input.lat >= 31.6 &&
        input.lat <= 32.05);
    if (elPasoHint) {
      return lookupElPasoTx(input.lat, input.lng, input.address);
    }
    const cameronHint =
      county.includes("CAMERON") ||
      addr.includes("BROWNSVILLE") ||
      addr.includes("HARLINGEN") ||
      addr.includes("SAN BENITO") ||
      addr.includes("SOUTH PADRE") ||
      /\b7852[0-9]\b/.test(addr) ||
      /\b7855[0-9]\b/.test(addr) ||
      /\b7857[0-9]\b/.test(addr) ||
      /\b7858[0-9]\b/.test(addr) ||
      // Cameron County approx bbox
      (input.lng >= -97.85 &&
        input.lng <= -97.15 &&
        input.lat >= 25.85 &&
        input.lat <= 26.35);
    if (cameronHint) {
      return lookupCameronTx(input.lat, input.lng, input.address);
    }
    const brazoriaHint =
      county.includes("BRAZORIA") ||
      addr.includes("LAKE JACKSON") ||
      addr.includes("ANGLETON") ||
      addr.includes("PEARLAND") ||
      addr.includes("ALVIN") ||
      addr.includes("FREEPORT") ||
      addr.includes("CLUTE") ||
      /\b7751[1-5]\b/.test(addr) ||
      /\b7753[1]\b/.test(addr) ||
      /\b7756[6]\b/.test(addr) ||
      /\b7758[1]\b/.test(addr) ||
      // Brazoria County approx bbox (S of Houston / N of Gulf)
      (input.lng >= -95.75 &&
        input.lng <= -95.05 &&
        input.lat >= 28.85 &&
        input.lat <= 29.6);
    if (brazoriaHint) {
      return lookupBrazoriaTx(input.lat, input.lng, input.address);
    }
    const guadalupeHint =
      county.includes("GUADALUPE") ||
      addr.includes("SEGUIN") ||
      addr.includes("SCHERTZ") ||
      addr.includes("CIBOLO") ||
      /\b7815[5]\b/.test(addr) ||
      /\b7810[8]\b/.test(addr) ||
      /\b7815[4]\b/.test(addr) ||
      (input.lng >= -98.2 &&
        input.lng <= -97.7 &&
        input.lat >= 29.35 &&
        input.lat <= 29.75);
    if (guadalupeHint) {
      return lookupGuadalupeTx(input.lat, input.lng, input.address);
    }
    const victoriaHint =
      county.includes("VICTORIA") ||
      addr.includes("VICTORIA") ||
      /\b7790[1-5]\b/.test(addr) ||
      (input.lng >= -97.15 &&
        input.lng <= -96.75 &&
        input.lat >= 28.65 &&
        input.lat <= 28.95);
    if (victoriaHint) {
      return lookupVictoriaTx(input.lat, input.lng, input.address);
    }
    const kaufmanHint =
      county.includes("KAUFMAN") ||
      addr.includes("TERRELL") ||
      addr.includes("FORNEY") ||
      addr.includes("KAUFMAN") ||
      /\b7516[0]\b/.test(addr) ||
      /\b7512[6]\b/.test(addr) ||
      /\b7514[2]\b/.test(addr) ||
      (input.lng >= -96.55 &&
        input.lng <= -96.05 &&
        input.lat >= 32.4 &&
        input.lat <= 32.8);
    if (kaufmanHint) {
      return lookupKaufmanTx(input.lat, input.lng, input.address);
    }
    const ellisHint =
      county.includes("ELLIS") ||
      addr.includes("WAXAHACHIE") ||
      addr.includes("ENNIS") ||
      addr.includes("MIDLOTHIAN") ||
      addr.includes("RED OAK") ||
      /\b7516[5]\b/.test(addr) ||
      /\b7511[9]\b/.test(addr) ||
      /\b7606[5]\b/.test(addr) ||
      (input.lng >= -97.1 &&
        input.lng <= -96.5 &&
        input.lat >= 32.2 &&
        input.lat <= 32.55);
    if (ellisHint) {
      return lookupEllisTx(input.lat, input.lng, input.address);
    }
    const klebergHint =
      county.includes("KLEBERG") ||
      addr.includes("KINGSVILLE") ||
      addr.includes("RIVIERA") ||
      /\b7836[3]\b/.test(addr) ||
      /\b7837[9]\b/.test(addr) ||
      (input.lng >= -98.05 &&
        input.lng <= -97.4 &&
        input.lat >= 27.3 &&
        input.lat <= 27.6);
    if (klebergHint) {
      return lookupKlebergTx(input.lat, input.lng, input.address);
    }
    const nuecesHint =
      county.includes("NUECES") ||
      addr.includes("CORPUS CHRISTI") ||
      addr.includes("PORT ARANSAS") ||
      addr.includes("ROBSTOWN") ||
      addr.includes("FLOUR BLUFF") ||
      /\b784[0-9]{2}\b/.test(addr) ||
      (input.lng >= -97.75 &&
        input.lng <= -97.15 &&
        input.lat >= 27.55 &&
        input.lat <= 27.95);
    if (nuecesHint) {
      return lookupNuecesTx(input.lat, input.lng, input.address);
    }
    const greggHint =
      county.includes("GREGG") ||
      addr.includes("LONGVIEW") ||
      addr.includes("KILGORE") ||
      addr.includes("GLADEWATER") ||
      /\b7560[1-7]\b/.test(addr) ||
      /\b7566[2]\b/.test(addr) ||
      (input.lng >= -94.95 &&
        input.lng <= -94.6 &&
        input.lat >= 32.35 &&
        input.lat <= 32.6);
    if (greggHint) {
      return lookupGreggTx(input.lat, input.lng, input.address);
    }
    const midlandHint =
      county.includes("MIDLAND") ||
      addr.includes("MIDLAND") ||
      /\b7970[1-7]\b/.test(addr) ||
      (input.lng >= -102.25 &&
        input.lng <= -101.85 &&
        input.lat >= 31.85 &&
        input.lat <= 32.1);
    if (midlandHint) {
      return lookupMidlandTx(input.lat, input.lng, input.address);
    }
    const medinaHint =
      county.includes("MEDINA") ||
      addr.includes("HONDO") ||
      addr.includes("CASTROVILLE") ||
      addr.includes("DEVINE") ||
      /\b7886[1]\b/.test(addr) ||
      /\b7800[9]\b/.test(addr) ||
      /\b7801[6]\b/.test(addr) ||
      (input.lng >= -99.4 &&
        input.lng <= -98.7 &&
        input.lat >= 29.1 &&
        input.lat <= 29.55);
    if (medinaHint) {
      return lookupMedinaTx(input.lat, input.lng, input.address);
    }
    const kerrHint =
      county.includes("KERR") ||
      addr.includes("KERRVILLE") ||
      addr.includes("INGRAM") ||
      /\b7802[8]\b/.test(addr) ||
      /\b7802[5]\b/.test(addr) ||
      (input.lng >= -99.45 &&
        input.lng <= -99.0 &&
        input.lat >= 29.85 &&
        input.lat <= 30.15);
    if (kerrHint) {
      return lookupKerrTx(input.lat, input.lng, input.address);
    }
    const whartonHint =
      county.includes("WHARTON") ||
      addr.includes("WHARTON") ||
      addr.includes("EL CAMPO") ||
      /\b7748[8]\b/.test(addr) ||
      /\b7743[7]\b/.test(addr) ||
      (input.lng >= -96.5 &&
        input.lng <= -96.0 &&
        input.lat >= 29.1 &&
        input.lat <= 29.5);
    if (whartonHint) {
      return lookupWhartonTx(input.lat, input.lng, input.address);
    }
    const parkerHint =
      county.includes("PARKER") ||
      addr.includes("WEATHERFORD") ||
      addr.includes("ALEDO") ||
      addr.includes("SPRINGTOWN") ||
      /\b7608[6-8]\b/.test(addr) ||
      /\b7600[8]\b/.test(addr) ||
      (input.lng >= -98.05 &&
        input.lng <= -97.55 &&
        input.lat >= 32.55 &&
        input.lat <= 32.95);
    if (parkerHint) {
      return lookupParkerTx(input.lat, input.lng, input.address);
    }
    const huntHint =
      county.includes("HUNT") ||
      addr.includes("GREENVILLE") ||
      addr.includes("COMMERCE") ||
      addr.includes("QUINLAN") ||
      /\b7540[1-2]\b/.test(addr) ||
      /\b7542[8]\b/.test(addr) ||
      /\b7547[4]\b/.test(addr) ||
      (input.lng >= -96.35 &&
        input.lng <= -95.85 &&
        input.lat >= 32.9 &&
        input.lat <= 33.3);
    if (huntHint) {
      return lookupHuntTx(input.lat, input.lng, input.address);
    }
    const polkTxHint =
      county.includes("POLK") ||
      addr.includes("LIVINGSTON") ||
      addr.includes("CORRIGAN") ||
      /\b7735[1]\b/.test(addr) ||
      /\b7593[9]\b/.test(addr) ||
      (input.lng >= -95.1 &&
        input.lng <= -94.5 &&
        input.lat >= 30.55 &&
        input.lat <= 31.1);
    if (polkTxHint) {
      return lookupPolkTxCad(input.lat, input.lng, input.address);
    }
    const shelbyHint =
      county.includes("SHELBY") ||
      (addr.includes("CENTER") && /\bTX\b/.test(addr)) ||
      addr.includes("TIMPSON") ||
      /\b7593[5]\b/.test(addr) ||
      /\b7597[5]\b/.test(addr) ||
      (input.lng >= -94.45 &&
        input.lng <= -94.0 &&
        input.lat >= 31.6 &&
        input.lat <= 31.95);
    if (shelbyHint) {
      return lookupShelbyTx(input.lat, input.lng, input.address);
    }
    const tylerTxHint =
      county.includes("TYLER") ||
      addr.includes("WOODVILLE") ||
      /\b7597[9]\b/.test(addr) ||
      (input.lng >= -94.6 &&
        input.lng <= -94.15 &&
        input.lat >= 30.55 &&
        input.lat <= 30.95);
    if (tylerTxHint) {
      return lookupTylerTx(input.lat, input.lng, input.address);
    }
    const uvaldeHint =
      county.includes("UVALDE") ||
      addr.includes("UVALDE") ||
      /\b7880[1-2]\b/.test(addr) ||
      (input.lng >= -100.1 &&
        input.lng <= -99.5 &&
        input.lat >= 29.0 &&
        input.lat <= 29.4);
    if (uvaldeHint) {
      return lookupUvaldeTx(input.lat, input.lng, input.address);
    }
    const somervellHint =
      county.includes("SOMERVELL") ||
      addr.includes("GLEN ROSE") ||
      /\b7604[3]\b/.test(addr) ||
      (input.lng >= -97.9 &&
        input.lng <= -97.6 &&
        input.lat >= 32.1 &&
        input.lat <= 32.35);
    if (somervellHint) {
      return lookupSomervellTx(input.lat, input.lng, input.address);
    }
    const reevesHint =
      county.includes("REEVES") ||
      addr.includes("PECOS") ||
      /\b7977[2]\b/.test(addr) ||
      (input.lng >= -104.0 &&
        input.lng <= -103.3 &&
        input.lat >= 31.2 &&
        input.lat <= 31.6);
    if (reevesHint) {
      return lookupReevesTx(input.lat, input.lng, input.address);
    }
    const lampasasHint =
      county.includes("LAMPASAS") ||
      addr.includes("LAMPASAS") ||
      /\b7655[0]\b/.test(addr) ||
      (input.lng >= -98.35 &&
        input.lng <= -98.0 &&
        input.lat >= 31.0 &&
        input.lat <= 31.35);
    if (lampasasHint) {
      return lookupLampasasTx(input.lat, input.lng, input.address);
    }
    const newtonTxHint =
      county.includes("NEWTON") ||
      (addr.includes("NEWTON") && /\bTX\b/.test(addr)) ||
      /\b7596[6]\b/.test(addr) ||
      (input.lng >= -93.9 &&
        input.lng <= -93.5 &&
        input.lat >= 30.55 &&
        input.lat <= 31.1);
    if (newtonTxHint) {
      return lookupNewtonTx(input.lat, input.lng, input.address);
    }
    const deltaTxHint =
      county.includes("DELTA") ||
      (addr.includes("COOPER") && /\bTX\b/.test(addr)) ||
      /\b7543[2]\b/.test(addr) ||
      (input.lng >= -95.85 &&
        input.lng <= -95.5 &&
        input.lat >= 33.25 &&
        input.lat <= 33.5);
    if (deltaTxHint) {
      return lookupDeltaTx(input.lat, input.lng, input.address);
    }
    const burlesonTxHint =
      county.includes("BURLESON") ||
      (addr.includes("CALDWELL") && /\bTX\b/.test(addr)) ||
      (addr.includes("SOMERVILLE") && /\bTX\b/.test(addr)) ||
      /\b77836\b/.test(addr) ||
      /\b77879\b/.test(addr) ||
      (input.lng >= -96.85 &&
        input.lng <= -96.5 &&
        input.lat >= 30.35 &&
        input.lat <= 30.65);
    if (burlesonTxHint) {
      return lookupBurlesonTxCad(input.lat, input.lng, input.address);
    }
    const bastropTxHint =
      county.includes("BASTROP") ||
      (addr.includes("BASTROP") && /\bTX\b/.test(addr)) ||
      (addr.includes("ELGIN") && /\bTX\b/.test(addr)) ||
      (addr.includes("SMITHVILLE") && /\bTX\b/.test(addr)) ||
      /\b78602\b/.test(addr) ||
      /\b78621\b/.test(addr) ||
      /\b78957\b/.test(addr) ||
      (input.lng >= -97.55 &&
        input.lng <= -97.05 &&
        input.lat >= 29.95 &&
        input.lat <= 30.35);
    if (bastropTxHint) {
      return lookupBastropTxCad(input.lat, input.lng, input.address);
    }
    const fallsTxHint =
      county.includes("FALLS") ||
      (addr.includes("MARLIN") && /\bTX\b/.test(addr)) ||
      /\b76661\b/.test(addr) ||
      (input.lng >= -97.15 &&
        input.lng <= -96.7 &&
        input.lat >= 31.05 &&
        input.lat <= 31.4);
    if (fallsTxHint) {
      return lookupFallsTxCad(input.lat, input.lng, input.address);
    }
    const coryellTxHint =
      county.includes("CORYELL") ||
      addr.includes("COPPERAS COVE") ||
      addr.includes("GATESVILLE") ||
      /\b76522\b/.test(addr) ||
      /\b76528\b/.test(addr) ||
      (input.lng >= -98.05 &&
        input.lng <= -97.55 &&
        input.lat >= 31.15 &&
        input.lat <= 31.55);
    if (coryellTxHint) {
      return lookupCoryellTxCad(input.lat, input.lng, input.address);
    }
    const hoodTxHint =
      county.includes("HOOD") ||
      addr.includes("GRANBURY") ||
      /\b76048\b/.test(addr) ||
      /\b76049\b/.test(addr) ||
      (input.lng >= -97.95 &&
        input.lng <= -97.55 &&
        input.lat >= 32.3 &&
        input.lat <= 32.55);
    if (hoodTxHint) {
      return lookupHoodTxCad(input.lat, input.lng, input.address);
    }
    const erathTxHint =
      county.includes("ERATH") ||
      addr.includes("STEPHENVILLE") ||
      /\b76401\b/.test(addr) ||
      (input.lng >= -98.4 &&
        input.lng <= -97.95 &&
        input.lat >= 32.05 &&
        input.lat <= 32.4);
    if (erathTxHint) {
      return lookupErathTxCad(input.lat, input.lng, input.address);
    }
    const bosqueTxHint =
      county.includes("BOSQUE") ||
      (addr.includes("MERIDIAN") && /\bTX\b/.test(addr)) ||
      (addr.includes("CLIFTON") && /\bTX\b/.test(addr)) ||
      /\b76665\b/.test(addr) ||
      (input.lng >= -97.85 &&
        input.lng <= -97.35 &&
        input.lat >= 31.7 &&
        input.lat <= 32.05);
    if (bosqueTxHint) {
      return lookupBosqueTxCad(input.lat, input.lng, input.address);
    }
    const hamiltonTxHint =
      county.includes("HAMILTON") ||
      (addr.includes("HAMILTON") && /\bTX\b/.test(addr)) ||
      /\b76531\b/.test(addr) ||
      (input.lng >= -98.3 &&
        input.lng <= -97.85 &&
        input.lat >= 31.55 &&
        input.lat <= 31.85);
    if (hamiltonTxHint) {
      return lookupHamiltonTxCad(input.lat, input.lng, input.address);
    }
    const comancheTxHint =
      county.includes("COMANCHE") ||
      (addr.includes("COMANCHE") && /\bTX\b/.test(addr)) ||
      /\b76442\b/.test(addr) ||
      (input.lng >= -98.85 &&
        input.lng <= -98.4 &&
        input.lat >= 31.75 &&
        input.lat <= 32.1);
    if (comancheTxHint) {
      return lookupComancheTxCad(input.lat, input.lng, input.address);
    }
    const limestoneTxHint =
      county.includes("LIMESTONE") ||
      (addr.includes("GROESBECK") && /\bTX\b/.test(addr)) ||
      (addr.includes("MEXIA") && /\bTX\b/.test(addr)) ||
      /\b76642\b/.test(addr) ||
      /\b76667\b/.test(addr) ||
      (input.lng >= -96.75 &&
        input.lng <= -96.25 &&
        input.lat >= 31.4 &&
        input.lat <= 31.75);
    if (limestoneTxHint) {
      return lookupLimestoneTxCad(input.lat, input.lng, input.address);
    }
    const hillTxHint =
      county.includes("HILL") ||
      (addr.includes("HILLSBORO") && /\bTX\b/.test(addr)) ||
      (addr.includes("WHITNEY") && /\bTX\b/.test(addr)) ||
      /\b76645\b/.test(addr) ||
      /\b76692\b/.test(addr) ||
      (input.lng >= -97.4 &&
        input.lng <= -96.9 &&
        input.lat >= 31.8 &&
        input.lat <= 32.2);
    if (hillTxHint) {
      return lookupHillTxCad(input.lat, input.lng, input.address);
    }
    const brazosTxHint =
      county.includes("BRAZOS") ||
      addr.includes("COLLEGE STATION") ||
      (addr.includes("BRYAN") && /\bTX\b/.test(addr)) ||
      /\b7780[1-8]\b/.test(addr) ||
      /\b7784[0-5]\b/.test(addr) ||
      (input.lng >= -96.55 &&
        input.lng <= -96.2 &&
        input.lat >= 30.45 &&
        input.lat <= 30.8);
    if (brazosTxHint) {
      return lookupBrazosTxCad(input.lat, input.lng, input.address);
    }
    const walkerTxHint =
      county.includes("WALKER") ||
      (addr.includes("HUNTSVILLE") && /\bTX\b/.test(addr)) ||
      /\b77320\b/.test(addr) ||
      /\b77340\b/.test(addr) ||
      (input.lng >= -95.75 &&
        input.lng <= -95.35 &&
        input.lat >= 30.55 &&
        input.lat <= 30.95);
    if (walkerTxHint) {
      return lookupWalkerTxCad(input.lat, input.lng, input.address);
    }
    const grimesTxHint =
      county.includes("GRIMES") ||
      (addr.includes("NAVASOTA") && /\bTX\b/.test(addr)) ||
      /\b77868\b/.test(addr) ||
      (input.lng >= -96.15 &&
        input.lng <= -95.75 &&
        input.lat >= 30.3 &&
        input.lat <= 30.7);
    if (grimesTxHint) {
      return lookupGrimesTxCad(input.lat, input.lng, input.address);
    }
    const washingtonTxHint =
      county.includes("WASHINGTON") ||
      (addr.includes("BRENHAM") && /\bTX\b/.test(addr)) ||
      /\b77833\b/.test(addr) ||
      (input.lng >= -96.55 &&
        input.lng <= -96.15 &&
        input.lat >= 30.05 &&
        input.lat <= 30.4);
    if (washingtonTxHint) {
      return lookupWashingtonTxCad(input.lat, input.lng, input.address);
    }
    const burnetTxHint =
      county.includes("BURNET") ||
      (addr.includes("BURNET") && /\bTX\b/.test(addr)) ||
      (addr.includes("MARBLE FALLS") && /\bTX\b/.test(addr)) ||
      /\b78611\b/.test(addr) ||
      /\b78654\b/.test(addr) ||
      (input.lng >= -98.45 &&
        input.lng <= -98.0 &&
        input.lat >= 30.55 &&
        input.lat <= 30.95);
    if (burnetTxHint) {
      return lookupBurnetTxCad(input.lat, input.lng, input.address);
    }
    const gillespieTxHint =
      county.includes("GILLESPIE") ||
      (addr.includes("FREDERICKSBURG") && /\bTX\b/.test(addr)) ||
      /\b78624\b/.test(addr) ||
      (input.lng >= -99.15 &&
        input.lng <= -98.7 &&
        input.lat >= 30.15 &&
        input.lat <= 30.45);
    if (gillespieTxHint) {
      return lookupGillespieTxCad(input.lat, input.lng, input.address);
    }
    const blancoTxHint =
      county.includes("BLANCO") ||
      (addr.includes("BLANCO") && /\bTX\b/.test(addr)) ||
      (addr.includes("JOHNSON CITY") && /\bTX\b/.test(addr)) ||
      /\b78606\b/.test(addr) ||
      /\b78636\b/.test(addr) ||
      (input.lng >= -98.6 &&
        input.lng <= -98.2 &&
        input.lat >= 30.05 &&
        input.lat <= 30.45);
    if (blancoTxHint) {
      return lookupBlancoTxCad(input.lat, input.lng, input.address);
    }
    const caldwellTxHint =
      county.includes("CALDWELL") ||
      (addr.includes("LOCKHART") && /\bTX\b/.test(addr)) ||
      (addr.includes("LULING") && /\bTX\b/.test(addr)) ||
      /\b78644\b/.test(addr) ||
      /\b78648\b/.test(addr) ||
      (input.lng >= -97.85 &&
        input.lng <= -97.4 &&
        input.lat >= 29.7 &&
        input.lat <= 30.05);
    if (caldwellTxHint) {
      return lookupCaldwellTxCad(input.lat, input.lng, input.address);
    }
    const fayetteTxHint =
      county.includes("FAYETTE") ||
      (addr.includes("LA GRANGE") && /\bTX\b/.test(addr)) ||
      (addr.includes("LAGRANGE") && /\bTX\b/.test(addr)) ||
      /\b78945\b/.test(addr) ||
      (input.lng >= -97.15 &&
        input.lng <= -96.7 &&
        input.lat >= 29.75 &&
        input.lat <= 30.1);
    if (fayetteTxHint) {
      return lookupFayetteTxCad(input.lat, input.lng, input.address);
    }
    const lavacaTxHint =
      county.includes("LAVACA") ||
      (addr.includes("HALLETTSVILLE") && /\bTX\b/.test(addr)) ||
      /\b77964\b/.test(addr) ||
      (input.lng >= -97.05 &&
        input.lng <= -96.55 &&
        input.lat >= 29.25 &&
        input.lat <= 29.6);
    if (lavacaTxHint) {
      return lookupLavacaTxCad(input.lat, input.lng, input.address);
    }
    const coloradoTxHint =
      county.includes("COLORADO") ||
      (addr.includes("COLUMBUS") && /\bTX\b/.test(addr)) ||
      (addr.includes("EAGLE LAKE") && /\bTX\b/.test(addr)) ||
      /\b78934\b/.test(addr) ||
      /\b77434\b/.test(addr) ||
      (input.lng >= -96.7 &&
        input.lng <= -96.3 &&
        input.lat >= 29.5 &&
        input.lat <= 29.85);
    if (coloradoTxHint) {
      return lookupColoradoTxCad(input.lat, input.lng, input.address);
    }
    const austinCountyTxHint =
      county.includes("AUSTIN") ||
      (addr.includes("SEALY") && /\bTX\b/.test(addr)) ||
      (addr.includes("BELLVILLE") && /\bTX\b/.test(addr)) ||
      /\b77418\b/.test(addr) ||
      /\b77474\b/.test(addr) ||
      (input.lng >= -96.45 &&
        input.lng <= -96.05 &&
        input.lat >= 29.75 &&
        input.lat <= 30.15);
    if (austinCountyTxHint) {
      return lookupAustinCountyTxCad(input.lat, input.lng, input.address);
    }
    const madisonTxHint =
      county.includes("MADISON") ||
      (addr.includes("MADISONVILLE") && /\bTX\b/.test(addr)) ||
      /\b77864\b/.test(addr) ||
      (input.lng >= -96.1 &&
        input.lng <= -95.7 &&
        input.lat >= 30.85 &&
        input.lat <= 31.15);
    if (madisonTxHint) {
      return lookupMadisonTxCad(input.lat, input.lng, input.address);
    }
    const cherokeeTxHint =
      county.includes("CHEROKEE") ||
      (addr.includes("RUSK") && /\bTX\b/.test(addr)) ||
      (addr.includes("JACKSONVILLE") && /\bTX\b/.test(addr)) ||
      /\b75785\b/.test(addr) ||
      /\b75766\b/.test(addr) ||
      (input.lng >= -95.35 &&
        input.lng <= -94.95 &&
        input.lat >= 31.6 &&
        input.lat <= 32.05);
    if (cherokeeTxHint) {
      return lookupCherokeeTxCad(input.lat, input.lng, input.address);
    }
    const angelinaTxHint =
      county.includes("ANGELINA") ||
      (addr.includes("LUFKIN") && /\bTX\b/.test(addr)) ||
      /\b7590[14]\b/.test(addr) ||
      (input.lng >= -94.9 &&
        input.lng <= -94.5 &&
        input.lat >= 31.15 &&
        input.lat <= 31.5);
    if (angelinaTxHint) {
      return lookupAngelinaTxCad(input.lat, input.lng, input.address);
    }
    const harrisonTxHint =
      county.includes("HARRISON") ||
      (addr.includes("MARSHALL") && /\bTX\b/.test(addr)) ||
      /\b7567[0]\b/.test(addr) ||
      /\b75672\b/.test(addr) ||
      (input.lng >= -94.65 &&
        input.lng <= -94.15 &&
        input.lat >= 32.35 &&
        input.lat <= 32.7);
    if (harrisonTxHint) {
      return lookupHarrisonTxCad(input.lat, input.lng, input.address);
    }
    const trinityTxHint =
      county.includes("TRINITY") ||
      (addr.includes("TRINITY") && /\bTX\b/.test(addr)) ||
      /\b75862\b/.test(addr) ||
      (input.lng >= -95.35 &&
        input.lng <= -94.95 &&
        input.lat >= 30.85 &&
        input.lat <= 31.2);
    if (trinityTxHint) {
      return lookupTrinityTxCad(input.lat, input.lng, input.address);
    }
    const jasperTxHint =
      county.includes("JASPER") ||
      (addr.includes("JASPER") && /\bTX\b/.test(addr)) ||
      /\b75951\b/.test(addr) ||
      (input.lng >= -94.2 &&
        input.lng <= -93.8 &&
        input.lat >= 30.7 &&
        input.lat <= 31.05);
    if (jasperTxHint) {
      return lookupJasperTxCad(input.lat, input.lng, input.address);
    }
    const orangeTxHint =
      county.includes("ORANGE") ||
      (addr.includes("ORANGE") && /\bTX\b/.test(addr)) ||
      (addr.includes("VIDOR") && /\bTX\b/.test(addr)) ||
      /\b77630\b/.test(addr) ||
      /\b77662\b/.test(addr) ||
      (input.lng >= -94.05 &&
        input.lng <= -93.7 &&
        input.lat >= 30.0 &&
        input.lat <= 30.3);
    if (orangeTxHint) {
      return lookupOrangeTxCad(input.lat, input.lng, input.address);
    }
    const hardinTxHint =
      county.includes("HARDIN") ||
      (addr.includes("KOUNTZE") && /\bTX\b/.test(addr)) ||
      (addr.includes("SILSBEE") && /\bTX\b/.test(addr)) ||
      /\b77625\b/.test(addr) ||
      /\b77656\b/.test(addr) ||
      (input.lng >= -94.55 &&
        input.lng <= -94.15 &&
        input.lat >= 30.15 &&
        input.lat <= 30.5);
    if (hardinTxHint) {
      return lookupHardinTxCad(input.lat, input.lng, input.address);
    }
    const wallerTxHint =
      county.includes("WALLER") ||
      (addr.includes("HEMPSTEAD") && /\bTX\b/.test(addr)) ||
      (addr.includes("BROOKSHIRE") && /\bTX\b/.test(addr)) ||
      /\b77423\b/.test(addr) ||
      /\b77445\b/.test(addr) ||
      (input.lng >= -96.15 &&
        input.lng <= -95.75 &&
        input.lat >= 29.85 &&
        input.lat <= 30.25);
    if (wallerTxHint) {
      return lookupWallerTxCad(input.lat, input.lng, input.address);
    }
    const matagordaTxHint =
      county.includes("MATAGORDA") ||
      (addr.includes("BAY CITY") && /\bTX\b/.test(addr)) ||
      /\b77414\b/.test(addr) ||
      (input.lng >= -96.3 &&
        input.lng <= -95.7 &&
        input.lat >= 28.55 &&
        input.lat <= 29.05);
    if (matagordaTxHint) {
      return lookupMatagordaTxCad(input.lat, input.lng, input.address);
    }
    const calhounTxHint =
      county.includes("CALHOUN") ||
      (addr.includes("PORT LAVACA") && /\bTX\b/.test(addr)) ||
      /\b77979\b/.test(addr) ||
      (input.lng >= -96.8 &&
        input.lng <= -96.4 &&
        input.lat >= 28.35 &&
        input.lat <= 28.7);
    if (calhounTxHint) {
      return lookupCalhounTxCad(input.lat, input.lng, input.address);
    }
    const wilsonTxHint =
      county.includes("WILSON") ||
      (addr.includes("FLORESVILLE") && /\bTX\b/.test(addr)) ||
      /\b78114\b/.test(addr) ||
      (input.lng >= -98.3 &&
        input.lng <= -97.85 &&
        input.lat >= 28.95 &&
        input.lat <= 29.3);
    if (wilsonTxHint) {
      return lookupWilsonTxCad(input.lat, input.lng, input.address);
    }
    const atascosaTxHint =
      county.includes("ATASCOSA") ||
      (addr.includes("JOURDANTON") && /\bTX\b/.test(addr)) ||
      (addr.includes("PLEASANTON") && /\bTX\b/.test(addr)) ||
      /\b78026\b/.test(addr) ||
      /\b78064\b/.test(addr) ||
      (input.lng >= -98.75 &&
        input.lng <= -98.3 &&
        input.lat >= 28.7 &&
        input.lat <= 29.1);
    if (atascosaTxHint) {
      return lookupAtascosaTxCad(input.lat, input.lng, input.address);
    }
    const banderaTxHint =
      county.includes("BANDERA") ||
      (addr.includes("BANDERA") && /\bTX\b/.test(addr)) ||
      /\b78003\b/.test(addr) ||
      (input.lng >= -99.3 &&
        input.lng <= -98.85 &&
        input.lat >= 29.55 &&
        input.lat <= 29.9);
    if (banderaTxHint) {
      return lookupBanderaTxCad(input.lat, input.lng, input.address);
    }
    const kendallTxHint =
      county.includes("KENDALL") ||
      (addr.includes("BOERNE") && /\bTX\b/.test(addr)) ||
      /\b78006\b/.test(addr) ||
      (input.lng >= -98.9 &&
        input.lng <= -98.55 &&
        input.lat >= 29.7 &&
        input.lat <= 30.0);
    if (kendallTxHint) {
      return lookupKendallTxCad(input.lat, input.lng, input.address);
    }
    const beeTxHint =
      county.includes("BEE") ||
      (addr.includes("BEEVILLE") && /\bTX\b/.test(addr)) ||
      /\b78102\b/.test(addr) ||
      (input.lng >= -98.0 &&
        input.lng <= -97.45 &&
        input.lat >= 28.2 &&
        input.lat <= 28.65);
    if (beeTxHint) {
      return lookupBeeTxCad(input.lat, input.lng, input.address);
    }
    const aransasTxHint =
      county.includes("ARANSAS") ||
      (addr.includes("ROCKPORT") && /\bTX\b/.test(addr)) ||
      (addr.includes("FULTON") && /\bTX\b/.test(addr)) ||
      /\b78382\b/.test(addr) ||
      (input.lng >= -97.25 &&
        input.lng <= -96.85 &&
        input.lat >= 27.95 &&
        input.lat <= 28.25);
    if (aransasTxHint) {
      return lookupAransasTxCad(input.lat, input.lng, input.address);
    }
    const sanPatricioTxHint =
      county.includes("SAN PATRICIO") ||
      (addr.includes("SINTON") && /\bTX\b/.test(addr)) ||
      (addr.includes("PORTLAND") && /\bTX\b/.test(addr)) ||
      (addr.includes("INGLESIDE") && /\bTX\b/.test(addr)) ||
      /\b78387\b/.test(addr) ||
      /\b78374\b/.test(addr) ||
      (input.lng >= -97.7 &&
        input.lng <= -97.1 &&
        input.lat >= 27.85 &&
        input.lat <= 28.25);
    if (sanPatricioTxHint) {
      return lookupSanPatricioTxCad(input.lat, input.lng, input.address);
    }
    const klebergTxHint =
      county.includes("KLEBERG") ||
      (addr.includes("KINGSVILLE") && /\bTX\b/.test(addr)) ||
      /\b78363\b/.test(addr) ||
      (input.lng >= -98.0 &&
        input.lng <= -97.35 &&
        input.lat >= 27.25 &&
        input.lat <= 27.65);
    if (klebergTxHint) {
      return lookupKlebergTxCad(input.lat, input.lng, input.address);
    }
    const duvalTxHint =
      county.includes("DUVAL") ||
      (addr.includes("SAN DIEGO") && /\bTX\b/.test(addr)) ||
      (addr.includes("FREER") && /\bTX\b/.test(addr)) ||
      /\b78384\b/.test(addr) ||
      /\b78357\b/.test(addr) ||
      (input.lng >= -98.75 &&
        input.lng <= -98.15 &&
        input.lat >= 27.5 &&
        input.lat <= 28.15);
    if (duvalTxHint) {
      return lookupDuvalTxCad(input.lat, input.lng, input.address);
    }
    const willacyTxHint =
      county.includes("WILLACY") ||
      (addr.includes("RAYMONDVILLE") && /\bTX\b/.test(addr)) ||
      /\b78580\b/.test(addr) ||
      (input.lng >= -97.9 &&
        input.lng <= -97.35 &&
        input.lat >= 26.35 &&
        input.lat <= 26.65);
    if (willacyTxHint) {
      return lookupWillacyTxCad(input.lat, input.lng, input.address);
    }
    const starrTxHint =
      county.includes("STARR") ||
      (addr.includes("RIO GRANDE CITY") && /\bTX\b/.test(addr)) ||
      (addr.includes("ROMA") && /\bTX\b/.test(addr)) ||
      /\b78582\b/.test(addr) ||
      /\b78584\b/.test(addr) ||
      (input.lng >= -99.2 &&
        input.lng <= -98.4 &&
        input.lat >= 26.3 &&
        input.lat <= 26.8);
    if (starrTxHint) {
      return lookupStarrTxCad(input.lat, input.lng, input.address);
    }
    const zapataTxHint =
      county.includes("ZAPATA") ||
      (addr.includes("ZAPATA") && /\bTX\b/.test(addr)) ||
      /\b78076\b/.test(addr) ||
      (input.lng >= -99.35 &&
        input.lng <= -98.9 &&
        input.lat >= 26.75 &&
        input.lat <= 27.2);
    if (zapataTxHint) {
      return lookupZapataTxCad(input.lat, input.lng, input.address);
    }
    const brooksTxHint =
      county.includes("BROOKS") ||
      (addr.includes("FALFURRIAS") && /\bTX\b/.test(addr)) ||
      /\b78355\b/.test(addr) ||
      (input.lng >= -98.4 &&
        input.lng <= -98.0 &&
        input.lat >= 26.9 &&
        input.lat <= 27.3);
    if (brooksTxHint) {
      return lookupBrooksTxCad(input.lat, input.lng, input.address);
    }
    const dimmitTxHint =
      county.includes("DIMMIT") ||
      (addr.includes("CARRIZO SPRINGS") && /\bTX\b/.test(addr)) ||
      /\b78834\b/.test(addr) ||
      (input.lng >= -100.1 &&
        input.lng <= -99.5 &&
        input.lat >= 28.2 &&
        input.lat <= 28.7);
    if (dimmitTxHint) {
      return lookupDimmitTxCad(input.lat, input.lng, input.address);
    }
    const laSalleTxHint =
      county.includes("LA SALLE") ||
      county.includes("LASALLE") ||
      (addr.includes("COTULLA") && /\bTX\b/.test(addr)) ||
      /\b78014\b/.test(addr) ||
      (input.lng >= -99.45 &&
        input.lng <= -98.85 &&
        input.lat >= 28.15 &&
        input.lat <= 28.65);
    if (laSalleTxHint) {
      return lookupLaSalleTxCad(input.lat, input.lng, input.address);
    }
    const mcMullenTxHint =
      county.includes("MCMULLEN") ||
      county.includes("MC MULLEN") ||
      (addr.includes("TILDEN") && /\bTX\b/.test(addr)) ||
      /\b78072\b/.test(addr) ||
      (input.lng >= -98.75 &&
        input.lng <= -98.35 &&
        input.lat >= 28.15 &&
        input.lat <= 28.55);
    if (mcMullenTxHint) {
      return lookupMcMullenTxCad(input.lat, input.lng, input.address);
    }
    const kinneyTxHint =
      county.includes("KINNEY") ||
      (addr.includes("BRACKETTVILLE") && /\bTX\b/.test(addr)) ||
      /\b78832\b/.test(addr) ||
      (input.lng >= -100.65 &&
        input.lng <= -100.05 &&
        input.lat >= 29.1 &&
        input.lat <= 29.55);
    if (kinneyTxHint) {
      return lookupKinneyTxCad(input.lat, input.lng, input.address);
    }
    const edwardsTxHint =
      county.includes("EDWARDS") ||
      (addr.includes("ROCKSPRINGS") && /\bTX\b/.test(addr)) ||
      (addr.includes("ROCK SPRINGS") && /\bTX\b/.test(addr)) ||
      /\b78880\b/.test(addr) ||
      (input.lng >= -100.5 &&
        input.lng <= -99.9 &&
        input.lat >= 29.7 &&
        input.lat <= 30.15);
    if (edwardsTxHint) {
      return lookupEdwardsTxCad(input.lat, input.lng, input.address);
    }
    const realTxHint =
      county.includes("REAL") ||
      (addr.includes("LEAKEY") && /\bTX\b/.test(addr)) ||
      /\b78873\b/.test(addr) ||
      (input.lng >= -100.15 &&
        input.lng <= -99.65 &&
        input.lat >= 29.65 &&
        input.lat <= 30.05);
    if (realTxHint) {
      return lookupRealTxCad(input.lat, input.lng, input.address);
    }
    const millsTxHint =
      county.includes("MILLS") ||
      (addr.includes("GOLDTHWAITE") && /\bTX\b/.test(addr)) ||
      /\b76844\b/.test(addr) ||
      (input.lng >= -98.8 &&
        input.lng <= -98.35 &&
        input.lat >= 31.3 &&
        input.lat <= 31.7);
    if (millsTxHint) {
      return lookupMillsTxCad(input.lat, input.lng, input.address);
    }
    const masonTxHint =
      county.includes("MASON") ||
      (addr.includes("MASON") && /\bTX\b/.test(addr)) ||
      /\b76856\b/.test(addr) ||
      (input.lng >= -99.4 &&
        input.lng <= -99.0 &&
        input.lat >= 30.55 &&
        input.lat <= 30.9);
    if (masonTxHint) {
      return lookupMasonTxCad(input.lat, input.lng, input.address);
    }
    const kimbleTxHint =
      county.includes("KIMBLE") ||
      (addr.includes("JUNCTION") && /\bTX\b/.test(addr)) ||
      /\b76849\b/.test(addr) ||
      (input.lng >= -100.0 &&
        input.lng <= -99.5 &&
        input.lat >= 30.3 &&
        input.lat <= 30.65);
    if (kimbleTxHint) {
      return lookupKimbleTxCad(input.lat, input.lng, input.address);
    }
    const schleicherTxHint =
      county.includes("SCHLEICHER") ||
      (addr.includes("ELDORADO") && /\bTX\b/.test(addr)) ||
      /\b76936\b/.test(addr) ||
      (input.lng >= -100.7 &&
        input.lng <= -100.2 &&
        input.lat >= 30.7 &&
        input.lat <= 31.1);
    if (schleicherTxHint) {
      return lookupSchleicherTxCad(input.lat, input.lng, input.address);
    }
    const suttonTxHint =
      county.includes("SUTTON") ||
      (addr.includes("SONORA") && /\bTX\b/.test(addr)) ||
      /\b76950\b/.test(addr) ||
      (input.lng >= -100.8 &&
        input.lng <= -100.3 &&
        input.lat >= 30.35 &&
        input.lat <= 30.7);
    if (suttonTxHint) {
      return lookupSuttonTxCad(input.lat, input.lng, input.address);
    }
    const terrellTxHint =
      county.includes("TERRELL") ||
      (addr.includes("SANDERSON") && /\bTX\b/.test(addr)) ||
      /\b79848\b/.test(addr) ||
      (input.lng >= -102.4 &&
        input.lng <= -101.7 &&
        input.lat >= 29.8 &&
        input.lat <= 30.4);
    if (terrellTxHint) {
      return lookupTerrellTxCad(input.lat, input.lng, input.address);
    }
    const brewsterTxHint =
      county.includes("BREWSTER") ||
      (addr.includes("ALPINE") && /\bTX\b/.test(addr)) ||
      (addr.includes("MARATHON") && /\bTX\b/.test(addr)) ||
      /\b79830\b/.test(addr) ||
      /\b79842\b/.test(addr) ||
      (input.lng >= -103.8 &&
        input.lng <= -102.8 &&
        input.lat >= 29.2 &&
        input.lat <= 30.5);
    if (brewsterTxHint) {
      return lookupBrewsterTxCad(input.lat, input.lng, input.address);
    }
    const presidioTxHint =
      county.includes("PRESIDIO") ||
      (addr.includes("MARFA") && /\bTX\b/.test(addr)) ||
      (addr.includes("PRESIDIO") && /\bTX\b/.test(addr)) ||
      /\b79843\b/.test(addr) ||
      /\b79845\b/.test(addr) ||
      (input.lng >= -104.7 &&
        input.lng <= -103.7 &&
        input.lat >= 29.4 &&
        input.lat <= 30.4);
    if (presidioTxHint) {
      return lookupPresidioTxCad(input.lat, input.lng, input.address);
    }
    const hudspethTxHint =
      county.includes("HUDSPETH") ||
      (addr.includes("SIERRA BLANCA") && /\bTX\b/.test(addr)) ||
      /\b79851\b/.test(addr) ||
      (input.lng >= -105.6 &&
        input.lng <= -104.7 &&
        input.lat >= 30.7 &&
        input.lat <= 31.8);
    if (hudspethTxHint) {
      return lookupHudspethTxCad(input.lat, input.lng, input.address);
    }
    const andrewsTxHint =
      county.includes("ANDREWS") ||
      (addr.includes("ANDREWS") && /\bTX\b/.test(addr)) ||
      /\b79714\b/.test(addr) ||
      (input.lng >= -102.8 &&
        input.lng <= -102.35 &&
        input.lat >= 32.15 &&
        input.lat <= 32.55);
    if (andrewsTxHint) {
      return lookupAndrewsTxCad(input.lat, input.lng, input.address);
    }
    const gainesTxHint =
      county.includes("GAINES") ||
      (addr.includes("SEMINOLE") && /\bTX\b/.test(addr)) ||
      /\b79360\b/.test(addr) ||
      (input.lng >= -103.1 &&
        input.lng <= -102.5 &&
        input.lat >= 32.55 &&
        input.lat <= 32.95);
    if (gainesTxHint) {
      return lookupGainesTxCad(input.lat, input.lng, input.address);
    }
    const howardTxHint =
      county.includes("HOWARD") ||
      (addr.includes("BIG SPRING") && /\bTX\b/.test(addr)) ||
      /\b79720\b/.test(addr) ||
      (input.lng >= -101.7 &&
        input.lng <= -101.2 &&
        input.lat >= 32.1 &&
        input.lat <= 32.5);
    if (howardTxHint) {
      return lookupHowardTxCad(input.lat, input.lng, input.address);
    }
    const cokeTxHint =
      county.includes("COKE") ||
      (addr.includes("ROBERT LEE") && /\bTX\b/.test(addr)) ||
      /\b76945\b/.test(addr) ||
      (input.lng >= -100.7 &&
        input.lng <= -100.2 &&
        input.lat >= 31.7 &&
        input.lat <= 32.05);
    if (cokeTxHint) {
      return lookupCokeTxCad(input.lat, input.lng, input.address);
    }
    const tomGreenTxHint =
      county.includes("TOM GREEN") ||
      county.includes("TOMGREEN") ||
      (addr.includes("SAN ANGELO") && /\bTX\b/.test(addr)) ||
      /\b7690[0-9]\b/.test(addr) ||
      (input.lng >= -100.7 &&
        input.lng <= -100.2 &&
        input.lat >= 31.2 &&
        input.lat <= 31.6);
    if (tomGreenTxHint) {
      return lookupTomGreenTxCad(input.lat, input.lng, input.address);
    }
    const conchoTxHint =
      county.includes("CONCHO") ||
      (addr.includes("PAINT ROCK") && /\bTX\b/.test(addr)) ||
      /\b76866\b/.test(addr) ||
      (input.lng >= -100.1 &&
        input.lng <= -99.65 &&
        input.lat >= 31.1 &&
        input.lat <= 31.5);
    if (conchoTxHint) {
      return lookupConchoTxCad(input.lat, input.lng, input.address);
    }
    const colemanTxHint =
      county.includes("COLEMAN") ||
      (addr.includes("COLEMAN") && /\bTX\b/.test(addr)) ||
      /\b76834\b/.test(addr) ||
      (input.lng >= -99.65 &&
        input.lng <= -99.2 &&
        input.lat >= 31.6 &&
        input.lat <= 32.05);
    if (colemanTxHint) {
      return lookupColemanTxCad(input.lat, input.lng, input.address);
    }
    const brownTxHint =
      county.includes("BROWN") ||
      (addr.includes("BROWNWOOD") && /\bTX\b/.test(addr)) ||
      /\b76801\b/.test(addr) ||
      (input.lng >= -99.2 &&
        input.lng <= -98.75 &&
        input.lat >= 31.55 &&
        input.lat <= 32.0);
    if (brownTxHint) {
      return lookupBrownTxCad(input.lat, input.lng, input.address);
    }
    const callahanTxHint =
      county.includes("CALLAHAN") ||
      (addr.includes("BAIRD") && /\bTX\b/.test(addr)) ||
      /\b79504\b/.test(addr) ||
      (input.lng >= -99.6 &&
        input.lng <= -99.15 &&
        input.lat >= 32.15 &&
        input.lat <= 32.5);
    if (callahanTxHint) {
      return lookupCallahanTxCad(input.lat, input.lng, input.address);
    }
    const stephensTxHint =
      county.includes("STEPHENS") ||
      (addr.includes("BRECKENRIDGE") && /\bTX\b/.test(addr)) ||
      /\b76424\b/.test(addr) ||
      (input.lng >= -99.1 &&
        input.lng <= -98.65 &&
        input.lat >= 32.55 &&
        input.lat <= 32.95);
    if (stephensTxHint) {
      return lookupStephensTxCad(input.lat, input.lng, input.address);
    }
    const youngTxHint =
      county.includes("YOUNG") ||
      (addr.includes("GRAHAM") && /\bTX\b/.test(addr)) ||
      /\b76450\b/.test(addr) ||
      (input.lng >= -98.95 &&
        input.lng <= -98.45 &&
        input.lat >= 33.0 &&
        input.lat <= 33.35);
    if (youngTxHint) {
      return lookupYoungTxCad(input.lat, input.lng, input.address);
    }
    const wilbargerTxHint =
      county.includes("WILBARGER") ||
      (addr.includes("VERNON") && /\bTX\b/.test(addr)) ||
      /\b76384\b/.test(addr) ||
      (input.lng >= -99.5 &&
        input.lng <= -99.0 &&
        input.lat >= 33.9 &&
        input.lat <= 34.3);
    if (wilbargerTxHint) {
      return lookupWilbargerTxCad(input.lat, input.lng, input.address);
    }
    const knoxTxHint =
      county.includes("KNOX") ||
      (addr.includes("BENJAMIN") && /\bTX\b/.test(addr)) ||
      /\b79505\b/.test(addr) ||
      (input.lng >= -99.95 &&
        input.lng <= -99.45 &&
        input.lat >= 33.4 &&
        input.lat <= 33.8);
    if (knoxTxHint) {
      return lookupKnoxTxCad(input.lat, input.lng, input.address);
    }
    const shackelfordTxHint =
      county.includes("SHACKELFORD") ||
      (addr.includes("ALBANY") && /\bTX\b/.test(addr)) ||
      /\b76430\b/.test(addr) ||
      (input.lng >= -99.55 &&
        input.lng <= -99.1 &&
        input.lat >= 32.55 &&
        input.lat <= 32.95);
    if (shackelfordTxHint) {
      return lookupShackelfordTxCad(input.lat, input.lng, input.address);
    }
    const scurryTxHint =
      county.includes("SCURRY") ||
      (addr.includes("SNYDER") && /\bTX\b/.test(addr)) ||
      /\b79549\b/.test(addr) ||
      (input.lng >= -101.15 &&
        input.lng <= -100.65 &&
        input.lat >= 32.55 &&
        input.lat <= 32.95);
    if (scurryTxHint) {
      return lookupScurryTxCad(input.lat, input.lng, input.address);
    }
    const mitchellTxHint =
      county.includes("MITCHELL") ||
      (addr.includes("COLORADO CITY") && /\bTX\b/.test(addr)) ||
      /\b79512\b/.test(addr) ||
      (input.lng >= -101.15 &&
        input.lng <= -100.7 &&
        input.lat >= 32.15 &&
        input.lat <= 32.5);
    if (mitchellTxHint) {
      return lookupMitchellTxCad(input.lat, input.lng, input.address);
    }
    const yoakumTxHint =
      county.includes("YOAKUM") ||
      (addr.includes("PLAINS") && /\bTX\b/.test(addr)) ||
      (addr.includes("DENVER CITY") && /\bTX\b/.test(addr)) ||
      /\b79355\b/.test(addr) ||
      /\b79323\b/.test(addr) ||
      (input.lng >= -103.15 &&
        input.lng <= -102.7 &&
        input.lat >= 32.95 &&
        input.lat <= 33.3);
    if (yoakumTxHint) {
      return lookupYoakumTxCad(input.lat, input.lng, input.address);
    }
    const cochranTxHint =
      county.includes("COCHRAN") ||
      (addr.includes("MORTON") && /\bTX\b/.test(addr)) ||
      /\b79346\b/.test(addr) ||
      (input.lng >= -103.05 &&
        input.lng <= -102.65 &&
        input.lat >= 33.5 &&
        input.lat <= 33.85);
    if (cochranTxHint) {
      return lookupCochranTxCad(input.lat, input.lng, input.address);
    }
    const hockleyTxHint =
      county.includes("HOCKLEY") ||
      (addr.includes("LEVELLAND") && /\bTX\b/.test(addr)) ||
      /\b79336\b/.test(addr) ||
      (input.lng >= -102.6 &&
        input.lng <= -102.15 &&
        input.lat >= 33.4 &&
        input.lat <= 33.85);
    if (hockleyTxHint) {
      return lookupHockleyTxCad(input.lat, input.lng, input.address);
    }
    const haleTxHint =
      county.includes("HALE") ||
      (addr.includes("PLAINVIEW") && /\bTX\b/.test(addr)) ||
      /\b79072\b/.test(addr) ||
      (input.lng >= -102.1 &&
        input.lng <= -101.6 &&
        input.lat >= 33.95 &&
        input.lat <= 34.35);
    if (haleTxHint) {
      return lookupHaleTxCad(input.lat, input.lng, input.address);
    }
    const lambTxHint =
      county.includes("LAMB") ||
      (addr.includes("LITTLEFIELD") && /\bTX\b/.test(addr)) ||
      /\b79339\b/.test(addr) ||
      (input.lng >= -102.6 &&
        input.lng <= -102.1 &&
        input.lat >= 33.85 &&
        input.lat <= 34.3);
    if (lambTxHint) {
      return lookupLambTxCad(input.lat, input.lng, input.address);
    }
    const baileyTxHint =
      county.includes("BAILEY") ||
      (addr.includes("MULESHOE") && /\bTX\b/.test(addr)) ||
      /\b79347\b/.test(addr) ||
      (input.lng >= -103.05 &&
        input.lng <= -102.6 &&
        input.lat >= 33.95 &&
        input.lat <= 34.35);
    if (baileyTxHint) {
      return lookupBaileyTxCad(input.lat, input.lng, input.address);
    }
    const parmerTxHint =
      county.includes("PARMER") ||
      (addr.includes("FARWELL") && /\bTX\b/.test(addr)) ||
      (addr.includes("FRIONA") && /\bTX\b/.test(addr)) ||
      /\b79325\b/.test(addr) ||
      /\b79035\b/.test(addr) ||
      (input.lng >= -103.05 &&
        input.lng <= -102.55 &&
        input.lat >= 34.35 &&
        input.lat <= 34.75);
    if (parmerTxHint) {
      return lookupParmerTxCad(input.lat, input.lng, input.address);
    }
    const castroTxHint =
      county.includes("CASTRO") ||
      (addr.includes("DIMMITT") && /\bTX\b/.test(addr)) ||
      /\b79027\b/.test(addr) ||
      (input.lng >= -102.45 &&
        input.lng <= -101.95 &&
        input.lat >= 34.35 &&
        input.lat <= 34.75);
    if (castroTxHint) {
      return lookupCastroTxCad(input.lat, input.lng, input.address);
    }
    const swisherTxHint =
      county.includes("SWISHER") ||
      (addr.includes("TULIA") && /\bTX\b/.test(addr)) ||
      /\b79088\b/.test(addr) ||
      (input.lng >= -101.95 &&
        input.lng <= -101.5 &&
        input.lat >= 34.35 &&
        input.lat <= 34.7);
    if (swisherTxHint) {
      return lookupSwisherTxCad(input.lat, input.lng, input.address);
    }
  }

  const nashvilleHint =
    input.regionCode === "TN" &&
    (county.includes("DAVIDSON") ||
      county.includes("NASHVILLE") ||
      addr.includes("NASHVILLE") ||
      (input.lng >= -87.05 &&
        input.lng <= -86.6 &&
        input.lat >= 36.05 &&
        input.lat <= 36.3));
  if (nashvilleHint) {
    return lookupNashvilleDavidson(input.lat, input.lng, input.address);
  }

  const maricopaHint =
    input.regionCode === "AZ" &&
    (county.includes("MARICOPA") ||
      addr.includes("PHOENIX") ||
      addr.includes("SCOTTSDALE") ||
      addr.includes("MESA") ||
      addr.includes("TEMPE") ||
      addr.includes("CHANDLER") ||
      (input.lng >= -113.4 &&
        input.lng <= -111.4 &&
        input.lat >= 33.1 &&
        input.lat <= 34.0));
  if (maricopaHint) {
    return lookupMaricopa(input.lat, input.lng, input.address);
  }

  const detroitHint =
    input.regionCode === "MI" &&
    (county.includes("WAYNE") ||
      county.includes("DETROIT") ||
      addr.includes("DETROIT") ||
      (input.lng >= -83.3 &&
        input.lng <= -82.9 &&
        input.lat >= 42.25 &&
        input.lat <= 42.45));
  if (detroitHint) {
    return lookupDetroit(input.lat, input.lng, input.address);
  }

  const oklahomaCountyHint =
    input.regionCode === "OK" &&
    (county.includes("OKLAHOMA") ||
      addr.includes("OKLAHOMA CITY") ||
      addr.includes("EDMOND") ||
      addr.includes("MIDWEST CITY") ||
      // Oklahoma County approx bbox
      (input.lng >= -97.8 &&
        input.lng <= -97.1 &&
        input.lat >= 35.3 &&
        input.lat <= 35.75));
  if (oklahomaCountyHint) {
    return lookupOklahomaCounty(input.lat, input.lng, input.address);
  }

  const phillyHint =
    input.regionCode === "PA" &&
    (county.includes("PHILADELPHIA") ||
      addr.includes("PHILADELPHIA") ||
      addr.includes("PHILA") ||
      (input.lng >= -75.28 &&
        input.lng <= -74.95 &&
        input.lat >= 39.86 &&
        input.lat <= 40.15));
  if (phillyHint) {
    return lookupPhillyOpa(input.lat, input.lng, input.address);
  }

  const denverHint =
    input.regionCode === "CO" &&
    (county.includes("DENVER") ||
      addr.includes("DENVER") ||
      (input.lng >= -105.12 &&
        input.lng <= -104.6 &&
        input.lat >= 39.6 &&
        input.lat <= 39.92));
  if (denverHint) {
    return lookupDenver(input.lat, input.lng, input.address);
  }

  const kingHint =
    input.regionCode === "WA" &&
    (county.includes("KING") ||
      county.includes("SEATTLE") ||
      addr.includes("SEATTLE") ||
      addr.includes("BELLEVUE") ||
      addr.includes("KIRKLAND") ||
      addr.includes("REDMOND") ||
      addr.includes("RENTON") ||
      (input.lng >= -122.55 &&
        input.lng <= -121.7 &&
        input.lat >= 47.15 &&
        input.lat <= 47.8));
  if (kingHint) {
    return lookupKingWa(input.lat, input.lng, input.address);
  }

  // Marion OR (Salem) — distinct from Marion IN (Indianapolis); Metro RLIS does not cover Salem
  const marionOrHint =
    input.regionCode === "OR" &&
    (county.includes("MARION") ||
      addr.includes("SALEM") ||
      addr.includes("KEIZER") ||
      addr.includes("WOODBURN") ||
      addr.includes("SILVERTON") ||
      (input.lng >= -123.3 &&
        input.lng <= -122.55 &&
        input.lat >= 44.7 &&
        input.lat <= 45.15));
  if (marionOrHint) {
    return lookupMarionOr(input.lat, input.lng, input.address);
  }

  const multnomahHint =
    input.regionCode === "OR" &&
    (county.includes("MULTNOMAH") ||
      addr.includes("PORTLAND") ||
      addr.includes("GRESHAM") ||
      addr.includes("TROUTDALE") ||
      addr.includes("FAIRVIEW") ||
      addr.includes("WOOD VILLAGE") ||
      (input.lng >= -122.95 &&
        input.lng <= -122.4 &&
        input.lat >= 45.4 &&
        input.lat <= 45.7));
  if (multnomahHint) {
    return lookupMultnomahOr(input.lat, input.lng, input.address);
  }

  const chathamHint =
    input.regionCode === "GA" &&
    (county.includes("CHATHAM") ||
      addr.includes("SAVANNAH") ||
      addr.includes("TYBEE") ||
      addr.includes("POOLER") ||
      /\b3140[0-9]\b/.test(addr) ||
      (input.lng >= -81.4 &&
        input.lng <= -80.8 &&
        input.lat >= 31.8 &&
        input.lat <= 32.3));
  if (chathamHint) {
    return lookupChathamGa(input.lat, input.lng, input.address);
  }

  const fultonHint =
    input.regionCode === "GA" &&
    (county.includes("FULTON") ||
      addr.includes("ATLANTA") ||
      addr.includes("SANDY SPRINGS") ||
      addr.includes("ROSWELL") ||
      addr.includes("ALPHARETTA") ||
      addr.includes("JOHNS CREEK") ||
      (input.lng >= -84.9 &&
        input.lng <= -84.1 &&
        input.lat >= 33.5 &&
        input.lat <= 34.2));
  if (fultonHint) {
    return lookupFultonGa(input.lat, input.lng, input.address);
  }

  const clarkHint =
    input.regionCode === "NV" &&
    (county.includes("CLARK") ||
      addr.includes("LAS VEGAS") ||
      addr.includes("HENDERSON") ||
      addr.includes("NORTH LAS VEGAS") ||
      (input.lng >= -115.6 &&
        input.lng <= -114.7 &&
        input.lat >= 35.9 &&
        input.lat <= 36.4));
  if (clarkHint) {
    return lookupClarkCountyNv(input.lat, input.lng, input.address);
  }

  const alleghenyHint =
    input.regionCode === "PA" &&
    (county.includes("ALLEGHENY") ||
      addr.includes("PITTSBURGH") ||
      addr.includes("CORAOPOLIS") ||
      addr.includes("MCKEESPORT") ||
      /\b152[0-9]{2}\b/.test(addr) ||
      (input.lng >= -80.35 &&
        input.lng <= -79.6 &&
        input.lat >= 40.2 &&
        input.lat <= 40.7));
  if (alleghenyHint) {
    // Prefer address SQL on WPRDC assessments (multi-sale); fall back to PIN + point.
    return (async () => {
      const byAddr = await lookupAlleghenyPa(
        input.lat,
        input.lng,
        input.address,
      );
      if (byAddr.status === "ok") return byAddr;
      return lookupAllegheny(input.lat, input.lng);
    })();
  }

  const hamiltonOhHint =
    input.regionCode === "OH" &&
    (county.includes("HAMILTON") ||
      addr.includes("CINCINNATI") ||
      addr.includes("NORWOOD") ||
      addr.includes("BLUE ASH") ||
      addr.includes("LOVELAND") ||
      /\b452[0-9]{2}\b/.test(addr) ||
      (input.lng >= -84.75 &&
        input.lng <= -84.25 &&
        input.lat >= 39.0 &&
        input.lat <= 39.35));
  if (hamiltonOhHint) {
    return lookupHamiltonOh(input.lat, input.lng, input.address);
  }

  // Columbus / Franklin before Cuyahoga — both OH
  const franklinHint =
    input.regionCode === "OH" &&
    (county.includes("FRANKLIN") ||
      county.includes("COLUMBUS") ||
      addr.includes("COLUMBUS") ||
      addr.includes("DUBLIN") ||
      addr.includes("WESTERVILLE") ||
      addr.includes("GROVE CITY") ||
      (input.lng >= -83.25 &&
        input.lng <= -82.75 &&
        input.lat >= 39.75 &&
        input.lat <= 40.2));
  if (franklinHint) {
    return lookupFranklinOh(input.lat, input.lng, input.address);
  }

  // Wave A Midwest flagship — Cuyahoga (Cleveland) public Fiscal Officer fabric
  const cuyahogaHint =
    input.regionCode === "OH" &&
    (county.includes("CUYAHOGA") ||
      county.includes("CLEVELAND") ||
      addr.includes("CLEVELAND") ||
      addr.includes("LAKEWOOD") ||
      addr.includes("PARMA") ||
      addr.includes("EUCLID") ||
      addr.includes("CLEVELAND HEIGHTS") ||
      // Cuyahoga County approx bbox
      (input.lng >= -81.97 &&
        input.lng <= -81.38 &&
        input.lat >= 41.28 &&
        input.lat <= 41.65));
  if (cuyahogaHint) {
    return lookupCuyahoga(input.lat, input.lng, input.address);
  }

  const hennepinHint =
    input.regionCode === "MN" &&
    (county.includes("HENNEPIN") ||
      county.includes("MINNEAPOLIS") ||
      addr.includes("MINNEAPOLIS") ||
      addr.includes("BLOOMINGTON") ||
      addr.includes("EDINA") ||
      addr.includes("ST LOUIS PARK") ||
      addr.includes("SAINT LOUIS PARK") ||
      (input.lng >= -93.65 &&
        input.lng <= -93.15 &&
        input.lat >= 44.85 &&
        input.lat <= 45.25));
  if (hennepinHint) {
    return lookupHennepin(input.lat, input.lng, input.address);
  }

  const milwaukeeHint =
    input.regionCode === "WI" &&
    (county.includes("MILWAUKEE") ||
      addr.includes("MILWAUKEE") ||
      addr.includes("WAUWATOSA") ||
      addr.includes("WEST ALLIS") ||
      (input.lng >= -88.1 &&
        input.lng <= -87.85 &&
        input.lat >= 42.9 &&
        input.lat <= 43.2));
  if (milwaukeeHint) {
    return lookupMilwaukee(input.lat, input.lng, input.address);
  }

  const marionHint =
    input.regionCode === "IN" &&
    (county.includes("MARION") ||
      county.includes("INDIANAPOLIS") ||
      addr.includes("INDIANAPOLIS") ||
      addr.includes("SPEEDWAY") ||
      addr.includes("BEECH GROVE") ||
      (input.lng >= -86.35 &&
        input.lng <= -85.9 &&
        input.lat >= 39.6 &&
        input.lat <= 39.95));
  if (marionHint) {
    return lookupMarionIndy(input.lat, input.lng, input.address);
  }

  // Charlotte / Mecklenburg before Wake — both NC
  const meckHint =
    input.regionCode === "NC" &&
    (county.includes("MECKLENBURG") ||
      addr.includes("CHARLOTTE") ||
      addr.includes("MATTHEWS") ||
      addr.includes("HUNTERSVILLE") ||
      addr.includes("CORNELIUS") ||
      addr.includes("DAVIDSON") ||
      addr.includes("PINEVILLE") ||
      addr.includes("MINT HILL") ||
      (input.lng >= -81.1 &&
        input.lng <= -80.55 &&
        input.lat >= 35.0 &&
        input.lat <= 35.5));
  if (meckHint) {
    return lookupMeckNc(input.lat, input.lng, input.address);
  }

  const wakeHint =
    input.regionCode === "NC" &&
    (county.includes("WAKE") ||
      county.includes("RALEIGH") ||
      addr.includes("RALEIGH") ||
      addr.includes("CARY") ||
      addr.includes("APEX") ||
      addr.includes("WAKE FOREST") ||
      addr.includes("GARNER") ||
      (input.lng >= -78.98 &&
        input.lng <= -78.35 &&
        input.lat >= 35.55 &&
        input.lat <= 36.05));
  if (wakeHint) {
    return lookupWake(input.lat, input.lng, input.address);
  }

  // Territory documented-none / structural empty records (final-pass lock 2026-12-07).
  if (input.regionCode === "AS") {
    return {
      status: "unavailable",
      source: "American Samoa assessor",
      note:
        "No public CAMA / assessed-value FeatureServer is published for American Samoa. Tenure and lot layers do not expose market or just value.",
    };
  }
  if (input.regionCode === "MP") {
    return {
      status: "unavailable",
      source: "CNMI assessor",
      note:
        "Northern Mariana Islands has no land/building property tax. Public Saipan/Tinian parcel layers expose tenure and lot IDs only — not assessed or market value.",
    };
  }

  return {
    status: "skipped",
    source: "Parcel tax / iMap",
    note:
      "County assessor adapter not enabled for this address yet. Flagship public GIS assessors cover many metros; this parcel is outside those adapters. FEMA flood, elevation, and hazard context still apply.",
  };
}
