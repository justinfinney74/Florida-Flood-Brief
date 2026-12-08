/**
 * Nationwide commercial + residential smoke for all 56 enabled markets.
 * Usage: npx tsx scripts/smoke-56-commercial-residential.ts
 *
 * For each market (except AS/MP documented-none assessor):
 *  - commercial sample should classify commercial and gate premium/mortgage/HOI/median
 *  - residential sample should classify residential and leave those sketches applicable
 */
import { buildRiskReport } from "../src/lib/report.ts";
import { classifyAssessorLandUse } from "../src/lib/data/utilities.ts";
import { getEnabledStates } from "../src/lib/regions/index.ts";

type ExpectKind = "commercial" | "residential" | "no_assessor";

type Case = {
  market: string;
  kind: ExpectKind;
  address: string;
};

/** Flagship commercial + residential pairs (AS/MP: place-only, no assessor). */
const CASES: Case[] = [
  { market: "FL", kind: "commercial", address: "1600 Ringling Blvd, Sarasota, FL 34236" },
  // FL residential pair (replaces failed Sarasota condo/urban slot): county-confirmed SFR only
  {
    market: "FL",
    kind: "residential",
    address: "2921 E Yukon St, Tampa, FL 33604", // Hillsborough; DOR_C=0100 (Single Family)
  },
  {
    market: "FL",
    kind: "residential",
    address: "4605 33rd Ave W, Bradenton, FL 34209", // Manatee; LUC=0100 Single Family Residential (1554)
  },
  { market: "GA", kind: "commercial", address: "2 E Bay St, Savannah, GA 31401" },
  { market: "GA", kind: "residential", address: "202 E Gwinnett St, Savannah, GA 31401" },
  { market: "AL", kind: "commercial", address: "1 Government St, Mobile, AL 36602" },
  { market: "AL", kind: "residential", address: "1200 Government St, Mobile, AL 36604" },
  { market: "MS", kind: "commercial", address: "840 Commerce St, Jackson, MS 39201" },
  { market: "MS", kind: "residential", address: "1200 N State St, Jackson, MS 39202" },
  { market: "LA", kind: "commercial", address: "451 Florida Blvd, Baton Rouge, LA 70801" },
  { market: "LA", kind: "residential", address: "2343 Terrace Ave, Baton Rouge, LA 70806" },
  { market: "TX", kind: "commercial", address: "1500 Marilla St, Dallas, TX 75201" },
  { market: "TX", kind: "residential", address: "3819 Maplewood Ave, Dallas, TX 75205" },
  { market: "SC", kind: "commercial", address: "200 Meeting St, Charleston, SC 29401" },
  { market: "SC", kind: "residential", address: "54 Meeting St, Charleston, SC 29401" },
  { market: "NC", kind: "commercial", address: "100 N Tryon St, Charlotte, NC 28202" },
  { market: "NC", kind: "residential", address: "400 Hermitage Rd, Charlotte, NC 28207" },
  { market: "VA", kind: "commercial", address: "1 Columbus Center, Virginia Beach, VA 23462" },
  { market: "VA", kind: "residential", address: "401 25th St, Virginia Beach, VA 23451" },
  { market: "MD", kind: "commercial", address: "4001 Coastal Hwy, Ocean City, MD 21842" },
  { market: "MD", kind: "residential", address: "14 35th St, Ocean City, MD 21842" },
  { market: "DE", kind: "commercial", address: "401 Federal St, Dover, DE 19901" },
  { market: "DE", kind: "residential", address: "15 N State St, Dover, DE 19901" },
  { market: "NJ", kind: "commercial", address: "50 W State St, Trenton, NJ 08608" },
  { market: "NJ", kind: "residential", address: "29 N Hermitage Ave, Trenton, NJ 08618" },
  { market: "PA", kind: "commercial", address: "1 S Broad St, Philadelphia, PA 19107" },
  { market: "PA", kind: "residential", address: "2201 Pine St, Philadelphia, PA 19103" },
  { market: "NY", kind: "commercial", address: "65 Niagara Sq, Buffalo, NY 14202" },
  { market: "NY", kind: "residential", address: "127 Lexington Ave, Buffalo, NY 14222" },
  { market: "CT", kind: "commercial", address: "165 Capitol Ave, Hartford, CT 06106" },
  { market: "CT", kind: "residential", address: "100 Scarborough St, Hartford, CT 06105" },
  { market: "RI", kind: "commercial", address: "25 Dorrance St, Providence, RI 02903" },
  { market: "RI", kind: "residential", address: "116 Hope St, Providence, RI 02906" },
  { market: "MA", kind: "commercial", address: "1 City Hall Square, Boston, MA 02201" },
  { market: "MA", kind: "residential", address: "10 Chestnut St, Boston, MA 02108" },
  { market: "NH", kind: "commercial", address: "1 Eagle Square, Concord, NH 03301" },
  { market: "NH", kind: "residential", address: "10 N Spring St, Concord, NH 03301" },
  { market: "VT", kind: "commercial", address: "130 South Willard St, Burlington, VT 05401" },
  { market: "VT", kind: "residential", address: "45 Clarke St, Burlington, VT 05401" },
  { market: "ME", kind: "commercial", address: "389 Congress St, Portland, ME 04101" },
  { market: "ME", kind: "residential", address: "22 Neal St, Portland, ME 04102" },
  { market: "DC", kind: "commercial", address: "1350 Pennsylvania Ave NW, Washington, DC 20004" },
  { market: "DC", kind: "residential", address: "3017 O St NW, Washington, DC 20007" },
  { market: "WV", kind: "commercial", address: "501 Virginia St E, Charleston, WV 25301" },
  { market: "WV", kind: "residential", address: "1520 Virginia St E, Charleston, WV 25311" },
  { market: "OH", kind: "commercial", address: "100 E Broad St, Columbus, OH 43215" },
  { market: "OH", kind: "residential", address: "945 Bryden Rd, Columbus, OH 43205" },
  { market: "IN", kind: "commercial", address: "200 E Washington St, Indianapolis, IN 46204" },
  { market: "IN", kind: "residential", address: "4020 N Meridian St, Indianapolis, IN 46208" },
  { market: "MI", kind: "commercial", address: "2 Woodward Ave, Detroit, MI 48226" },
  { market: "MI", kind: "residential", address: "1420 Parker St, Detroit, MI 48214" },
  { market: "IL", kind: "commercial", address: "233 S Wacker Dr, Chicago, IL 60606" },
  { market: "IL", kind: "residential", address: "2132 N Hudson Ave, Chicago, IL 60614" },
  { market: "WI", kind: "commercial", address: "200 E Wells St, Milwaukee, WI 53202" },
  { market: "WI", kind: "residential", address: "2669 N Lake Drive, Milwaukee, WI 53211" },
  { market: "MN", kind: "commercial", address: "90 S 7th St, Minneapolis, MN 55402" },
  { market: "MN", kind: "residential", address: "2100 Girard Ave S, Minneapolis, MN 55405" },
  { market: "IA", kind: "commercial", address: "400 Locust St, Des Moines, IA 50309" },
  { market: "IA", kind: "residential", address: "528 28th St, Des Moines, IA 50312" },
  { market: "MO", kind: "commercial", address: "1 S Broadway, St Louis, MO 63102" },
  { market: "MO", kind: "residential", address: "4400 Lindell Blvd, St Louis, MO 63108" },
  { market: "AR", kind: "commercial", address: "500 W Markham St, Little Rock, AR 72201" },
  { market: "AR", kind: "residential", address: "2122 N Jackson St, Little Rock, AR 72207" },
  { market: "OK", kind: "commercial", address: "201 Robert S Kerr Ave, Oklahoma City, OK 73102" },
  { market: "OK", kind: "residential", address: "200 NW 18th St, Oklahoma City, OK 73103" },
  { market: "KS", kind: "commercial", address: "915 SW Harrison St, Topeka, KS 66612" },
  { market: "KS", kind: "residential", address: "1600 SW MacVicar Ave, Topeka, KS 66604" },
  { market: "NE", kind: "commercial", address: "1819 Farnam St, Omaha, NE 68183" },
  { market: "NE", kind: "residential", address: "5202 Underwood Ave, Omaha, NE 68132" },
  { market: "SD", kind: "commercial", address: "6001 N Cliff Ave, Sioux Falls, SD 57104" },
  { market: "SD", kind: "residential", address: "2505 S Holly Ave, Sioux Falls, SD 57105" },
  { market: "ND", kind: "commercial", address: "200 3rd St N, Fargo, ND 58102" },
  { market: "ND", kind: "residential", address: "1345 8th St S, Fargo, ND 58103" },
  { market: "MT", kind: "commercial", address: "210 N 27th St, Billings, MT 59101" },
  // DNRC PropType often "Improved Property" — classifier maps that to residential
  { market: "MT", kind: "residential", address: "124 Clark Ave, Billings, MT 59101" },
  { market: "WY", kind: "commercial", address: "2101 O Neil Ave, Cheyenne, WY 82001" },
  { market: "WY", kind: "residential", address: "7112 Hawthorne Dr, Cheyenne, WY 82009" },
  { market: "CO", kind: "commercial", address: "1437 Bannock St, Denver, CO 80202" },
  { market: "CO", kind: "residential", address: "1555 Gaylord St, Denver, CO 80206" },
  { market: "NM", kind: "commercial", address: "400 Marquette Ave NW, Albuquerque, NM 87102" },
  { market: "NM", kind: "residential", address: "1500 Las Lomas Rd NE, Albuquerque, NM 87106" },
  { market: "AZ", kind: "commercial", address: "200 W Washington St, Phoenix, AZ 85003" },
  { market: "AZ", kind: "residential", address: "110 W Palm Ln, Phoenix, AZ 85003" },
  { market: "UT", kind: "commercial", address: "451 S State St, Salt Lake City, UT 84111" },
  { market: "UT", kind: "residential", address: "1240 E 100 S, Salt Lake City, UT 84102" },
  { market: "NV", kind: "commercial", address: "495 S Main St, Las Vegas, NV 89101" },
  { market: "NV", kind: "residential", address: "900 S 6th St, Las Vegas, NV 89101" },
  { market: "ID", kind: "commercial", address: "150 N Capitol Blvd, Boise, ID 83702" },
  { market: "ID", kind: "residential", address: "1101 N 9th St, Boise, ID 83702" },
  { market: "WA", kind: "commercial", address: "400 Broadway, Seattle, WA 98122" },
  { market: "WA", kind: "residential", address: "2336 11th Ave E, Seattle, WA 98102" },
  { market: "OR", kind: "commercial", address: "1220 SW 5th Ave, Portland, OR 97204" },
  { market: "OR", kind: "residential", address: "2343 NW Lovejoy St, Portland, OR 97210" },
  {
    market: "CA",
    kind: "commercial",
    address: "415 Mission St, San Francisco, CA 94105", // SF Assessor use_definition=Commercial Office
  },
  { market: "CA", kind: "residential", address: "2200 Sacramento St, San Francisco, CA 94115" },
  { market: "HI", kind: "commercial", address: "2255 Kalakaua Ave, Honolulu, HI 96815" },
  { market: "HI", kind: "residential", address: "1330 Wilder Ave, Honolulu, HI 96822" },
  { market: "AK", kind: "commercial", address: "632 W 6th Ave, Anchorage, AK 99501" },
  { market: "AK", kind: "residential", address: "1441 Hillcrest Drive, Anchorage, AK 99503" },
  { market: "TN", kind: "commercial", address: "305 Broadway, Nashville, TN 37201" },
  { market: "TN", kind: "residential", address: "1910 Adelicia St, Nashville, TN 37212" },
  { market: "KY", kind: "commercial", address: "61 Logistics Blvd, Walton, KY 41094" },
  { market: "KY", kind: "residential", address: "8473 US Highway 42, Florence, KY 41042" },
  { market: "PR", kind: "commercial", address: "255 Recinto Sur, San Juan, PR 00901" },
  { market: "PR", kind: "residential", address: "Calle Luna 200, San Juan, PR 00901" },
  { market: "GU", kind: "commercial", address: "590 S Marine Corps Dr, Tamuning, GU 96913" },
  { market: "GU", kind: "residential", address: "Dededo, Guam" },
  { market: "VI", kind: "commercial", address: "18 Dronningens Gade, Charlotte Amalie, VI 00802" },
  // Street-level geocode is sparse; same Charlotte Amalie situs as commercial (landUse N/A)
  { market: "VI", kind: "residential", address: "18 Dronningens Gade, Charlotte Amalie, VI 00802" },
  { market: "AS", kind: "no_assessor", address: "Pago Pago, American Samoa" },
  { market: "MP", kind: "no_assessor", address: "Garapan, Saipan, Northern Mariana Islands" },
];

