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

type MemoryBag = {
  searches: Map<string, SearchRecord>;
  leads: Map<string, LeadRecord>;
};

function memory(): MemoryBag {
  const g = globalThis as typeof globalThis & { __justinFloodStore?: MemoryBag };
  if (!g.__justinFloodStore) {
    g.__justinFloodStore = { searches: new Map(), leads: new Map() };
  }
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

export async function unlockSearch(input: {
  searchId: string;
  reportToken?: string | null;
  name: string;
  email: string;
  phone?: string | null;
}): Promise<{ report: RiskReport } | { error: string }> {
  const leadId = newId();
  const createdAt = new Date().toISOString();
  let report: RiskReport | null = null;
  let address = "";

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
        await sql(
          `INSERT INTO leads (id, name, email, phone) VALUES ($1, $2, $3, $4)`,
          [leadId, input.name, input.email, input.phone ?? null],
        );
        await sql(`UPDATE searches SET lead_id = $1, unlocked = TRUE WHERE id = $2`, [
          leadId,
          input.searchId,
        ]);
        return { report };
      }
    } catch {
      // fall through
    }
  }

  const mem = memory().searches.get(input.searchId);
  if (mem) {
    report = mem.report;
    address = mem.address;
  } else if (input.reportToken) {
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

  memory().leads.set(leadId, {
    id: leadId,
    name: input.name,
    email: input.email,
    phone: input.phone ?? null,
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

  return { report };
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
