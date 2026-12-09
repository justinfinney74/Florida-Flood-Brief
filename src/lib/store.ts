import { createHmac, timingSafeEqual } from "node:crypto";
import { sql } from "./db";
import { newId } from "./id";
import type { RiskReport } from "./types";

type LeadRecord = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  createdAt: string;
};

type SearchRecord = {
  id: string;
  leadId: string | null;
  address: string;
  lat: number;
  lng: number;
  zip: string | null;
  report: RiskReport;
  unlocked: boolean;
  createdAt: string;
};

type ShareRecord = {
  id: string;
  searchId: string | null;
  address: string;
  report: RiskReport;
  createdAt: string;
};

type MemoryBag = {
  searches: Map<string, SearchRecord>;
  leads: Map<string, LeadRecord>;
  shares: Map<string, ShareRecord>;
};

function memory(): MemoryBag {
  const g = globalThis as typeof globalThis & { __justinFloodStore?: MemoryBag };
  if (!g.__justinFloodStore) {
    g.__justinFloodStore = {
      searches: new Map(),
      leads: new Map(),
      shares: new Map(),
    };
  }
  if (!g.__justinFloodStore.shares) g.__justinFloodStore.shares = new Map();
  return g.__justinFloodStore;
}

function hasPostgres(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

function tokenSecret(): string {
  return (
    process.env.REPORT_TOKEN_SECRET?.trim() ||
    process.env.ADMIN_PASSWORD?.trim() ||
    "justin-flood-demo-secret"
  );
}

/** Client-held token so unlock survives serverless cold starts without Postgres. */
export function mintReportToken(searchId: string, report: RiskReport): string {
  const payload = Buffer.from(
    JSON.stringify({ searchId, report }),
    "utf8",
  ).toString("base64url");
  const sig = createHmac("sha256", tokenSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyReportToken(
  token: string,
): { searchId: string; report: RiskReport } | null {
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = createHmac("sha256", tokenSecret()).update(payload).digest("base64url");
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  } catch {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      searchId: string;
      report: RiskReport;
    };
    if (!parsed.searchId || !parsed.report) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function saveSearch(report: RiskReport): Promise<{
  searchId: string;
  reportToken: string;
}> {
  const searchId = newId();
  const createdAt = new Date().toISOString();
  const reportToken = mintReportToken(searchId, report);

  if (hasPostgres()) {
    try {
      await sql(
        `INSERT INTO searches (id, address, lat, lng, zip, report_json, unlocked)
         VALUES ($1, $2, $3, $4, $5, $6, FALSE)`,
        [
          searchId,
          report.geocode.address,
          report.geocode.lat,
          report.geocode.lng,
          report.geocode.zip,
          JSON.stringify(report),
        ],
      );
      return { searchId, reportToken };
    } catch {
      // fall through to memory
    }
  }

  memory().searches.set(searchId, {
    id: searchId,
    leadId: null,
    address: report.geocode.address,
    lat: report.geocode.lat,
    lng: report.geocode.lng,
    zip: report.geocode.zip,
    report,
    unlocked: false,
    createdAt,
  });
  return { searchId, reportToken };
}

/**
 * Unlock a brief: persist lead + searched address as the primary record.
 * When DATABASE_URL is set, Postgres (`leads` + `searches`) is authoritative —
 * including when the report is recovered from a client-held reportToken after a
 * cold start. Memory is only a fallback when Postgres is unavailable.
 */
export async function unlockSearch(input: {
  searchId: string;
  reportToken?: string | null;
  name: string;
  email: string;
  phone?: string | null;
}): Promise<
  | { report: RiskReport; storage: "postgres" | "memory-token" }
  | { error: string }
> {
  const leadId = newId();
  const createdAt = new Date().toISOString();
  const email = input.email.trim().toLowerCase();

  // Resolve report + address from Postgres, memory, or signed token.
  let report: RiskReport | null = null;
  let address = "";
  let fromPostgresRow = false;

  if (hasPostgres()) {
    try {
      const rows = await sql<{
        id: string;
        address: string;
        report_json: string;
      }>("SELECT id, address, report_json FROM searches WHERE id = $1", [input.searchId]);
      if (rows[0]) {
        report = JSON.parse(rows[0].report_json) as RiskReport;
        address = rows[0].address;
        fromPostgresRow = true;
      }
    } catch {
      // continue to token/memory
    }
  }

  const mem = memory().searches.get(input.searchId);
  if (!report && mem) {
    report = mem.report;
    address = mem.address;
  }
  if (!report && input.reportToken) {
    const verified = verifyReportToken(input.reportToken);
    if (!verified || verified.searchId !== input.searchId) {
      return { error: "Invalid or expired report token" };
    }
    report = verified.report;
    address = verified.report.geocode.address;
  }
  if (!report) {
    return { error: "Search not found" };
  }

  // Primary: durable Postgres write (upsert search if only the token survived).
  if (hasPostgres()) {
    try {
      await sql(
        `INSERT INTO leads (id, name, email, phone) VALUES ($1, $2, $3, $4)`,
        [leadId, input.name.trim(), email, input.phone?.trim() || null],
      );

      if (fromPostgresRow) {
        await sql(`UPDATE searches SET lead_id = $1, unlocked = TRUE WHERE id = $2`, [
          leadId,
          input.searchId,
        ]);
      } else {
        await sql(
          `INSERT INTO searches (id, lead_id, address, lat, lng, zip, report_json, unlocked)
           VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
           ON CONFLICT (id) DO UPDATE SET
             lead_id = EXCLUDED.lead_id,
             unlocked = TRUE,
             address = EXCLUDED.address,
             lat = EXCLUDED.lat,
             lng = EXCLUDED.lng,
             zip = EXCLUDED.zip,
             report_json = EXCLUDED.report_json`,
          [
            input.searchId,
            leadId,
            address,
            report.geocode.lat,
            report.geocode.lng,
            report.geocode.zip,
            JSON.stringify(report),
          ],
        );
      }

      // Mirror into memory for same-instance admin reads.
      memory().leads.set(leadId, {
        id: leadId,
        name: input.name.trim(),
        email,
        phone: input.phone?.trim() || null,
        createdAt,
      });
      memory().searches.set(input.searchId, {
        id: input.searchId,
        leadId,
        address,
        lat: report.geocode.lat,
        lng: report.geocode.lng,
        zip: report.geocode.zip,
        report,
        unlocked: true,
        createdAt: mem?.createdAt ?? createdAt,
      });

      return { report, storage: "postgres" };
    } catch {
      // Fall through to memory-token only if Postgres write fails.
    }
  }

  memory().leads.set(leadId, {
    id: leadId,
    name: input.name.trim(),
    email,
    phone: input.phone?.trim() || null,
    createdAt,
  });
  memory().searches.set(input.searchId, {
    id: input.searchId,
    leadId,
    address,
    lat: report.geocode.lat,
    lng: report.geocode.lng,
    zip: report.geocode.zip,
    report,
    unlocked: true,
    createdAt: mem?.createdAt ?? createdAt,
  });

  return { report, storage: "memory-token" };
}

/**
 * Privacy deletion: remove lead rows matching email and detach them from
 * searches; record an audit row in deletion_requests when Postgres is available.
 */
export async function requestLeadDeletion(input: {
  email: string;
  name?: string | null;
  reason?: string | null;
}): Promise<{
  storage: "postgres" | "memory-token";
  leadsDeleted: number;
  searchesUpdated: number;
  requestId: string;
}> {
  const email = input.email.trim().toLowerCase();
  const requestId = newId();
  let leadsDeleted = 0;
  let searchesUpdated = 0;

  if (hasPostgres()) {
    try {
      const leads = await sql<{ id: string }>(
        `SELECT id FROM leads WHERE lower(email) = lower($1)`,
        [email],
      );
      const leadIds = leads.map((l) => l.id);
      leadsDeleted = leadIds.length;

      if (leadIds.length) {
        const updated = await sql<{ id: string }>(
          `UPDATE searches SET lead_id = NULL
           WHERE lead_id = ANY($1::text[])
           RETURNING id`,
          [leadIds],
        );
        searchesUpdated = updated.length;
        await sql(`DELETE FROM leads WHERE id = ANY($1::text[])`, [leadIds]);
      }

      await sql(
        `INSERT INTO deletion_requests
           (id, email, name, reason, status, leads_deleted, searches_updated)
         VALUES ($1, $2, $3, $4, 'completed', $5, $6)`,
        [
          requestId,
          email,
          input.name?.trim() || null,
          input.reason?.trim() || null,
          leadsDeleted,
          searchesUpdated,
        ],
      );

      // Clear matching memory mirrors
      for (const [id, lead] of [...memory().leads.entries()]) {
        if (lead.email.toLowerCase() === email) memory().leads.delete(id);
      }
      for (const s of memory().searches.values()) {
        if (s.leadId && !memory().leads.has(s.leadId)) {
          s.leadId = null;
        }
      }

      return { storage: "postgres", leadsDeleted, searchesUpdated, requestId };
    } catch {
      // fall through to memory-only
    }
  }

  for (const [id, lead] of [...memory().leads.entries()]) {
    if (lead.email.toLowerCase() === email) {
      memory().leads.delete(id);
      leadsDeleted += 1;
    }
  }
  for (const s of memory().searches.values()) {
    if (s.leadId && !memory().leads.has(s.leadId)) {
      s.leadId = null;
      searchesUpdated += 1;
    }
  }

  return {
    storage: "memory-token",
    leadsDeleted,
    searchesUpdated,
    requestId,
  };
}

/** Create a client-facing shareable brief (TASK-QUEUE #9). */
export async function createBriefShare(input: {
  report: RiskReport;
  searchId?: string | null;
}): Promise<{ shareId: string; path: string }> {
  const shareId = newId().replace(/-/g, "").slice(0, 16);
  const createdAt = new Date().toISOString();
  const address = input.report.geocode.address;

  if (hasPostgres()) {
    try {
      await sql(
        `INSERT INTO brief_shares (id, search_id, address, report_json)
         VALUES ($1, $2, $3, $4)`,
        [
          shareId,
          input.searchId ?? null,
          address,
          JSON.stringify(input.report),
        ],
      );
      return { shareId, path: `/b/${shareId}` };
    } catch {
      // fall through to memory
    }
  }

  memory().shares.set(shareId, {
    id: shareId,
    searchId: input.searchId ?? null,
    address,
    report: input.report,
    createdAt,
  });
  return { shareId, path: `/b/${shareId}` };
}

export async function getBriefShare(
  shareId: string,
): Promise<{ report: RiskReport; address: string; createdAt: string } | null> {
  const id = shareId.trim();
  if (!id) return null;

  if (hasPostgres()) {
    try {
      const rows = await sql<{
        address: string;
        report_json: string;
        created_at: string;
      }>(
        `SELECT address, report_json, created_at FROM brief_shares WHERE id = $1`,
        [id],
      );
      if (rows[0]) {
        return {
          address: rows[0].address,
          report: JSON.parse(rows[0].report_json) as RiskReport,
          createdAt: rows[0].created_at,
        };
      }
    } catch {
      // fall through
    }
  }

  const mem = memory().shares.get(id);
  if (!mem) return null;
  return {
    report: mem.report,
    address: mem.address,
    createdAt: mem.createdAt,
  };
}

export async function listLeads(): Promise<
  Array<{
    searchId: string;
    address: string;
    lat: number;
    lng: number;
    zip: string | null;
    unlocked: boolean;
    createdAt: string;
    name: string | null;
    email: string | null;
    phone: string | null;
    floodZone: string | null;
  }>
> {
  if (hasPostgres()) {
    try {
      const rows = await sql<{
        search_id: string;
        address: string;
        lat: number;
        lng: number;
        zip: string | null;
        unlocked: boolean;
        created_at: string;
        name: string | null;
        email: string | null;
        phone: string | null;
        report_json: string;
      }>(
        `SELECT s.id AS search_id, s.address, s.lat, s.lng, s.zip, s.unlocked, s.created_at,
                l.name, l.email, l.phone, s.report_json
         FROM searches s
         LEFT JOIN leads l ON l.id = s.lead_id
         ORDER BY s.created_at DESC
         LIMIT 200`,
      );
      return rows.map((r) => {
        let floodZone: string | null = null;
        try {
          floodZone = (JSON.parse(r.report_json) as RiskReport).preview?.floodZoneLabel ?? null;
        } catch {
          // ignore
        }
        return {
          searchId: r.search_id,
          address: r.address,
          lat: r.lat,
          lng: r.lng,
          zip: r.zip,
          unlocked: r.unlocked,
          createdAt: r.created_at,
          name: r.name,
          email: r.email,
          phone: r.phone,
          floodZone,
        };
      });
    } catch {
      // fall through to memory
    }
  }

  const out = [];
  for (const s of memory().searches.values()) {
    const lead = s.leadId ? memory().leads.get(s.leadId) : null;
    out.push({
      searchId: s.id,
      address: s.address,
      lat: s.lat,
      lng: s.lng,
      zip: s.zip,
      unlocked: s.unlocked,
      createdAt: s.createdAt,
      name: lead?.name ?? null,
      email: lead?.email ?? null,
      phone: lead?.phone ?? null,
      floodZone: s.report.preview?.floodZoneLabel ?? null,
    });
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
