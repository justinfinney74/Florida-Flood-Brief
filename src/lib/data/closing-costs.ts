import type {
  ClosingCostLine,
  ClosingCostsEstimate,
  ListingDetails,
  SourceResult,
} from "../types";

/**
 * Educational buyer- and seller-side closing cost estimator.
 * NOT a CD, ALTA statement, or title commitment. Transfer taxes and title
 * rates are simplified state heuristics for Justin’s walkthroughs.
 */

export type { ClosingCostsEstimate };

type StateClosingProfile = {
  /** Deed / realty transfer tax as fraction of price (often seller or split). */
  transferTaxRate: number;
  transferTaxPaidBy: "buyer" | "seller" | "split";
  transferTaxLabel: string;
  /** Mortgage/intangible note tax as fraction of loan amount (buyer). */
  mortgageTaxRate: number;
  mortgageTaxLabel: string | null;
  recordingDeedUsd: number;
  recordingMortgageUsd: number;
  /** Owner’s title insurance approx as fraction of price. */
  ownersTitleRate: number;
  /** Lender’s title approx as fraction of loan. */
  lendersTitleRate: number;
  titlePaidBy: "buyer" | "seller" | "split";
  escrowFlatUsd: number;
  escrowRate: number;
  /** Who typically pays escrow/settlement in this market illustration. */
  escrowPaidBy: "buyer" | "seller" | "split";
  notes: string[];
};

