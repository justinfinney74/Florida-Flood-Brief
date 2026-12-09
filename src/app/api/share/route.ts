import { NextResponse } from "next/server";
import { z } from "zod";
import { createBriefShare, verifyReportToken } from "@/lib/store";
import type { RiskReport } from "@/lib/types";

export const runtime = "nodejs";

const bodySchema = z.object({
  searchId: z.string().min(4).max(80).optional().nullable(),
  reportToken: z.string().min(10).optional().nullable(),
  report: z.custom<RiskReport>().optional(),
});

/**
 * Mint a clean client-facing URL for one property brief (TASK-QUEUE #9).
 * Does not expose the full app shell — share page is `/b/[id]` only.
 */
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

    const { shareId, path } = await createBriefShare({
      report,
      searchId: body.searchId,
    });

    const origin = new URL(req.url).origin;
    return NextResponse.json({
      shareId,
      path,
      url: `${origin}${path}`,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Share failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
