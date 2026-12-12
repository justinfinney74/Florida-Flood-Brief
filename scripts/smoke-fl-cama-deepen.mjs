/** Smoke gis14.cama.io FL counties: owner + prior-sale when published. */
const cases = [
  {
    label: "Lafayette Branford SF",
    regionCode: "FL",
    countyHint: "Lafayette",
    address: "253 SE Riverside East Dr, Branford, FL 32008",
    lat: 29.889382,
    lng: -82.907755,
  },
  {
    label: "Lafayette Mayo downtown",
    regionCode: "FL",
    countyHint: "Lafayette",
    address: "160 SE Laura St, Mayo, FL 32066",
    lat: 30.053,
    lng: -83.175,
  },
  {
    label: "Bradford envelope",
    regionCode: "FL",
    countyHint: "Bradford",
    address: "200 Call St, Starke, FL 32091",
    lat: 29.944,
    lng: -82.11,
  },
  {
    label: "Madison envelope",
    regionCode: "FL",
    countyHint: "Madison",
    address: "229 SW Pinckney St, Madison, FL 32340",
    lat: 30.469,
    lng: -83.413,
  },
  {
    label: "Hamilton envelope",
    regionCode: "FL",
    countyHint: "Hamilton",
    address: "115 NE 1st St, Jasper, FL 32052",
    lat: 30.518,
    lng: -82.948,
  },
  {
    label: "Columbia Lake City",
    regionCode: "FL",
    countyHint: "Columbia",
    address: "173 NE Hernando Ave, Lake City, FL 32055",
    lat: 30.19,
    lng: -82.637,
  },
  {
    label: "Flagler Stone Lake",
    regionCode: "FL",
    countyHint: "Flagler",
    address: "1026 Stone Lake Dr, Palm Coast, FL 32137",
    lat: 29.52,
    lng: -81.25,
  },
  {
    label: "Suwannee Live Oak",
    regionCode: "FL",
    countyHint: "Suwannee",
    address: "215 Pine Ave, Live Oak, FL 32064",
    lat: 30.295,
    lng: -82.984,
  },
  {
    label: "Taylor Perry",
    regionCode: "FL",
    countyHint: "Taylor",
    address: "111 W Green St, Perry, FL 32347",
    lat: 30.117,
    lng: -83.582,
  },
];

const { lookupParcelTax } = await import("../src/lib/data/parcel-tax.ts");
let pass = 0;
for (const c of cases) {
  const t0 = Date.now();
  const r = await lookupParcelTax(c);
  const d = r.data || {};
  const sale = d.priorSaleHistory?.[0];
  const saleAmt = sale?.amountUsd ?? d.lastSalePriceUsd ?? null;
  const saleDate = sale?.dateLabel ?? d.lastSaleDate ?? null;
  const ownerOk = Boolean(d.ownerName);
  const ok = r.status === "ok" && ownerOk;
  if (ok) pass += 1;
  console.log(
    JSON.stringify({
      label: c.label,
      ok,
      status: r.status,
      source: (r.source || "").slice(0, 80),
      ms: Date.now() - t0,
      owner: d.ownerName || null,
      legal: (d.legalDescription || "").slice(0, 40) || null,
      sale: saleAmt,
      saleDate,
    }),
  );
}
console.log(`PASS ${pass}/${cases.length}`);
process.exit(pass >= 5 ? 0 : 1);
