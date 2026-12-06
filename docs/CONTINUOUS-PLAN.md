# Continuous plan — Real estate flood app

**Owner agent:** Real estate app plan (`bc-01a24b9d-f65c-746b-b133-bf9bf958232d`)  
**Rule:** Never wait for user input between steps. On every wake, read this file, pick the first non-`done` / non-`blocked` step, execute it, update status here, then either continue the next step in the same turn or re-arm the auto-advance timer before ending.

**Auto-advance wiring**
- Long-running Cursor **Goal** tracks this continuous objective.
- `cursor-subscriptions` timer name: `real-estate-plan-auto-advance`  
  - `once: true`, `delaySeconds: 60` (platform minimum)  
  - Prompt instructs the agent to resume from this file.  
  - **Re-arm** that once-timer at the end of every turn while any step is still `pending` or `in_progress`.
- In-turn chaining: finish as many sequential steps as possible before ending a turn (minimal idle only between turns until the 60s timer fires).

**Status values:** `pending` | `in_progress` | `done` | `blocked`

---

## Steps (execute in order)

| # | Status | Step |
|---|--------|------|
| 1 | done | Phase 1 Florida funnel (report → unlock → admin) |
| 2 | done | Memory + HMAC `reportToken` path (no Postgres) |
| 3 | done | OSM map fallback without Mapbox |
| 4 | done | Temporary Vercel deploy + smoke (memory-token) |
| 5 | done | Phase 2 disabled stubs: TX, LA, NC, SC + claims timeouts |
| 6 | done | Keep temporary deploy alive / refresh before expiry; verify funnel again |
| 7 | done | Funnel polish: clearer sample-mode / no-key banners; admin empty-state for memory mode |
| 8 | done | Premium heuristic docs + IP-log check; disclose educational estimate consistently in UI |
| 9 | done | Hardening: report API timeouts, suggest Census-only path docs in README |
| 10 | done | Durable GitHub hosting: repo `justinfinney74/Florida-Flood-Brief` created; code pushed to `main` + feature branch |
| 11 | done | Phase 2 TX coastal + NC + SC enabled (LA still disabled) |
| 12 | done | Final smoke + IP-log milestone; mark goal complete only when 6–11 are done or explicitly blocked |
| 13 | done | RequestAccess + push `cursor/florida-flood-phase1-232d` and `main` complete |
| 14 | blocked | Durable host: still blocked — re-check `bc-d4be742d`: build OK, `publish-app` absent, `VERCEL_TOKEN` unset (no deploy attempted). Awaiting Justin Vercel import URL — see `docs/DEPLOY-STATUS.md` |

## Blockers log

| Date (ET) | Item | Detail |
|-----------|------|--------|
| 2026-12-06 | GitHub durable hosting | Account `justinfinney74` connected via MCP (`get_me` works) but **0 repos**. Repo tools return `scm_repo_not_accessible` / App grant needed: https://github.com/apps/cursor/installations/new — create empty `florida-flood-brief`, grant Cursor GitHub App access, then agent can push. Shell `gh` has no token; anonymous Vercel temp deploy **expired**. Headed browser also hits GitHub login wall (no session). |
| 2026-12-06 | Postgres / Mapbox / Resend | Optional for demo; permanent inbox + email need secrets |
| 2026-12-06 | Step 14 durable production host | Repo run `bc-719e97b0…`: local build + preview OK; CI green on `main`. `publish-app` tool **not in MCP catalog**. `vercel deploy --temporary` → **Not authorized**. No `VERCEL_TOKEN` / login. Direct issue comment via agent token → 403; workflow posts status to #1 from `docs/DEPLOY-STATUS.md`. |
| 2026-12-06 ~19:25 UTC | Step 14 re-check | Subagent `bc-d4be742d…` on latest `main`: `npm ci && npm run build` success (no `DATABASE_URL`). `publish-app` still **false** (0 MCP matches). `VERCEL_TOKEN` unset → skipped Vercel. **awaitingUser:** no. **Live URL:** none. Justin still connecting GitHub on Vercel. |

## Current pointer

- **Repo:** https://github.com/justinfinney74/Florida-Flood-Brief (`main`; CI previously green).  
- **Step 14:** **blocked** — `docs/DEPLOY-STATUS.md` updated 2026-12-06 ~19:25 UTC. Needs Justin Vercel import paste of live URL (or `VERCEL_TOKEN` / a run that exposes `publish-app`).  
- **Goal:** parked on hard hosting blocker; Justin is connecting GitHub on Vercel Deploy screen (Authentication → GitHub + Vercel GitHub App repo access).
- **Auto-advance:** parent should re-arm timer to detect live URL.  
- **Last updated:** 2026-12-06 ~19:25 UTC (America/Toronto ~14:25 ET)
