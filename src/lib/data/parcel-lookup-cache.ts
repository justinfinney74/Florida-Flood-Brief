/**
 * In-process cache for repeat address / parcel tax lookups (TASK-QUEUE #5).
 * Saves county GIS / tax-collector volume on warm instances. TTL keeps
 * auto-update fresh enough for the brief; cold starts miss and re-fetch.
 */

import type { ParcelTaxRecord, SourceResult } from "../types";

type Entry = {
  expiresAt: number;
  value: SourceResult<ParcelTaxRecord>;
};

const g = globalThis as typeof globalThis & {
  __pfcParcelTaxCache?: Map<string, Entry>;
};

function store(): Map<string, Entry> {
  if (!g.__pfcParcelTaxCache) g.__pfcParcelTaxCache = new Map();
  return g.__pfcParcelTaxCache;
}

const DEFAULT_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export function parcelTaxCacheKey(input: {
  regionCode: string;
  address: string;
  lat: number;
  lng: number;
}): string {
  const addr = input.address.trim().toUpperCase().replace(/\s+/g, " ");
  return `${input.regionCode}|${addr}|${input.lat.toFixed(5)}|${input.lng.toFixed(5)}`;
}

export function getCachedParcelTax(key: string): SourceResult<ParcelTaxRecord> | null {
  const e = store().get(key);
  if (!e) return null;
  if (Date.now() >= e.expiresAt) {
    store().delete(key);
    return null;
  }
  return e.value;
}

export function setCachedParcelTax(
  key: string,
  value: SourceResult<ParcelTaxRecord>,
  ttlMs = Number(process.env.PARCEL_TAX_CACHE_TTL_MS || DEFAULT_TTL_MS),
): void {
  store().set(key, { value, expiresAt: Date.now() + Math.max(60_000, ttlMs) });
}
