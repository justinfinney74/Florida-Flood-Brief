/**
 * Canonical “Prepared from this one search” strip — order is the number source.
 * Section headings and jump anchors must match these labels / ids.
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
  riverine_flood: "Riverine and Inland Flood",
  strong_wind: "Strong Wind",
  lightning: "Lightning",
  landslide: "Landslide",
  cold_wave: "Cold Wave",
};

/** Non-hazard strip entries in display order (hazards expand between multiHazard and premium). */
export const STRIP_CORE_BEFORE_HAZARDS = [
  { id: "flood", label: "FEMA flood zone" },
  { id: "elevation", label: "Elevation" },
  { id: "evac", label: "Evacuation zone" },
  { id: "surge", label: "Storm surge" },
  { id: "hazards", label: "Multi-hazard risk assessment" },
] as const;

export const STRIP_CORE_AFTER_HAZARDS = [
  { id: "premium", label: "Educational insurance band" },
  { id: "hoi", label: "Homeowners Insurance Estimate" },
  { id: "mortgage", label: "Nationwide Mortgage Rates" },
  { id: "homePrice", label: "Home Price" },
  { id: "closing", label: "Closing Costs Estimate" },
  { id: "utilities", label: "Utility Bill Estimate" },
  { id: "parcelTax", label: "Parcel Tax and IMAP Estimate" },
  { id: "propertyHistory", label: "Property History" },
  { id: "exchange1031", label: "1031 Exchange Walkthrough" },
] as const;

/** 1-based strip number for a section id (flood, elevation, hazard-hurricane, …). */
export function stripNumberForId(sectionId: string): number | null {
  let n = 1;
  for (const row of STRIP_CORE_BEFORE_HAZARDS) {
    if (row.id === sectionId) return n;
    n += 1;
  }
  for (const hid of STRIP_HAZARD_IDS) {
    if (`hazard-${hid}` === sectionId || hid === sectionId) return n;
    n += 1;
  }
  for (const row of STRIP_CORE_AFTER_HAZARDS) {
    if (row.id === sectionId) return n;
    n += 1;
  }
  return null;
}
