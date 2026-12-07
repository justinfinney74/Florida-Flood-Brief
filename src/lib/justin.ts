import type { JustinProfile } from "./types";

/** Public contact / CTA profile — product-branded (no personal name in UI). */
export const justin: JustinProfile = {
  name: "Parcel Flood Check",
  title: "Property diligence brief",
  market: "Nationwide brief — coastal adapters where live; federal flood data across all 56 markets",
  phone: process.env.NEXT_PUBLIC_JUSTIN_PHONE?.trim() || "(941) 555-0142",
  email: process.env.NEXT_PUBLIC_JUSTIN_EMAIL?.trim() || "contact@example.com",
  calendlyUrl: process.env.NEXT_PUBLIC_CALENDLY_URL?.trim() || "https://calendly.com/",
  note:
    "Flood and insurance questions come up on almost every coastal deal. This brief surfaces the public-data picture for an address before a property walk — then you can dig into lender requirements, elevation certificates, and what buyers in that pocket actually care about.",
};
