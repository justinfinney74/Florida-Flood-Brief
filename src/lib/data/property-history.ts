import type { ParcelTaxRecord, PropertyHistory, SourceResult } from "../types";
import { discoverSaleHistory } from "./sale-history-discovery";

/**
 * Property history (sales / transfers) — separate from assessor tax rolls.
 * Auto-discovery (TASK-QUEUE #4): county PA GIS, official records portals,
 * optional public MLS history — refreshed on every report lookup.
 */

export async function buildPropertyHistory(input: {
  regionCode: string;
  parcelTax?: SourceResult<ParcelTaxRecord> | null;
}): Promise<SourceResult<PropertyHistory>> {
  const tax = input.parcelTax?.data ?? null;
  const discovered = await discoverSaleHistory({
    regionCode: input.regionCode,
    county: tax?.county ?? null,
    parcelTax: tax,
    situsAddress: tax?.situsAddress ?? null,
  });

  const fromOwnership = (tax?.ownershipHistory ?? []).map((t, i) => ({
    id: t.id || `own-${i}`,
    kind: "sale" as const,
    dateLabel: t.dateLabel,
    priceUsd: t.amountUsd,
    parties: [t.grantor, t.grantee].filter(Boolean).join(" → ") || null,
    deedRef: t.deedRef,
    detail: `Public ownership/transfer record (${t.source}).`,
  }));
  const fromPrior = (tax?.priorSaleHistory ?? []).map((t, i) => ({
    id: `prior-${t.id || i}`,
    kind: "sale" as const,
    dateLabel: t.dateLabel,
    priceUsd: t.amountUsd,
    parties: [t.grantor, t.grantee].filter(Boolean).join(" → ") || null,
    deedRef: t.deedRef,
    detail: `Prior sale from county public records (${t.source}).`,
  }));

  const events = [...discovered.events];
  for (const e of [...fromOwnership, ...fromPrior]) {
    if (
      !events.some(
        (x) => x.dateLabel === e.dateLabel && x.priceUsd === e.priceUsd && x.deedRef === e.deedRef,
      )
    ) {
      events.push(e);
    }
  }
  const limitations = [
    "Full multi-sale chains need county sales layers, official records, public MLS feeds, or (later, if Justin reopens) paid deed APIs.",
    "Assessor last-sale ≠ complete ownership timeline; related-party sales can distort price.",
    "See docs/PROPERTY-HISTORY-RESEARCH.md.",
    `Sources tried: ${discovered.sourcesTried.join("; ")}`,
  ];

  if (events.length === 0) {
    return {
      status: "unavailable",
      source: "Sale history auto-discovery",
      note:
        input.parcelTax?.status === "skipped" || input.parcelTax?.status === "unavailable"
          ? "No county sale-history hit yet for this market (tax roll may still show assessed values separately). Official-records link probed when possible."
          : "Assessor GIS did not include a usable last-sale amount/date; official-records / MLS probes also empty for this lookup.",
      data: {
        regionCode: input.regionCode,
        county: tax?.county ?? null,
        parcelId: tax?.parcelId ?? null,
        events: [],
        officialRecordsUrl: discovered.officialRecordsUrl,
        method: discovered.method,
        disclaimer:
          "Not a title commitment or abstract of title. Verify transfers with the clerk of court / closing attorney.",
        limitations,
      },
    };
  }

  return {
    status: "ok",
    source: "Sale history auto-discovery (county PA + public records)",
    data: {
      regionCode: input.regionCode,
      county: tax?.county ?? null,
      parcelId: tax?.parcelId ?? null,
      events,
      officialRecordsUrl: discovered.officialRecordsUrl,
      method: discovered.method,
      disclaimer:
        "Educational public-record sketch — not a title search. Related-party or unqualified sales can distort price. Confirm with official records / title.",
      limitations,
    },
  };
}