const STATE_PROFILES: Record<string, StateClosingProfile> = {
  FL: {
    transferTaxRate: 0.007, // $0.70 / $100 documentary stamps on deed
    transferTaxPaidBy: "seller",
    transferTaxLabel: "Florida documentary stamp tax (deed)",
    mortgageTaxRate: 0.0035, // $0.35 / $100 on notes
    mortgageTaxLabel: "Florida documentary stamps on mortgage note",
    recordingDeedUsd: 70,
    recordingMortgageUsd: 90,
    ownersTitleRate: 0.0055,
    lendersTitleRate: 0.004,
    titlePaidBy: "buyer",
    escrowFlatUsd: 650,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["FL doc stamps dominate seller transfer cost; buyer often pays title + lender fees."],
  },
  GA: {
    transferTaxRate: 0.001, // $1 / $1000
    transferTaxPaidBy: "seller",
    transferTaxLabel: "Georgia real estate transfer tax",
    mortgageTaxRate: 0.003, // intangible recording tax ~$1.50/$500 on loan
    mortgageTaxLabel: "Georgia intangible recording tax (loan)",
    recordingDeedUsd: 55,
    recordingMortgageUsd: 55,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 550,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["GA transfer tax is relatively low; intangible tax hits financed buyers."],
  },
  VA: {
    transferTaxRate: 0.0033, // state grantor + local recordation sketch
    transferTaxPaidBy: "split",
    transferTaxLabel: "Virginia grantor / recordation taxes (sketch)",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 80,
    recordingMortgageUsd: 80,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 600,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["VA grantor vs grantee customs vary by locality — treated as split for education."],
  },
  MD: {
    transferTaxRate: 0.014, // state + county transfer/recordation sketch
    transferTaxPaidBy: "split",
    transferTaxLabel: "Maryland transfer + recordation taxes (sketch)",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 100,
    recordingMortgageUsd: 100,
    ownersTitleRate: 0.0055,
    lendersTitleRate: 0.004,
    titlePaidBy: "split",
    escrowFlatUsd: 700,
    escrowRate: 0.0012,
    escrowPaidBy: "split",
    notes: ["MD transfer/recordation stack is among the higher East Coast costs."],
  },
  NC: {
    transferTaxRate: 0.002, // $1 / $500 excise
    transferTaxPaidBy: "seller",
    transferTaxLabel: "North Carolina excise tax (deed)",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 65,
    recordingMortgageUsd: 65,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 550,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["NC excise tax is typically a seller cost."],
  },
  SC: {
    transferTaxRate: 0.00185, // deed recording fee sketch ~$1.85/$500
    transferTaxPaidBy: "seller",
    transferTaxLabel: "South Carolina deed recording fee",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 55,
    recordingMortgageUsd: 55,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 550,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["SC deed recording fee illustrated as seller-paid."],
  },
  TX: {
    transferTaxRate: 0,
    transferTaxPaidBy: "seller",
    transferTaxLabel: "No statewide Texas transfer tax",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 75,
    recordingMortgageUsd: 85,
    ownersTitleRate: 0.006,
    lendersTitleRate: 0.0045,
    titlePaidBy: "seller", // common TX custom: seller pays owner policy
    escrowFlatUsd: 500,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["TX has no state transfer tax; seller often credits owner’s title — customs vary."],
  },
  MS: {
    transferTaxRate: 0,
    transferTaxPaidBy: "seller",
    transferTaxLabel: "No statewide Mississippi transfer tax",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 50,
    recordingMortgageUsd: 50,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 500,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["MS illustration uses recording + title/escrow without a state transfer tax."],
  },
  AL: {
    transferTaxRate: 0.001, // deed tax sketch
    transferTaxPaidBy: "seller",
    transferTaxLabel: "Alabama deed tax (sketch)",
    mortgageTaxRate: 0.0015,
    mortgageTaxLabel: "Alabama mortgage tax (sketch)",
    recordingDeedUsd: 50,
    recordingMortgageUsd: 50,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 500,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["AL deed/mortgage tax rates are simplified educational sketches."],
  },
  LA: {
    transferTaxRate: 0,
    transferTaxPaidBy: "seller",
    transferTaxLabel: "No statewide Louisiana transfer tax",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 60,
    recordingMortgageUsd: 60,
    ownersTitleRate: 0.0055,
    lendersTitleRate: 0.004,
    titlePaidBy: "buyer",
    escrowFlatUsd: 550,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["LA parish recording practices vary; no statewide transfer tax in this sketch."],
  },
  CA: {
    transferTaxRate: 0.0011, // $1.10 / $1000 base; city add-ons not modeled
    transferTaxPaidBy: "seller",
    transferTaxLabel: "California documentary transfer tax (county base)",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 90,
    recordingMortgageUsd: 90,
    ownersTitleRate: 0.0055,
    lendersTitleRate: 0.004,
    titlePaidBy: "buyer",
    escrowFlatUsd: 800,
    escrowRate: 0.0015,
    escrowPaidBy: "split",
    notes: ["CA city transfer taxes (e.g. LA, SF) can add materially — not included in base sketch."],
  },
  OR: {
    transferTaxRate: 0,
    transferTaxPaidBy: "seller",
    transferTaxLabel: "No statewide Oregon transfer tax",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 80,
    recordingMortgageUsd: 80,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 700,
    escrowRate: 0.0012,
    escrowPaidBy: "split",
    notes: ["OR has no state transfer tax; local recording + title/escrow drive the sketch."],
  },
  WA: {
    transferTaxRate: 0.0128, // REET sketch ~1.28% graduated mid-tier
    transferTaxPaidBy: "seller",
    transferTaxLabel: "Washington real estate excise tax (REET sketch)",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 100,
    recordingMortgageUsd: 100,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 750,
    escrowRate: 0.0012,
    escrowPaidBy: "split",
    notes: ["WA REET is graduated; this uses a mid-tier educational rate for Seattle-area deals."],
  },
  // Inland Wave A — Midwest
  IL: {
    transferTaxRate: 0.001, // state + local transfer sketch (Chicago city add-ons not modeled)
    transferTaxPaidBy: "split",
    transferTaxLabel: "Illinois transfer taxes (state/local sketch)",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 90,
    recordingMortgageUsd: 90,
    ownersTitleRate: 0.0055,
    lendersTitleRate: 0.004,
    titlePaidBy: "buyer",
    escrowFlatUsd: 650,
    escrowRate: 0.0012,
    escrowPaidBy: "split",
    notes: ["IL/Chicago city transfer taxes can stack — base sketch only."],
  },
  OH: {
    transferTaxRate: 0,
    transferTaxPaidBy: "seller",
    transferTaxLabel: "No statewide Ohio transfer tax",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 70,
    recordingMortgageUsd: 70,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 550,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["OH: recording + title/escrow dominate; county conveyance fees vary."],
  },
  IN: {
    transferTaxRate: 0,
    transferTaxPaidBy: "seller",
    transferTaxLabel: "No statewide Indiana transfer tax",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 60,
    recordingMortgageUsd: 60,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 525,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["IN educational Midwest closing sketch."],
  },
  MI: {
    transferTaxRate: 0.0075, // state transfer tax sketch ~$3.75/$500 + county
    transferTaxPaidBy: "seller",
    transferTaxLabel: "Michigan real estate transfer tax (sketch)",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 70,
    recordingMortgageUsd: 70,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 575,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["MI state+county transfer taxes illustrated as seller-paid sketch."],
  },
  WI: {
    transferTaxRate: 0.003, // ~$3 / $1000 sketch
    transferTaxPaidBy: "seller",
    transferTaxLabel: "Wisconsin real estate transfer fee (sketch)",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 65,
    recordingMortgageUsd: 65,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 550,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["WI transfer fee educational rate."],
  },
  MN: {
    transferTaxRate: 0.0033, // deed tax sketch ~$1.65/$500 + mortgage registry
    transferTaxPaidBy: "seller",
    transferTaxLabel: "Minnesota deed tax (sketch)",
    mortgageTaxRate: 0.0023,
    mortgageTaxLabel: "Minnesota mortgage registry tax (sketch)",
    recordingDeedUsd: 70,
    recordingMortgageUsd: 70,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 575,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["MN deed + mortgage registry taxes are simplified sketches."],
  },
  IA: {
    transferTaxRate: 0.0016, // ~$0.80 / $500 sketch
    transferTaxPaidBy: "seller",
    transferTaxLabel: "Iowa real estate transfer tax (sketch)",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 55,
    recordingMortgageUsd: 55,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 500,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["IA transfer tax educational sketch."],
  },
  MO: {
    transferTaxRate: 0,
    transferTaxPaidBy: "seller",
    transferTaxLabel: "No statewide Missouri transfer tax",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 60,
    recordingMortgageUsd: 60,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 525,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["MO: no state transfer tax; St. Louis/KC local customs vary."],
  },
  OK: {
    transferTaxRate: 0,
    transferTaxPaidBy: "seller",
    transferTaxLabel: "No statewide Oklahoma transfer tax",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 55,
    recordingMortgageUsd: 55,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 500,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["OK Tornado-belt educational closing sketch."],
  },
  KS: {
    transferTaxRate: 0,
    transferTaxPaidBy: "seller",
    transferTaxLabel: "No statewide Kansas transfer tax",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 55,
    recordingMortgageUsd: 55,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 500,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["KS Plains educational closing sketch."],
  },
  NE: {
    transferTaxRate: 0.00225, // documentary stamp sketch ~$2.25 / $1000
    transferTaxPaidBy: "seller",
    transferTaxLabel: "Nebraska documentary stamp tax (sketch)",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 50,
    recordingMortgageUsd: 50,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 500,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["NE Wave B documentary stamp educational sketch."],
  },
  AR: {
    transferTaxRate: 0.0033, // ~$3.30 / $1000 sketch
    transferTaxPaidBy: "seller",
    transferTaxLabel: "Arkansas real property transfer tax (sketch)",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 50,
    recordingMortgageUsd: 50,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 500,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["AR Wave B transfer tax educational sketch."],
  },
  TN: {
    transferTaxRate: 0.0037, // transfer + mortgage taxes sketch
    transferTaxPaidBy: "buyer",
    transferTaxLabel: "Tennessee transfer / recordation taxes (sketch)",
    mortgageTaxRate: 0.00115,
    mortgageTaxLabel: "Tennessee mortgage tax (sketch)",
    recordingDeedUsd: 60,
    recordingMortgageUsd: 60,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 525,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["TN transfer/mortgage taxes often buyer-paid — customs vary by county."],
  },
  KY: {
    transferTaxRate: 0.001, // deed transfer tax sketch
    transferTaxPaidBy: "seller",
    transferTaxLabel: "Kentucky deed transfer tax (sketch)",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 55,
    recordingMortgageUsd: 55,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 500,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["KY deed tax educational sketch."],
  },
  CO: {
    transferTaxRate: 0,
    transferTaxPaidBy: "seller",
    transferTaxLabel: "No statewide Colorado transfer tax (local may apply)",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 75,
    recordingMortgageUsd: 75,
    ownersTitleRate: 0.0055,
    lendersTitleRate: 0.004,
    titlePaidBy: "split",
    escrowFlatUsd: 650,
    escrowRate: 0.0012,
    escrowPaidBy: "split",
    notes: ["CO: some towns levy transfer taxes — not in base sketch."],
  },
  AZ: {
    transferTaxRate: 0,
    transferTaxPaidBy: "seller",
    transferTaxLabel: "No statewide Arizona transfer tax",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 70,
    recordingMortgageUsd: 70,
    ownersTitleRate: 0.0055,
    lendersTitleRate: 0.004,
    titlePaidBy: "buyer",
    escrowFlatUsd: 600,
    escrowRate: 0.0012,
    escrowPaidBy: "split",
    notes: ["AZ educational escrow/title sketch; no state transfer tax."],
  },
  NV: {
    transferTaxRate: 0.00195, // ~$1.95 / $500 sketch varies by county
    transferTaxPaidBy: "seller",
    transferTaxLabel: "Nevada real property transfer tax (sketch)",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 65,
    recordingMortgageUsd: 65,
    ownersTitleRate: 0.0055,
    lendersTitleRate: 0.004,
    titlePaidBy: "buyer",
    escrowFlatUsd: 600,
    escrowRate: 0.0012,
    escrowPaidBy: "split",
    notes: ["NV Wave C transfer tax educational sketch; Clark County rates vary."],
  },
  UT: {
    transferTaxRate: 0,
    transferTaxPaidBy: "seller",
    transferTaxLabel: "No statewide Utah transfer tax",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 60,
    recordingMortgageUsd: 60,
    ownersTitleRate: 0.0055,
    lendersTitleRate: 0.004,
    titlePaidBy: "buyer",
    escrowFlatUsd: 575,
    escrowRate: 0.0012,
    escrowPaidBy: "split",
    notes: ["UT Wave C escrow/title sketch; no state transfer tax."],
  },
  NM: {
    transferTaxRate: 0,
    transferTaxPaidBy: "seller",
    transferTaxLabel: "No statewide New Mexico transfer tax",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 55,
    recordingMortgageUsd: 55,
    ownersTitleRate: 0.0055,
    lendersTitleRate: 0.004,
    titlePaidBy: "buyer",
    escrowFlatUsd: 550,
    escrowRate: 0.0012,
    escrowPaidBy: "split",
    notes: ["NM Wave C educational closing sketch."],
  },
  ID: {
    transferTaxRate: 0,
    transferTaxPaidBy: "seller",
    transferTaxLabel: "No statewide Idaho transfer tax",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 55,
    recordingMortgageUsd: 55,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 525,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["ID Wave C educational closing sketch."],
  },
  MT: {
    transferTaxRate: 0,
    transferTaxPaidBy: "seller",
    transferTaxLabel: "No statewide Montana transfer tax",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 55,
    recordingMortgageUsd: 55,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 525,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["MT Wave C educational closing sketch."],
  },
  PA: {
    transferTaxRate: 0.02, // 1% state + ~1% local common sketch
    transferTaxPaidBy: "split",
    transferTaxLabel: "Pennsylvania realty transfer tax (state+local sketch)",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 125,
    recordingMortgageUsd: 125,
    ownersTitleRate: 0.0055,
    lendersTitleRate: 0.004,
    titlePaidBy: "buyer",
    escrowFlatUsd: 650,
    escrowRate: 0.0012,
    escrowPaidBy: "split",
    notes: ["PA Wave D: transfer tax often split; Philly local rate may differ."],
  },
  WV: {
    transferTaxRate: 0.0033, // privilege tax sketch
    transferTaxPaidBy: "seller",
    transferTaxLabel: "West Virginia excise/privilege tax (sketch)",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 50,
    recordingMortgageUsd: 50,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 500,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["WV Wave D educational closing sketch."],
  },
  NY: {
    transferTaxRate: 0.004, // state mansion tax thresholds simplified
    transferTaxPaidBy: "seller",
    transferTaxLabel: "New York state transfer tax (inland sketch; NYC higher)",
    mortgageTaxRate: 0.005,
    mortgageTaxLabel: "New York mortgage recording tax (upstate sketch)",
    recordingDeedUsd: 100,
    recordingMortgageUsd: 100,
    ownersTitleRate: 0.006,
    lendersTitleRate: 0.0045,
    titlePaidBy: "buyer",
    escrowFlatUsd: 700,
    escrowRate: 0.0012,
    escrowPaidBy: "split",
    notes: ["NY Wave D inland sketch — NYC/Long Island rates differ materially."],
  },
  ND: {
    transferTaxRate: 0,
    transferTaxPaidBy: "seller",
    transferTaxLabel: "No statewide North Dakota transfer tax",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 50,
    recordingMortgageUsd: 50,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 475,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["ND Wave E educational closing sketch."],
  },
  SD: {
    transferTaxRate: 0,
    transferTaxPaidBy: "seller",
    transferTaxLabel: "No statewide South Dakota transfer tax",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 50,
    recordingMortgageUsd: 50,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 475,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["SD Wave E educational closing sketch."],
  },
  WY: {
    transferTaxRate: 0,
    transferTaxPaidBy: "seller",
    transferTaxLabel: "No statewide Wyoming transfer tax",
    mortgageTaxRate: 0,
    mortgageTaxLabel: null,
    recordingDeedUsd: 50,
    recordingMortgageUsd: 50,
    ownersTitleRate: 0.005,
    lendersTitleRate: 0.0035,
    titlePaidBy: "buyer",
    escrowFlatUsd: 500,
    escrowRate: 0.001,
    escrowPaidBy: "split",
    notes: ["WY Wave E educational closing sketch."],
  },
};

