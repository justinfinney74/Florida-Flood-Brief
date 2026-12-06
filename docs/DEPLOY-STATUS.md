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

## Unblock (Justin) — exact hand steps

**Preferred: Vercel production publish** (agents cannot log into your Vercel account).

1. Open https://vercel.com/login and sign in with **GitHub** as `justinfinney74` (or an account that can access that repo).
2. Open https://vercel.com/new → **Import Git Repository**.
3. Select **`justinfinney74/Florida-Flood-Brief`**. If it is missing, click **Adjust GitHub App Permissions** / install Vercel on that repo, then refresh.
4. Leave defaults: Framework **Next.js**, Root Directory `.`, Build `next build`, Output default. Branch **`main`**.
5. Env vars: skip for now (app runs in memory-token mode without `DATABASE_URL`). Optional later: `REPORT_TOKEN_SECRET`, `DATABASE_URL`, `RESEND_*`, `NEXT_PUBLIC_MAPBOX_TOKEN`.
6. Click **Deploy**. Wait until the deployment is **Ready**.
7. Copy the production URL (e.g. `https://florida-flood-brief-….vercel.app` or your custom domain).
8. **Come back here and paste that live URL** — the agent will smoke-test report + unlock and close step 14.

**Alternate: Cursor Publish** — only if a Cloud Agent run on this repo exposes `publish-app` (current runs do not). Then confirm Publish in Cursor and paste the app URL here the same way.

**Do not** need a `VERCEL_TOKEN` unless you want the agent to redeploy for you later; a one-time Import + Deploy is enough.

Agent evidence: https://cursor.com/agents/bc-719e97b0-df54-5563-a3a0-c3af744842fc
