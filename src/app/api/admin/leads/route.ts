import { NextResponse } from "next/server";
import { listLeads } from "@/lib/store";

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

  const leads = await listLeads();
  return NextResponse.json({
    leads,
    storage: process.env.DATABASE_URL?.trim() ? "postgres" : "memory-token",
  });
}
