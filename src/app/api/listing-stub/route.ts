import { NextRequest, NextResponse } from "next/server";

/**
 * Phase 15b — keyless educational MLS stub.
 *
 * Point `MLS_LISTING_API_URL` at this route (e.g. http://127.0.0.1:3001/api/listing-stub)
 * to exercise the live listing adapter without a paid MLS feed. Returns the same
 * shape `src/lib/data/listing.ts` expects. Not a real MLS or quote.
 */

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
  PR: 180_000,
  GU: 320_000,
  VI: 400_000,
  AS: 220_000,
  MP: 280_000,
};

const DEFAULT_MEDIAN = 400_000;

function parsePriceFromAddress(address: string): number | null {
  const m = address.match(/\$\s*([\d,]+(?:\.\d{1,2})?)/);
  if (!m?.[1]) return null;
  const n = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(n) && n >= 50_000 && n <= 50_000_000 ? Math.round(n) : null;
}

function inferPropertyType(address: string): string {
  const u = address.toUpperCase();
  if (/\bCONDO\b|\bUNIT\b|#\s*\d+/.test(u)) return "condo";
  if (/\bTOWN\s?HOME\b|\bTOWNHOUSE\b/.test(u)) return "townhome";
  if (/\bMANUFACTURED\b|\bMOBILE\b|\bMH\b/.test(u)) return "manufactured";
  return "single_family";
}

export async function GET(req: NextRequest) {
  const address = req.nextUrl.searchParams.get("address")?.trim() || "";
  const state = (req.nextUrl.searchParams.get("state")?.trim() || "FL").toUpperCase();
  if (!address) {
    return NextResponse.json({ error: "address query required" }, { status: 400 });
  }

  const auth = req.headers.get("authorization");
  // Optional bearer accepted but not required — mirrors production MLS_LISTING_API_KEY path.
  void auth;

  const parsed = parsePriceFromAddress(address);
  const priceUsd = parsed ?? REGION_MEDIAN_PRICE_USD[state] ?? DEFAULT_MEDIAN;
  const propertyType = inferPropertyType(address);

  return NextResponse.json({
    priceUsd,
    listPrice: priceUsd,
    propertyType,
    beds: propertyType === "condo" ? 2 : 3,
    baths: propertyType === "condo" ? 2 : 2.5,
    livingAreaSqft: propertyType === "condo" ? 1100 : 1850,
    sqft: propertyType === "condo" ? 1100 : 1850,
    mlsId: `STUB-${state}-${priceUsd}`,
    id: `STUB-${state}-${priceUsd}`,
    source: "educational_listing_stub",
    note: "Phase 15b educational stub — not a live MLS listing or appraisal.",
  });
}
