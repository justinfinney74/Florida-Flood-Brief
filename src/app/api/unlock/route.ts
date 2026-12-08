import { NextResponse } from "next/server";
import { z } from "zod";
import { notifyJustinLead } from "@/lib/email";
import { unlockSearch } from "@/lib/store";

export const runtime = "nodejs";

const bodySchema = z.object({
  searchId: z.string().uuid(),
  reportToken: z.string().min(10).optional().nullable(),
  name: z.string().min(1).max(120),
  email: z.string().email().max(200),
  phone: z.string().max(40).optional().nullable(),
});

export async function POST(req: Request) {
  try {
    const body = bodySchema.parse(await req.json());
    const result = await unlockSearch({
      searchId: body.searchId,
      reportToken: body.reportToken,
      name: body.name.trim(),
      email: body.email.trim().toLowerCase(),
      phone: body.phone?.trim() || null,
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: 404 });
    }

    const notify = await notifyJustinLead({
      name: body.name,
      email: body.email,
      phone: body.phone,
      address: result.report.geocode.address,
      searchId: body.searchId,
      floodZone: result.report.preview?.floodZoneLabel,
    });

    return NextResponse.json({
      unlocked: true,
      report: result.report,
      storage: result.storage,
      emailNotify: notify,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unlock failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
