import {
  getEnabledStates,
  nationalConfig,
  resolveStateForHint,
  resolveStateForPoint,
} from "../regions";
import type { GeocodeResult } from "../types";

export function inEnabledMarket(
  lat: number,
  lng: number,
  preferredState?: string | null,
): boolean {
  return resolveStateForPoint(lat, lng, preferredState) != null;
}

export async function suggestAddresses(query: string): Promise<GeocodeResult[]> {
  const q = query.trim();
  if (q.length < 4) return [];

  const state = resolveStateForHint(q);
  const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN?.trim();
  if (token) {
    const url = new URL(
      `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(q)}.json`,
    );
    url.searchParams.set("access_token", token);
    url.searchParams.set("country", "US");
    url.searchParams.set("types", "address,place");
    url.searchParams.set("autocomplete", "true");
    url.searchParams.set("limit", "6");
    url.searchParams.set("bbox", state.geocodeBias.mapboxBbox);
    const res = await fetch(url.toString(), { next: { revalidate: 3600 } });
    if (!res.ok) return censusFallbackSuggest(q, state.code);
    const json = (await res.json()) as {
      features?: Array<{
        place_name: string;
        center: [number, number];
        context?: Array<{ id: string; text: string; short_code?: string }>;
      }>;
    };
    return (json.features ?? [])
      .map((f) => {
        const zip = f.context?.find((c) => c.id.startsWith("postcode"))?.text ?? null;
        const place = f.context?.find((c) => c.id.startsWith("place"))?.text ?? null;
        const region = f.context?.find((c) => c.id.startsWith("region"));
        const district =
          f.context?.find((c) => c.id.startsWith("district"))?.text ??
          f.context?.find((c) => /county/i.test(c.text))?.text ??
          null;
        const st = region?.short_code?.replace("US-", "") ?? state.code;
        return {
          address: f.place_name,
          lng: f.center[0],
          lat: f.center[1],
          zip,
          city: place,
          state: st,
          county: district,
          provider: "mapbox" as const,
          validated: Boolean(st && (place || district)),
        };
      })
      .filter((g) => inEnabledMarket(g.lat, g.lng, g.state));
  }

  return censusFallbackSuggest(q, state.code);
}

async function censusFallbackSuggest(q: string, stateCode: string): Promise<GeocodeResult[]> {
  const withState =
    q.toUpperCase().includes(`, ${stateCode}`) || q.toUpperCase().endsWith(` ${stateCode}`)
      ? q
      : `${q}, ${stateCode}`;
  const out: GeocodeResult[] = [];
  for (const candidate of censusAddressCandidates(withState).slice(0, 4)) {
    const match = await geocodeCensus(candidate);
    if (match && inEnabledMarket(match.lat, match.lng, match.state)) {
      const enriched = {
        ...match,
        validated: Boolean(match.state && (match.city || match.zip)),
      };
      if (!out.some((x) => x.address === enriched.address)) out.push(enriched);
    }
  }
  return out.slice(0, 6);
}

