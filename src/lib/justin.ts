import type { JustinProfile } from "./types";

export const justin: JustinProfile = {
  name: "Justin",
  title: "Florida Real Estate Advisor",
  market: "Florida, North Carolina, and Houston/Galveston coastal Texas",
  phone: "(941) 555-0142",
  email: "justin@example.com",
  calendlyUrl:
    process.env.NEXT_PUBLIC_CALENDLY_URL?.trim() || "https://calendly.com/",
  note:
    "Flood and insurance questions come up on almost every coastal Florida deal I work. I built this brief so you can see the public-data picture for any Florida address before we walk a property — then we can dig into lender requirements, elevation certificates, and what buyers in that pocket actually care about.",
};
