import type { PfcProfile } from "./types";

export const pfc: PfcProfile = {
  name: "PFC",
  title: "Parcel Flood Check",
  market: "Florida, Carolinas, and Houston/Galveston coastal Texas",
  phone: process.env.NEXT_PUBLIC_PFC_PHONE?.trim() || "(941) 555-0142",
  email: process.env.NEXT_PUBLIC_PFC_EMAIL?.trim() || "hello@pfc.example",
  calendlyUrl:
    process.env.NEXT_PUBLIC_CALENDLY_URL?.trim() || "https://calendly.com/",
  contactTagline: "Walk the risk with PFC",
  note:
    "Flood and insurance questions come up on almost every coastal Florida deal. PFC pulls the public-data picture for an address before a property walk — then you can dig into lender requirements, elevation certificates, and what buyers in that pocket actually care about.",
};
