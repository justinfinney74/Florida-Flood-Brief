import type {
  EvacuationData,
  FloodZoneData,
  HazardBand,
  HazardKind,
  HazardSeverity,
  MultiHazardAssessment,
  SourceResult,
} from "../types";
import { sectionDisclaimer } from "../legal";
import { queryArcGisPoint, readAttr } from "./arcgis";

/**
 * Multi-hazard assessment for all 56 markets.
 *
 * Foundation: FEMA National Risk Index (NRI) census-tract polygons — public
 * ArcGIS FeatureServer (no API key). Hurricane/surge bands are enriched with
 * the same local evacuation + storm-surge adapters already used by the flood
 * module. Parcel FEMA NFHL remains the flood band; NRI coastal/riverine flood
 * ratings are shown as community-scale companions.
 *
 * Territories / points outside NRI coverage fall back to educational regional
 * profiles with explicit "estimated" status.
 */

const NRI_TRACT_URL =
  "https://services.arcgis.com/XG15cJAlne2vxtgt/arcgis/rest/services/National_Risk_Index_Census_Tracts/FeatureServer/0/query";

const NRI_OUT_FIELDS = [
  "TRACTFIPS",
  "STATE",
  "COUNTY",
  "STCOFIPS",
  "RISK_SCORE",
  "RISK_RATNG",
  "HRCN_RISKS",
  "HRCN_RISKR",
  "HRCN_AFREQ",
  "HRCN_EVNTS",
  "TRND_RISKS",
  "TRND_RISKR",
  "TRND_AFREQ",
  "TRND_EVNTS",
  "WFIR_RISKS",
  "WFIR_RISKR",
  "WFIR_AFREQ",
  "ERQK_RISKS",
  "ERQK_RISKR",
  "ERQK_AFREQ",
  "HAIL_RISKS",
  "HAIL_RISKR",
  "HAIL_AFREQ",
  "HAIL_EVNTS",
  "HWAV_RISKS",
  "HWAV_RISKR",
  "HWAV_AFREQ",
  "CFLD_RISKS",
  "CFLD_RISKR",
  "IFLD_RISKS",
  "IFLD_RISKR",
  "SWND_RISKS",
  "SWND_RISKR",
  "LTNG_RISKS",
  "LTNG_RISKR",
  "DRGT_RISKS",
  "DRGT_RISKR",
  "TSUN_RISKS",
  "TSUN_RISKR",
  "AVLN_RISKS",
  "AVLN_RISKR",
  "VLCN_RISKS",
  "VLCN_RISKR",
  "LNDS_RISKS",
  "LNDS_RISKR",
  "ISTM_RISKS",
  "ISTM_RISKR",
  "WNTW_RISKS",
  "WNTW_RISKR",
  "CWAV_RISKS",
  "CWAV_RISKR",
].join(",");

type HazardSpec = {
  id: HazardKind;
  label: string;
  prefix: string;
  /** Always show even when NRI says Not Applicable (so every market has a band). */
  alwaysShow?: boolean;
};

