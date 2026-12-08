import type { Exchange1031Walkthrough, SourceResult } from "../types";

/**
 * Educational IRC §1031 like-kind exchange walkthrough with a concrete
 * numerical example — NOT tax advice. Figures are illustrative.
 */

export function buildExchange1031Walkthrough(input?: {
  relinquishedAddress?: string;
  regionCode?: string;
}): SourceResult<Exchange1031Walkthrough> {
  const market = input?.regionCode ?? "FL";
  const soldAddress =
    input?.relinquishedAddress?.trim() ||
    "Illustrative investment duplex (same metro as researched address)";

  // Fixed calendar for the walkthrough so dates stay consistent in the UI.
  const contractDate = "2026-03-02";
  const closeSoldDate = "2026-04-15";
  const day45 = "2026-05-30"; // 45 days after close of relinquished
  const day180 = "2026-10-12"; // 180 days after close of relinquished

  const relinquishedSalePrice = 620_000;
  const relinquishedBasis = 310_000; // original basis + improvements − depreciation (simplified)
  const sellingCosts = 37_200; // ~6% commissions/closing
  const mortgagePayoff = 240_000;
  const realizedGain = relinquishedSalePrice - sellingCosts - relinquishedBasis; // 272,800
  const cashAtClosingBeforeQI =
    relinquishedSalePrice - sellingCosts - mortgagePayoff; // 342,800
  const amountToQI = cashAtClosingBeforeQI; // boot avoided if QI holds proceeds

  const replacement1Price = 780_000;
  const replacement1DownFromQI = 342_800;
  const replacement1NewLoan = replacement1Price - replacement1DownFromQI; // 437,200

  const deferredGainIfFullyExchanged = realizedGain;
  const illustrativeTaxIfSoldOutright = Math.round(realizedGain * 0.2); // 20% LTCG sketch only
  const bootIfCashKept = 50_000;
  const gainRecognizedIfBoot = bootIfCashKept; // simplified: boot triggers recognition up to gain

  const steps = [
    {
      step: 1,
      title: "Confirm investment / business use (eligibility)",
      dateLabel: `Before ${contractDate}`,
      dollars: null,
      detail:
        `Property must be held for investment or productive use in a trade/business — not a primary residence flip. Example: you hold ${soldAddress} as a rental in the ${market} market.`,
    },
    {
      step: 2,
      title: "Engage a Qualified Intermediary (QI) before closing",
      dateLabel: `By ${contractDate} (before relinquished closing)`,
      dollars: null,
      detail:
        "You cannot touch sale proceeds. QI assignment papers go in the sale contract. If you receive funds directly, the exchange generally fails.",
    },
    {
      step: 3,
      title: "Close the relinquished (sold) property",
      dateLabel: closeSoldDate,
      dollars: {
        salePriceUsd: relinquishedSalePrice,
        sellingCostsUsd: sellingCosts,
        mortgagePayoffUsd: mortgagePayoff,
        netCashToQiUsd: amountToQI,
        illustratedAdjustedBasisUsd: relinquishedBasis,
        illustratedRealizedGainUsd: realizedGain,
      },
      detail:
        `Sold for $${relinquishedSalePrice.toLocaleString()}. Costs $${sellingCosts.toLocaleString()}. Pay off $${mortgagePayoff.toLocaleString()} loan. QI receives ≈$${amountToQI.toLocaleString()} net cash. Illustrated realized gain ≈$${realizedGain.toLocaleString()} (sale − costs − basis).`,
    },
    {
      step: 4,
      title: "45-day identification window starts",
      dateLabel: `${closeSoldDate} → deadline ${day45}`,
      dollars: null,
      detail:
        `Clock starts on closing day of the sold property. By ${day45} (45 days), deliver a signed written ID list to the QI — typically up to 3 properties (or follow the 200% rule carefully).`,
    },
    {
      step: 5,
      title: "Identify replacement properties in writing",
      dateLabel: `On or before ${day45}`,
      dollars: {
        identifiedProperties: [
          {
            label: "Property A — coastal 4-plex",
            priceUsd: replacement1Price,
          },
          {
            label: "Property B — inland duplex",
            priceUsd: 540_000,
          },
          {
            label: "Property C — mixed-use strip (backup)",
            priceUsd: 910_000,
          },
        ],
      },
      detail:
        `Example ID list to QI: A $${replacement1Price.toLocaleString()}, B $540,000, C $910,000. Only identified properties can be acquired in this exchange.`,
    },
    {
      step: 6,
      title: "180-day purchase / exchange completion window",
      dateLabel: `${closeSoldDate} → deadline ${day180}`,
      dollars: null,
      detail:
        `Must close on replacement by ${day180} (180 days after sale close) or by the tax-return due date including extensions if earlier. Both 45-day and 180-day clocks run from the relinquished closing.`,
    },
    {
      step: 7,
      title: "Close replacement — equal or up value & equity",
      dateLabel: `Example close 2026-09-18 (before ${day180})`,
      dollars: {
        replacementPriceUsd: replacement1Price,
        cashFromQiUsd: replacement1DownFromQI,
        newMortgageUsd: replacement1NewLoan,
      },
      detail:
        `Buy Property A for $${replacement1Price.toLocaleString()}. QI wires ≈$${replacement1DownFromQI.toLocaleString()}; new loan ≈$${replacement1NewLoan.toLocaleString()}. Trading into higher price/equity supports full deferral in this sketch.`,
    },
    {
      step: 8,
      title: "Tax deferral result (illustrated)",
      dateLabel: `Tax year of ${closeSoldDate}`,
      dollars: {
        illustratedRealizedGainUsd: realizedGain,
        deferredGainIfCompleteUsd: deferredGainIfFullyExchanged,
        taxIfTaxableSaleSketchUsd: illustrativeTaxIfSoldOutright,
        bootCashKeptUsd: 0,
        gainRecognizedUsd: 0,
      },
      detail:
        `If the exchange is completed with no boot, illustrated gain ≈$${realizedGain.toLocaleString()} is deferred (basis carries into the new property). A taxable sale sketch at 20% LTCG ≈$${illustrativeTaxIfSoldOutright.toLocaleString()} — rates/NIIT/state tax vary; CPA required.`,
    },
    {
      step: 9,
      title: "What if you keep cash boot? (contrast)",
      dateLabel: "Same timeline — failed full deferral",
      dollars: {
        bootCashKeptUsd: bootIfCashKept,
        gainRecognizedUsd: gainRecognizedIfBoot,
      },
      detail:
        `If $${bootIfCashKept.toLocaleString()} cash is paid to you instead of staying with the QI, that boot is generally recognized gain (here up to $${gainRecognizedIfBoot.toLocaleString()} in this simplified illustration), reducing deferral.`,
    },
  ];

  const failureCases = [
    {
      id: "vacation_home",
      title: "Vacation-home / personal-use failure",
      outcome: "Exchange generally fails — gain recognized",
      dollars: {
        salePriceUsd: relinquishedSalePrice,
        illustratedRealizedGainUsd: realizedGain,
        gainRecognizedUsd: realizedGain,
        taxIfTaxableSaleSketchUsd: illustrativeTaxIfSoldOutright,
      },
      detail:
        `If the relinquished property was primarily a vacation / personal-use home (not held for investment or productive business use), §1031 typically does not apply. Illustrated: same $${relinquishedSalePrice.toLocaleString()} sale → ≈$${realizedGain.toLocaleString()} gain recognized; 20% LTCG sketch ≈$${illustrativeTaxIfSoldOutright.toLocaleString()}. Dwelling safe-harbor tests (Rev. Proc. 2008-16) are fact-specific — CPA required.`,
    },
    {
      id: "related_party",
      title: "Related-party buyback failure",
      outcome: "Deferral unwinds if related party disposes within 2 years",
      dollars: {
        replacementPriceUsd: replacement1Price,
        illustratedRealizedGainUsd: realizedGain,
        gainRecognizedUsd: realizedGain,
      },
      detail:
        `Buying the replacement from (or selling to) a related party under §1031(f) can unwind deferral if either party disposes of the property within 2 years (exceptions exist). Illustrated unwind: deferred ≈$${realizedGain.toLocaleString()} becomes recognized. Related-party definitions and exceptions need counsel — this is a failure contrast only.`,
    },
  ];

  return {
    status: "estimated",
    source: "Educational/example IRC §1031 walkthrough (illustrative numbers — not a recorded sale)",
    data: {
      title: "1031 like-kind exchange — step-by-step educational/example",
      scenarioSummary: `Educational/example: Investment rental sold ${closeSoldDate} for $${relinquishedSalePrice.toLocaleString()}; QI holds ≈$${amountToQI.toLocaleString()}; identify by ${day45}; replace by ${day180} with ≈$${replacement1Price.toLocaleString()} property.`,
      relinquishedAddress: soldAddress,
      regionCode: market,
      rulesOfThumb: [
        "Like-kind real property for real property (US) held for investment/business use.",
        "QI must control proceeds — never receive sale cash personally.",
        "45 days to identify; 180 days to close replacement (both from relinquished closing).",
        "Trade equal-or-up in value and equity to aim for full deferral; boot is taxable.",
        "Vacation / personal-use dwellings and related-party flips are common failure modes (see contrast cases).",
      ],
      steps,
      failureCases,
      disclaimer:
        "Educational/example illustration only — not a recorded sale for this parcel and not tax, legal, or accounting advice. IRC §1031 has strict rules (related parties, vacation homes, vacation-home safe harbors, drop-and-swap, state conformity). Use a Qualified Intermediary and a CPA/tax attorney on your facts.",
    },
  };
}
