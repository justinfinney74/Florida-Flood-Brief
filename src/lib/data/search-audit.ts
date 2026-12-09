/**
 * Audit log of every search run — what was pulled and when (TASK-QUEUE #13).
 */

import { sql } from "../db";
import { newId } from "../id";
import type { RiskReport } from "../types";

export type SearchAuditEntry = {
  id: string;
  searchId: string | null;
  address: string;
  regionCode: string | null;
  county: string | null;
  pulled: string[];
  createdAt: string;
};

type Bucket = { entries: SearchAuditEntry[] };

const g = globalThis as typeof globalThis & {
  __pfcSearchAudit?: Bucket;
};

function memoryBucket(): Bucket {
  if (!g.__pfcSearchAudit) g.__pfcSearchAudit = { entries: [] };
  return g.__pfcSearchAudit;
}

function pulledFromReport(report: RiskReport): string[] {
  const out: string[] = ["geocode"];
  const push = (id: string, status?: string) => {
    if (status && status !== "skipped") out.push(`${id}:${status}`);
  };
  push("flood", report.floodZone.status);
  push("elevation", report.elevation.status);
  push("evac", report.evacuation.status);
  push("surge", report.surge.status);
  push("hazards", report.hazards?.status);
  push("parcelTax", report.parcelTax?.status);
  push("propertyHistory", report.propertyHistory?.status);
  push("premium", report.premium?.status);
  push("hoi", report.homeowners?.status);
  push("mortgage", report.mortgage?.status);
  push("listing", report.listing?.status);
  push("closing", report.closingCosts?.status);
  push("utilities", report.utilities?.status);
  return out;
}

export async function recordSearchAudit(input: {
  searchId: string | null;
  report: RiskReport;
}): Promise<void> {
  const entry: SearchAuditEntry = {
    id: newId(),
    searchId: input.searchId,
    address: input.report.geocode.address,
    regionCode: input.report.regionCode ?? null,
    county:
      input.report.parcelTax?.data?.county ??
      input.report.hazards?.data?.county ??
      null,
    pulled: pulledFromReport(input.report),
    createdAt: new Date().toISOString(),
  };

  if (process.env.DATABASE_URL?.trim()) {
    try {
      await sql(
        `INSERT INTO search_audit (id, search_id, address, region_code, county, pulled_json)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          entry.id,
          entry.searchId,
          entry.address,
          entry.regionCode,
          entry.county,
          JSON.stringify(entry.pulled),
        ],
      );
      return;
    } catch {
      // fall through to memory
    }
  }

  const bucket = memoryBucket();
  bucket.entries.unshift(entry);
  if (bucket.entries.length > 500) bucket.entries.length = 500;
}

export async function listSearchAudit(limit = 100): Promise<SearchAuditEntry[]> {
  if (process.env.DATABASE_URL?.trim()) {
    try {
      const rows = await sql<{
        id: string;
        search_id: string | null;
        address: string;
        region_code: string | null;
        county: string | null;
        pulled_json: string;
        created_at: string;
      }>(
        `SELECT id, search_id, address, region_code, county, pulled_json, created_at
         FROM search_audit
         ORDER BY created_at DESC
         LIMIT $1`,
        [limit],
      );
      return rows.map((r) => ({
        id: r.id,
        searchId: r.search_id,
        address: r.address,
        regionCode: r.region_code,
        county: r.county,
        pulled: JSON.parse(r.pulled_json) as string[],
        createdAt: r.created_at,
      }));
    } catch {
      // fall through
    }
  }
  return memoryBucket().entries.slice(0, limit);
}
