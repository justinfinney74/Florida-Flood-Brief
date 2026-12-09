import { NextResponse } from "next/server";
import { z } from "zod";
import { createWatch } from "@/lib/data/saved-search-alerts";
import { verifyReportToken } from "@/lib/store";
import type { RiskReport } from "@/lib/types";

export const runtime = "nodejs";

const bodySchema = z.object({
  email: z.string().email().max(200),
  reportToken: z.string().min(10).optional().nullable(),
  report: z.custom<RiskReport>().optional(),
});

/** Watch a property for ownership/tax public-record changes (TASK-QUEUE #11). */
export async function POST(req: Request) {
  try {
    const body = bodySchema.parse(await req.json());
    let report = body.report ?? null;
    if (!report && body.reportToken) {
      const verified = verifyReportToken(body.reportToken);
      if (!verified) {
        return NextResponse.json({ error: "Invalid report token" }, { status: 400 });
      }
      report = verified.report;
    }
    if (!report) {
      return NextResponse.json({ error: "report or reportToken required" }, { status: 400 });
    }
    const { watchId } = await createWatch({ email: body.email, report });
    return NextResponse.json({
      ok: true,
      watchId,
      message:
        "Watch saved. We’ll flag ownership/tax public-record changes when this address is looked up again.",
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Watch failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
