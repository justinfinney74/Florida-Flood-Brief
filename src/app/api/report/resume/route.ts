import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyReportToken } from "@/lib/store";

export const runtime = "nodejs";

const querySchema = z.object({
  searchId: z.string().uuid(),
  reportToken: z.string().min(10),
});

/**
 * Resume a soft-preview session from a client-held reportToken after refresh.
 * Does not unlock or create a lead.
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const parsed = querySchema.parse({
      searchId: url.searchParams.get("searchId"),
      reportToken: url.searchParams.get("reportToken"),
    });

    const verified = verifyReportToken(parsed.reportToken);
    if (!verified || verified.searchId !== parsed.searchId) {
      return NextResponse.json({ error: "Invalid or expired report token" }, { status: 404 });
    }

    const report = verified.report;
    const sourceNotes = [
      report.claims.status === "unavailable"
        ? report.claims.note || "NFIP claims sample unavailable for this run."
        : null,
      report.evacuation.status === "unavailable"
        ? report.evacuation.note || "Evacuation layer unavailable for this parcel."
        : null,
      report.surge.status === "unavailable" || report.surge.status === "skipped"
        ? report.surge.note || null
        : null,
    ].filter((n): n is string => Boolean(n));

    return NextResponse.json({
      searchId: parsed.searchId,
      reportToken: parsed.reportToken,
      preview: {
        address: report.geocode.address,
        lat: report.geocode.lat,
        lng: report.geocode.lng,
        floodZoneLabel: report.preview.floodZoneLabel,
        elevationFt: report.preview.elevationFt,
        sfha: report.preview.sfha,
        regionCode: report.regionCode,
        sourceNotes,
      },
      storage: process.env.DATABASE_URL?.trim() ? "postgres" : "memory-token",
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Resume failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
