# Home Flood Zone USA (Justin)

Lead-magnet flood brief: address → soft preview → name/email gate → full brief (FEMA zone, USGS elevation, evacuation, surge planning context, educational premium band, NFIP claims sample) + Calendly CTA + admin inbox.

**Markets:** Florida statewide, North Carolina, South Carolina, Houston/Galveston coastal Texas (Louisiana pending).  
**Repo:** https://github.com/justinfinney74/home-flood-zone-usa
**Production:** https://florida-flood-brief.vercel.app

## Run locally

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open http://127.0.0.1:3000 — admin at `/admin` (default password `justin-flood-admin`).

Without `DATABASE_URL`, serverless uses **memory + HMAC `reportToken`** (see `src/lib/store.ts`) so unlock works across cold starts. Locally, PGlite may still apply when not on Vercel. On Cursor publish / Vercel Postgres, set `DATABASE_URL` and migrations apply on build. Without Mapbox, Census geocode + OSM map embed are used.

Continuous build plan (auto-advance): `docs/CONTINUOUS-PLAN.md`.

## Env

| Variable | Required? | Purpose |
|----------|-----------|---------|
| `NEXT_PUBLIC_MAPBOX_TOKEN` | No | Autocomplete + map; Census geocode works without it |
| `RESEND_API_KEY` | No | Email Justin on unlock |
| `RESEND_FROM_EMAIL` | No | From address |
| `JUSTIN_NOTIFY_EMAIL` | No | Lead notify destination |
| `NEXT_PUBLIC_CALENDLY_URL` | No | Booking CTA |
| `ADMIN_PASSWORD` | No | Admin inbox |
| `REPORT_TOKEN_SECRET` | No | HMAC secret for client-held report tokens (demo default exists) |
| `DATABASE_URL` | Prod | Postgres |

## Architecture

Region registry in `src/lib/regions/` — FL/NC/SC enabled; TX coastal pilot enabled; LA disabled pending zone polygons.
IP log: `docs/IP-LOG.md`. Continuous plan: `docs/CONTINUOUS-PLAN.md`.

```bash
npm run smoke:markets   # local funnel smoke FL/TX/NC/SC
npm run push:github     # push to GitHub remote
```
