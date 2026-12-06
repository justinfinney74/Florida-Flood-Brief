import { NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const runtime = "nodejs";

function authorized(req: Request): boolean {
  const expected = process.env.ADMIN_PASSWORD?.trim() || "justin-flood-admin";
  const header = req.headers.get("x-admin-password") ?? "";
  return header === expected;
}

export async function GET(req: Request) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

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

  const leads = rows.map((r) => {
    let floodZone: string | null = null;
    try {
      const report = JSON.parse(r.report_json) as { preview?: { floodZoneLabel?: string } };
      floodZone = report.preview?.floodZoneLabel ?? null;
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

  return NextResponse.json({ leads });
}
