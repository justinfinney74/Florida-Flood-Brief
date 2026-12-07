# PFC — Parcel Flood Check

Address → soft flood preview → lead gate → full brief for real estate deals.

**Live:** https://florida-flood-brief.vercel.app  
**Brief:** [`PROJECT.md`](./PROJECT.md)  
**Plan:** [`docs/CONTINUOUS-PLAN.md`](./docs/CONTINUOUS-PLAN.md)  
**Ops / secrets:** [`docs/OPS-CHECKLIST.md`](./docs/OPS-CHECKLIST.md)  
**IP log:** [`docs/IP-LOG.md`](./docs/IP-LOG.md)

```bash
npm install
npm run dev          # http://127.0.0.1:3000 (or pass -p)
npm run build && npm run start
npm run smoke:markets -- http://127.0.0.1:3001
```

Admin: `/admin` (default password `justin-flood-admin` unless `ADMIN_PASSWORD` is set).

## Markets

- **Enabled:** Florida, Georgia, Virginia, Maryland, North Carolina, South Carolina; Texas coastal pilot  
- **Disabled stubs:** Louisiana, Alabama, Mississippi (see ops checklist / region configs)

## No-key demo path

Without secrets the app uses Census geocoding, OSM map embed, memory + HMAC `reportToken`, and skips Resend email. Unlock still works across serverless cold starts when the client holds `reportToken`.

## Optional env

See [`docs/OPS-CHECKLIST.md`](./docs/OPS-CHECKLIST.md) for `DATABASE_URL`, Mapbox, Resend, Calendly, and Justin contact fields.

## Troubleshooting

**CI multi-market smoke:** After `npm run build`, CI starts `next start` on port 3001 and runs `node scripts/smoke-markets.mjs http://127.0.0.1:3001`. If smoke fails, reproduce locally with the same commands (no secrets required). Geocode failures usually mean Census rate limits — retry the job.

**Prototype with no approve gate:** Production https://florida-flood-brief.vercel.app and local `npx next start -p 3020` — open directly; Cursor publish approval is not part of this path.
