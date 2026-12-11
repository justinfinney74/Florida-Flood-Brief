import { lookupNfipClaims } from "./data/claims";
import { estimateClosingCosts } from "./data/closing-costs";
import { lookupEvacuationZone } from "./data/evacuation";
import { lookupFloodZone } from "./data/fema";
import { geocodeAddress, inEnabledMarket, marketLabel } from "./data/geocode";
import { buildExchange1031Walkthrough } from "./data/exchange1031";
import { estimateHomeownersInsurance } from "./data/homeowners";
import { buildResaleInsight } from "./data/insights";
import { lookupListingDetails } from "./data/listing";
import { buildMortgageContext } from "./data/mortgage";
import { lookupParcelTax } from "./data/parcel-tax";
import { itemizeParcelTaxRecord } from "./data/parcel-tax-itemize";
import { buildPropertyHistory } from "./data/property-history";
import { estimatePremium } from "./data/premium";
import { buildMultiHazardAssessment } from "./data/hazards";
import { lookupStormSurge } from "./data/surge";
import {
  classifyAssessorLandUse,
  estimateUtilities,
} from "./data/utilities";
import { lookupElevation } from "./data/usgs";
import { resolveStateForPoint } from "./regions";
import type {
  ClosingCostsEstimate,
  HomeownersEstimate,
  ListingDetails,
  ListingPriceSource,
  ParcelTaxRecord,
  RiskReport,
  SourceResult,
} from "./types";

const MIN_JUST_USD = 50_000;

function comparisonSourceLabel(
  source: Exclude<ListingPriceSource, "assessed_just_value">,
): string {
  switch (source) {
    case "mls":
      return "MLS / listing price";
    case "address_parse":
      return "pasted address price";
    case "regional_median":
      return "educational regional median";
    default:
      return source;
  }
}

/**
 * Nationwide rule: assessed just / market value is the headline home price
 * whenever any county assessor adapter returns it. MLS, pasted, or educational
 * median prices become a secondary comparison figure and never replace it.
 */
function promoteAssessedJustValuePrimary(
  listing: SourceResult<ListingDetails>,
  parcelTax: SourceResult<ParcelTaxRecord>,
): SourceResult<ListingDetails> {
  if (!listing.data) return listing;

  const justUsd = parcelTax.data?.marketOrJustUsd;
  const hasJust =
    typeof justUsd === "number" &&
    Number.isFinite(justUsd) &&
    justUsd >= MIN_JUST_USD;

  if (!hasJust) {
    return {
      ...listing,
      data: {
        ...listing.data,
        comparisonPriceUsd: listing.data.comparisonPriceUsd ?? null,
        comparisonPriceSource: listing.data.comparisonPriceSource ?? null,
        notes: [
          ...listing.data.notes,
          "Assessed just value unavailable for this address — headline uses listing or educational median until a county assessor adapter returns market/just value.",
        ],
      },
    };
  }

  const roundedJust = Math.round(justUsd);
  const sourceLabel = parcelTax.source ?? "County assessor";
  const prior = listing.data;
  const priorSource = prior.priceSource;
  const priorPrice = Math.round(prior.priceUsd);

  const keepComparison =
    priorSource !== "assessed_just_value" &&
    Number.isFinite(priorPrice) &&
    priorPrice >= MIN_JUST_USD &&
    priorPrice !== roundedJust;

  const comparisonPriceUsd = keepComparison
    ? priorPrice
    : (prior.comparisonPriceUsd ?? null);
  const comparisonPriceSource = keepComparison
    ? (priorSource as Exclude<ListingPriceSource, "assessed_just_value">)
    : (prior.comparisonPriceSource ?? null);

  const notes = [
    `Headline home price: assessed just value $${roundedJust.toLocaleString()} from ${sourceLabel} (educational; county assessor figure — not an appraisal, MLS ask, or insurance quote).`,
    ...(comparisonPriceUsd != null && comparisonPriceSource
      ? [
          `Comparison figure: ${comparisonSourceLabel(comparisonPriceSource)} $${comparisonPriceUsd.toLocaleString()} (secondary — does not replace assessed just value).`,
        ]
      : []),
    ...(parcelTax.data?.parcelId
      ? [
          `Assessor parcel ${parcelTax.data.parcelId}${
            parcelTax.data.situsAddress
              ? ` · ${parcelTax.data.situsAddress}`
              : ""
          }.`,
        ]
      : []),
    ...prior.notes.filter(
      (n) =>
        !n.startsWith("Headline home price:") &&
        !n.startsWith("Comparison figure:") &&
        !n.startsWith("No MLS list price — using county assessed just value") &&
        !n.startsWith("Assessed just value unavailable"),
    ),
  ];

  return {
    status: listing.status === "ok" ? "ok" : "estimated",
    source: `${sourceLabel} (assessed just value)`,
    data: {
      ...prior,
      priceUsd: roundedJust,
      priceSource: "assessed_just_value",
      comparisonPriceUsd,
      comparisonPriceSource,
      notes,
    },
  };
}

