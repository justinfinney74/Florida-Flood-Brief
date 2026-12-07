#!/usr/bin/env node
/**
 * After a successful production smoke, mark DEPLOY-STATUS and email Justin
 * (via Resend) that the full-section brief is live.
 *
 * Usage:
 *   node scripts/notify-golive.mjs [baseUrl]
 * Env:
 *   RESEND_API_KEY (required to send)
 *   JUSTIN_NOTIFY_EMAIL or NEXT_PUBLIC_JUSTIN_EMAIL
 *   RESEND_FROM_EMAIL (optional)
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const base = (process.argv[2] || "https://florida-flood-brief.vercel.app").replace(
  /\/$/,
  "",
);
const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const statusPath = join(root, "docs", "DEPLOY-STATUS.md");

const SECTIONS = [
  "Flood zone + elevation + evacuation / surge",
  "Educational flood insurance band",
  "Homeowners insurance estimate",
  "Nationwide mortgage rates + P&I examples",
  "Closing costs calculator (buyer + seller)",
  "1031 exchange numerical walkthrough",
];

async function smokeUnlock(address) {
  const reportRes = await fetch(`${base}/api/report`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address }),
  });
  const report = await reportRes.json().catch(() => ({}));
  if (!reportRes.ok) {
    throw new Error(`report ${reportRes.status}: ${report.error || JSON.stringify(report)}`);
  }
  const unlockRes = await fetch(`${base}/api/unlock`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      searchId: report.searchId,
      reportToken: report.reportToken,
      name: "Go-Live Smoke",
      email: "golive-smoke@example.com",
    }),
  });
  const unlock = await unlockRes.json().catch(() => ({}));
  if (!unlockRes.ok || !unlock.unlocked) {
    throw new Error(`unlock failed: ${unlock.error || JSON.stringify(unlock)}`);
  }
  const r = unlock.report || {};
  const flags = {
    mortgage: Boolean(r.mortgage?.data),
    homeowners: Boolean(r.homeowners?.data),
    exchange1031: Boolean(r.exchange1031?.data),
    closingCosts: Boolean(r.closingCosts?.data),
    flood: Boolean(r.floodZone || r.preview?.floodZoneLabel),
  };
  return { flags, region: r.regionCode, address: r.geocode?.address };
}

async function sendResend({ url, verifiedAt, flags }) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const to =
    process.env.JUSTIN_NOTIFY_EMAIL?.trim() ||
    process.env.NEXT_PUBLIC_JUSTIN_EMAIL?.trim() ||
    "justin@example.com";
  const from =
    process.env.RESEND_FROM_EMAIL?.trim() || "Flood Brief <onboarding@resend.dev>";

  if (!apiKey) {
    return { sent: false, reason: "RESEND_API_KEY not configured", to };
  }

  const missing = Object.entries(flags)
    .filter(([, ok]) => !ok)
    .map(([k]) => k);
  const body = {
    from,
    to,
    subject: missing.length
      ? `PFC deploy live — check missing sections (${missing.join(", ")})`
      : "PFC live on Vercel — full brief sections ready",
    text: [
      "Parcel Flood Check go-live check finished.",
      `URL: ${url}`,
      `Verified (UTC): ${verifiedAt}`,
      "",
      "Section flags:",
      ...Object.entries(flags).map(([k, v]) => `• ${k}: ${v ? "OK" : "MISSING"}`),
      "",
      "Expected sections:",
      ...SECTIONS.map((s) => `• ${s}`),
    ].join("\n"),
  };

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      sent: false,
      reason: json.message || `Resend HTTP ${res.status}`,
      to,
    };
  }
  return { sent: true, to, id: json.id };
}

const verifiedAt = new Date().toISOString();
let smoke;
try {
  smoke = await smokeUnlock("1600 Ringling Blvd, Sarasota, FL 34236");
} catch (e) {
  console.error("SMOKE_FAILED", e instanceof Error ? e.message : e);
  process.exit(1);
}

const notify = await sendResend({ url: base, verifiedAt, flags: smoke.flags });

const allOk = Object.values(smoke.flags).every(Boolean);
const status = `# Deploy status — Parcel Flood Check

| Field | Value |
|-------|-------|
| **Status** | ${allOk ? "LIVE_FULL_SECTIONS" : "LIVE_PARTIAL"} |
| **URL** | ${base} |
| **Verified (UTC)** | ${verifiedAt} |
| **Justin notified** | ${notify.sent ? `yes → ${notify.to}` : `no (${notify.reason})`} |
| **Region smoked** | ${smoke.region || "—"} |

## Section flags

| Section | Present |
|---------|---------|
| flood | ${smoke.flags.flood ? "yes" : "no"} |
| homeowners | ${smoke.flags.homeowners ? "yes" : "no"} |
| mortgage | ${smoke.flags.mortgage ? "yes" : "no"} |
| closingCosts | ${smoke.flags.closingCosts ? "yes" : "no"} |
| exchange1031 | ${smoke.flags.exchange1031 ? "yes" : "no"} |

## Alert rule

Run \`node scripts/notify-golive.mjs\` immediately after a production Vercel deploy that ships these sections. Re-arm or re-run until **Justin notified = yes** when \`RESEND_API_KEY\` is available.
`;

mkdirSync(dirname(statusPath), { recursive: true });
writeFileSync(statusPath, status, "utf8");
console.log(JSON.stringify({ base, allOk, flags: smoke.flags, notify, statusPath }, null, 2));
if (!allOk) process.exit(2);