const HAZARD_SPECS: HazardSpec[] = [
  { id: "hurricane", label: "Hurricane Tropical Cyclone", prefix: "HRCN", alwaysShow: true },
  { id: "tornado", label: "Tornado", prefix: "TRND", alwaysShow: true },
  { id: "wildfire", label: "Wildfire", prefix: "WFIR", alwaysShow: true },
  { id: "earthquake", label: "Earthquake", prefix: "ERQK", alwaysShow: true },
  { id: "hail", label: "Hail", prefix: "HAIL", alwaysShow: true },
  { id: "heat", label: "Extreme Heat", prefix: "HWAV", alwaysShow: true },
  { id: "coastal_flood", label: "Coastal Flood Community NRI", prefix: "CFLD", alwaysShow: true },
  { id: "riverine_flood", label: "Riverine Inland Flood Community", prefix: "IFLD", alwaysShow: true },
  { id: "strong_wind", label: "Strong Wind", prefix: "SWND", alwaysShow: true },
  { id: "lightning", label: "Lightning", prefix: "LTNG", alwaysShow: true },
  { id: "landslide", label: "Landslide", prefix: "LNDS", alwaysShow: true },
  { id: "cold_wave", label: "Cold Wave", prefix: "CWAV", alwaysShow: true },
  // Optional bands after the numbered strip hazard block (15+ if shown).
  { id: "drought", label: "Drought", prefix: "DRGT" },
  { id: "tsunami", label: "Tsunami", prefix: "TSUN" },
  { id: "avalanche", label: "Avalanche", prefix: "AVLN" },
  { id: "volcano", label: "Volcano", prefix: "VLCN" },
  { id: "ice_storm", label: "Ice storm", prefix: "ISTM" },
  { id: "winter_weather", label: "Winter weather", prefix: "WNTW" },
];

const SKIP_RATINGS = new Set([
  "NOT APPLICABLE",
  "NO RATING",
  "INSUFFICIENT DATA",
  "DATA UNAVAILABLE",
  "NO EXPECTED ANNUAL LOSSES",
]);

