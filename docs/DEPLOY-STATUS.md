# Durable hosting status — 2026-12-06

## Result

**Live URL:** none yet.

## Verified

| Check | Result |
|-------|--------|
| `npm ci && npm run build` (no `DATABASE_URL`) | success |
| Local preview `npx next start -p 3000` (`/`, `/admin`) | HTTP 200 |
| GitHub Actions CI on `main` | green — [run 47690870589](https://github.com/justinfinney74/Florida-Flood-Brief/actions/runs/47690870589) |

## Blockers (exact)

1. **`cursor-cloud` `publish-app` unavailable** in agent run `bc-719e97b0-df54-5563-a3a0-c3af744842fc` (tool not in MCP catalog; `add-app-identity` also absent). Suggested slug `florida-flood-brief` could not be published.
2. **`npx vercel deploy --yes`:** `No existing credentials found` (no `vercel login` / no `VERCEL_TOKEN`).
3. **`npx vercel deploy --yes --temporary`:** local build succeeds, then upload returns **`Not authorized`** (anonymous temporary deploys blocked).
4. Authenticated retry with claim token: **`The token passed with --token is not valid`** / login required.

## Unblock (Justin)

1. Import https://github.com/justinfinney74/Florida-Flood-Brief into [Vercel](https://vercel.com/new) **or** set a `VERCEL_TOKEN` secret for the agent environment, **or**
2. Re-run a Cloud Agent that exposes **`publish-app`** for this repo (slug `florida-flood-brief`).
3. Optional after host exists: `DATABASE_URL`, `REPORT_TOKEN_SECRET`, `RESEND_*`, `NEXT_PUBLIC_MAPBOX_TOKEN`.

Agent: https://cursor.com/agents/bc-719e97b0-df54-5563-a3a0-c3af744842fc
