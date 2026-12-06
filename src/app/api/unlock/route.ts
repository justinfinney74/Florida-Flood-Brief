import { NextResponse } from "next/server";
import { z } from "zod";
import { sql } from "@/lib/db";
import { notifyJustinLead } from "@/lib/email";
import { newId } from "@/lib/id";
import type { RiskReport } from "@/lib/types";

export const runtime = "nodejs";

const bodySchema = z.object({
  searchId: z.string().uuid(),
  name: z.string().min(1).max(120),
  email: z.string().email().max(200),
  phone: z.string().max(40).optional().nullable(),
});

export async function POST(req: Request) {
  try {
    const { searchId, name, email, phone } = bodySchema.parse(await req.json());

    const rows = await sql<{
      id: string;
      address: string;
      report_json: string;
      unlocked: boolean;
    }>("SELECT id, address, report_json, unlocked FROM searches WHERE id = $1", [searchId]);

    const search = rows[0];
    if (!search) {
      return NextResponse.json({ error: "Search not found" }, { status: 404 });
    }

    const leadId = newId();
    await sql(
      `INSERT INTO leads (id, name, email, phone) VALUES ($1, $2, $3, $4)`,
      [leadId, name.trim(), email.trim().toLowerCase(), phone?.trim() || null],
    );
    await sql(`UPDATE searches SET lead_id = $1, unlocked = TRUE WHERE id = $2`, [
      leadId,
      searchId,
    ]);

    const report = JSON.parse(search.report_json) as RiskReport;
    const notify = await notifyJustinLead({
      name,
      email,
      phone,
      address: search.address,
      searchId,
      floodZone: report.preview?.floodZoneLabel,
    });

    return NextResponse.json({
      unlocked: true,
      report,
      emailNotify: notify,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unlock failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