const DEFAULT_PROFILE: StateClosingProfile = {
  transferTaxRate: 0.002,
  transferTaxPaidBy: "seller",
  transferTaxLabel: "State/local transfer tax (generic sketch)",
  mortgageTaxRate: 0,
  mortgageTaxLabel: null,
  recordingDeedUsd: 60,
  recordingMortgageUsd: 60,
  ownersTitleRate: 0.005,
  lendersTitleRate: 0.0035,
  titlePaidBy: "buyer",
  escrowFlatUsd: 600,
  escrowRate: 0.001,
  escrowPaidBy: "split",
  notes: ["Generic US educational profile — refine when state config is added."],
};

const BUYER_ORIGINATION_RATE = 0.008; // points/origination sketch
const BUYER_APPRAISAL_USD = 650;
const BUYER_INSPECTION_USD = 550;
const BUYER_CREDIT_REPORT_USD = 75;
const BUYER_PREPAID_ESCROW_MONTHS = 3; // property tax + HOI sketch via % of price
const BUYER_PREPAID_RATE = 0.012 / 12; // ~1.2% annual tax+HOI proxy
const SELLER_COMMISSION_RATE = 0.055; // total brokerage sketch
const LOAN_TO_PRICE = 0.8; // assume 20% down for mortgage-tied fees

