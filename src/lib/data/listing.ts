import type { HomeownersPropertyType, ListingDetails, SourceResult } from "../types";

/**
 * Listing / MLS property details used to drive closing-cost estimates.
 *
 * Priority:
 * 1. Optional live MLS (or listing) HTTP API when `MLS_LISTING_API_URL` is set
 *    (Phase 15b: point at `/api/listing-stub` for a keyless educational exercise)
 * 2. Price embedded in the address string (e.g. "... $425000")
 * 3. Educational regional median purchase price (disclosed as non-MLS)
 */

export type { ListingDetails };

/** Educational purchase-price medians for all 56 markets (planning figures only). */
const REGION_MEDIAN_PRICE_USD: Record<string, number> = {
  FL: 425_000,
  GA: 380_000,
  VA: 410_000,
  MD: 450_000,
  NC: 390_000,
  SC: 375_000,
  TX: 360_000,
  LA: 280_000,
  AL: 295_000,
  MS: 275_000,
  CA: 750_000,
  OR: 520_000,
  WA: 650_000,
  IL: 320_000,
  OH: 250_000,
  IN: 240_000,
  MI: 255_000,
  WI: 290_000,
  MN: 350_000,
  IA: 230_000,
  MO: 245_000,
  OK: 220_000,
  KS: 235_000,
  NE: 255_000,
  AR: 210_000,
  TN: 320_000,
  KY: 230_000,
  CO: 550_000,
  AZ: 430_000,
  NV: 420_000,
  UT: 480_000,
  NM: 310_000,
  ID: 420_000,
  MT: 400_000,
  PA: 280_000,
  WV: 180_000,
  NY: 450_000,
  ND: 270_000,
  SD: 275_000,
  WY: 320_000,
  DC: 650_000,
  HI: 850_000,
  AK: 370_000,
  DE: 360_000,
  CT: 420_000,
  MA: 580_000,
  RI: 430_000,
  NH: 430_000,
  VT: 340_000,
  ME: 360_000,
  NJ: 480_000,
  PR: 180_000,
  GU: 320_000,
  VI: 400_000,
  AS: 220_000,
  MP: 280_000,
};

const DEFAULT_MEDIAN = 400_000;

function propertyTypeLabel(t: HomeownersPropertyType): string {
  switch (t) {
    case "condo":
      return "Condo";
    case "townhome":
      return "Townhome";
    case "manufactured":
      return "Manufactured / mobile";
    default:
      return "Single-family home";
  }
}

function parsePriceFromAddress(address: string): number | null {
  const m = address.match(/\$\s*([\d,]+(?:\.\d{1,2})?)/);
  if (!m?.[1]) return null;
  const n = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(n) && n >= 50_000 && n <= 50_000_000 ? Math.round(n) : null;
}

