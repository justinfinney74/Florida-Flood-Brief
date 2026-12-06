# Durable hosting status — 2026-12-06

## Result

**Live URL:** https://florida-flood-brief.vercel.app  
**publish-app availability:** false (not required — Justin completed Vercel import)  
**awaitingUser:** no  
**Branch:** `main` @ verified live after Justin deploy

## Production smoke (parent agent) — 2026-12-06 ~14:36 America/Toronto

| Check | Result |
|-------|--------|
| `GET /` | HTTP 200 — title `Florida Flood Brief \| Justin` |
| `GET /admin` | HTTP 200 |
| `POST /api/report` (`1600 Ringling Blvd, Sarasota, FL`) | OK — zone **X**, `storage: memory-token`, `reportToken` issued |
| `POST /api/unlock` | OK — full report with FEMA zone + educational premium band |

## Prior agent checks

| Check | Result |
|-------|--------|
| [Publish app from repo VM](bc-d4be742d-1c11-5c02-88a1-4994f0964ca1) | build OK; `publish-app` absent; no `VERCEL_TOKEN` |
| [Publish flood app from repo](bc-719e97b0-df54-5563-a3a0-c3af744842fc) | same blockers; CI green on `main` |

## Optional later secrets

`REPORT_TOKEN_SECRET`, `DATABASE_URL`, `RESEND_*`, `NEXT_PUBLIC_MAPBOX_TOKEN` — app runs without them in memory-token + Census/OSM mode.


## Rename (2026-12-06 ~14:38 ET)

- Target GitHub repo: `justinfinney74/home-flood-zone-usa` (agent cannot rename — GitHub App lacks admin rename; Justin must rename in Settings).
- Target Vercel project name/slug: `home-flood-zone-usa` (display intent: Home Flood Zone USA). Agents blocked by Vercel login.
- Live URL before rename: `https://florida-flood-brief.vercel.app` (still HTTP 200).
