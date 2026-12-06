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
| 10 | blocked | Attempt durable hosting: GitHub remote / publish-app when auth available |
| 11 | done | Phase 2 enablement research: Harris County TX coastal ArcGIS prepared in `texas.ts` (still `enabled: false` — not statewide) |
| 12 | done | Final smoke + IP-log milestone; mark goal complete only when 6–11 are done or explicitly blocked |

## Blockers log

| Date (ET) | Item | Detail |
|-----------|------|--------|
| 2026-12-06 | GitHub / publish-app | No `gh` auth; no git remote; Cursor publish-app refuses unpushed work |
| 2026-12-06 | Postgres / Mapbox / Resend | Optional for demo; permanent inbox + email need secrets |
| 2026-12-06 | TX statewide | Harris County Hurricane Evac Zones work for Galveston-area points but are not statewide — keep TX disabled |

## Current pointer

- **Next step:** none — all steps `done` or `blocked`. Auto-advance timer **not** re-armed.  
- **Goal:** complete (Florida Phase 1 + continuous wrap-up; durable hosting remains blocked).  
- **Last updated:** 2026-12-06 ~09:53 America/Toronto  
- **Temp deploy:** https://speedy-bugle-mkkv0yh.tmp.now (claim to keep; anonymous expiry ~28m from last redeploy)
