# Florida Flood Brief (Justin)

Phase 1 lead-magnet: Florida address → soft flood preview → name/email gate → full brief (FEMA zone, USGS elevation, evacuation, surge planning context, educational premium band, NFIP claims sample) + Calendly CTA + admin inbox.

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

Region registry in `src/lib/regions/` — Florida enabled; TX/LA/NC/SC stubs registered disabled.
IP log: `docs/IP-LOG.md`.
