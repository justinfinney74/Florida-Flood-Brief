import type { JustinProfile } from "./types";

/**
 * Public contact / CTA profile for PAP USA (Parcel and Property USA).
 * `name` is intentionally empty — personal names are not shown in UI;
 * product branding lives in titles/headers, not as a name substitute.
 */
export const justin: JustinProfile = {
  name: "",
  title: "PAP USA · Parcel and Property USA",
  market: "Nationwide brief — coastal adapters where live; federal flood data across all 56 markets",
  phone: process.env.NEXT_PUBLIC_JUSTIN_PHONE?.trim() || "(941) 555-0142",
  email: process.env.NEXT_PUBLIC_JUSTIN_EMAIL?.trim() || "contact@example.com",
  calendlyUrl: process.env.NEXT_PUBLIC_CALENDLY_URL?.trim() || "https://calendly.com/",
  note:
    "Flood and insurance questions come up on almost every coastal deal. This brief from PAP USA (Parcel and Property USA) surfaces the public-data picture for an address before a property walk — then you can dig into lender requirements, elevation certificates, and what buyers in that pocket actually care about.",
};
