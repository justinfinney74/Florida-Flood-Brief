/**
 * Central legal posture for PFC — proprietary IP + liability disclaimers.
 * Displayed in UI, terms, privacy, and section footers so any future assignee
 * of the product inherits the same educational / no-personal-liability framing.
 *
 * Not a substitute for counsel-reviewed contracts; counsel should finalize
 * before sale or broad public launch.
 */

export const LEGAL_OWNER_NAME = "Parcel Flood Check";
export const LEGAL_PRODUCT_NAME = "PFC (Parcel Flood Check)";
export const LEGAL_YEAR = new Date().getFullYear();

/** Short copyright / ownership line for footers and meta. */
export const COPYRIGHT_NOTICE = `© ${LEGAL_YEAR} ${LEGAL_OWNER_NAME}. ${LEGAL_PRODUCT_NAME} and all related content, data compilations, software, design, and branding are proprietary intellectual property. All rights reserved.`;

/** Compact IP line for cramped UI. */
export const IP_SHORT =
  "Proprietary IP of Parcel Flood Check — content, data compilations, code, design & branding. All rights reserved.";

/**
 * Master liability disclaimer — educational / public-records / no advice /
 * no guarantee / no personal liability. Intended to travel with the app if sold.
 */
export const LIABILITY_DISCLAIMER = `${LEGAL_PRODUCT_NAME} provides educational information compiled from public records and third-party public data sources. Nothing in this application is professional advice (including legal, tax, insurance, appraisal, surveying, lending, or investment advice), a commitment, binder, quote, Closing Disclosure, title commitment, survey, or guarantee of accuracy or completeness. Flood zones, multi-hazard risk bands (hurricane, tornado, wildfire, earthquake, hail, heat, and related NRI/community indexes), elevation, evacuation context, insurance bands, mortgage examples, closing-cost estimates, utility estimates, tax/assessor figures, property history, 1031 illustrations, and related outputs may be incomplete, outdated, or estimated. You alone are responsible for decisions made using this information. Confirm all figures with licensed professionals and primary sources before acting. ${LEGAL_OWNER_NAME} and any operators, licensors, or future assignees of this application disclaim personal and entity liability to the fullest extent permitted by law for any loss or decision arising from use of the app.`;

/** One-liner under each data section. */
export const SECTION_DISCLAIMER_SHORT =
  "Educational only · public-records / estimate based · not professional advice · not a guarantee · no personal liability for Parcel Flood Check or assignees";

export const SECTION_LABELS = [
  "mortgage estimates",
  "insurance bands",
  "flood / evacuation data",
  "multi-hazard risk bands",
  "closing costs",
  "utility estimates",
  "tax / parcel records",
  "property history",
  "1031 illustrations",
] as const;

export function sectionDisclaimer(topic: string): string {
  return `${topic}: educational illustration only, derived from public records or models where noted — not advice, not a guarantee. Parcel Flood Check and any future owner of this app bear no personal liability for decisions you make based on this section.`;
}