function roundMoney(n: number): number {
  return Math.round(n);
}

function allocate(
  amount: number,
  paidBy: "buyer" | "seller" | "split",
): { buyer: number; seller: number } {
  if (paidBy === "buyer") return { buyer: amount, seller: 0 };
  if (paidBy === "seller") return { buyer: 0, seller: amount };
  const half = amount / 2;
  return { buyer: half, seller: half };
}

export function estimateClosingCosts(
  listing: ListingDetails,
): SourceResult<ClosingCostsEstimate> {
  const profile = STATE_PROFILES[listing.regionCode] ?? DEFAULT_PROFILE;
  const price = listing.priceUsd;
  const loanAmount = roundMoney(price * LOAN_TO_PRICE);

  const buyerLines: ClosingCostLine[] = [];
  const sellerLines: ClosingCostLine[] = [];

  const push = (
    side: "buyer" | "seller",
    id: string,
    label: string,
    amountUsd: number,
    basis: string,
  ) => {
    const amt = roundMoney(amountUsd);
    if (amt <= 0) return;
    const line: ClosingCostLine = { id, label, amountUsd: amt, basis, side };
    if (side === "buyer") buyerLines.push(line);
    else sellerLines.push(line);
  };

  // Transfer tax
  const transfer = price * profile.transferTaxRate;
  if (transfer > 0) {
    const parts = allocate(transfer, profile.transferTaxPaidBy);
    push(
      "buyer",
      "transfer-buyer",
      profile.transferTaxLabel,
      parts.buyer,
      `${(profile.transferTaxRate * 100).toFixed(2)}% of price · ${profile.transferTaxPaidBy}`,
    );
    push(
      "seller",
      "transfer-seller",
      profile.transferTaxLabel,
      parts.seller,
      `${(profile.transferTaxRate * 100).toFixed(2)}% of price · ${profile.transferTaxPaidBy}`,
    );
  }

  // Mortgage / intangible tax
  if (profile.mortgageTaxRate > 0 && profile.mortgageTaxLabel) {
    push(
      "buyer",
      "mortgage-tax",
      profile.mortgageTaxLabel,
      loanAmount * profile.mortgageTaxRate,
      `${(profile.mortgageTaxRate * 100).toFixed(2)}% of assumed ${Math.round(LOAN_TO_PRICE * 100)}% LTV loan`,
    );
  }

  // Recording
  push(
    "buyer",
    "recording-mortgage",
    "Mortgage recording fee",
    profile.recordingMortgageUsd,
    "Flat educational county recording sketch",
  );
  push(
    "seller",
    "recording-deed",
    "Deed recording fee",
    profile.recordingDeedUsd,
    "Flat educational county recording sketch",
  );

  // Title
  const ownersTitle = price * profile.ownersTitleRate;
  const lendersTitle = loanAmount * profile.lendersTitleRate;
  const ownersParts = allocate(ownersTitle, profile.titlePaidBy);
  push(
    "buyer",
    "owners-title-buyer",
    "Owner’s title insurance (sketch)",
    ownersParts.buyer,
    `${(profile.ownersTitleRate * 100).toFixed(2)}% of price · ${profile.titlePaidBy}`,
  );
  push(
    "seller",
    "owners-title-seller",
    "Owner’s title insurance (sketch)",
    ownersParts.seller,
    `${(profile.ownersTitleRate * 100).toFixed(2)}% of price · ${profile.titlePaidBy}`,
  );
  push(
    "buyer",
    "lenders-title",
    "Lender’s title insurance (sketch)",
    lendersTitle,
    `${(profile.lendersTitleRate * 100).toFixed(2)}% of assumed loan`,
  );

  // Escrow / settlement
  const escrow = profile.escrowFlatUsd + price * profile.escrowRate;
  const escrowParts = allocate(escrow, profile.escrowPaidBy);
  push(
    "buyer",
    "escrow-buyer",
    "Escrow / settlement fee",
    escrowParts.buyer,
    `$${profile.escrowFlatUsd} + ${(profile.escrowRate * 100).toFixed(2)}% · ${profile.escrowPaidBy}`,
  );
  push(
    "seller",
    "escrow-seller",
    "Escrow / settlement fee",
    escrowParts.seller,
    `$${profile.escrowFlatUsd} + ${(profile.escrowRate * 100).toFixed(2)}% · ${profile.escrowPaidBy}`,
  );

  // Buyer percentage / fixed lender & diligence costs
  push(
    "buyer",
    "origination",
    "Loan origination / points sketch",
    loanAmount * BUYER_ORIGINATION_RATE,
    `${(BUYER_ORIGINATION_RATE * 100).toFixed(1)}% of assumed loan`,
  );
  push("buyer", "appraisal", "Appraisal", BUYER_APPRAISAL_USD, "Flat educational fee");
  push("buyer", "inspection", "Home inspection", BUYER_INSPECTION_USD, "Flat educational fee");
  push(
    "buyer",
    "credit",
    "Credit report",
    BUYER_CREDIT_REPORT_USD,
    "Flat educational fee",
  );
  push(
    "buyer",
    "prepaid-escrow",
    "Prepaid taxes/insurance escrow sketch",
    price * BUYER_PREPAID_RATE * BUYER_PREPAID_ESCROW_MONTHS,
    `${BUYER_PREPAID_ESCROW_MONTHS} months × ~1.2%/yr tax+HOI proxy`,
  );

  // Seller commission
  push(
    "seller",
    "commission",
    "Brokerage commission sketch",
    price * SELLER_COMMISSION_RATE,
    `${(SELLER_COMMISSION_RATE * 100).toFixed(1)}% of price (buyer+listing sides combined)`,
  );

  // Condo association estoppel (seller)
  if (listing.propertyType === "condo" || listing.propertyType === "townhome") {
    push(
      "seller",
      "hoa-estoppel",
      "HOA / condo estoppel & docs",
      350,
      "Flat educational fee for attached housing",
    );
  }

  const buyerTotalUsd = buyerLines.reduce((s, l) => s + l.amountUsd, 0);
  const sellerTotalUsd = sellerLines.reduce((s, l) => s + l.amountUsd, 0);

  const priceBasisLabel =
    listing.priceSource === "assessed_just_value"
      ? "Assessed Just Value (county assessor)"
      : listing.priceSource.replace(/_/g, " ");

  return {
    status: "estimated",
    source:
      listing.priceSource === "assessed_just_value"
        ? "Educational closing-cost heuristic by state + Assessed Just Value"
        : "Educational closing-cost heuristic by state + educational price basis",
    data: {
      regionCode: listing.regionCode,
      priceUsd: price,
      propertyTypeLabel: listing.propertyTypeLabel,
      priceSource: listing.priceSource,
      buyerTotalUsd,
      sellerTotalUsd,
      buyerLines,
      sellerLines,
      assumptions: [
        `Price basis $${price.toLocaleString()} (${priceBasisLabel}).`,
        ...(listing.comparisonPriceUsd != null && listing.comparisonPriceSource
          ? [
              `Secondary comparison $${listing.comparisonPriceUsd.toLocaleString()} (${listing.comparisonPriceSource.replace(/_/g, " ")}) — not used as the closing-cost driver when Assessed Just Value is present.`,
            ]
          : []),
        `Assumes ${Math.round(LOAN_TO_PRICE * 100)}% LTV financing for buyer lender-tied fees.`,
        ...profile.notes,
        ...listing.notes,
      ],
      method:
        "State transfer/recording/title/escrow profiles + typical % fees (commission, origination) applied to Assessed Just Value when available (else educational price basis) and property type.",
      disclaimer:
        "Educational estimate only — not a Closing Disclosure, ALTA settlement statement, or title quote. Local customs, city transfer taxes, credits, lender fees, and negotiated commission change totals. Confirm with a closing attorney / title company and lender.",
    },
  };
}
