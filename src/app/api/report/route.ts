import { NextResponse } from "next/server";
import { z } from "zod";
import { checkWatchesForReport } from "@/lib/data/saved-search-alerts";
import { recordSearchAudit } from "@/lib/data/search-audit";
import { notifyWatchChange } from "@/lib/email";
import { buildRiskReport } from "@/lib/report";
import { saveSearch } from "@/lib/store";
import { STRIP_HAZARD_IDS, STRIP_HAZARD_LABELS } from "@/lib/strip-sections";

export const runtime = "nodejs";

const bodySchema = z.object({
  address: z.string().min(5).max(300),
});

export async function POST(req: Request) {
  try {
    const { address } = bodySchema.parse(await req.json());
    const report = await buildRiskReport(address);
    const { searchId, reportToken } = await saveSearch(report);
    await recordSearchAudit({ searchId, report }).catch(() => undefined);
    const watchHits = await checkWatchesForReport(report).catch(() => []);
    for (const hit of watchHits) {
      await notifyWatchChange({ to: hit.email, address: hit.address }).catch(
        () => undefined,
      );
    }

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

    /** Soft-preview strip — tax/property first; flood/evac/hazards last (26 entries). */
    const unifiedSections = [
      {
        id: "parcelTax",
        label: "Property Tax And IMAP",
        ready: Boolean(report.parcelTax?.data),
        emptyHint: emptyHint(report.parcelTax?.status ?? "skipped"),
      },
      {
        id: "propertyHistory",
        label: "Property History",
        ready: Boolean(report.propertyHistory?.data?.events?.length),
        emptyHint: emptyHint(report.propertyHistory?.status ?? "skipped"),
      },
      {
        id: "homePrice",
        label: "Home Price",
        ready:
          Boolean(report.listing?.data) ||
          Boolean(report.parcelTax?.data?.marketOrJustUsd),
        emptyHint: emptyHint(
          report.listing?.status ?? report.parcelTax?.status ?? "skipped",
        ),
      },
      {
        id: "premium",
        label: "Educational Insurance Band",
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
        label: "Nationwide Mortgage Rates",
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
        id: "closing",
        label: "Closing Costs Estimate",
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
        label: "1031 Exchange Walkthrough",
        ready: Boolean(report.exchange1031?.data),
        emptyHint: emptyHint(report.exchange1031?.status ?? "skipped"),
      },
      {
        id: "flood",
        label: "FEMA Flood Zone",
        ready: report.floodZone.status === "ok" || report.floodZone.status === "estimated",
        emptyHint: emptyHint(report.floodZone.status),
      },
      {
        id: "elevation",
        label: "Elevation",
        ready:
          report.elevation.status === "ok" || report.elevation.status === "estimated",
        emptyHint: emptyHint(report.elevation.status),
      },
      {
        id: "evac",
        label: "Evacuation Zone",
        ready:
          report.evacuation.status === "ok" || report.evacuation.status === "estimated",
        emptyHint: emptyHint(report.evacuation.status),
      },
      {
        id: "surge",
        label: "Storm Surge",
        ready: report.surge.status === "ok" || report.surge.status === "estimated",
        emptyHint: emptyHint(report.surge.status),
      },
      {
        id: "hazards",
        label: "Multi-Hazard Risk Assessment",
        ready: Boolean(report.hazards?.data),
        emptyHint: emptyHint(report.hazards?.status ?? "skipped"),
      },
      ...STRIP_HAZARD_IDS.map((hid) => {
        const b = hazardBands.find((x) => x.id === hid);
        return {
          id: `hazard-${hid}`,
          label: STRIP_HAZARD_LABELS[hid],
          ready: b
            ? b.status === "ok" || b.status === "estimated"
            : false,
          emptyHint: b ? emptyHint(b.status) : "pending",
        };
      }),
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
        county:
          report.parcelTax?.data?.county ??
          report.hazards?.data?.county ??
          null,
        ownerName: report.parcelTax?.data?.ownerName ?? null,
        parcelId: report.parcelTax?.data?.parcelId ?? null,
        taxAmountUsd: report.parcelTax?.data?.taxAmountUsd ?? null,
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
        ownerName: report.parcelTax?.data?.ownerName ?? null,
        parcelId: report.parcelTax?.data?.parcelId ?? null,
        taxAmountUsd: report.parcelTax?.data?.taxAmountUsd ?? null,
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
      watchHits,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Report failed";
    const status = message.includes("geocode") || message.includes("Phase 1") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
