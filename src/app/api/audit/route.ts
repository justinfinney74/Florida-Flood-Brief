import { NextResponse } from "next/server";
import { listSearchAudit } from "@/lib/data/search-audit";

export const runtime = "nodejs";

/**
 * Search audit log for client accountability (TASK-QUEUE #13).
 * Protect with ADMIN_PASSWORD when set (Bearer or ?key=).
 */
export async function GET(req: Request) {
  const admin = process.env.ADMIN_PASSWORD?.trim();
  if (admin) {
    const url = new URL(req.url);
    const key =
      url.searchParams.get("key") ||
      req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
      "";
    if (key !== admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const limit = Math.min(
    200,
    Math.max(1, Number(new URL(req.url).searchParams.get("limit") || 50)),
  );
  const entries = await listSearchAudit(limit);
  return NextResponse.json({ entries, count: entries.length });
}
