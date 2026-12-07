import type { ParcelTaxRecord, PropertyHistory, SourceResult } from "../types";

/**
 * Property history (sales / transfers) — separate from assessor tax rolls.
 * v1: derive last recorded sale from county parcel GIS when present.
 * Multi-sale MLS / MapWise / clerk APIs are later plan steps (env keys).
 */

export function buildPropertyHistory(input: {
  regionCode: string;
  parcelTax?: SourceResult<ParcelTaxRecord> | null;
}): SourceResult<PropertyHistory> {
  const tax = input.parcelTax?.data;
  const events = [];

  if (tax?.lastSalePriceUsd || tax?.lastSaleDate) {
    const deedRef =
      tax.deedBook || tax.deedPage
        ? `OR ${tax.deedBook ?? "—"}/${tax.deedPage ?? "—"}`
        : null;
    events.push({
      id: "last-sale",
      kind: "sale" as const,
      dateLabel: tax.lastSaleDate,
      priceUsd: tax.lastSalePriceUsd,
      parties: null,
      deedRef,
      detail:
        "Last sale amount/date from county property appraiser GIS (not a full ownership chain).",
    });
  }

  if (events.length === 0) {
    return {
      status: "unavailable",
      source: "Property history",
      note:
        input.parcelTax?.status === "skipped" || input.parcelTax?.status === "unavailable"
          ? "No county sale-history adapter for this market yet (tax roll may still show assessed values separately)."
          : "Assessor GIS did not include a usable last-sale amount/date for this parcel.",
      data: {
        regionCode: input.regionCode,
        county: tax?.county ?? null,
        parcelId: tax?.parcelId ?? null,
        events: [],
        officialRecordsUrl: tax?.imapUrl ?? null,
        method: "County PA last-sale fields when present on parcel tax query.",
        disclaimer:
          "Not a title commitment or abstract of title. Verify transfers with the clerk of court / closing attorney.",
        limitations: [
          "Full multi-sale chains need county sales layers, official records, MLS contracts, or paid deed APIs.",
          "See docs/PROPERTY-HISTORY-RESEARCH.md.",
        ],
      },
    };
  }

  return {
    status: "ok",
    source: "County PA GIS last-sale fields (via parcel tax adapter)",
    data: {
      regionCode: input.regionCode,
      county: tax?.county ?? null,
      parcelId: tax?.parcelId ?? null,
      events,
      officialRecordsUrl: tax?.imapUrl ?? null,
      method:
        "Extracted last recorded sale from the same county parcel GIS used for assessor values — kept in a separate Property history section.",
      disclaimer:
        "Educational public-record sketch — not a title search. Related-party or unqualified sales can distort price. Confirm with official records / title.",
      limitations: [
        "Typically last sale only on this adapter — not complete ownership timeline.",
        "MLS list/withdraw/price-change history requires licensed MLS feed (optional later).",
        "Paid statewide sale APIs (e.g. MapWise) optional behind env keys.",
      ],
    },
  };
}