export async function buildRiskReport(address: string): Promise<RiskReport> {
  const geocode = await geocodeAddress(address);
  if (!geocode) {
    throw new Error(
      `Could not geocode that address. Try a fuller street address in ${marketLabel()}.`,
    );
  }
  if (!inEnabledMarket(geocode.lat, geocode.lng, geocode.state)) {
    throw new Error(
      `This brief covers ${marketLabel()}. Other areas can be added via region config.`,
    );
  }

  const state = resolveStateForPoint(geocode.lat, geocode.lng, geocode.state);

  const [floodZone, elevation, evacuation, claims] = await Promise.all([
    lookupFloodZone(geocode.lat, geocode.lng),
    lookupElevation(geocode.lat, geocode.lng),
    lookupEvacuationZone(geocode.lat, geocode.lng, {
      countyHint: geocode.city,
      preferredState: geocode.state,
    }),
    lookupNfipClaims(geocode.zip, geocode.lat, geocode.lng),
  ]);

  const surge = await lookupStormSurge(
    geocode.lat,
    geocode.lng,
    evacuation,
    geocode.state,
  );
  const regionCode = state?.code ?? "FL";
  const hazards = await buildMultiHazardAssessment({
    lat: geocode.lat,
    lng: geocode.lng,
    regionCode,
    flood: floodZone,
    evacuation,
    surge,
  });
  let premium = estimatePremium(floodZone.data, elevation.data);
  const resale = buildResaleInsight(floodZone, evacuation);
  let mortgage = await buildMortgageContext();
  const exchange1031 = buildExchange1031Walkthrough({
    relinquishedAddress: geocode.address,
    regionCode,
  });
  // Prefer the caller's street line for assessor address queries — Nominatim
  // display_name can rename the city (e.g. Galveston → League City) and break situs LIKE.
  let parcelTax = await lookupParcelTax({
    lat: geocode.lat,
    lng: geocode.lng,
    address,
    regionCode,
    // Prefer Census/Mapbox/Nominatim county so FL ZIP/bbox heuristics cannot
    // steal parcels into the wrong county adapter (prior-sale / legal gaps).
    countyHint: geocode.county ?? geocode.city,
  });
  if (parcelTax.data) {
    parcelTax = {
      ...parcelTax,
      data: itemizeParcelTaxRecord(parcelTax.data),
    };
  }
  const landUse = parcelTax.data?.landUse ?? null;
  const occupancy = classifyAssessorLandUse(landUse);
  const commercialParcel = occupancy.occupancy === "commercial";
  const commercialNote = commercialParcel
    ? `Assessor land use “${occupancy.use.rawLandUse}” (${occupancy.use.label}) — residential educational sketch not applicable to this commercial parcel.`
    : null;

  // Commercial parcels: withhold the residential flood-insurance educational band
  // (same gate as HO-3 / median / closing — NFIP dwelling bands are not commercial quotes).
  if (commercialParcel && commercialNote) {
    premium = {
      status: "unavailable",
      source: "Educational flood insurance band (residential heuristic)",
      note: `Residential flood insurance educational band not applicable — ${commercialNote}`,
      data: premium.data
        ? {
            ...premium.data,
            applicableToParcel: false,
            occupancyNote: commercialNote,
          }
        : undefined,
    };
  } else if (premium.data) {
    premium = {
      ...premium,
      data: {
        ...premium.data,
        applicableToParcel: true,
        occupancyNote: null,
      },
    };
  }

  // Commercial parcels: withhold Freddie Mac PMMS / residential P&I mortgage sketch.
  if (commercialParcel && commercialNote) {
    mortgage = {
      status: "unavailable",
      source: "Freddie Mac PMMS (residential educational sketch)",
      note: `Residential mortgage P&I sketch not applicable — ${commercialNote}`,
      data: mortgage.data
        ? {
            ...mortgage.data,
            applicableToParcel: false,
            occupancyNote: commercialNote,
          }
        : undefined,
    };
  } else if (mortgage.data) {
    mortgage = {
      ...mortgage,
      data: {
        ...mortgage.data,
        applicableToParcel: true,
        occupancyNote: null,
      },
    };
  }

  let listing = await lookupListingDetails({
    address,
    regionCode,
  });
  // Nationwide rule: county assessed just / market value is the headline home
  // price whenever an assessor adapter returns it. MLS, pasted, or educational
  // median figures become secondary comparison only — never the headline.
  listing = promoteAssessedJustValuePrimary(listing, parcelTax);
  // Commercial parcels: keep assessor just/market headline, but withhold the
  // residential educational median comparison (nationwide).
  if (listing.data && commercialParcel && commercialNote) {
    const clearedMedian =
      listing.data.comparisonPriceSource === "regional_median" ||
      listing.data.priceSource === "regional_median";
    listing = {
      ...listing,
      data: {
        ...listing.data,
        comparisonPriceUsd: clearedMedian ? null : listing.data.comparisonPriceUsd,
        comparisonPriceSource: clearedMedian
          ? null
          : listing.data.comparisonPriceSource,
        comparisonNotApplicableReason: clearedMedian ? commercialNote : null,
        notes: [
          clearedMedian
            ? "Educational residential median withheld — commercial assessor land use (not a home-sale comps figure)."
            : null,
          ...listing.data.notes.filter(
            (n) =>
              !n.toLowerCase().includes("educational") ||
              !n.toLowerCase().includes("median"),
          ),
        ].filter((n): n is string => Boolean(n)),
      },
    };
  }

  let homeowners: SourceResult<HomeownersEstimate> = estimateHomeownersInsurance({
    regionCode,
    flood: floodZone.data,
    evacuation: evacuation.data,
    lat: geocode.lat,
    lng: geocode.lng,
  });
  if (commercialParcel && commercialNote) {
    homeowners = {
      status: "unavailable",
      source: "Homeowners (HO-3) educational band",
      note: `Residential homeowners insurance sketch not applicable — ${commercialNote}`,
      data: homeowners.data
        ? {
            ...homeowners.data,
            applicableToParcel: false,
            occupancyNote: commercialNote,
            teaserLowUsd: undefined,
            teaserHighUsd: undefined,
          }
        : undefined,
    };
  } else if (homeowners.data) {
    homeowners = {
      ...homeowners,
      data: {
        ...homeowners.data,
        applicableToParcel: true,
        occupancyNote: null,
      },
    };
  }

  let closingCosts: SourceResult<ClosingCostsEstimate> = listing.data
    ? estimateClosingCosts(listing.data)
    : {
        status: "unavailable" as const,
        source: "Closing costs",
        note: "Price basis unavailable — closing costs not calculated.",
      };
  if (commercialParcel && commercialNote) {
    closingCosts = {
      status: "unavailable",
      source: "Closing costs (residential educational sketch)",
      note: `Residential closing-cost sketch not applicable — ${commercialNote}`,
      data: closingCosts.data
        ? {
            ...closingCosts.data,
            applicableToParcel: false,
            occupancyNote: commercialNote,
          }
        : undefined,
    };
  } else if (closingCosts.data) {
    closingCosts = {
      ...closingCosts,
      data: {
        ...closingCosts.data,
        applicableToParcel: true,
        occupancyNote: null,
      },
    };
  }

  const utilities = estimateUtilities({
    regionCode,
    listing: listing.data,
    livingAreaSqft: listing.data?.livingAreaSqft ?? parcelTax.data?.livingAreaSqft ?? null,
    propertyType: listing.data?.propertyType ?? null,
    // Nationwide: county assessor land-use / zoning / property-class drives
    // commercial vs residential vs unverified utility occupancy flags.
    landUse,
    county:
      parcelTax.data?.county ??
      hazards.data?.county ??
      null,
  });
  const propertyHistory = await buildPropertyHistory({ regionCode, parcelTax });

  // Nationwide: always MERGE public sale/transfer events into taxes-tab
  // ownership + prior-sale (dedupe). Never replace a richer assessor chain with
  // a thinner history list, and never leave priorSaleHistory blank when events
  // or assessor last-sale rows already exist (TASK-QUEUE #3/#4).
  if (parcelTax.data && propertyHistory.data?.events?.length) {
    const transfers = propertyHistory.data.events
      .filter((e) => e.kind === "sale" || e.kind === "transfer")
      .map((e, i) => ({
        id: e.id || `hist-${i}`,
        dateLabel: e.dateLabel,
        amountUsd: e.priceUsd,
        grantor: e.parties?.includes("→")
          ? e.parties.split("→")[0]?.trim() || null
          : null,
        grantee: e.parties?.includes("→")
          ? e.parties.split("→").slice(-1)[0]?.trim() || null
          : e.parties,
        deedRef: e.deedRef,
        source: e.detail || propertyHistory.source,
      }));
    if (transfers.length) {
      const keyOf = (t: {
        dateLabel: string | null;
        amountUsd: number | null;
        deedRef: string | null;
      }) => `${t.dateLabel ?? ""}|${t.amountUsd ?? ""}|${t.deedRef ?? ""}`;
      const merge = <T extends { dateLabel: string | null; amountUsd: number | null; deedRef: string | null }>(
        a: T[] | undefined,
        b: T[],
      ): T[] => {
        const out = [...(a ?? [])];
        const seen = new Set(out.map(keyOf));
        for (const row of b) {
          const k = keyOf(row);
          if (seen.has(k)) continue;
          seen.add(k);
          out.push(row);
        }
        return out;
      };
      const mergedData = {
        ...parcelTax.data,
        ownershipHistory: merge(parcelTax.data.ownershipHistory, transfers),
        priorSaleHistory: merge(parcelTax.data.priorSaleHistory, transfers),
      };
      // Re-itemize so empty prior arrays cannot survive after merge.
      parcelTax = {
        ...parcelTax,
        data: itemizeParcelTaxRecord(mergedData),
      };
    }
  }

  return {
    geocode,
    floodZone,
    elevation,
    evacuation,
    premium,
    homeowners,
    claims,
    surge,
    hazards,
    resale,
    mortgage,
    exchange1031,
    listing,
    closingCosts,
    parcelTax,
    utilities,
    propertyHistory,
    generatedAt: new Date().toISOString(),
    preview: {
      floodZoneLabel: floodZone.data?.fldZone ?? "—",
      elevationFt: elevation.data?.elevationFt ?? null,
      sfha: floodZone.data?.sfha ?? null,
    },
    regionCode,
    coverageNotes: state?.coverageNotes ?? [],
  };
}