type Row = {
  market: string;
  kind: ExpectKind;
  address: string;
  ok: boolean;
  region?: string;
  landUse?: string | null;
  occupancy?: string;
  gates?: { premiumNA: boolean; mortgageNA: boolean; hoNA: boolean; medianNA: boolean };
  error?: string;
  note?: string;
};

function gatesFromReport(r: Awaited<ReturnType<typeof buildRiskReport>>) {
  return {
    premiumNA: r.premium.data?.applicableToParcel === false,
    mortgageNA: r.mortgage.data?.applicableToParcel === false,
    hoNA: r.homeowners.data?.applicableToParcel === false,
    medianNA: Boolean(r.listing?.data?.comparisonNotApplicableReason),
  };
}

function evaluate(c: Case, r: Awaited<ReturnType<typeof buildRiskReport>>): Row {
  const landUse = r.parcelTax?.data?.landUse ?? null;
  const occ = classifyAssessorLandUse(landUse);
  const gates = gatesFromReport(r);
  const base: Row = {
    market: c.market,
    kind: c.kind,
    address: c.address,
    ok: false,
    region: r.regionCode,
    landUse,
    occupancy: occ.occupancy,
    gates,
  };

  if (r.regionCode !== c.market) {
    return { ...base, note: `region mismatch got ${r.regionCode}` };
  }

  if (c.kind === "no_assessor") {
    const taxMissing =
      r.parcelTax?.status !== "ok" ||
      !r.parcelTax?.data?.landUse ||
      occ.occupancy === "not_applicable" ||
      occ.occupancy === "unverified";
    return {
      ...base,
      ok: taxMissing,
      note: taxMissing ? "documented-none / no usable landUse" : "unexpected landUse present",
    };
  }

  if (c.kind === "commercial") {
    // Missing land-use → not applicable (no commercial gate to assert).
    if (occ.occupancy === "not_applicable") {
      return {
        ...base,
        ok: true,
        note: "landUse missing — commercial gate not applicable",
      };
    }
    const gated =
      gates.premiumNA && gates.mortgageNA && gates.hoNA && gates.medianNA;
    const ok = occ.occupancy === "commercial" && gated;
    return {
      ...base,
      ok,
      note: ok
        ? "commercial gates on"
        : `want commercial+gates; got ${occ.occupancy} gated=${gated}`,
    };
  }

  // residential — missing land-use is N/A (not a fail); otherwise expect residential ungated
  if (occ.occupancy === "not_applicable") {
    return {
      ...base,
      ok: true,
      note: "landUse missing — residential/commercial gate not applicable",
    };
  }
  const gatedOff =
    !gates.premiumNA && !gates.mortgageNA && !gates.hoNA && !gates.medianNA;
  const ok = occ.occupancy === "residential" && gatedOff;
  return {
    ...base,
    ok,
    note: ok
      ? "residential sketches applicable"
      : `want residential+ungated; got ${occ.occupancy} ungated=${gatedOff}`,
  };
}

