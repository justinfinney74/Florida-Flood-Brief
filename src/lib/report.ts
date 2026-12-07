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
import { buildPropertyHistory } from "./data/property-history";
import { estimatePremium } from "./data/premium";
import { buildMultiHazardAssessment } from "./data/hazards";
import { lookupStormSurge } from "./data/surge";
import { estimateUtilities } from "./data/utilities";
import { lookupElevation } from "./data/usgs";
import { resolveStateForPoint } from "./regions";
import type { RiskReport } from "./types";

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
  const premium = estimatePremium(floodZone.data, elevation.data);
  const homeowners = estimateHomeownersInsurance({
    regionCode,
    flood: floodZone.data,
    evacuation: evacuation.data,
    lat: geocode.lat,
    lng: geocode.lng,
  });
  const resale = buildResaleInsight(floodZone, evacuation);
  const mortgage = await buildMortgageContext();
  const exchange1031 = buildExchange1031Walkthrough({
    relinquishedAddress: geocode.address,
    regionCode,
  });
  const parcelTax = await lookupParcelTax({
    lat: geocode.lat,
    lng: geocode.lng,
    address: geocode.address,
    regionCode,
    countyHint: geocode.city,
  });
  let listing = await lookupListingDetails({
    address: geocode.address,
    regionCode,
  });
  // When no MLS / address-embedded price exists, backstop educational regional
  // medians with county assessed just value (clearly labeled — not market ask).
  const justUsd = parcelTax.data?.marketOrJustUsd;
  if (
    listing.data &&
    listing.data.priceSource === "regional_median" &&
    typeof justUsd === "number" &&
    Number.isFinite(justUsd) &&
    justUsd >= 50_000
  ) {
    listing = {
      status: "estimated",
      source: `${parcelTax.source ?? "County assessor"} (assessed just value backstop)`,
      data: {
        ...listing.data,
        priceUsd: Math.round(justUsd),
        priceSource: "assessed_just_value",
        notes: [
          `No MLS list price — using county assessed just value $${Math.round(justUsd).toLocaleString()} (not a market listing price or appraisal).`,
          ...(parcelTax.data?.parcelId
            ? [`Assessor parcel ${parcelTax.data.parcelId}${
                parcelTax.data.situsAddress
                  ? ` · ${parcelTax.data.situsAddress}`
                  : ""
              }.`]
            : []),
          ...listing.data.notes,
        ],
      },
    };
  }
  const closingCosts = listing.data
    ? estimateClosingCosts(listing.data)
    : {
        status: "unavailable" as const,
        source: "Closing costs",
        note: "Listing price unavailable — closing costs not calculated.",
      };
  const utilities = estimateUtilities({
    regionCode,
    listing: listing.data,
    livingAreaSqft: listing.data?.livingAreaSqft ?? parcelTax.data?.livingAreaSqft ?? null,
    propertyType: listing.data?.propertyType ?? null,
  });
  const propertyHistory = buildPropertyHistory({ regionCode, parcelTax });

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
