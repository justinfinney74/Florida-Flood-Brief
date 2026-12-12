/**
 * Focused FL commercial + residential prior-sale / ownership / legal smoke.
 * Usage: npx tsx scripts/smoke-fl-prior-sale.mjs
 */
import { lookupParcelTax } from "../src/lib/data/parcel-tax.ts";
import { itemizeParcelTaxRecord } from "../src/lib/data/parcel-tax-itemize.ts";
import { geocodeAddress } from "../src/lib/data/geocode.ts";

const cases = [
  { label: "Clay residential", address: "477 Houston St, Green Cove Springs, FL 32043" },
  { label: "Clay commercial", address: "1980 Wells Rd, Orange Park, FL 32073" },
  { label: "Martin residential", address: "358 South Beach Rd, Hobe Sound, FL 33455" },
  { label: "Martin commercial", address: "3554 NW Federal Hwy, Jensen Beach, FL 34957" },
  { label: "St Johns residential", address: "911 Ponte Vedra Blvd, Ponte Vedra Beach, FL 32082" },
  { label: "Osceola residential", address: "7521 Mourning Dove Cir, Kissimmee, FL 34747" },
  { label: "Bradford commercial", address: "911 Wilson Rd, Starke, FL 32091" },
  { label: "Washington residential", address: "1331 South Blvd, Chipley, FL 32428" },
  { label: "Seminole residential", address: "100 E 1st St, Sanford, FL 32771" },
  { label: "Escambia commercial", address: "221 Palafox Pl, Pensacola, FL 32502" },
  { label: "Monroe residential", address: "500 Whitehead St, Key West, FL 33040" },
  { label: "Hillsborough residential", address: "2921 E Yukon St, Tampa, FL 33604" },
  { label: "Sarasota commercial", address: "1600 Ringling Blvd, Sarasota, FL 34236" },
  { label: "Baker residential", address: "55 N 5th St, Macclenny, FL 32063" },
  // Additional Health-backed thin counties
  { label: "Putnam residential", address: "109 N 6th St, Palatka, FL 32177" },
  { label: "Citrus commercial", address: "2461 E Gulf To Lake Hwy, Inverness, FL 34453" },
  { label: "Indian River residential", address: "1450 20th St, Vero Beach, FL 32960" },
  { label: "Okaloosa residential", address: "1800 Lewis Turner Blvd, Fort Walton Beach, FL 32547" },
  { label: "Santa Rosa residential", address: "6495 Caroline St, Milton, FL 32570" },
  { label: "Sumter residential", address: "910 N Main St, Bushnell, FL 33513" },
];

let pass = 0;
let fail = 0;

for (const c of cases) {
  const t0 = Date.now();
  try {
    const geo = await geocodeAddress(c.address);
    if (!geo) {
      console.log(`FAIL ${c.label} geocode miss`);
      fail++;
      continue;
    }
    const res = await lookupParcelTax({
      lat: geo.lat,
      lng: geo.lng,
      address: c.address,
      regionCode: "FL",
      countyHint: geo.county ?? geo.city,
    });
    const ms = Date.now() - t0;
    if (res.status !== "ok" || !res.data) {
      console.log(
        `FAIL ${c.label} (${ms}ms) status=${res.status} note=${res.note ?? ""} countyHint=${geo.county} src=${res.source}`,
      );
      fail++;
      continue;
    }
    const d = itemizeParcelTaxRecord(res.data);
    const prior = d.priorSaleHistory?.length ?? 0;
    const own = d.ownershipHistory?.length ?? 0;
    const hasLegal = Boolean(d.legalDescription);
    const hasOwner = Boolean(d.ownerName);
    const ok = hasOwner || hasLegal;
    const saleNote = prior
      ? `prior=${prior} last=$${d.lastSalePriceUsd ?? "n/a"} ${d.lastSaleDate ?? ""}`
      : d.lastSalePriceUsd != null || d.lastSaleDate
        ? `prior empty but lastSale set $${d.lastSalePriceUsd} ${d.lastSaleDate}`
        : "no sale slots published";
    const realMark =
      !ok
        ? "FAIL"
        : (d.lastSalePriceUsd != null || d.lastSaleDate) && prior === 0
          ? "FAIL-PRIOR"
          : "PASS";
    if (realMark.startsWith("FAIL")) fail++;
    else pass++;
    console.log(
      `${realMark} ${c.label} (${ms}ms) geoCounty=${geo.county} parcelCounty=${d.county} owner=${hasOwner} legal=${hasLegal} ownHist=${own} ${saleNote}`,
    );
    console.log(`       src=${String(res.source).slice(0, 100)}`);
    if (prior > 0) {
      const s = d.priorSaleHistory[0];
      console.log(
        `       first prior: ${s.dateLabel} $${s.amountUsd} ${s.deedRef ?? ""}`,
      );
    }
  } catch (e) {
    fail++;
    console.log(`FAIL ${c.label} EXC ${e?.message || e}`);
  }
}

console.log(`\nSummary: ${pass} pass / ${fail} fail of ${cases.length}`);
process.exit(fail ? 1 : 0);