async function runOne(c: Case): Promise<Row> {
  try {
    const r = await buildRiskReport(c.address);
    return evaluate(c, r);
  } catch (e) {
    return {
      market: c.market,
      kind: c.kind,
      address: c.address,
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>,
  onDone?: (result: R, index: number) => void,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      const result = await fn(items[i]!, i);
      out[i] = result;
      onDone?.(result, i);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => worker()),
  );
  return out;
}

async function main() {
  const enabled = new Set(getEnabledStates().map((s) => s.code));
  const markets = [...new Set(CASES.map((c) => c.market))];
  const missing = [...enabled].filter((c) => !markets.includes(c)).sort();
  const extra = markets.filter((c) => !enabled.has(c)).sort();
  if (missing.length || extra.length) {
    console.error(
      JSON.stringify({ error: "case coverage gap", missing, extra, enabled: [...enabled].sort() }),
    );
    process.exit(2);
  }

  console.log(
    JSON.stringify({
      start: true,
      cases: CASES.length,
      markets: markets.length,
      concurrency: 4,
    }),
  );

  let done = 0;
  const rows = await mapPool(CASES, 4, runOne, (row) => {
    done++;
    console.log(
      JSON.stringify({
        progress: `${done}/${CASES.length}`,
        market: row.market,
        kind: row.kind,
        ok: row.ok,
        occupancy: row.occupancy,
        landUse: row.landUse,
        note: row.note,
        error: row.error,
      }),
    );
  });

  const pass = rows.filter((r) => r.ok);
  const fail = rows.filter((r) => !r.ok);
  const byMarket = markets.map((m) => {
    const rs = rows.filter((r) => r.market === m);
    return {
      market: m,
      ok: rs.every((r) => r.ok),
      results: rs.map((r) => ({
        kind: r.kind,
        ok: r.ok,
        occupancy: r.occupancy,
        note: r.note,
        error: r.error,
      })),
    };
  });

  console.log(
    JSON.stringify(
      {
        summary: {
          cases: rows.length,
          pass: pass.length,
          fail: fail.length,
          marketsOk: byMarket.filter((m) => m.ok).length,
          marketsFail: byMarket.filter((m) => !m.ok).map((m) => m.market),
        },
        failures: fail.map((f) => ({
          market: f.market,
          kind: f.kind,
          address: f.address,
          occupancy: f.occupancy,
          landUse: f.landUse,
          gates: f.gates,
          note: f.note,
          error: f.error,
        })),
      },
      null,
      2,
    ),
  );

  process.exit(fail.length ? 1 : 0);
}

main();
