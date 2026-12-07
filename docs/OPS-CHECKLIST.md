# PFC ops checklist (Phase 4)

No secrets required for the demo path (memory-token + Census + OSM). Optional upgrades:

| Env var | Purpose | Required? |
|---------|---------|-----------|
| `DATABASE_URL` | Durable Postgres leads (unlock survives cold starts without client token) | Optional |
| `NEXT_PUBLIC_MAPBOX_TOKEN` | Mapbox geocode + map tiles | Optional (Census/OSM fallback works) |
| `RESEND_API_KEY` / from-email | Lead notification email | Optional |
| `NEXT_PUBLIC_CALENDLY_URL` | Real booking link in PFC CTA | Recommended for production |
| `NEXT_PUBLIC_PFC_EMAIL` | Contact email on unlocked brief | Recommended |
| `NEXT_PUBLIC_PFC_PHONE` | Contact phone on unlocked brief | Optional |
| `PFC_NOTIFY_EMAIL` | Lead notify destination | Optional |
| `REPORT_TOKEN_SECRET` | HMAC secret for `reportToken` (set a stable value in Vercel) | Recommended when no DB |

## Louisiana enablement path

1. Keep `src/lib/regions/louisiana.ts` `enabled: false` until a parish/coastal **polygon** evacuation (or surge) layer is selected.
2. Add ArcGIS adapter under `evacuation.kind` / `surge.kind` mirroring FL/TX patterns.
3. Flip `enabled: true`, add a smoke case to `scripts/smoke-markets.mjs`, run local + production smoke.
4. Append IP-LOG entry with the layer URL and field mapping.

## Vercel slug

Production currently: https://florida-flood-brief.vercel.app (project slug `florida-flood-brief`). Renaming to `parcel-flood-check` is optional and requires Vercel dashboard access.