export async function geocodeAddress(address: string): Promise<GeocodeResult | null> {
  const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN?.trim();
  if (token) {
    const suggestions = await suggestAddresses(address);
    if (suggestions[0]) return suggestions[0];
  }
  const state = resolveStateForHint(address);
  const withState =
    address.toUpperCase().includes(`, ${state.code}`) ||
    address.toUpperCase().endsWith(` ${state.code}`)
      ? address
      : `${address}, ${state.name}`;

  for (const candidate of censusAddressCandidates(withState)) {
    const hit = await geocodeCensus(candidate);
    if (hit) return hit;
  }

  // Census often misses lettered avenues ("Avenue A") and plaza-style situs;
  // Nominatim is a last-resort public fallback — require house-number agreement.
  // Try every Census candidate (incl. place-only Square/Plaza) against Nominatim.
  for (const candidate of censusAddressCandidates(withState)) {
    const nominatim = await geocodeNominatim(candidate);
    if (nominatim && inEnabledMarket(nominatim.lat, nominatim.lng, nominatim.state)) {
      return nominatim;
    }
  }
  // Extra civic queries: drop house# and append "Park" for Public Square-style sites
  const civicDrop = withState.replace(/^\d+\s+/, "");
  if (civicDrop !== withState && /\b(Square|Plaza|Circle|Park)\b/i.test(civicDrop)) {
    for (const q of [civicDrop, civicDrop.replace(/\bSquare\b/i, "Square Park")]) {
      const nominatim = await geocodeNominatim(q);
      if (nominatim && inEnabledMarket(nominatim.lat, nominatim.lng, nominatim.state)) {
        return nominatim;
      }
    }
  }

  // City of Galveston: Census/Nominatim often miss island situs or mis-route to League City.
  // Fall back to City of Galveston Parcel FeatureServer geometry when address names Galveston.
  if (/\bGALVESTON\b/i.test(withState) && /\bTX\b|\bTEXAS\b/i.test(withState)) {
    const gal = await geocodeGalvestonParcel(withState);
    if (gal && inEnabledMarket(gal.lat, gal.lng, gal.state)) return gal;
  }

  // US territories: Census often has no address coverage; house#-gated Nominatim also
  // misses place-only queries. Allow place/locality fallback for AS/MP/GU/VI/PR.
  if (["AS", "MP", "GU", "VI", "PR"].includes(state.code)) {
    const terr = await geocodeTerritoryPlace(withState, state.code);
    if (terr && inEnabledMarket(terr.lat, terr.lng, terr.state)) return terr;
  }
  return null;
}

/** Place-level Nominatim for US territories when Census has no address matches. */
async function geocodeTerritoryPlace(
  address: string,
  expectedCode: string,
): Promise<GeocodeResult | null> {
  try {
    const queries = Array.from(
      new Set([
        address,
        address.replace(/\b(AS|MP|GU|VI|PR)\b/gi, (m) => {
          const map: Record<string, string> = {
            AS: "American Samoa",
            MP: "Northern Mariana Islands",
            GU: "Guam",
            VI: "US Virgin Islands",
            PR: "Puerto Rico",
          };
          return map[m.toUpperCase()] || m;
        }),
      ]),
    );
    for (const q of queries) {
      const url = new URL("https://nominatim.openstreetmap.org/search");
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("addressdetails", "1");
      url.searchParams.set("limit", "5");
      url.searchParams.set("countrycodes", "us");
      url.searchParams.set("q", q);
      const res = await fetch(url.toString(), {
        headers: {
          "User-Agent": "parcel-flood-check/0.1 (territory place geocode)",
          Accept: "application/json",
        },
        next: { revalidate: 86400 },
      });
      if (!res.ok) continue;
      const json = (await res.json()) as Array<{
        lat: string;
        lon: string;
        display_name: string;
        address?: {
          postcode?: string;
          city?: string;
          town?: string;
          village?: string;
          state?: string;
        };
      }>;
      for (const hit of json) {
        const lat = Number(hit.lat);
        const lng = Number(hit.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        const stateCode = nominatimStateCode(hit.address?.state, address);
        if (stateCode !== expectedCode) continue;
        if (!inEnabledMarket(lat, lng, stateCode)) continue;
        return {
          address: hit.display_name,
          lat,
          lng,
          zip: hit.address?.postcode ?? null,
          city:
            hit.address?.city ??
            hit.address?.town ??
            hit.address?.village ??
            null,
          state: stateCode,
          provider: "nominatim",
        };
      }
    }
  } catch {
    return null;
  }
  return null;
}

/** Centroid from City of Galveston Parcel GIS when national geocoders miss island addresses. */
async function geocodeGalvestonParcel(address: string): Promise<GeocodeResult | null> {
  const m = address
    .split(",")[0]
    ?.trim()
    .toUpperCase()
    .replace(/\./g, "")
    .match(/^(\d+)\s+(\S+)/);
  if (!m) return null;
  const where = `UPPER(SITUS) LIKE '${m[1]} %${m[2].replace(/'/g, "''")}%'`;
  try {
    const url = new URL(
      "https://services2.arcgis.com/uGo7PKALPg93ZiO2/arcgis/rest/services/Parcel/FeatureServer/2/query",
    );
    url.searchParams.set("where", where);
    url.searchParams.set("outFields", "SITUS");
    url.searchParams.set("returnGeometry", "true");
    url.searchParams.set("outSR", "4326");
    url.searchParams.set("resultRecordCount", "1");
    url.searchParams.set("f", "json");
    const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      features?: Array<{
        attributes?: { SITUS?: string };
        geometry?: { rings?: number[][][]; x?: number; y?: number };
      }>;
    };
    const feat = json.features?.[0];
    if (!feat?.geometry) return null;
    let lng: number | null = null;
    let lat: number | null = null;
    if (typeof feat.geometry.x === "number" && typeof feat.geometry.y === "number") {
      lng = feat.geometry.x;
      lat = feat.geometry.y;
    } else if (feat.geometry.rings?.[0]?.length) {
      const ring = feat.geometry.rings[0];
      let sx = 0;
      let sy = 0;
      for (const pt of ring) {
        sx += pt[0];
        sy += pt[1];
      }
      lng = sx / ring.length;
      lat = sy / ring.length;
    }
    if (lng == null || lat == null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return null;
    }
    return {
      address: feat.attributes?.SITUS?.trim() || address,
      lat,
      lng,
      zip: null,
      city: "Galveston",
      state: "TX",
      provider: "census",
    };
  } catch {
    return null;
  }
}

