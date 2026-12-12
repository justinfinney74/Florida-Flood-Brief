/** Smoke thin FL counties via FDOR statewide CO_NO address-only. */
const cases = [
  {
    label: "Jefferson Cherry",
    regionCode: "FL",
    countyHint: "Jefferson",
    address: "655 N Cherry St, Monticello, FL 32344",
    lat: 30.549196,
    lng: -83.869572,
  },
  {
    label: "Holmes Magnolia",
    regionCode: "FL",
    countyHint: "Holmes",
    address: "407 Magnolia St, Bonifay, FL 32425",
    lat: 30.788635,
    lng: -85.674174,
  },
  {
    label: "Jackson Jefferson",
    regionCode: "FL",
    countyHint: "Jackson",
    address: "2881 Jefferson St, Marianna, FL 32446",
    lat: 30.774674,
    lng: -85.227362,
  },
  {
    label: "Calhoun Juniper",
    regionCode: "FL",
    countyHint: "Calhoun",
    address: "20202 SW Juniper St, Blountstown, FL 32424",
    lat: 30.441869,
    lng: -85.052963,
  },
  {
    label: "Dixie 791",
    regionCode: "FL",
    countyHint: "Dixie",
    address: "520 NE 791 St, Cross City, FL 32628",
    lat: 29.642712,
    lng: -82.971733,
  },
  {
    label: "Liberty Flint",
    regionCode: "FL",
    countyHint: "Liberty",
    address: "7613 NW Flint Ave, Bristol, FL 32321",
    lat: 30.309999,
    lng: -85.034242,
  },
  {
    label: "Gilchrist 8 Ave",
    regionCode: "FL",
    countyHint: "Gilchrist",
    address: "12239 NW 8 Ave, Trenton, FL 32693",
    lat: 29.915612,
    lng: -82.82262,
  },
  {
    label: "Union 100th",
    regionCode: "FL",
    countyHint: "Union",
    address: "4131 SW 100th Place, Lake Butler, FL 32054",
    lat: 29.936766,
    lng: -82.45584,
  },
  {
    label: "DeSoto Oak",
    regionCode: "FL",
    countyHint: "DeSoto",
    address: "34 W Oak St, Arcadia, FL 34266",
    lat: 27.216084,
    lng: -81.861187,
  },
  {
    label: "Glades Camelia",
    regionCode: "FL",
    countyHint: "Glades",
    address: "1156 Camelia St, Moore Haven, FL 33471",
    lat: 26.852382,
    lng: -81.496823,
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
  const ok =
    r.status === "ok" &&
    Boolean(d.ownerName) &&
    amt != null &&
    amt > 1000;
  if (ok) pass += 1;
  console.log(
    JSON.stringify({
      label: c.label,
      ok,
      status: r.status,
      source: (r.source || "").slice(0, 85),
      ms: Date.now() - t0,
      owner: d.ownerName || null,
      sale: amt,
      saleDate: sale?.dateLabel ?? d.lastSaleDate ?? null,
    }),
  );
}
console.log(`PASS ${pass}/${cases.length}`);
process.exit(pass >= 7 ? 0 : 1);