function inferPropertyType(address: string): HomeownersPropertyType {
  const u = address.toUpperCase();
  if (/\bCONDO\b|\bUNIT\b|#\s*\d+/.test(u)) return "condo";
  if (/\bTOWN\s?HOME\b|\bTOWNHOUSE\b/.test(u)) return "townhome";
  if (/\bMANUFACTURED\b|\bMOBILE\b|\bMH\b/.test(u)) return "manufactured";
  return "single_family";
}

type MlsApiPayload = {
  priceUsd?: number;
  listPrice?: number;
  propertyType?: string;
  beds?: number;
  baths?: number;
  livingAreaSqft?: number;
  sqft?: number;
  mlsId?: string;
  id?: string;
  note?: string;
  source?: string;
};

function unwrapMlsPayload(json: unknown): MlsApiPayload {
  if (!json || typeof json !== "object") return {};
  const root = json as Record<string, unknown>;
  if (root.listing && typeof root.listing === "object") {
    return root.listing as MlsApiPayload;
  }
  if (root.data && typeof root.data === "object") {
    return root.data as MlsApiPayload;
  }
  return root as MlsApiPayload;
}

function mapPropertyType(raw: string | undefined): HomeownersPropertyType {
  if (!raw) return "single_family";
  const u = raw.toUpperCase();
  if (u.includes("CONDO") || u.includes("CO-OP") || u.includes("COOP")) return "condo";
  if (u.includes("TOWN")) return "townhome";
  if (u.includes("MANU") || u.includes("MOBILE")) return "manufactured";
  return "single_family";
}

async function fetchMlsListing(
  address: string,
  regionCode: string,
): Promise<ListingDetails | null> {
  const base = process.env.MLS_LISTING_API_URL?.trim();
  if (!base) return null;

  const url = new URL(base);
  url.searchParams.set("address", address);
  url.searchParams.set("state", regionCode);

  const headers: Record<string, string> = { Accept: "application/json" };
  const key = process.env.MLS_LISTING_API_KEY?.trim();
  if (key) headers.Authorization = `Bearer ${key}`;

  const res = await fetch(url.toString(), {
    headers,
    next: { revalidate: 3600 },
  });
  if (!res.ok) return null;
  const json = unwrapMlsPayload(await res.json());
  const priceUsd = json.priceUsd ?? json.listPrice;
  if (typeof priceUsd !== "number" || !Number.isFinite(priceUsd) || priceUsd < 50_000) {
    return null;
  }
  const propertyType = mapPropertyType(json.propertyType);
  const stubNote =
    typeof json.note === "string" && json.note.trim()
      ? json.note.trim()
      : json.source === "educational_listing_stub"
        ? "List price from educational /api/listing-stub (not a live MLS)."
        : "List price and attributes from configured MLS / listing API.";
  return {
    address,
    regionCode,
    priceUsd: Math.round(priceUsd),
    propertyType,
    beds: typeof json.beds === "number" ? json.beds : null,
    baths: typeof json.baths === "number" ? json.baths : null,
    livingAreaSqft:
      typeof json.livingAreaSqft === "number"
        ? json.livingAreaSqft
        : typeof json.sqft === "number"
          ? json.sqft
          : null,
    mlsId: json.mlsId ?? json.id ?? null,
    priceSource: "mls",
    comparisonPriceUsd: null,
    comparisonPriceSource: null,
    propertyTypeLabel: propertyTypeLabel(propertyType),
    notes: [stubNote],
  };
}

/**
 * Resolve listing details for an address. Never throws — always returns a
 * SourceResult so closing-cost math can still run on educational medians.
 */
export async function lookupListingDetails(input: {
  address: string;
  regionCode: string;
}): Promise<SourceResult<ListingDetails>> {
  const { address, regionCode } = input;

  try {
    const fromMls = await fetchMlsListing(address, regionCode);
    if (fromMls) {
      return {
        status: "ok",
        source: "MLS / listing API",
        data: fromMls,
      };
    }
  } catch (e) {
    // Fall through to educational paths; surface note on estimated result.
    const note = e instanceof Error ? e.message : "MLS request failed";
    const parsed = parsePriceFromAddress(address);
    const propertyType = inferPropertyType(address);
    const priceUsd =
      parsed ?? REGION_MEDIAN_PRICE_USD[regionCode] ?? DEFAULT_MEDIAN;
    return {
      status: "estimated",
      source: "Educational listing proxy (MLS unavailable)",
      note,
      data: {
        address,
        regionCode,
        priceUsd,
        propertyType,
        beds: null,
        baths: null,
        livingAreaSqft: null,
        mlsId: null,
        priceSource: parsed ? "address_parse" : "regional_median",
        comparisonPriceUsd: null,
        comparisonPriceSource: null,
        propertyTypeLabel: propertyTypeLabel(propertyType),
        notes: [
          `MLS lookup failed (${note}).`,
          parsed
            ? "Used price parsed from the address string."
            : `Used educational ${regionCode} median purchase price $${priceUsd.toLocaleString()}.`,
          "Configure MLS_LISTING_API_URL (+ optional MLS_LISTING_API_KEY) for live list prices, or point at /api/listing-stub for a keyless educational exercise.",
        ],
      },
    };
  }

  const parsed = parsePriceFromAddress(address);
  if (parsed) {
    const propertyType = inferPropertyType(address);
    return {
      status: "estimated",
      source: "Address-embedded price parse",
      data: {
        address,
        regionCode,
        priceUsd: parsed,
        propertyType,
        beds: null,
        baths: null,
        livingAreaSqft: null,
        mlsId: null,
        priceSource: "address_parse",
        comparisonPriceUsd: null,
        comparisonPriceSource: null,
        propertyTypeLabel: propertyTypeLabel(propertyType),
        notes: [
          "No MLS API configured — used dollar amount found in the address input.",
          "Set MLS_LISTING_API_URL for live MLS list prices (or /api/listing-stub for an educational stub).",
        ],
      },
    };
  }

  const priceUsd = REGION_MEDIAN_PRICE_USD[regionCode] ?? DEFAULT_MEDIAN;
  const propertyType = inferPropertyType(address);
  return {
    status: "estimated",
    source: "Educational regional median purchase price",
    data: {
      address,
      regionCode,
      priceUsd,
      propertyType,
      beds: null,
      baths: null,
      livingAreaSqft: null,
      mlsId: null,
      priceSource: "regional_median",
      comparisonPriceUsd: null,
      comparisonPriceSource: null,
      propertyTypeLabel: propertyTypeLabel(propertyType),
      notes: [
        `No MLS feed configured — illustrating closing costs on an educational ${regionCode} median of $${priceUsd.toLocaleString()}.`,
        "Paste a price in the address (e.g. $425,000) or set MLS_LISTING_API_URL for listing-specific math.",
      ],
    },
  };
}