/** Census often wants "Street"/"Avenue" instead of St/Ave abbreviations. */
function censusAddressCandidates(address: string): string[] {
  const expansions: Array<[RegExp, string]> = [
    [/\bSt\b\.?/gi, "Street"],
    [/\bAve\b\.?/gi, "Avenue"],
    [/\bBlvd\b\.?/gi, "Boulevard"],
    [/\bRd\b\.?/gi, "Road"],
    [/\bDr\b\.?/gi, "Drive"],
    [/\bLn\b\.?/gi, "Lane"],
    [/\bCt\b\.?/gi, "Court"],
    [/\bSq\b\.?/gi, "Square"],
    [/\bCir\b\.?/gi, "Circle"],
  ];
  const out = [address];
  let expanded = address;
  for (const [re, full] of expansions) {
    expanded = expanded.replace(re, full);
  }
  if (expanded !== address) out.push(expanded);

  // Lettered avenues: Census may index "AVE A" while users type "Avenue A" (or reverse).
  const lettered = address.replace(
    /\b(?:Avenue|Ave)\s+([A-Z])\b/gi,
    (_m, letter: string) => `AVE ${letter.toUpperCase()}`,
  );
  if (lettered !== address) out.push(lettered);
  const letteredFull = address.replace(
    /\bAve\s+([A-Z])\b/gi,
    (_m, letter: string) => `Avenue ${letter.toUpperCase()}`,
  );
  if (letteredFull !== address) out.push(letteredFull);

  // Plaza / square / circle civic sites: Census often lacks house#; try place-name only.
  const civic = address.match(
    /^(\d+)\s+(.+?\b(?:Square|Plaza|Circle|Park))\b(.*)$/i,
  );
  if (civic) {
    const placeOnly = `${civic[2]}${civic[3]}`.replace(/^,\s*/, "").trim();
    if (placeOnly.length >= 8) out.push(placeOnly);
  }

  // Drop ZIP-less trailing state noise variants already covered; unique preserve order
  return Array.from(new Set(out));
}

function extractHouseNumber(address: string): string | null {
  const m = address.trim().match(/^(\d+)/);
  return m?.[1] ?? null;
}

function requestedCityToken(address: string): string | null {
  // "722 Moody Ave, Galveston, TX" → GALVESTON
  const parts = address.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  const city = parts[1]?.replace(/\s+[A-Z]{2}\b/gi, "").trim();
  if (!city || city.length < 3) return null;
  // Ignore if this segment is already a state name/code
  if (/^[A-Z]{2}$/i.test(city)) return null;
  return city.toUpperCase();
}

function nominatimStateCode(
  nominatimState: string | undefined,
  fallbackAddress: string,
): string {
  if (nominatimState && nominatimState.length === 2) {
    return nominatimState.toUpperCase();
  }
  if (nominatimState) {
    // Full names ("Texas") — resolve without re-parsing city tokens that collide with codes
    return resolveStateForHint(nominatimState).code;
  }
  return resolveStateForHint(fallbackAddress).code;
}