function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim()) {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function ratingToSeverity(rating: string | null): HazardSeverity {
  if (!rating) return "unknown";
  const r = rating.toUpperCase();
  if (SKIP_RATINGS.has(r) || r.includes("NOT APPLICABLE") || r.includes("NO RATING")) {
    return "none";
  }
  if (r.includes("VERY HIGH")) return "very_high";
  if (r.includes("RELATIVELY HIGH") || r === "HIGH") return "high";
  if (r.includes("RELATIVELY MODERATE") || r.includes("MODERATE")) return "moderate";
  if (r.includes("RELATIVELY LOW") || r.includes("VERY LOW") || r === "LOW") return "low";
  return "unknown";
}

function shouldShowBand(rating: string | null, alwaysShow?: boolean): boolean {
  if (alwaysShow) return true;
  if (!rating) return false;
  const r = rating.toUpperCase();
  if (SKIP_RATINGS.has(r)) return false;
  if (r.includes("NOT APPLICABLE") || r.includes("INSUFFICIENT DATA")) return false;
  return true;
}

function formatFrequency(afreq: number | null, events: number | null): string {
  const parts: string[] = [];
  if (afreq != null && afreq > 0) {
    if (afreq >= 1) parts.push(`~${afreq.toFixed(2)} expected events / year (NRI annualized frequency)`);
    else parts.push(`~${(afreq * 100).toFixed(2)}% annualized event frequency (NRI)`);
  }
  if (events != null && events > 0) {
    parts.push(`${Math.round(events)} historical events recorded in NRI sample`);
  }
  return parts.join(" · ");
}

function bandFromNri(
  spec: HazardSpec,
  attrs: Record<string, unknown>,
): HazardBand | null {
  const ratingRaw = readAttr(attrs, `${spec.prefix}_RISKR`);
  const rating = ratingRaw != null ? String(ratingRaw) : null;
  if (!shouldShowBand(rating, spec.alwaysShow)) return null;

  const score = num(readAttr(attrs, `${spec.prefix}_RISKS`));
  const afreq = num(readAttr(attrs, `${spec.prefix}_AFREQ`));
  const events = num(readAttr(attrs, `${spec.prefix}_EVNTS`));
  const severity = ratingToSeverity(rating);
  const freqLine = formatFrequency(afreq, events);
  const ratingLabel = rating && !SKIP_RATINGS.has(rating.toUpperCase()) ? rating : "No / low applicable rating";

  return {
    id: spec.id,
    label: spec.label,
    rating: rating,
    score,
    annualFrequency: afreq,
    eventCount: events,
    severity,
    summary: `${spec.label}: ${ratingLabel}${
      score != null ? ` (NRI score ${score.toFixed(1)})` : ""
    }.${freqLine ? ` ${freqLine}.` : ""} Community-scale census-tract index — not a parcel forecast.`,
    localOverlay: null,
    source: "FEMA National Risk Index (census tract)",
    status: "ok",
  };
}

/** Educational fallbacks when NRI tract is missing (territories / edge cases). */
function fallbackBands(regionCode: string): HazardBand[] {
  const coastal = new Set([
    "FL",
    "AL",
    "MS",
    "LA",
    "TX",
    "GA",
    "SC",
    "NC",
    "VA",
    "MD",
    "DE",
    "NJ",
    "NY",
    "CT",
    "RI",
    "MA",
    "NH",
    "ME",
    "CA",
    "OR",
    "WA",
    "HI",
    "PR",
    "VI",
    "GU",
    "AS",
    "MP",
  ]);
  const quake = new Set(["CA", "OR", "WA", "AK", "HI", "NV", "UT", "ID", "MT", "SC", "PR", "GU", "AS", "MP"]);
  const wildfire = new Set(["CA", "OR", "WA", "AZ", "NM", "CO", "ID", "MT", "NV", "UT", "WY", "TX", "OK"]);
  const tornado = new Set(["OK", "KS", "NE", "TX", "IA", "MO", "AR", "MS", "AL", "TN", "IL", "IN", "OH", "GA", "FL"]);
  const heat = new Set(["AZ", "NV", "TX", "OK", "FL", "LA", "MS", "AL", "GA", "SC", "AR", "NM"]);

  const mk = (
    id: HazardKind,
    label: string,
    elevated: boolean,
    detail: string,
  ): HazardBand => ({
    id,
    label,
    rating: elevated ? "Elevated (regional profile)" : "Generally lower (regional profile)",
    score: null,
    annualFrequency: null,
    eventCount: null,
    severity: elevated ? "elevated" : "low",
    summary: `${label}: ${detail}`,
    localOverlay: null,
    source: `Educational regional profile (${regionCode}) — NRI tract unavailable`,
    status: "estimated",
    note: "Point fell outside FEMA NRI census-tract coverage (common for some territories/edges). Band is a coarse regional proxy only.",
  });

  return [
    mk(
      "hurricane",
      "Hurricane Tropical Cyclone",
      coastal.has(regionCode),
      coastal.has(regionCode)
        ? "Coastal / island market — use local evacuation polygons when present; NRI tract miss."
        : "Inland / non-tropical profile — hurricane exposure typically low.",
    ),
    mk(
      "tornado",
      "Tornado",
      tornado.has(regionCode),
      tornado.has(regionCode)
        ? "Market sits in a historically active tornado corridor (regional proxy)."
        : "Regional tornado frequency typically lower than Tornado Alley / Southeast peaks.",
    ),
    mk(
      "wildfire",
      "Wildfire",
      wildfire.has(regionCode),
      wildfire.has(regionCode)
        ? "Western / dryland wildfire exposure elevated at regional scale."
        : "Regional wildfire expected annual loss typically lower.",
    ),
    mk(
      "earthquake",
      "Earthquake",
      quake.has(regionCode),
      quake.has(regionCode)
        ? "Seismically active region — confirm USGS design maps for site class."
        : "Regional seismic hazard typically moderate to low vs West Coast peaks.",
    ),
    mk(
      "hail",
      "Hail",
      ["TX", "OK", "KS", "NE", "CO", "SD", "ND", "WY", "MT"].includes(regionCode),
      "Hail risk inferred from regional climatology only.",
    ),
    mk(
      "heat",
      "Extreme Heat",
      heat.has(regionCode),
      heat.has(regionCode)
        ? "Hot-climate market — heat-wave exposure elevated regionally."
        : "Extreme-heat exposure moderate/lower at regional scale.",
    ),
    mk(
      "coastal_flood",
      "Coastal Flood Community NRI",
      coastal.has(regionCode),
      "See parcel FEMA NFHL flood band for site-specific SFHA; this is regional only.",
    ),
    mk(
      "riverine_flood",
      "Riverine Inland Flood Community",
      true,
      "Riverine flood occurs in most markets — rely on FEMA NFHL parcel flood band.",
    ),
    mk(
      "strong_wind",
      "Strong Wind",
      coastal.has(regionCode) || tornado.has(regionCode),
      "Wind exposure proxy from coastal / severe-weather regional patterns.",
    ),
  ];
}

function enrichHurricane(
  band: HazardBand,
  evacuation: SourceResult<EvacuationData> | undefined,
  surge: SourceResult<{ summary: string; categoryHint: string | null }> | undefined,
): HazardBand {
  const bits: string[] = [];
  if (evacuation?.status === "ok" && evacuation.data) {
    bits.push(
      `Local evacuation polygon: ${evacuation.data.level}${
        evacuation.data.stormCategory ? ` (Cat ${evacuation.data.stormCategory})` : ""
      }${
        evacuation.data.surgeHeightFt != null
          ? `, surge planning ~${evacuation.data.surgeHeightFt} ft`
          : ""
      }`,
    );
  } else if (evacuation?.note) {
    bits.push(`Local evacuation: ${evacuation.note}`);
  }
  if (surge?.status === "ok" && surge.data?.summary) {
    bits.push(surge.data.summary);
  }
  if (bits.length === 0) return band;
  return {
    ...band,
    localOverlay: bits.join(" · "),
    summary: `${band.summary} Overlay: ${bits.join(" · ")}`,
    source: `${band.source}; local evac/surge adapters`,
  };
}

function enrichFloodCompanions(
  bands: HazardBand[],
  flood: SourceResult<FloodZoneData> | undefined,
): HazardBand[] {
  if (!flood?.data) return bands;
  const overlay = `Parcel FEMA NFHL: Zone ${flood.data.fldZone}${
    flood.data.sfha ? " (SFHA)" : ""
  }${flood.data.staticBfe != null ? `, static BFE ~${flood.data.staticBfe} ft` : ""}`;
  return bands.map((b) => {
    if (b.id !== "coastal_flood" && b.id !== "riverine_flood") return b;
    return {
      ...b,
      localOverlay: overlay,
      summary: `${b.summary} Parcel flood band: ${overlay}.`,
      source: `${b.source}; FEMA NFHL parcel query`,
    };
  });
}

export async function buildMultiHazardAssessment(input: {
  lat: number;
  lng: number;
  regionCode: string;
  flood?: SourceResult<FloodZoneData>;
  evacuation?: SourceResult<EvacuationData>;
  surge?: SourceResult<{ summary: string; categoryHint: string | null }>;
}): Promise<SourceResult<MultiHazardAssessment>> {
  const disclaimer = `${sectionDisclaimer(
    "Multi-hazard risk bands",
  )} FEMA NRI is a community (census-tract) index of expected annual loss and risk — not a parcel-level forecast, insurance score, or emergency order. Local evacuation / surge / NFHL overlays are planning context only.`;

  try {
    const attrs = await queryNriTract(input.lat, input.lng);

    if (!attrs) {
      let bands = enrichFloodCompanions(
        enrichHurricaneList(fallbackBands(input.regionCode), input.evacuation, input.surge),
        input.flood,
      );
      bands = await enrichPhase23bOverlays(bands, input.lat, input.lng);
      return {
        status: "estimated",
        source: "Multi-hazard (regional fallback) + USGS PGA / SPC / WHP when available",
        data: {
          regionCode: input.regionCode,
          tractFips: null,
          county: null,
          compositeRating: null,
          compositeScore: null,
          bands,
          method:
            "FEMA NRI tract miss — educational regional profiles + local flood/evac overlays + USGS ASCE7-22 PGA, SPC tornado tracks, and USDA WHP when available.",
          disclaimer,
        },
      };
    }

    let bands = HAZARD_SPECS.map((spec) => bandFromNri(spec, attrs)).filter(
      (b): b is HazardBand => b != null,
    );
    bands = enrichHurricaneList(bands, input.evacuation, input.surge);
    bands = enrichFloodCompanions(bands, input.flood);
    bands = await enrichPhase23bOverlays(bands, input.lat, input.lng);

    const tract = readAttr(attrs, "TRACTFIPS");
    const county = readAttr(attrs, "COUNTY");
    const compositeRating = readAttr(attrs, "RISK_RATNG");
    const compositeScore = num(readAttr(attrs, "RISK_SCORE"));

    return {
      status: "ok",
      source:
        "FEMA National Risk Index + local flood/evac overlays + USGS ASCE7-22 PGA + SPC tornado tracks + USDA WHP",
      data: {
        regionCode: input.regionCode,
        tractFips: tract != null ? String(tract) : null,
        county: county != null ? String(county) : null,
        compositeRating: compositeRating != null ? String(compositeRating) : null,
        compositeScore,
        bands,
        method:
          "FEMA NRI census-tract risk scores/ratings + annualized frequencies; hurricane enriched with local evacuation/surge polygons; flood companions linked to parcel NFHL; earthquake enriched with USGS ASCE 7-22 design PGA; tornado enriched with NOAA/SPC historical tracks (~40 km); wildfire enriched with USDA FS WHP 2023 class (Phase 23b).",
        disclaimer,
      },
    };
  } catch (e) {
    let bands = enrichFloodCompanions(
      enrichHurricaneList(fallbackBands(input.regionCode), input.evacuation, input.surge),
      input.flood,
    );
    bands = await enrichPhase23bOverlays(bands, input.lat, input.lng);
    return {
      status: "estimated",
      source: "Multi-hazard (fallback after NRI error)",
      note: e instanceof Error ? e.message : "NRI request failed",
      data: {
        regionCode: input.regionCode,
        tractFips: null,
        county: null,
        compositeRating: null,
        compositeScore: null,
        bands,
        method:
          "NRI request failed — regional educational profiles with USGS PGA / SPC / WHP overlays when available.",
        disclaimer,
      },
    };
  }
}

async function enrichPhase23bOverlays(
  bands: HazardBand[],
  lat: number,
  lng: number,
): Promise<HazardBand[]> {
  let next = await enrichEarthquakeUsgsPga(bands, lat, lng);
  next = await enrichTornadoSpcTracks(next, lat, lng);
  next = await enrichWildfireWhp(next, lat, lng);
  return next;
}

function enrichHurricaneList(
  bands: HazardBand[],
  evacuation: SourceResult<EvacuationData> | undefined,
  surge: SourceResult<{ summary: string; categoryHint: string | null }> | undefined,
): HazardBand[] {
  return bands.map((b) => (b.id === "hurricane" ? enrichHurricane(b, evacuation, surge) : b));
}

/** Phase 23b — keyless USGS ASCE 7-22 design PGA overlay on earthquake band. */
async function enrichEarthquakeUsgsPga(
  bands: HazardBand[],
  lat: number,
  lng: number,
): Promise<HazardBand[]> {
  try {
    const url = new URL("https://earthquake.usgs.gov/ws/building-codes/asce7-22/calculate");
    url.searchParams.set("latitude", String(lat));
    url.searchParams.set("longitude", String(lng));
    url.searchParams.set("siteClass", "Default");
    url.searchParams.set("riskCategory", "II");
    url.searchParams.set("title", "PFC");
    const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
    if (!res.ok) return bands;
    const json = (await res.json()) as {
      request?: { status?: string };
      response?: { data?: { pgam?: number; sds?: number; sd1?: number } };
    };
    if (json.request?.status !== "success") return bands;
    const pgam = json.response?.data?.pgam;
    const sds = json.response?.data?.sds;
    if (pgam == null || !Number.isFinite(pgam)) return bands;
    const overlay = `USGS ASCE 7-22 design PGA (site Default, RC II): ${pgam.toFixed(3)} g${
      sds != null && Number.isFinite(sds) ? ` · SDS ${sds.toFixed(3)} g` : ""
    }`;
    return applyBandOverlay(bands, "earthquake", overlay, "USGS ASCE7-22 calculate (keyless)");
  } catch {
    return bands;
  }
}

const SPC_TORNADO_TRACKS_URL =
  "https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/Tornado_Tracks_1950_2017_1/FeatureServer/0/query";

const WHP_IMAGE_URL =
  "https://imagery.geoplatform.gov/iipp/rest/services/Fire_Aviation/USFS_EDW_RMRS_WildfireHazardPotentialClassified/ImageServer/identify";

const WHP_CLASS_LABEL: Record<number, string> = {
  1: "Very Low",
  2: "Low",
  3: "Moderate",
  4: "High",
  5: "Very High",
  6: "Non-burnable",
  7: "Water",
};

function applyBandOverlay(
  bands: HazardBand[],
  id: HazardKind,
  overlay: string,
  sourceBit: string,
): HazardBand[] {
  return bands.map((b) => {
    if (b.id !== id) return b;
    return {
      ...b,
      localOverlay: overlay,
      summary: `${b.summary} Overlay: ${overlay}.`,
      source: `${b.source}; ${sourceBit}`,
    };
  });
}

/** Phase 23b — NOAA/SPC historical tornado tracks within ~40 km (keyless FeatureServer). */
async function enrichTornadoSpcTracks(
  bands: HazardBand[],
  lat: number,
  lng: number,
): Promise<HazardBand[]> {
  try {
    const baseParams: Record<string, string> = {
      geometry: `${lng},${lat}`,
      geometryType: "esriGeometryPoint",
      inSR: "4326",
      spatialRel: "esriSpatialRelIntersects",
      distance: "40000",
      units: "esriSRUnit_Meter",
      f: "json",
    };
    const countUrl = new URL(SPC_TORNADO_TRACKS_URL);
    for (const [k, v] of Object.entries({ ...baseParams, returnCountOnly: "true" })) {
      countUrl.searchParams.set(k, v);
    }
    const countRes = await fetch(countUrl.toString(), { next: { revalidate: 86400 } });
    if (!countRes.ok) return bands;
    const countJson = (await countRes.json()) as {
      count?: number;
      error?: { message?: string };
    };
    if (countJson.error?.message) return bands;
    const total = typeof countJson.count === "number" ? countJson.count : 0;

    const sampleUrl = new URL(SPC_TORNADO_TRACKS_URL);
    for (const [k, v] of Object.entries({
      ...baseParams,
      outFields: "yr,mag,inj,fat,len,st",
      returnGeometry: "false",
      orderByFields: "mag DESC",
      resultRecordCount: "50",
    })) {
      sampleUrl.searchParams.set(k, v);
    }
    const sampleRes = await fetch(sampleUrl.toString(), { next: { revalidate: 86400 } });
    if (!sampleRes.ok) return bands;
    const sampleJson = (await sampleRes.json()) as {
      features?: Array<{ attributes?: Record<string, unknown> }>;
    };
    const feats = sampleJson.features ?? [];
    const mags = feats
      .map((f) => num(f.attributes?.mag))
      .filter((m): m is number => m != null && Number.isFinite(m));
    const maxMag = mags.length ? Math.max(...mags) : null;
    const ef2PlusSample = mags.filter((m) => m >= 2).length;
    const top = feats[0]?.attributes;
    const topBit =
      top && maxMag != null
        ? ` · strongest nearby F/EF${maxMag}${
            num(top.yr) != null ? ` (${num(top.yr)})` : ""
          }`
        : "";
    const ef2Bit =
      ef2PlusSample > 0
        ? ` · ≥${ef2PlusSample} F/EF2+ in top-magnitude sample`
        : "";
    const overlay =
      total === 0
        ? "SPC/NOAA tornado tracks (1950–2017): none intersecting within ~40 km"
        : `SPC/NOAA tornado tracks (1950–2017) within ~40 km: ${total} path${
            total === 1 ? "" : "s"
          }${ef2Bit}${topBit}`;
    return applyBandOverlay(
      bands,
      "tornado",
      overlay,
      "NOAA/SPC tornado tracks FeatureServer (keyless)",
    );
  } catch {
    return bands;
  }
}

/** Phase 23b — USDA Forest Service Wildfire Hazard Potential (WHP) 2023 class. */
async function enrichWildfireWhp(
  bands: HazardBand[],
  lat: number,
  lng: number,
): Promise<HazardBand[]> {
  try {
    const endpoint = new URL(WHP_IMAGE_URL);
    endpoint.searchParams.set(
      "geometry",
      JSON.stringify({ x: lng, y: lat, spatialReference: { wkid: 4326 } }),
    );
    endpoint.searchParams.set("geometryType", "esriGeometryPoint");
    endpoint.searchParams.set("returnGeometry", "false");
    endpoint.searchParams.set("f", "json");
    const res = await fetch(endpoint.toString(), { next: { revalidate: 86400 } });
    if (!res.ok) return bands;
    const json = (await res.json()) as { value?: string | number };
    const raw = json.value;
    const code =
      typeof raw === "number"
        ? raw
        : typeof raw === "string" && raw.trim() !== ""
          ? Number(raw)
          : NaN;
    if (!Number.isFinite(code)) return bands;
    const label = WHP_CLASS_LABEL[code] ?? `class ${code}`;
    const overlay = `USDA FS Wildfire Hazard Potential 2023: ${label} (${code})`;
    return applyBandOverlay(
      bands,
      "wildfire",
      overlay,
      "USDA FS WHP 2023 ImageServer via geoplatform (keyless)",
    );
  } catch {
    return bands;
  }
}

async function queryNriTract(
  lat: number,
  lng: number,
): Promise<Record<string, unknown> | null> {
  const attempts: Array<Record<string, string>> = [
    {},
    { distance: "250", units: "esriSRUnit_Meter" },
    { distance: "2000", units: "esriSRUnit_Meter" },
  ];
  for (const extra of attempts) {
    const endpoint = new URL(NRI_TRACT_URL);
    endpoint.searchParams.set("geometry", `${lng},${lat}`);
    endpoint.searchParams.set("geometryType", "esriGeometryPoint");
    endpoint.searchParams.set("inSR", "4326");
    endpoint.searchParams.set("spatialRel", "esriSpatialRelIntersects");
    endpoint.searchParams.set("outFields", NRI_OUT_FIELDS);
    endpoint.searchParams.set("returnGeometry", "false");
    endpoint.searchParams.set("resultRecordCount", "1");
    endpoint.searchParams.set("f", "json");
    for (const [k, v] of Object.entries(extra)) endpoint.searchParams.set(k, v);

    const res = await fetch(endpoint.toString(), { next: { revalidate: 86400 } });
    if (!res.ok) throw new Error(`NRI HTTP ${res.status}`);
    const json = (await res.json()) as {
      error?: { message?: string };
      features?: Array<{ attributes: Record<string, unknown> }>;
    };
    if (json.error?.message) throw new Error(json.error.message);
    const attrs = json.features?.[0]?.attributes;
    if (attrs) return attrs;
  }
  // Last resort: generic buffer helper (outFields *)
  return queryArcGisPoint<Record<string, unknown>>(NRI_TRACT_URL, lat, lng);
}
