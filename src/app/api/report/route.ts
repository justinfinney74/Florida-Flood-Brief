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

    const sourceNotes = [
      report.claims.status === "unavailable"
        ? report.claims.note || "NFIP claims sample unavailable for this run."
        : null,
      report.evacuation.status === "unavailable" || report.evacuation.status === "skipped"
        ? report.evacuation.note || "Evacuation layer unavailable for this parcel."
        : null,
      report.surge.status === "unavailable" || report.surge.status === "skipped"
        ? report.surge.note || null
        : null,
      report.parcelTax &&
      (report.parcelTax.status === "unavailable" || report.parcelTax.status === "skipped") &&
      report.parcelTax.note
        ? report.parcelTax.note
        : null,
      report.listing?.status === "estimated" && report.listing.note
        ? report.listing.note
        : null,
    ].filter((n): n is string => Boolean(n));

    const hazardBands = report.hazards?.data?.bands ?? [];
    const emptyHint = (status: string): string =>
      status === "unavailable" || status === "skipped" ? "not published" : "pending";

    /** Fixed hazard order for strip numbers 3–14 (Cold Wave = 14). */
    const STRIP_HAZARD_IDS = [
      "hurricane",
      "tornado",
      "wildfire",
      "earthquake",
      "hail",
      "heat",
      "coastal_flood",
      "riverine_flood",
      "strong_wind",
      "lightning",
      "landslide",
      "cold_wave",
    ] as const;

    /** Soft-preview strip: everything the unified lookup already prepared. */
    const unifiedSections = [
      {
        id: "flood",
        label: "FEMA flood zone",
        ready: report.floodZone.status === "ok" || report.floodZone.status === "estimated",
        emptyHint: emptyHint(report.floodZone.status),
      },
      {
        id: "evac",
        label: "Evacuation zone",
        ready:
          report.evacuation.status === "ok" || report.evacuation.status === "estimated",
        emptyHint: emptyHint(report.evacuation.status),
      },
      ...STRIP_HAZARD_IDS.map((hid) => {
        const b = hazardBands.find((x) => x.id === hid);
        return {
          id: `hazard-${hid}`,
          label: b?.label ?? hid,
          ready: b
            ? b.status === "ok" || b.status === "estimated"
            : false,
          emptyHint: b ? emptyHint(b.status) : "pending",
        };
      }),
      {
        id: "premium",
        label: "Educational insurance band",
        ready:
          report.premium?.status !== "unavailable" &&
          report.premium?.data?.applicableToParcel !== false &&
          Boolean(report.premium?.data),
        emptyHint:
          report.premium?.data?.applicableToParcel === false ||
          report.premium?.status === "unavailable"
            ? "not applicable"
            : emptyHint(report.premium?.status ?? "skipped"),
      },
      {
        id: "hoi",
        label: "Homeowners Insurance Estimate",
        ready:
          report.homeowners?.status !== "unavailable" &&
          report.homeowners?.data?.applicableToParcel !== false &&
          Boolean(report.homeowners?.data),
        emptyHint:
          report.homeowners?.data?.applicableToParcel === false ||
          report.homeowners?.status === "unavailable"
            ? "not applicable"
            : emptyHint(report.homeowners?.status ?? "skipped"),
      },
      {
        id: "mortgage",
        label: "Mortgage Rates",
        ready:
          report.mortgage?.status !== "unavailable" &&
          report.mortgage?.data?.applicableToParcel !== false &&
          Boolean(report.mortgage?.data),
        emptyHint:
          report.mortgage?.data?.applicableToParcel === false ||
          report.mortgage?.status === "unavailable"
            ? "not applicable"
            : emptyHint(report.mortgage?.status ?? "skipped"),
      },
      {
        id: "homePrice",
        label: "Home Price Estimated Assessed Just Value",
        ready:
          Boolean(report.listing?.data) ||
          Boolean(report.parcelTax?.data?.marketOrJustUsd),
        emptyHint: emptyHint(
          report.listing?.status ?? report.parcelTax?.status ?? "skipped",
        ),
      },
      {
        id: "closing",
        label: "Closing Cost Estimate",
        ready:
          report.closingCosts?.status !== "unavailable" &&
          report.closingCosts?.data?.applicableToParcel !== false &&
          Boolean(report.closingCosts?.data),
        emptyHint:
          report.closingCosts?.data?.applicableToParcel === false ||
          report.closingCosts?.status === "unavailable"
            ? "not applicable"
            : emptyHint(report.closingCosts?.status ?? "skipped"),
      },
      {
        id: "utilities",
        label: "Utility Bill Estimate",
        ready: Boolean(report.utilities?.data),
        emptyHint: emptyHint(report.utilities?.status ?? "skipped"),
      },
      {
        id: "exchange1031",
        label: "1031 notes (educational/example)",
        ready: Boolean(report.exchange1031?.data),
        emptyHint: emptyHint(report.exchange1031?.status ?? "skipped"),
      },
      {
        id: "listing",
        label: "Listing details",
        ready: Boolean(report.listing?.data),
        emptyHint: emptyHint(report.listing?.status ?? "skipped"),
      },
      {
        id: "parcelTax",
        label: "Parcel tax / iMap",
        ready: Boolean(report.parcelTax?.data),
        emptyHint: emptyHint(report.parcelTax?.status ?? "skipped"),
      },
      {
        id: "propertyHistory",
        label: "Property history",
        ready: Boolean(report.propertyHistory?.data?.events?.length),
        emptyHint: emptyHint(report.propertyHistory?.status ?? "skipped"),
      },
    ];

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
        sourceNotes,
        unifiedSections,
        listingPriceUsd: report.listing?.data?.priceUsd ?? null,
        listingPriceSource: report.listing?.data?.priceSource ?? null,
        comparisonPriceUsd: report.listing?.data?.comparisonNotApplicableReason
          ? null
          : (report.listing?.data?.comparisonPriceUsd ?? null),
        comparisonPriceSource: report.listing?.data?.comparisonNotApplicableReason
          ? null
          : (report.listing?.data?.comparisonPriceSource ?? null),
        comparisonNotApplicableReason:
          report.listing?.data?.comparisonNotApplicableReason ?? null,
        lastSalePriceUsd: report.parcelTax?.data?.lastSalePriceUsd ?? null,
        lastSaleDate: report.parcelTax?.data?.lastSaleDate ?? null,
        county:
          report.parcelTax?.data?.county ??
          report.propertyHistory?.data?.county ??
          report.hazards?.data?.county ??
          null,
        hazardComposite: report.hazards?.data
          ? {
              rating: report.hazards.data.compositeRating,
              score: report.hazards.data.compositeScore,
              bandCount: report.hazards.data.bands.length,
            }
          : null,
        mortgageTeaser:
          report.mortgage?.data &&
          report.mortgage.data.applicableToParcel !== false &&
          report.mortgage.status !== "unavailable"
            ? {
                asOfLabel: report.mortgage.data.asOfLabel,
                fixed30: report.mortgage.data.products.find((p) => p.id === "fixed30")
                  ?.rateAprPct,
                fixed15: report.mortgage.data.products.find((p) => p.id === "fixed15")
                  ?.rateAprPct,
              }
            : null,
        mortgageNotApplicableReason:
          report.mortgage?.data?.applicableToParcel === false ||
          report.mortgage?.status === "unavailable"
            ? (report.mortgage.data?.occupancyNote ?? report.mortgage.note ?? null)
            : null,
        homeownersTeaser:
          report.homeowners?.data &&
          report.homeowners.data.applicableToParcel !== false &&
          report.homeowners.status !== "unavailable"
            ? {
                annualLowUsd:
                  report.homeowners.data.teaserLowUsd ?? report.homeowners.data.annualLowUsd,
                annualHighUsd:
                  report.homeowners.data.teaserHighUsd ?? report.homeowners.data.annualHighUsd,
                calibrationLabel: report.homeowners.data.calibrationLabel ?? null,
              }
            : null,
        homeownersNotApplicableReason:
          report.homeowners?.data?.applicableToParcel === false ||
          report.homeowners?.status === "unavailable"
            ? (report.homeowners.data?.occupancyNote ?? report.homeowners.note ?? null)
            : null,
      },
      storage: process.env.DATABASE_URL?.trim() ? "postgres" : "memory-token",
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Report failed";
    const status = message.includes("geocode") || message.includes("Phase 1") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
