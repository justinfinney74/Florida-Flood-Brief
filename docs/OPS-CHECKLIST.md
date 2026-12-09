# PFC ops checklist (Phase 4)

No secrets required for the demo path (memory-token + Census + OSM). Optional upgrades:

| Env var | Purpose | Required? |
|---------|---------|-----------|
| `DATABASE_URL` | Durable Postgres leads (unlock survives cold starts without client token) | Optional |
| `NEXT_PUBLIC_MAPBOX_TOKEN` | Mapbox geocode + map tiles | Optional (Census/OSM fallback works) |
| `RESEND_API_KEY` / from-email | Lead notification email | Optional |
| `NEXT_PUBLIC_CALENDLY_URL` | Real booking link in Justin CTA | Recommended for production |
| `NEXT_PUBLIC_JUSTIN_EMAIL` | Contact email on unlocked brief | Recommended |
| `NEXT_PUBLIC_JUSTIN_PHONE` | Contact phone on unlocked brief | Optional |
| `REPORT_TOKEN_SECRET` | HMAC secret for `reportToken` (set a stable value in Vercel) | Recommended when no DB |
| `ANTHROPIC_API_KEY` | Claude API for brief chat (`/api/chat`) | Optional — chat shows 503 until set |
| `CLAUDE_MODEL` | Override model id (default `claude-haiku-5-5`) | Optional |
| `CHAT_MAX_PER_HOUR` | Per-session chat cap (default `40`) | Optional |

## How to test Claude brief chat

1. Set `ANTHROPIC_API_KEY` in Vercel (project `florida-flood-brief`) — never put it in client code. Optional: `CLAUDE_MODEL` (default `claude-haiku-5-5`), `CHAT_MAX_PER_HOUR` (default `40`).
2. Deploy/merge branch `cursor/claude-chat-haiku-232d` (or cherry-pick chat files) to the host you want to test.
3. Run an address → unlock the brief → open **Ask about this brief**.
4. Ask something grounded (e.g. “What is the FEMA zone and tax bill?”). Reply should cite page data only.
5. Without the key, `/api/chat` returns **503**. Hit the session cap → **429**.

## Visitor DB + privacy deletion

- With `DATABASE_URL`: unlock writes `leads` + `searches` (Postgres primary); cold starts recover via upsert + `reportToken`.
- Deletion: `/privacy` form → `POST /api/privacy/delete` → deletes matching leads, clears `lead_id` on searches, inserts `deletion_requests` audit (migration `002_deletion_requests.sql`).
- Without `DATABASE_URL`: memory-token path; deletion clears in-process memory only.

## Louisiana enablement path

1. Keep `src/lib/regions/louisiana.ts` `enabled: false` until a parish/coastal **polygon** evacuation (or surge) layer is selected.
2. Add ArcGIS adapter under `evacuation.kind` / `surge.kind` mirroring FL/TX patterns.
3. Flip `enabled: true`, add a smoke case to `scripts/smoke-markets.mjs`, run local + production smoke.
4. Append IP-LOG entry with the layer URL and field mapping.

## Vercel slug

Production currently: https://florida-flood-brief.vercel.app (project slug `florida-flood-brief`). Renaming to `parcel-flood-check` is optional and requires Vercel dashboard access.

## Mortgage rate overrides (educational)

| Env var | Purpose |
|---------|---------|
| `MORTGAGE_RATE_FIXED_30` | 30-year fixed APR % |
| `MORTGAGE_RATE_FIXED_15` | 15-year fixed APR % |
| `MORTGAGE_RATE_ARM_51` | 5/1 ARM start rate % |
| `MORTGAGE_RATE_FHA_30` | FHA 30-year rate % |
| `MORTGAGE_RATE_VA_30` | VA 30-year rate % |
| `MORTGAGE_RATE_JUMBO_30` | Jumbo 30-year rate % |
| `MORTGAGE_RATES_AS_OF` | Label shown in UI (e.g. week ending date) |
| `MORTGAGE_RATES_SOURCE` | Attribution string |
| `MORTGAGE_PMMS_CSV_URL` | Override Freddie Mac PMMS history CSV URL | Optional |
| `MORTGAGE_PMMS_DISABLE` | Set `1` to skip live PMMS fetch (use env/fallback only) | Optional |
| `MLS_LISTING_API_URL` | Optional listing/MLS HTTP endpoint (`?address=&state=`) for live list price. For a keyless educational exercise, point at the app’s `/api/listing-stub` (e.g. `http://127.0.0.1:3001/api/listing-stub`). | Optional |
| `MLS_LISTING_API_KEY` | Bearer token for MLS listing API (optional even when URL is set; stub ignores it) | Optional |
| `JUSTIN_NOTIFY_EMAIL` | Go-live + lead notify destination (falls back to `NEXT_PUBLIC_JUSTIN_EMAIL`) | Recommended |

## Go-live Justin alert

After deploying the full-section brief to Vercel:

```bash
node scripts/notify-golive.mjs https://florida-flood-brief.vercel.app
```

Writes `docs/DEPLOY-STATUS.md` section flags and emails Justin when `RESEND_API_KEY` is set.
