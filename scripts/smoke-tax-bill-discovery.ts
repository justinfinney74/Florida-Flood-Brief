import { lookupParcelTax } from "../src/lib/data/parcel-tax";
import { discoverTaxBill } from "../src/lib/data/tax-bill-discovery";

const cases = [
  {
    label: "FL Manatee Ave A",
    regionCode: "FL",
    countyHint: "Manatee",
    address: "2206 Avenue A, Bradenton Beach, FL",
    lat: 27.4675,
    lng: -82.6987,
  },
  {
    label: "FL Manatee Bradenton SFR",
    regionCode: "FL",
    countyHint: "Manatee",
    address: "4605 33rd Ave W, Bradenton, FL 34209",
    lat: 27.498,
    lng: -82.605,
  },
  {
    label: "FL Hillsborough Tampa",
    regionCode: "FL",
    countyHint: "Hillsborough",
    address: "2921 E Yukon St, Tampa, FL 33604",
    lat: 28.0105,
    lng: -82.449,
  },
  {
    label: "FL Sarasota Ringling",
    regionCode: "FL",
    countyHint: "Sarasota",
    address: "1600 Ringling Blvd, Sarasota, FL 34236",
    lat: 27.336,
    lng: -82.531,
  },
  {
    label: "MN Hennepin Mpls",
    regionCode: "MN",
    countyHint: "Hennepin",
    address: "2100 Girard Ave S, Minneapolis, MN 55405",
    lat: 44.962,
    lng: -93.297,
  },
  {
    label: "NC Mecklenburg Charlotte",
    regionCode: "NC",
    countyHint: "Mecklenburg",
    address: "400 Hermitage Rd, Charlotte, NC 28207",
    lat: 35.203,
    lng: -80.823,
  },
  {
    label: "WA King Seattle",
    regionCode: "WA",
    countyHint: "King",
    address: "2336 11th Ave E, Seattle, WA 98102",
    lat: 47.64,
    lng: -122.317,
  },
] as const;

async function main() {
  // Direct discovery template check
  const manateeDisc = await discoverTaxBill({
    regionCode: "FL",
    county: "Manatee",
    parcelId: "7439300000",
  });
  console.log(
    JSON.stringify({
      phase: "direct-discovery",
      label: "Manatee 7439300000",
      latest: manateeDisc?.latest ?? null,
      source: manateeDisc?.sourceLabel ?? null,
    }),
  );

  for (const c of cases) {
    const t0 = Date.now();
    try {
      const r = await lookupParcelTax({ ...c });
      const d = r.data;
      const via =
        d?.taxAmountUsd != null
          ? (r.source || "").includes("Tax Collector") ||
            (r.source || "").includes("ptaxweb") ||
            (d.method || "").includes("Auto-discovered")
            ? "discovery-or-collector"
            : "gis-or-adapter"
          : "fallback-not-published";
      console.log(
        JSON.stringify({
          label: c.label,
          status: r.status,
          county: d?.county ?? null,
          parcelId: d?.parcelId ?? null,
          taxAmountUsd: d?.taxAmountUsd ?? null,
          valuationYear: d?.valuationYear ?? null,
          just: d?.marketOrJustUsd ?? null,
          via,
          source: (r.source || "").slice(0, 160),
          ms: Date.now() - t0,
        }),
      );
    } catch (e) {
      console.log(
        JSON.stringify({
          label: c.label,
          error: e instanceof Error ? e.message : String(e),
          ms: Date.now() - t0,
        }),
      );
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
