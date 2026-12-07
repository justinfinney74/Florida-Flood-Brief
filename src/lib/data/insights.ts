import type { EvacuationData, FloodZoneData, SourceResult } from "../types";

export function buildResaleInsight(
  flood: SourceResult<FloodZoneData>,
  evacuation: SourceResult<EvacuationData>,
): SourceResult<{
  impactSummary: string;
  severity: "low" | "moderate" | "elevated" | "high";
}> {
  const zone = flood.data?.fldZone?.toUpperCase() ?? "";
  const sfha = flood.data?.sfha ?? false;
  const level = evacuation.data?.level?.toUpperCase() ?? "";

  let severity: "low" | "moderate" | "elevated" | "high" = "low";
  if (zone.startsWith("V") || level === "A") severity = "high";
  else if (sfha || level === "B") severity = "elevated";
  else if (zone === "X" && flood.data?.zoneSubtype?.includes("0.2")) severity = "moderate";

  const impactSummary =
    severity === "high"
      ? "Coastal high-velocity or early-evac locations often see longer buyer diligence, mandatory insurance talks, and sharper pricing vs inland comps."
      : severity === "elevated"
        ? "SFHA or earlier evacuation levels commonly affect lender requirements and buyer pool size — comps still close, but elevation docs matter more."
        : severity === "moderate"
          ? "Outside the 1% annual-chance zone but in the 0.2% (500-year) area — buyers still ask about premiums; impact is usually milder than AE/VE."
          : "Lower mapped flood hazard relative to barrier-island SFHA inventory; still disclose residual risk and insurance options.";

  return {
    status: "estimated",
    source: "Justin market heuristic (educational)",
    data: { impactSummary, severity },
  };
}
