/** CMPDD and a few county hosts present incomplete TLS chains; allow opt-in insecure GET. */
export async function fetchArcGisJson<T>(
  url: string,
  opts?: { insecureTls?: boolean },
): Promise<T> {
  if (opts?.insecureTls) {
    const https = await import("node:https");
    return new Promise<T>((resolve, reject) => {
      const req = https.get(
        url,
        { rejectUnauthorized: false, headers: { Accept: "application/json" } },
        (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (c) => chunks.push(c as Buffer));
          res.on("end", () => {
            try {
              resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")) as T);
            } catch (e) {
              reject(e);
            }
          });
        },
      );
      req.on("error", reject);
    });
  }
  const res = await fetch(url, { next: { revalidate: 86400 } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

export async function queryArcGisPoint<T extends Record<string, unknown>>(
  url: string,
  lat: number,
  lng: number,
  opts?: { insecureTls?: boolean },
): Promise<T | null> {
  // Some state-plane layers miss exact 4326 point intersects; retry with a small buffer.
  const attempts: Array<Record<string, string>> = [
    {},
    { distance: "250", units: "esriSRUnit_Meter" },
    { distance: "2000", units: "esriSRUnit_Meter" },
  ];

  for (const extra of attempts) {
    const endpoint = new URL(url);
    endpoint.searchParams.set("geometry", `${lng},${lat}`);
    endpoint.searchParams.set("geometryType", "esriGeometryPoint");
    endpoint.searchParams.set("inSR", "4326");
    endpoint.searchParams.set("spatialRel", "esriSpatialRelIntersects");
    endpoint.searchParams.set("outFields", "*");
    endpoint.searchParams.set("returnGeometry", "false");
    endpoint.searchParams.set("resultRecordCount", "1");
    endpoint.searchParams.set("f", "json");
    for (const [k, v] of Object.entries(extra)) {
      endpoint.searchParams.set(k, v);
    }

    try {
      const json = await fetchArcGisJson<{
        error?: { message?: string };
        features?: Array<{ attributes: T }>;
      }>(endpoint.toString(), opts);
      if (json.error?.message) {
        if (Object.keys(extra).length > 0) continue;
        throw new Error(json.error.message);
      }
      const attrs = json.features?.[0]?.attributes;
      if (attrs) return attrs;
    } catch (e) {
      if (Object.keys(extra).length > 0) continue;
      throw e;
    }
  }

  return null;
}

/**
 * Small envelope intersect — preferred for large shared regional layers
 * (e.g. FL_Parcels) where bare point queries often stall/timeout.
 */
export async function queryArcGisEnvelope<T extends Record<string, unknown>>(
  url: string,
  lat: number,
  lng: number,
  opts?: {
    insecureTls?: boolean;
    /** Degrees pad; default ~40m at mid-latitudes. */
    padDeg?: number;
    outFields?: string;
    where?: string;
    resultRecordCount?: number;
    orderByFields?: string;
    timeoutMs?: number;
  },
): Promise<T | null> {
  const pad = opts?.padDeg ?? 0.0004;
  const endpoint = new URL(url);
  endpoint.searchParams.set(
    "geometry",
    JSON.stringify({
      xmin: lng - pad,
      ymin: lat - pad,
      xmax: lng + pad,
      ymax: lat + pad,
      spatialReference: { wkid: 4326 },
    }),
  );
  endpoint.searchParams.set("geometryType", "esriGeometryEnvelope");
  endpoint.searchParams.set("inSR", "4326");
  endpoint.searchParams.set("spatialRel", "esriSpatialRelIntersects");
  if (opts?.where) endpoint.searchParams.set("where", opts.where);
  endpoint.searchParams.set("outFields", opts?.outFields ?? "*");
  endpoint.searchParams.set("returnGeometry", "false");
  endpoint.searchParams.set(
    "resultRecordCount",
    String(opts?.resultRecordCount ?? 5),
  );
  if (opts?.orderByFields) {
    endpoint.searchParams.set("orderByFields", opts.orderByFields);
  }
  endpoint.searchParams.set("f", "json");

  try {
    if (opts?.timeoutMs != null) {
      const res = await fetch(endpoint.toString(), {
        next: { revalidate: 86400 },
        signal: AbortSignal.timeout(opts.timeoutMs),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as {
        error?: { message?: string };
        features?: Array<{ attributes: T }>;
      };
      if (json.error?.message) return null;
      return json.features?.[0]?.attributes ?? null;
    }
    const json = await fetchArcGisJson<{
      error?: { message?: string };
      features?: Array<{ attributes: T }>;
    }>(endpoint.toString(), opts);
    if (json.error?.message) return null;
    return json.features?.[0]?.attributes ?? null;
  } catch {
    return null;
  }
}

export function readAttr(
  attrs: Record<string, unknown> | null | undefined,
  field: string | undefined,
): string | number | null {
  if (!attrs || !field) return null;
  const v = attrs[field];
  if (v == null || v === "") return null;
  if (typeof v === "string" || typeof v === "number") return v;
  return String(v);
}
