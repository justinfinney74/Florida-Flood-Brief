# Deploy status — Parcel Flood Check / PAP USA

| Field | Value |
|-------|-------|
| **Status** | `AWAITING_VERCEL_REDEPLOY` — code ready on deploy branch; production still on older UI until Justin redeploys |
| **Production URL** | https://florida-flood-brief.vercel.app |
| **Deploy branch** | `cursor/pfc-closing-costs-deploy-232d` @ `8ba0d8c` |
| **Verified (local / API)** | 2026-12-07 ~15:15 America/Toronto |
| **Justin notified** | GitHub issue #1 comment (this pass) |

## What’s on the deploy branch (not yet verified live)

- Soft preview / brief: `Assessed Just Value: $amount (County)` — not “Listing price driver”
- About tagline: *Parcel and Property USA is an address-level, all-in-one property diligence report.*
- Contact: **PAP USA** / Contact Parcel and Property USA
- Assessors: Manatee, Cuyahoga, Marion IN, Wake NC (+ prior adapters)

## Production check (before this push) — 2026-12-07 ~15:15 ET

| Check | Live result |
|-------|-------------|
| Soft-preview price label | **Listing price driver:** $2,140,456 · assessed just value |
| About all-in-one tagline | **missing** (still “address-level flood brief for deals”) |
| PAP USA contact | **missing** (Contact / Book a walkthrough) |

## Alert rule

1. In Vercel, redeploy production from `cursor/pfc-closing-costs-deploy-232d` @ `8ba0d8c` (or merge to the branch Vercel tracks and redeploy).
2. Smoke: `2206 Avenue A, Bradenton Beach, FL` → expect `Assessed Just Value: $2,140,456 (Manatee County)`.
3. Confirm About tagline + Contact: PAP USA on the homepage.
4. Flip status to `LIVE_FULL_SECTIONS` when those three checks pass.
