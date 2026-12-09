import type { RiskReport } from "./types";

/** Compact property brief for Claude grounding — no PII beyond the researched address. */
export function buildChatGrounding(report: RiskReport): string {
  const lines: string[] = [];
  const g = report.geocode;
  lines.push(`Address: ${g.address}`);
  lines.push(`Coordinates: ${g.lat}, ${g.lng}`);
  if (g.zip) lines.push(`ZIP: ${g.zip}`);
  lines.push(`Region: ${report.regionCode}`);

  const flood = report.floodZone.data;
  if (flood) {
    lines.push(
      `FEMA flood zone: ${flood.fldZone}${flood.zoneSubtype ? ` (${flood.zoneSubtype})` : ""}; SFHA=${flood.sfha ? "yes" : "no"}${
        flood.staticBfe != null ? `; static BFE ~${flood.staticBfe} ft` : ""
      }`,
    );
  } else {
    lines.push(`FEMA flood zone: ${report.floodZone.note || report.preview.floodZoneLabel || "unavailable"}`);
  }

  if (report.elevation.data) {
    lines.push(
      `Elevation: ${report.elevation.data.elevationFt.toFixed(1)} ${report.elevation.data.units} (${report.elevation.data.datum})`,
    );
  } else if (report.preview.elevationFt != null) {
    lines.push(`Elevation (preview): ~${report.preview.elevationFt} ft`);
  }

  const evac = report.evacuation.data;
  if (evac) {
    lines.push(
      `Evacuation: level ${evac.level}${evac.stormCategory ? `; storm cat ${evac.stormCategory}` : ""}${
        evac.surgeHeightFt != null ? `; surge up to ~${evac.surgeHeightFt} ft` : ""
      }`,
    );
  } else {
    lines.push(`Evacuation: ${report.evacuation.note || report.evacuation.status}`);
  }

  if (report.surge.data?.summary) {
    lines.push(`Storm surge: ${report.surge.data.summary}`);
  }

  const tax = report.parcelTax?.data;
  if (tax) {
    lines.push(`County / parcel tax: ${tax.county}${tax.parcelId ? `; parcel ${tax.parcelId}` : ""}`);
    if (tax.ownerName) lines.push(`Current owner: ${tax.ownerName}`);
    if (tax.legalDescription) lines.push(`Legal description: ${tax.legalDescription}`);
    if (tax.marketOrJustUsd != null) {
      lines.push(`Assessed Just Value: $${Math.round(tax.marketOrJustUsd).toLocaleString()}`);
    }
    if (tax.assessedUsd != null) {
      lines.push(`Assessed: $${Math.round(tax.assessedUsd).toLocaleString()}`);
    }
    if (tax.taxAmountUsd != null) {
      lines.push(
        `Annual tax bill: $${tax.taxAmountUsd.toLocaleString()}${
          tax.valuationYear != null ? ` (${tax.valuationYear})` : ""
        }`,
      );
    } else {
      lines.push("Annual tax bill: not published by county on this lookup");
    }
    if (tax.ownershipHistory?.length) {
      lines.push("Ownership / transfer history:");
      for (const t of tax.ownershipHistory.slice(0, 12)) {
        lines.push(
          `- ${t.dateLabel ?? "date n/a"} · ${
            t.amountUsd != null ? `$${Math.round(t.amountUsd).toLocaleString()}` : "amount n/a"
          }${t.grantee ? ` · to ${t.grantee}` : ""}${t.deedRef ? ` · ${t.deedRef}` : ""}`,
        );
      }
    }
    if (tax.taxPaymentHistory?.length) {
      lines.push("Tax payment history:");
      for (const p of tax.taxPaymentHistory.slice(0, 12)) {
        lines.push(
          `- ${p.year ?? "year n/a"} · ${
            p.amountUsd != null ? `$${Math.round(p.amountUsd).toLocaleString()}` : "amount n/a"
          }${p.status ? ` · ${p.status}` : ""}`,
        );
      }
    }
    if (tax.priorSaleHistory?.length) {
      lines.push("Prior sale history:");
      for (const s of tax.priorSaleHistory.slice(0, 12)) {
        lines.push(
          `- ${s.dateLabel ?? "date n/a"} · ${
            s.amountUsd != null ? `$${Math.round(s.amountUsd).toLocaleString()}` : "amount n/a"
          }`,
        );
      }
    }
    if (tax.imapUrl) lines.push(`iMap: ${tax.imapUrl}`);
  } else if (report.parcelTax) {
    lines.push(`Parcel tax: ${report.parcelTax.note || report.parcelTax.status}`);
  }

  const hazards = report.hazards?.data;
  if (hazards) {
    lines.push(
      `Multi-hazard composite: ${hazards.compositeRating ?? "n/a"}${
        hazards.compositeScore != null ? ` (score ${hazards.compositeScore.toFixed(1)})` : ""
      }`,
    );
    for (const b of hazards.bands.slice(0, 12)) {
      lines.push(
        `- ${b.label}: ${b.rating ?? "—"}${b.score != null ? ` / NRI ${b.score.toFixed(1)}` : ""}`,
      );
    }
  }

  if (report.premium?.data && report.premium.data.applicableToParcel !== false) {
    lines.push(
      `Educational flood insurance band: $${report.premium.data.annualLowUsd.toLocaleString()}–$${report.premium.data.annualHighUsd.toLocaleString()}/yr`,
    );
  }
  if (report.homeowners?.data && report.homeowners.data.applicableToParcel !== false) {
    lines.push(
      `Homeowners insurance estimate: $${report.homeowners.data.annualLowUsd.toLocaleString()}–$${report.homeowners.data.annualHighUsd.toLocaleString()}/yr`,
    );
  }

  lines.push(
    "Disclaimer: educational public-data brief only — not advice, a quote, a determination, or a tax/insurance payoff.",
  );
  return lines.join("\n");
}

export const CHAT_SYSTEM_PROMPT = `You are the Parcel and Property USA brief assistant. Answer briefly and clearly using ONLY the grounded property context provided. If something is missing from the context, say it is not in this brief. Do not invent flood zones, tax bills, or evacuation levels. Label insurance and cost figures as educational estimates. Prefer short paragraphs or bullets.`;
