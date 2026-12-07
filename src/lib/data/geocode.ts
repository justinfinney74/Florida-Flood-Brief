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
        return {
          address: f.place_name,
          lng: f.center[0],
          lat: f.center[1],
          zip,
          city: place,
          state: region?.short_code?.replace("US-", "") ?? state.code,
          provider: "mapbox" as const,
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
  const match = await geocodeCensus(withState);
  return match && inEnabledMarket(match.lat, match.lng, match.state) ? [match] : [];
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
  return null;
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
  ];
  const out = [address];
  let expanded = address;
  for (const [re, full] of expansions) {
    expanded = expanded.replace(re, full);
  }
  if (expanded !== address) out.push(expanded);
  return out;
}

async function geocodeCensus(address: string): Promise<GeocodeResult | null> {
  const url = new URL("https://geocoding.geo.census.gov/geocoder/locations/onelineaddress");
  url.searchParams.set("address", address);
  url.searchParams.set("benchmark", "Public_AR_Current");
  url.searchParams.set("format", "json");
  const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    result?: {
      addressMatches?: Array<{
        matchedAddress: string;
        coordinates: { x: number; y: number };
        addressComponents: { zip?: string; city?: string; state?: string };
      }>;
    };
  };
  const hit = json.result?.addressMatches?.[0];
  if (!hit) return null;
  return {
    address: hit.matchedAddress,
    lat: hit.coordinates.y,
    lng: hit.coordinates.x,
    zip: hit.addressComponents.zip ?? null,
    city: hit.addressComponents.city ?? null,
    state: hit.addressComponents.state ?? nationalConfig.defaultStateCode,
    provider: "census",
  };
}

export function marketLabel(): string {
  const n = getEnabledStates().length;
  return `enabled US markets (${n} of 56 — states, DC, and territories; federal-only or coastal adapters)`;
}
