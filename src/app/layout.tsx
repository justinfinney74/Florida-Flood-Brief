import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PFC | Parcel Flood Check",
  description:
    "Address-level flood zone, elevation, and educational insurance context for real estate deals — with Justin’s concierge briefing.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
