import { NextResponse } from "next/server";
import { z } from "zod";
import { sql } from "@/lib/db";
import { newId } from "@/lib/id";
import { buildRiskReport } from "@/lib/report";

export const runtime = "nodejs";

const bodySchema = z.object({
  address: z.string().min(5).max(300),
});

export async function POST(req: Request) {
  try {
    const json = await req.json();
    const { address } = bodySchema.parse(json);
    const report = await buildRiskReport(address);
    const id = newId();
    await sql(
      `INSERT INTO searches (id, address, lat, lng, zip, report_json, unlocked)
       VALUES ($1, $2, $3, $4, $5, $6, FALSE)`,
      [
        id,
        report.geocode.address,
        report.geocode.lat,
        report.geocode.lng,
        report.geocode.zip,
        JSON.stringify(report),
      ],
    );

    return NextResponse.json({
      searchId: id,
      preview: {
        address: report.geocode.address,
        lat: report.geocode.lat,
        lng: report.geocode.lng,
        floodZoneLabel: report.preview.floodZoneLabel,
        elevationFt: report.preview.elevationFt,
        sfha: report.preview.sfha,
        regionCode: report.regionCode,
      },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Report failed";
    const status = message.includes("geocode") || message.includes("Phase 1") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
