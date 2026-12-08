# Deploy status — Parcel Flood Check / PAP USA

| Field | Value |
|-------|-------|
| **Status** | `TEMP_PREVIEW_LIVE` — anonymous Vercel temporary deploy smoked + refreshed; durable production still awaiting claim / CLI login (step 99 blocked) |
| **Production URL (durable)** | https://florida-flood-brief.vercel.app (older build until redeploy; HTTP 200) |
| **Temporary preview URL** | https://swift-nickel-dflzm4u.tmp.now |
| **Claim URL** | https://vercel.com/claim-deployment?code=f3fa6e6c-b0f2-4e69-98c0-4e5639b3f702 |
| **Temp expiry** | ~10 minutes from last refresh 2026-12-07 ~23:37 America/Toronto (claim to keep; anonymous temp window shortened) |
| **Deploy branch** | `cursor/commercial-utilities-232d` @ latest push |
| **Local preview** | http://127.0.0.1:3001 (HTTP 200) |
| **Verified (local smoke)** | 2026-12-07 ~22:34 America/Toronto — **47/47** markets green |
| **Verified (temp deploy)** | 2026-12-07 ~23:37 America/Toronto — refreshed same URL; Nashville 305 Broadway report 200 with commercial median/HOI N/A |
| **Justin notified** | This DEPLOY-STATUS + CONTINUOUS-PLAN step 98/99 |

## What’s on the ship branch (ready for durable prod)

- Full parity **47/56**; nine markets permanently documented-none with public disclosures (`not published` empty hints)
- Territory Nominatim place geocode fallback (AS/MP/GU/VI/PR)
- Assessed Just Value headlines + PAP USA / Parcel and Property USA branding
- Unified lookup: flood, hazards, HOI, mortgage, closing, utilities, 1031, parcel tax, property history

## Temporary deploy checks — 2026-12-07 ~22:50 America/Toronto

| Check | Result |
|-------|--------|
| `GET /` | HTTP 200 |
| `POST /api/report` `2206 Avenue A, Bradenton Beach, FL` | HTTP 200 · `regionCode=FL` · 22 unified sections · `storage=memory-token` |
| `POST /api/report` `Pago Pago, American Samoa` | HTTP 200 · `regionCode=AS` · `evac`/`parcelTax` `emptyHint=not published` |

## Durable go-live rule

1. Claim the temporary deployment **or** log into Vercel and redeploy production from `cursor/full-parity-remaining-232d`.
2. Smoke: Avenue A → Assessed Just Value (Manatee) + About/Contact PAP USA.
3. Smoke: AS/MP → soft preview with `not published` (not “pending”) for local evac / assessor gaps.
4. Flip this file to `LIVE_FULL_SECTIONS` when those checks pass on the durable host.


## Temporary deploy refresh — 2026-12-07 ~23:37 America/Toronto

| Check | Result |
|-------|--------|
| `npx vercel deploy --temporary` | Same URL https://swift-nickel-dflzm4u.tmp.now READY (expires ~10 min unless claimed) |
| Claim | https://vercel.com/claim-deployment?code=f3fa6e6c-b0f2-4e69-98c0-4e5639b3f702 |
| `POST /api/report` 305 Broadway Nashville | HTTP 200 · commercial gate (median/HOI N/A) |
