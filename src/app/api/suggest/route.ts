import { NextResponse } from "next/server";
import { suggestAddresses } from "@/lib/data/geocode";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";
  if (q.length < 4) return NextResponse.json({ suggestions: [] });
  try {
    const suggestions = await suggestAddresses(q);
    return NextResponse.json({ suggestions });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Suggest failed", suggestions: [] },
      { status: 500 },
    );
  }
}