async function geocodeNominatim(address: string): Promise<GeocodeResult | null> {
  const house = extractHouseNumber(address);
  const civicPlace = /\b(Square|Plaza|Circle|Park)\b/i.test(address);
  // House number required unless this is a plaza/square civic place name
  if (!house && !civicPlace) return null;
  try {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("limit", "5");
    url.searchParams.set("countrycodes", "us");
    url.searchParams.set("q", address);
    const res = await fetch(url.toString(), {
      headers: {
        "User-Agent": "parcel-flood-check/0.1 (public GIS geocode fallback)",
        Accept: "application/json",
      },
      next: { revalidate: 86400 },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as Array<{
      lat: string;
      lon: string;
      display_name: string;
      type?: string;
      class?: string;
      address?: {
        house_number?: string;
        postcode?: string;
        city?: string;
        town?: string;
        village?: string;
        county?: string;
        state?: string;
      };
    }>;
    const wantCity = requestedCityToken(address);
    const ranked = json.filter((f) => {
      const city =
        f.address?.city ?? f.address?.town ?? f.address?.village ?? null;
      // Prefer same city when the user named one (blocks League City for "Galveston, TX").
      // Do not treat "Galveston County" in display_name as a city match.
      if (wantCity && city) {
        const cityU = city.toUpperCase();
        const cityOk =
          cityU === wantCity ||
          cityU.startsWith(`${wantCity} `) ||
          wantCity.startsWith(cityU);
        if (!cityOk) return false;
      }
      const hn = f.address?.house_number;
      if (house && hn) {
        return hn === house || hn.startsWith(`${house} `) || hn.startsWith(`${house}-`);
      }
      if (house && !hn) {
        // Civic plaza/park fallback when Census missed the house#
        return (
          civicPlace &&
          (f.type === "park" ||
            f.type === "square" ||
            f.type === "yes" ||
            f.class === "leisure" ||
            f.class === "place" ||
            /square|plaza|park/i.test(f.display_name))
        );
      }
      return civicPlace;
    });
    const hit = ranked[0];
    if (!hit) return null;
    const lat = Number(hit.lat);
    const lng = Number(hit.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    const stateCode = nominatimStateCode(hit.address?.state, address);
    return {
      address: hit.display_name,
      lat,
      lng,
      zip: hit.address?.postcode ?? null,
      city:
        hit.address?.city ??
        hit.address?.town ??
        hit.address?.village ??
        null,
      state: stateCode,
      provider: "nominatim",
    };
  } catch {
    return null;
  }
}

async function geocodeCensus(address: string): Promise<GeocodeResult | null> {
  // Prefer geographies so Counties.NAME populates countyHint for FL (and
  // nationwide) parcel-tax routing — locations/onelineaddress omits county.
  const url = new URL(
    "https://geocoding.geo.census.gov/geocoder/geographies/onelineaddress",
  );
  url.searchParams.set("address", address);
  url.searchParams.set("benchmark", "Public_AR_Current");
  url.searchParams.set("vintage", "Current_Current");
  url.searchParams.set("format", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    result?: {
      addressMatches?: Array<{
        matchedAddress: string;
        coordinates: { x: number; y: number };
        addressComponents: { zip?: string; city?: string; state?: string };
        geographies?: {
          Counties?: Array<{ NAME?: string }>;
        };
      }>;
    };
  };
  const hit = json.result?.addressMatches?.[0];
  if (!hit) return null;
  const countyRaw = hit.geographies?.Counties?.[0]?.NAME ?? null;
  const county =
    countyRaw != null
      ? String(countyRaw).replace(/\s+County$/i, "").trim() || null
      : null;
  return {
    address: hit.matchedAddress,
    lat: hit.coordinates.y,
    lng: hit.coordinates.x,
    zip: hit.addressComponents.zip ?? null,
    city: hit.addressComponents.city ?? null,
    state: hit.addressComponents.state ?? nationalConfig.defaultStateCode,
    county,
    provider: "census",
  };
}

export function marketLabel(): string {
  const n = getEnabledStates().length;
  return `enabled US markets (${n} of 56 — states, DC, and territories; federal-only or coastal adapters)`;
}
