import type { ReactNode } from "react";
import { LEGAL_PRODUCT_NAME } from "@/lib/legal";

export const metadata = {
  title: `Privacy Policy | ${LEGAL_PRODUCT_NAME}`,
  description: "How Parcel and Property USA handles lead and usage data.",
};

export default function PrivacyLayout({ children }: { children: ReactNode }) {
  return children;
}
