/**
 * Canonical “Prepared from this one search” strip — order is the number source.
 * Section headings and jump anchors must match these labels / ids.
 * Labels use title case (every word capitalized, including And).
 *
 * Presentation order (Justin / realtor usability):
 *  1. Tax + property info first (Property Tax And IMAP, Property History)
 *  2. Financial / insurance / utilities mid-page
 *  3. Flood, storm, evacuation, multi-hazard (+ per-hazard bands) at the bottom
 */
export const STRIP_HAZARD_IDS = [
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

export type StripHazardId = (typeof STRIP_HAZARD_IDS)[number];

/** Fixed strip hazard labels (override HAZARD_SPECS when they differ). */
export const STRIP_HAZARD_LABELS: Record<StripHazardId, string> = {
  hurricane: "Hurricane Tropical Cyclone",
  tornado: "Tornado",
  wildfire: "Wildfire",
  earthquake: "Earthquake",
  hail: "Hail",
  heat: "Extreme Heat",
  coastal_flood: "Coastal Flood",
  riverine_flood: "Riverine And Inland Flood",
  strong_wind: "Strong Wind",
  lightning: "Lightning",
  landslide: "Landslide",
  cold_wave: "Cold Wave",
};

/** Lead strip: tax / property first (number 1 = Property Tax And IMAP). */
export const STRIP_CORE_LEAD = [
  { id: "parcelTax", label: "Property Tax And IMAP" },
  { id: "propertyHistory", label: "Property History" },
] as const;

/** Mid-page financial / insurance / utilities. */
export const STRIP_CORE_MID = [
  { id: "homePrice", label: "Home Price" },
  { id: "premium", label: "Educational Insurance Band" },
  { id: "hoi", label: "Homeowners Insurance Estimate" },
  { id: "mortgage", label: "Nationwide Mortgage Rates" },
  { id: "closing", label: "Closing Costs Estimate" },
  { id: "utilities", label: "Utility Bill Estimate" },
  { id: "exchange1031", label: "1031 Exchange Walkthrough" },
] as const;

/**
 * Flood / storm / evacuation block — bottom of page.
 * Multi-hazard overview is followed by per-hazard bands (STRIP_HAZARD_IDS).
 */
export const STRIP_CORE_FLOOD_TAIL = [
  { id: "flood", label: "FEMA Flood Zone" },
  { id: "elevation", label: "Elevation" },
  { id: "evac", label: "Evacuation Zone" },
  { id: "surge", label: "Storm Surge" },
  { id: "hazards", label: "Multi-Hazard Risk Assessment" },
] as const;

/** @deprecated Prefer STRIP_CORE_FLOOD_TAIL — flood block now at bottom. */
export const STRIP_CORE_BEFORE_HAZARDS = STRIP_CORE_FLOOD_TAIL;

/** @deprecated Prefer STRIP_CORE_LEAD + STRIP_CORE_MID */
export const STRIP_CORE_AFTER_HAZARDS = [
  ...STRIP_CORE_LEAD,
  ...STRIP_CORE_MID,
] as const;

/** 1-based strip number for a section id (parcelTax=1 … flood/evac near end). */
export function stripNumberForId(sectionId: string): number | null {
  let n = 1;
  for (const row of STRIP_CORE_LEAD) {
    if (row.id === sectionId) return n;
    n += 1;
  }
  for (const row of STRIP_CORE_MID) {
    if (row.id === sectionId) return n;
    n += 1;
  }
  for (const row of STRIP_CORE_FLOOD_TAIL) {
    if (row.id === sectionId) return n;
    n += 1;
  }
  for (const hid of STRIP_HAZARD_IDS) {
    if (`hazard-${hid}` === sectionId || hid === sectionId) return n;
    n += 1;
  }
  return null;
}
