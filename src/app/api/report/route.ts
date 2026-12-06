import { NextResponse } from "next/server";
import { z } from "zod";
import { buildRiskReport } from "@/lib/report";
import { saveSearch } from "@/lib/store";

export const runtime = "nodejs";

const bodySchema = z.object({
  address: z.string().min(5).max(300),
});

export async function POST(req: Request) {
  try {
    const { address } = bodySchema.parse(await req.json());
    const report = await buildRiskReport(address);
    const { searchId, reportToken } = await saveSearch(report);

    return NextResponse.json({
      searchId,
      reportToken,
      preview: {
        address: report.geocode.address,
        lat: report.geocode.lat,
        lng: report.geocode.lng,
        floodZoneLabel: report.preview.floodZoneLabel,
        elevationFt: report.preview.elevationFt,
        sfha: report.preview.sfha,
        regionCode: report.regionCode,
      },
      storage: process.env.DATABASE_URL?.trim() ? "postgres" : "memory-token",
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Report failed";
    const status = message.includes("geocode") || message.includes("Phase 1") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
