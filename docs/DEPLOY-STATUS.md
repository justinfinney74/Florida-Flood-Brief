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

## Production check — 2026-12-07 ~15:15 ET (API + browser)

Verified on https://florida-flood-brief.vercel.app for `2206 Avenue A, Bradenton Beach, FL` ([Check production Avenue A UI](bc-2ef04aed-db6e-5ae1-bd7c-cfaf6c564520)):

| Check | Live result |
|-------|-------------|
| Soft-preview price label | **Listing price driver: $2,140,456 · assessed just value** (no county parentheses) |
| Unlocked closing basis | **FL · SINGLE-FAMILY HOME · PRICE $2,140,456 (ASSESSED JUST VALUE)** (no county) |
| About all-in-one tagline | **missing** — still “address-level flood brief for deals…” |
| PAP USA contact | **missing** — CONTACT / Walk the risk on the deal / Book a walkthrough |

Evidence: `/opt/cursor/artifacts/run9-3-preview-price-zoom.png`, `run9-6-closing-price-zoom.png`, `run9-7-about.png`, `run9-8-contact.png`, `run9-prod-avenue-a-lookup-and-copy-check.mp4`

## Alert rule

1. In Vercel, redeploy production from `cursor/pfc-closing-costs-deploy-232d` @ `8ba0d8c` (or merge to the branch Vercel tracks and redeploy).
2. Smoke: `2206 Avenue A, Bradenton Beach, FL` → expect `Assessed Just Value: $2,140,456 (Manatee County)`.
3. Confirm About tagline + Contact: PAP USA on the homepage.
4. Flip status to `LIVE_FULL_SECTIONS` when those three checks pass.
