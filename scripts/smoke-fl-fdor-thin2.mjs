/** Smoke next thin FL FDOR statewide counties. */
const cases = [
  {
    label: "Sumter Astor",
    regionCode: "FL",
    countyHint: "Sumter",
    address: "804 Astor Way, The Villages, FL 32162",
    lat: 28.890461,
    lng: -81.970159,
  },
  {
    label: "Highlands Urbino",
    regionCode: "FL",
    countyHint: "Highlands",
    address: "4122 Urbino St, Sebring, FL 33872",
    lat: 27.533262,
    lng: -81.507677,
  },
  {
    label: "Putnam Lane",
    regionCode: "FL",
    countyHint: "Putnam",
    address: "2909 Lane St, Palatka, FL 32177",
    lat: 29.649656,
    lng: -81.659867,
  },
  {
    label: "Levy 76 St",
    regionCode: "FL",
    countyHint: "Levy",
    address: "9990 NE 76 St, Bronson, FL 32621",
    lat: 29.443961,
    lng: -82.607454,
  },
  {
    label: "Franklin Magnolia",
    regionCode: "FL",
    countyHint: "Franklin",
    address: "620 Magnolia St, Apalachicola, FL 32320",
    lat: 29.914089,
    lng: -84.366249,
  },
  {
    label: "Gadsden Forest",
    regionCode: "FL",
    countyHint: "Gadsden",
    address: "752 N Forest Cir, Quincy, FL 32351",
    lat: 30.676997,
    lng: -84.458355,
  },
  {
    label: "Hardee Manley",
    regionCode: "FL",
    countyHint: "Hardee",
    address: "176 Manley Rd, Wauchula, FL 33873",
    lat: 27.548754,
    lng: -81.769876,
  },
  {
    label: "Hendry Francisco",
    regionCode: "FL",
    countyHint: "Hendry",
    address: "500 N Francisco St, Clewiston, FL 33440",
    lat: 26.758001,
    lng: -80.920131,
  },
  {
    label: "Wakulla Homan",
    regionCode: "FL",
    countyHint: "Wakulla",
    address: "91 Homan Point Ave, Crawfordville, FL 32327",
    lat: 30.175706,
    lng: -84.362862,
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
    r.status === "ok" && Boolean(d.ownerName) && amt != null && amt > 1000;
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
process.exit(pass >= 6 ? 0 : 1);
