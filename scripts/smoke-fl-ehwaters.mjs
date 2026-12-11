/**
 * Smoke FL Health EHWATER county extracts for owner / legal / prior-sale fields.
 * Run: node scripts/smoke-fl-ehwaters.mjs
 */
import { createRequire } from "module";
import { pathToFileURL } from "url";
import { register } from "node:module";
import { createRequire as cr } from "node:module";

// Prefer compiled-less path: dynamic import via tsx if available.
const cases = [
  {
    label: "Osceola St Cloud",
    regionCode: "FL",
    countyHint: "Osceola",
    address: "4401 13th St, St Cloud, FL 34769",
    lat: 28.2485,
    lng: -81.2812,
  },
  {
    label: "Hernando Spring Hill",
    regionCode: "FL",
    countyHint: "Hernando",
    address: "13054 Hilary St, Spring Hill, FL 34609",
    lat: 28.478,
    lng: -82.525,
  },
  {
    label: "Sumter Wildwood",
    regionCode: "FL",
    countyHint: "Sumter",
    address: "837 S Main St, Wildwood, FL 34785",
    lat: 28.859,
    lng: -82.032,
  },
  {
    label: "Clay Orange Park",
    regionCode: "FL",
    countyHint: "Clay",
    address: "1701 Smith St, Orange Park, FL 32073",
    lat: 30.166,
    lng: -81.706,
  },
  {
    label: "St Johns St Augustine",
    regionCode: "FL",
    countyHint: "St. Johns",
    address: "159 King St, St Augustine, FL 32084",
    lat: 29.892,
    lng: -81.313,
  },
  {
    label: "Okaloosa Crestview",
    regionCode: "FL",
    countyHint: "Okaloosa",
    address: "302 Wilson St, Crestview, FL 32536",
    lat: 30.756,
    lng: -86.571,
  },
  {
    label: "Martin Jensen Beach",
    regionCode: "FL",
    countyHint: "Martin",
    address: "2316 NW Waterbury St, Jensen Beach, FL 34957",
    lat: 27.241,
    lng: -80.23,
  },
  {
    label: "Pinellas Safety Harbor",
    regionCode: "FL",
    countyHint: "Pinellas",
    address: "100 Main St, Safety Harbor, FL 34695",
    lat: 27.9907,
    lng: -82.6932,
  },
  {
    label: "Liberty Bristol-ish",
    regionCode: "FL",
    countyHint: "Liberty",
    address: "10482 15th St SW, Bristol, FL 32321",
    lat: 30.35,
    lng: -84.98,
  },
  {
    label: "Seminole Sanford",
    regionCode: "FL",
    countyHint: "Seminole",
    address: "100 E 1st St, Sanford, FL 32771",
    lat: 28.8116,
    lng: -81.268,
  },
];

async function main() {
  const { lookupParcelTax } = await import("../src/lib/data/parcel-tax.ts");
  const results = [];
  for (const c of cases) {
    const t0 = Date.now();
    try {
      const r = await lookupParcelTax(c);
      const d = r.data;
      const sale = d?.priorSaleHistory?.[0] ?? null;
      const row = {
        label: c.label,
        status: r.status,
        source: r.source,
        ms: Date.now() - t0,
        owner: d?.ownerName ?? null,
        legal: d?.legalDescription ? String(d.legalDescription).slice(0, 48) : null,
        parcelId: d?.parcelId ?? null,
        just: d?.marketOrJustUsd ?? null,
        saleDate: sale?.dateLabel ?? d?.lastSaleDate ?? null,
        salePrice: sale?.amountUsd ?? d?.lastSalePriceUsd ?? null,
        note: r.note ?? null,
      };
      results.push(row);
      console.log(JSON.stringify(row));
    } catch (e) {
      const row = {
        label: c.label,
        status: "error",
        ms: Date.now() - t0,
        error: e instanceof Error ? e.message : String(e),
      };
      results.push(row);
      console.log(JSON.stringify(row));
    }
  }
  const ok = results.filter((r) => r.status === "ok" && r.owner).length;
  const withSale = results.filter((r) => r.status === "ok" && r.salePrice).length;
  console.log(
    JSON.stringify({
      summary: { total: results.length, okWithOwner: ok, okWithSalePrice: withSale },
    }),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
