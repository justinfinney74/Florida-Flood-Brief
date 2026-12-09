"use client";

import { ReportPanel } from "./FloodFunnel";
import type { RiskReport } from "@/lib/types";

/** Client-facing shared brief — dossier only, no app search shell (TASK-QUEUE #9). */
export function SharedBriefClient({ report }: { report: RiskReport }) {
  return <ReportPanel report={report} shareMode emailNotify={null} />;
}
