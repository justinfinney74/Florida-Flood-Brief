export async function queryArcGisPoint<T extends Record<string, unknown>>(
  url: string,
  lat: number,
  lng: number,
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

    const res = await fetch(endpoint.toString(), { next: { revalidate: 86400 } });
    if (!res.ok) {
      // Buffer retries can fail on some SRIDs — try the next attempt.
      if (Object.keys(extra).length > 0) continue;
      throw new Error(`HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      error?: { message?: string };
      features?: Array<{ attributes: T }>;
    };
    if (json.error?.message) {
      if (Object.keys(extra).length > 0) continue;
      throw new Error(json.error.message);
    }
    const attrs = json.features?.[0]?.attributes;
    if (attrs) return attrs;
  }

  return null;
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
