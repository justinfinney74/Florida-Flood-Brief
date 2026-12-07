import type { ElevationData, SourceResult } from "../types";

export async function lookupElevation(
  lat: number,
  lng: number,
): Promise<SourceResult<ElevationData>> {
  const url = new URL("https://epqs.nationalmap.gov/v1/json");
  url.searchParams.set("x", String(lng));
  url.searchParams.set("y", String(lat));
  url.searchParams.set("wkid", "4326");
  url.searchParams.set("units", "Feet");
  url.searchParams.set("includeDate", "false");

  try {
    const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
    if (!res.ok) {
      return {
        status: "unavailable",
        source: "USGS Elevation Point Query Service",
        note: `HTTP ${res.status}`,
      };
    }
    const json = (await res.json()) as { value?: string | number };
    const elevationFt = Number(json.value);
    if (!Number.isFinite(elevationFt)) {
      return {
        status: "unavailable",
        source: "USGS Elevation Point Query Service",
        note: "No elevation value returned.",
      };
    }
    return {
      status: "ok",
      source: "USGS EPQS (3DEP)",
      data: {
        elevationFt,
        units: "Feet",
        datum: "NAVD88 (approx via USGS EPQS)",
      },
    };
  } catch (e) {
    return {
      status: "unavailable",
      source: "USGS Elevation Point Query Service",
      note: e instanceof Error ? e.message : "Request failed",
    };
  }
}
