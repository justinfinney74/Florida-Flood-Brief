/** Smoke Suwannee/Taylor via FDOR statewide SALE_PRC. */
const cases = [
  {
    label: "Suwannee 21870 71st",
    regionCode: "FL",
    countyHint: "Suwannee",
    address: "21870 71st Lane, Live Oak, FL 32060",
    lat: 30.051691,
    lng: -82.89207,
  },
  {
    label: "Taylor 2437 Mary Esther",
    regionCode: "FL",
    countyHint: "Taylor",
    address: "2437 Mary Esther Ln, Perry, FL 32348",
    lat: 30.093153,
    lng: -83.546802,
  },
  {
    label: "Taylor 6715 US 19",
    regionCode: "FL",
    countyHint: "Taylor",
    address: "6715 US 19 S, Perry, FL 32348",
    lat: 30.030583,
    lng: -83.541653,
  },
  {
    label: "Lafayette Branford still CAMA",
    regionCode: "FL",
    countyHint: "Lafayette",
    address: "253 SE Riverside East Dr, Branford, FL 32008",
    lat: 29.889382,
    lng: -82.907755,
  },
];

const { lookupParcelTax } = await import("../src/lib/data/parcel-tax.ts");
let pass = 0;
for (const c of cases) {
  const t0 = Date.now();
  const r = await lookupParcelTax(c);
  const d = r.data || {};
  const sale = d.priorSaleHistory?.[0];
  const amt = sale?.amountUsd ?? d.lastSalePriceUsd ?? null;
  const ok = r.status === "ok" && Boolean(d.ownerName) && (c.label.startsWith("Lafayette") || (amt != null && amt > 0));
  if (ok) pass += 1;
  console.log(
    JSON.stringify({
      label: c.label,
      ok,
      status: r.status,
      source: (r.source || "").slice(0, 90),
      ms: Date.now() - t0,
      owner: d.ownerName || null,
      sale: amt,
      saleDate: sale?.dateLabel ?? d.lastSaleDate ?? null,
      legal: (d.legalDescription || "").slice(0, 40) || null,
    }),
  );
}
console.log(`PASS ${pass}/${cases.length}`);
process.exit(pass >= 3 ? 0 : 1);
