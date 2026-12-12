#!/usr/bin/env node
/**
 * Multi-market funnel smoke against a running server (default http://127.0.0.1:3001).
 * Usage: node scripts/smoke-markets.mjs [baseUrl]
 */
const base = (process.argv[2] || "http://127.0.0.1:3001").replace(/\/$/, "");

const cases = [
  { label: "FL Sarasota", address: "1600 Ringling Blvd, Sarasota, FL 34236", expectRegion: "FL" },
  { label: "GA Savannah", address: "2 E Bay St, Savannah, GA 31401", expectRegion: "GA" },
  { label: "VA Virginia Beach", address: "1 Columbus Center, Virginia Beach, VA 23462", expectRegion: "VA" },
  { label: "MD Ocean City", address: "4001 Coastal Hwy, Ocean City, MD 21842", expectRegion: "MD" },
  { label: "MS Gulfport", address: "1600 25th Ave, Gulfport, MS 39501", expectRegion: "MS" },
  { label: "LA New Orleans", address: "1300 Perdido St, New Orleans, LA 70112", expectRegion: "LA" },
  { label: "AL Mobile", address: "1 Government St, Mobile, AL 36602", expectRegion: "AL" },
  { label: "AL Gulf Shores", address: "401 E Beach Blvd, Gulf Shores, AL 36542", expectRegion: "AL" },
  { label: "IL Chicago inland", address: "233 S Wacker Dr, Chicago, IL 60606", expectRegion: "IL" },
  { label: "OH Columbus inland", address: "77 S High St, Columbus, OH 43215", expectRegion: "OH" },
  { label: "MO St Louis inland", address: "1 S Broadway, St Louis, MO 63102", expectRegion: "MO" },
  { label: "MN Minneapolis inland", address: "350 S 5th St, Minneapolis, MN 55415", expectRegion: "MN" },
  { label: "OK Oklahoma City inland", address: "200 N Walker Ave, Oklahoma City, OK 73102", expectRegion: "OK" },
  { label: "KS Wichita inland", address: "455 N Main St, Wichita, KS 67202", expectRegion: "KS" },
  { label: "NE Omaha inland", address: "1819 Farnam St, Omaha, NE 68183", expectRegion: "NE" },
  { label: "AR Little Rock inland", address: "500 W Markham St, Little Rock, AR 72201", expectRegion: "AR" },
  { label: "TN Nashville inland", address: "222 2nd Ave N, Nashville, TN 37201", expectRegion: "TN" },
  { label: "IN Indianapolis inland", address: "200 E Washington St, Indianapolis, IN 46204", expectRegion: "IN" },
  { label: "MI Detroit inland", address: "2 Woodward Ave, Detroit, MI 48226", expectRegion: "MI" },
  { label: "WI Milwaukee inland", address: "200 E Wells St, Milwaukee, WI 53202", expectRegion: "WI" },
  { label: "IA Des Moines inland", address: "400 Robert D Ray Dr, Des Moines, IA 50309", expectRegion: "IA" },
  { label: "KY Louisville inland", address: "527 W Jefferson St, Louisville, KY 40202", expectRegion: "KY" },
  { label: "TX DFW inland", address: "1500 Marilla St, Dallas, TX 75201", expectRegion: "TX" },
  { label: "TX Austin inland", address: "301 W 2nd St, Austin, TX 78701", expectRegion: "TX" },
  { label: "CO Denver inland", address: "1437 Bannock St, Denver, CO 80202", expectRegion: "CO" },
  { label: "AZ Phoenix inland", address: "200 W Washington St, Phoenix, AZ 85003", expectRegion: "AZ" },
  { label: "NV Las Vegas inland", address: "495 S Main St, Las Vegas, NV 89101", expectRegion: "NV" },
  { label: "UT Salt Lake inland", address: "451 S State St, Salt Lake City, UT 84111", expectRegion: "UT" },
  { label: "NM Albuquerque inland", address: "400 Marquette Ave NW, Albuquerque, NM 87102", expectRegion: "NM" },
  { label: "ID Boise inland", address: "150 N Capitol Blvd, Boise, ID 83702", expectRegion: "ID" },
  { label: "MT Billings inland", address: "210 N 27th St, Billings, MT 59101", expectRegion: "MT" },
  { label: "PA Philadelphia inland", address: "1 S Broad St, Philadelphia, PA 19107", expectRegion: "PA" },
  { label: "WV Charleston inland", address: "501 Virginia St E, Charleston, WV 25301", expectRegion: "WV" },
  { label: "NY Buffalo inland", address: "65 Niagara Sq, Buffalo, NY 14202", expectRegion: "NY" },
  { label: "ND Bismarck inland", address: "221 N 5th St, Bismarck, ND 58501", expectRegion: "ND" },
  { label: "SD Sioux Falls inland", address: "224 W 9th St, Sioux Falls, SD 57104", expectRegion: "SD" },
  { label: "WY Cheyenne inland", address: "2101 O Neil Ave, Cheyenne, WY 82001", expectRegion: "WY" },
  { label: "CA SF tsunami", address: "1 Market St, San Francisco, CA 94105", expectRegion: "CA" },
  { label: "CA Santa Cruz tsunami", address: "130 Center St, Santa Cruz, CA 95060", expectRegion: "CA" },
  { label: "OR Seaside tsunami", address: "989 Broadway, Seaside, OR 97138", expectRegion: "OR" },
  { label: "WA Ocean Shores tsunami", address: "800 Point Brown Ave NE, Ocean Shores, WA 98569", expectRegion: "WA" },
  { label: "TX Galveston", address: "2100 Strand St, Galveston, TX 77550", expectRegion: "TX" },
  { label: "NC Kill Devil Hills", address: "101 S Virginia Dare Trl, Kill Devil Hills, NC 27948", expectRegion: "NC" },
  { label: "SC Charleston", address: "200 Meeting St, Charleston, SC 29401", expectRegion: "SC" },
  // Documented-none / federal-only empty-record markets (final-pass lock)
  { label: "VT Burlington inland", address: "149 Church St, Burlington, VT 05401", expectRegion: "VT" },
  // Territory place names — Census has no AS/MP street coverage; app uses Nominatim place fallback
  { label: "AS Pago Pago", address: "Pago Pago, American Samoa", expectRegion: "AS" },
  { label: "MP Saipan", address: "Garapan, Saipan, Northern Mariana Islands", expectRegion: "MP" },
];

