#!/usr/bin/env node
/**
 * Sidecar smoke for unique delta after rebase onto parent market-layers branch.
 * Forsyth NC + Santa Barbara CA (parent already covers Durham/Buncombe/Greenville).
 */
const cases = [
  {
    name: "Forsyth NC",
    url:
      "https://maps.co.forsyth.nc.us/arcgis/rest/services/CAD/CAD_Parcels/FeatureServer/0/query?where=UPPER(PROPERTYADDRESS)%20LIKE%20%27%25100%20N%20MAIN%25%27&outFields=TAXPIN,PROPERTYADDRESS,TOTALVALUE,LASTQUALIFIEDSALEPRICE&returnGeometry=false&resultRecordCount=1&f=json",
    valueKey: "TOTALVALUE",
  },
  {
    name: "Santa Barbara CA",
    url:
      "https://services.arcgis.com/KkJhFbLnXVqahKz2/ArcGIS/rest/services/Assessor_Parcels_Public1/FeatureServer/0/query?where=UPPER(Situs1)%20LIKE%20%27%251027%20E%20STOWELL%25%27&outFields=APN,Situs1,Net_AV,LandValue&returnGeometry=false&resultRecordCount=1&f=json",
    valueKey: "Net_AV",
  },
];

let failed = 0;
for (const c of cases) {
  try {
    const res = await fetch(c.url, {
      signal: AbortSignal.timeout(20_000),
      headers: { Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json.error) throw new Error(JSON.stringify(json.error));
    const attrs = json.features?.[0]?.attributes;
    if (!attrs) throw new Error("no features");
    const v = attrs[c.valueKey];
    const n =
      typeof v === "number"
        ? v
        : Number(String(v ?? "").replace(/[$,]/g, ""));
    if (!Number.isFinite(n) || n <= 0) throw new Error(`bad ${c.valueKey}=${v}`);
    console.log(`OK  ${c.name}: ${c.valueKey}=${n}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL ${c.name}: ${e instanceof Error ? e.message : e}`);
  }
}
process.exit(failed ? 1 : 0);
