import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { FloodZoneData, SourceResult } from "../types";

const execFileAsync = promisify(execFile);

const NFHL =
  "https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28/query";

type NfhlAttrs = {
  FLD_ZONE?: string;
  ZONE_SUBTY?: string;
  SFHA_TF?: string;
  STATIC_BFE?: number;
};

function buildNfhlUrl(lat: number, lng: number): string {
  const url = new URL(NFHL);
  url.searchParams.set("geometry", `${lng},${lat}`);
  url.searchParams.set("geometryType", "esriGeometryPoint");
  url.searchParams.set("inSR", "4326");
  url.searchParams.set("spatialRel", "esriSpatialRelIntersects");
  url.searchParams.set("outFields", "FLD_ZONE,ZONE_SUBTY,SFHA_TF,STATIC_BFE");
  url.searchParams.set("returnGeometry", "false");
  url.searchParams.set("f", "json");
  return url.toString();
}

function parseNfhlPayload(json: {
  error?: { message?: string; code?: number };
  features?: Array<{ attributes: NfhlAttrs }>;
}): SourceResult<FloodZoneData> | null {
  if (json.error?.message) {
    return {
      status: "unavailable",
      source: "FEMA NFHL (public ArcGIS)",
      note: `NFHL error: ${json.error.message}`,
    };
  }
  const attrs = json.features?.[0]?.attributes;
  if (!attrs?.FLD_ZONE) {
    return {
      status: "unavailable",
      source: "FEMA NFHL (public ArcGIS)",
      note: "No flood hazard polygon returned for this point.",
    };
  }
  const bfe = attrs.STATIC_BFE;
  return {
    status: "ok",
    source: "FEMA National Flood Hazard Layer (NFHL) MapServer layer 28",
    data: {
      fldZone: attrs.FLD_ZONE,
      zoneSubtype:
        attrs.ZONE_SUBTY && attrs.ZONE_SUBTY !== "Null" ? attrs.ZONE_SUBTY : null,
      sfha: attrs.SFHA_TF === "T",
      staticBfe: bfe != null && bfe > -9000 ? bfe : null,
    },
  };
}

function formatFetchCause(err: unknown): string {
  if (!(err instanceof Error)) return "Request failed";
  const cause = (err as Error & { cause?: { code?: string; message?: string } })
    .cause;
  if (cause?.code) {
    return `${err.message} (${cause.code}${cause.message ? `: ${cause.message}` : ""})`;
  }
  return err.message || "Request failed";
}

async function sleep(ms: number): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

async function fetchNfhlJson(
  url: string,
): Promise<{ json: unknown } | { error: string }> {
  let lastError = "Request failed";
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) {
        lastError = `HTTP ${res.status}`;
        await sleep(200 * (attempt + 1));
        continue;
      }
      return { json: await res.json() };
    } catch (e) {
      lastError = formatFetchCause(e);
      await sleep(250 * (attempt + 1));
    }
  }
  return { error: lastError };
}

/** Node TLS to hazards.fema.gov often ECONNRESET/connect-timeout; curl --http1.1 is more reliable. */
async function curlNfhlJson(
  lat: number,
  lng: number,
): Promise<{ json: unknown } | { error: string }> {
  try {
    const { stdout } = await execFileAsync(
      "curl",
      [
        "-sS",
        "--http1.1",
        "-m",
        "25",
        "-G",
        NFHL,
        "--data-urlencode",
        `geometry=${lng},${lat}`,
        "--data-urlencode",
        "geometryType=esriGeometryPoint",
        "--data-urlencode",
        "inSR=4326",
        "--data-urlencode",
        "spatialRel=esriSpatialRelIntersects",
        "--data-urlencode",
        "outFields=FLD_ZONE,ZONE_SUBTY,SFHA_TF,STATIC_BFE",
        "--data-urlencode",
        "returnGeometry=false",
        "--data-urlencode",
        "f=json",
      ],
      { maxBuffer: 2_000_000 },
    );
    return { json: JSON.parse(stdout) };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "curl NFHL fallback failed",
    };
  }
}

export async function lookupFloodZone(
  lat: number,
  lng: number,
): Promise<SourceResult<FloodZoneData>> {
  const url = buildNfhlUrl(lat, lng);
  const primary = await fetchNfhlJson(url);
  if ("json" in primary) {
    const parsed = parseNfhlPayload(
      primary.json as {
        error?: { message?: string; code?: number };
        features?: Array<{ attributes: NfhlAttrs }>;
      },
    );
    if (parsed) return parsed;
  }

  const viaCurl = await curlNfhlJson(lat, lng);
  if ("json" in viaCurl) {
    const parsed = parseNfhlPayload(
      viaCurl.json as {
        error?: { message?: string; code?: number };
        features?: Array<{ attributes: NfhlAttrs }>;
      },
    );
    if (parsed?.status === "ok") {
      return {
        ...parsed,
        source:
          "FEMA National Flood Hazard Layer (NFHL) MapServer layer 28 via curl HTTP/1.1 fallback",
      };
    }
    if (parsed) return parsed;
  }

  const parts = [
    "json" in primary ? null : primary.error,
    "json" in viaCurl ? null : viaCurl.error,
  ].filter(Boolean);
  return {
    status: "unavailable",
    source: "FEMA NFHL (public ArcGIS)",
    note: parts.length
      ? `Node fetch and curl fallback failed: ${parts.join(" | ")}`
      : "FEMA NFHL unavailable after retries",
  };
}
