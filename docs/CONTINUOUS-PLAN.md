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
| 10 | in_progress | Durable GitHub hosting: create repo → push → CI → durable deploy / publish-app |
| 11 | done | Phase 2 enablement research: Harris County TX coastal ArcGIS prepared in `texas.ts` (still `enabled: false` — not statewide) |
| 12 | done | Final smoke + IP-log milestone; mark goal complete only when 6–11 are done or explicitly blocked |
| 13 | pending | After repo exists: RequestAccess, push `cursor/florida-flood-phase1-232d` (+ `main`), open tracking issue, verify CI |
| 14 | pending | Durable host: Vercel-from-GitHub or Cursor publish-app from a run on that repo |

## Blockers log

| Date (ET) | Item | Detail |
|-----------|------|--------|
| 2026-12-06 | GitHub / publish-app | Previously: no connection. **Update:** Cursor GitHub MCP connected as `justinfinney74` (0 repos). Shell `gh` still has no token; MCP has no create-repo tool — empty repo must be created on GitHub once. |
| 2026-12-06 | Postgres / Mapbox / Resend | Optional for demo; permanent inbox + email need secrets |
| 2026-12-06 | TX statewide | Harris County Hurricane Evac Zones work for Galveston-area points but are not statewide — keep TX disabled |

## Current pointer

- **Next step / decision:** Create empty GitHub repo **`justinfinney74/florida-flood-brief`** (no README/license so history pushes cleanly). Then say “repo ready” (or paste the URL) and this agent will RequestAccess, push, enable CI, and continue durable deploy.  
- **Prepared locally:** `.github/workflows/ci.yml` (npm ci + build).  
- **Goal:** re-activated for durable hosting.  
- **Last updated:** 2026-12-06 ~14:02 America/Toronto
