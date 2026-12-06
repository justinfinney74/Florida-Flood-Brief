# Florida Flood Brief (Justin)

Phase 1 lead-magnet: Florida address → soft flood preview → name/email gate → full brief (FEMA zone, USGS elevation, evacuation, surge planning context, educational premium band, NFIP claims sample) + Calendly CTA + admin inbox.

## Run locally

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open http://127.0.0.1:3000 — admin at `/admin` (default password `justin-flood-admin`).

Uses in-memory **PGlite** when `DATABASE_URL` is unset. On Vercel/Cursor publish with Postgres, set `DATABASE_URL` and migrations apply on build.

## Env

| Variable | Required? | Purpose |
|----------|-----------|---------|
| `NEXT_PUBLIC_MAPBOX_TOKEN` | No | Autocomplete + map; Census geocode works without it |
| `RESEND_API_KEY` | No | Email Justin on unlock |
| `RESEND_FROM_EMAIL` | No | From address |
| `JUSTIN_NOTIFY_EMAIL` | No | Lead notify destination |
| `NEXT_PUBLIC_CALENDLY_URL` | No | Booking CTA |
| `ADMIN_PASSWORD` | No | Admin inbox |
| `DATABASE_URL` | Prod | Postgres |

## Architecture

Region registry in `src/lib/regions/` — Florida enabled; add other states as config modules.
IP log: `docs/IP-LOG.md`.
