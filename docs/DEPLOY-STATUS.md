# Deploy status — Parcel Flood Check

| Field | Value |
|-------|-------|
| **Status** | `LOCAL_FULL_SECTIONS` — production Vercel redeploy **blocked** (no `VERCEL_TOKEN` / CLI credentials in this agent) |
| **Production URL** | https://florida-flood-brief.vercel.app (still on older build until redeploy) |
| **Branch** | `cursor/pfc-closing-costs-deploy-232d` |
| **Verified (local)** | 2026-12-07 ~12:55 America/Toronto |
| **Justin notified** | pending Resend key / issue comment below |

## Section flags (local unlock smoke — Sarasota)

| Section | Present |
|---------|---------|
| flood | yes |
| homeowners | yes |
| mortgage | yes |
| closingCosts | yes |
| exchange1031 | yes |
| utilities | yes |
| parcelTax | yes |
| propertyHistory | no (last-sale empty on that sample parcel) |

## Alert rule

1. Redeploy production from `cursor/pfc-closing-costs-deploy-232d` (or merge to `main` if GitHub↔Vercel is linked).
2. Run `node scripts/notify-golive.mjs https://florida-flood-brief.vercel.app` with `RESEND_API_KEY` + `JUSTIN_NOTIFY_EMAIL`.
3. Flip status to `LIVE_FULL_SECTIONS` when production unlock shows the new sections.
