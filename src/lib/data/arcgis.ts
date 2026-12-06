export async function queryArcGisPoint<T extends Record<string, unknown>>(
  url: string,
  lat: number,
  lng: number,
): Promise<T | null> {
  const endpoint = new URL(url);
  endpoint.searchParams.set("geometry", `${lng},${lat}`);
  endpoint.searchParams.set("geometryType", "esriGeometryPoint");
  endpoint.searchParams.set("inSR", "4326");
  endpoint.searchParams.set("spatialRel", "esriSpatialRelIntersects");
  endpoint.searchParams.set("outFields", "*");
  endpoint.searchParams.set("returnGeometry", "false");
  endpoint.searchParams.set("resultRecordCount", "1");
  endpoint.searchParams.set("f", "json");

  const res = await fetch(endpoint.toString(), { next: { revalidate: 86400 } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = (await res.json()) as {
    error?: { message?: string };
    features?: Array<{ attributes: T }>;
  };
  if (json.error?.message) throw new Error(json.error.message);
  return json.features?.[0]?.attributes ?? null;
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