const REPORT_TIMEOUT_MS = 180_000;

async function post(path, body) {
  const res = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REPORT_TIMEOUT_MS),
  });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, json };
}

let failed = 0;
for (const c of cases) {
  let report;
  try {
    report = await post("/api/report", { address: c.address });
  } catch (err) {
    const msg = err?.cause?.code || err?.name || err?.message || String(err);
    console.error(`FAIL ${c.label}: report fetch ${msg}`);
    failed++;
    continue;
  }
  if (!report.ok) {
    console.error(`FAIL ${c.label}: report ${report.status}`, report.json.error || report.json);
    failed++;
    continue;
  }
  const region = report.json.preview?.regionCode;
  const zone = report.json.preview?.floodZoneLabel;
  const token = Boolean(report.json.reportToken);
  if (region !== c.expectRegion || !token) {
    console.error(`FAIL ${c.label}: region=${region} zone=${zone} token=${token}`);
    failed++;
    continue;
  }
  // Documented-none markets must disclose empty evacuation (and AS/MP assessor) in soft preview.
  const documentedNoneEvac = new Set(["IN", "KY", "ND", "NV", "OK", "SD", "VT", "AS"]);
  if (documentedNoneEvac.has(region)) {
    const notes = report.json.preview?.sourceNotes || [];
    const evacSection = (report.json.preview?.unifiedSections || []).find((s) => s.id === "evac");
    const disclosed = notes.some((n) => /evacuat|ASEMA|polygon/i.test(n));
    if (!disclosed) {
      console.error(`FAIL ${c.label}: missing evacuation disclosure in sourceNotes`, notes);
      failed++;
      continue;
    }
    if (evacSection?.ready || evacSection?.emptyHint !== "not published") {
      console.error(
        `FAIL ${c.label}: evac section expected not published, got`,
        evacSection,
      );
      failed++;
      continue;
    }
  }
  if (region === "AS" || region === "MP") {
    const notes = report.json.preview?.sourceNotes || [];
    const taxSection = (report.json.preview?.unifiedSections || []).find((s) => s.id === "parcelTax");
    const taxDisclosed = notes.some((n) => /assessor|CAMA|property tax|tenure/i.test(n));
    if (!taxDisclosed) {
      console.error(`FAIL ${c.label}: missing assessor empty-record disclosure`, notes);
      failed++;
      continue;
    }
    if (taxSection?.ready || taxSection?.emptyHint !== "not published") {
      console.error(`FAIL ${c.label}: parcelTax expected not published, got`, taxSection);
      failed++;
      continue;
    }
  }
  const unlock = await post("/api/unlock", {
    searchId: report.json.searchId,
    reportToken: report.json.reportToken,
    name: "Smoke Lead",
    email: "smoke@example.com",
  });
  if (!unlock.ok || !unlock.json.unlocked) {
    console.error(`FAIL ${c.label}: unlock`, unlock.json.error || unlock.json);
    failed++;
    continue;
  }
  console.log(`OK   ${c.label}: ${region} zone=${zone} unlocked`);
}

if (failed) {
  console.error(`\n${failed} case(s) failed against ${base}`);
  process.exit(1);
}
console.log(`\nAll ${cases.length} markets OK against ${base}`);
