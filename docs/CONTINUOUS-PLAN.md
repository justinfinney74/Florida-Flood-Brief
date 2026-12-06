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
| 10 | in_progress | Durable GitHub hosting: create repo → grant Cursor GitHub App → push → CI → durable deploy |
| 11 | done | Phase 2 TX coastal + NC + SC enabled (LA still disabled) |
| 12 | done | Final smoke + IP-log milestone; mark goal complete only when 6–11 are done or explicitly blocked |
| 13 | pending | After repo + App grant: RequestAccess, push `cursor/florida-flood-phase1-232d` (+ `main`), open tracking issue, verify CI |
| 14 | pending | Durable host: Vercel-from-GitHub or Cursor publish-app from a run on that repo |

## Blockers log

| Date (ET) | Item | Detail |
|-----------|------|--------|
| 2026-12-06 | GitHub durable hosting | Account `justinfinney74` connected via MCP (`get_me` works) but **0 repos**. Repo tools return `scm_repo_not_accessible` / App grant needed: https://github.com/apps/cursor/installations/new — create empty `florida-flood-brief`, grant Cursor GitHub App access, then agent can push. Shell `gh` has no token; anonymous Vercel temp deploy **expired**. Headed browser also hits GitHub login wall (no session). |
| 2026-12-06 | Postgres / Mapbox / Resend | Optional for demo; permanent inbox + email need secrets |

## Current pointer

- **Hard-blocked on #10/#13/#14** until empty repo exists **and** Cursor GitHub App can access it (browser login wall; MCP 0 repos; Vercel temp expired).  
- **Product progress while blocked:** FL + TX coastal + NC + SC enabled; LA researched/disabled (EPA facility layer ≠ evac zones); Census suffix geocode; coverage notes UI; `npm run smoke:markets` + `npm run push:github`.  
- **Prepared locally:** `.github/workflows/ci.yml`, push helper.  
- **Goal:** active. Auto-advance timer retries GitHub every ~180s.  
- **Last updated:** 2026-12-06 ~14:19 America/Toronto (repo still 404; App grant pending)
