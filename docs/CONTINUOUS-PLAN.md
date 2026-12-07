# Continuous plan — Real estate flood app (PFC)

**Owner agent:** Real estate app plan (`bc-01a24b9d-f65c-746b-b133-bf9bf958232d`)  
**Rule:** Never wait for user input between steps. On every wake, read this file, pick the first non-`done` / non-`blocked` step, execute it, update status here, then either continue the next step in the same turn or re-arm the auto-advance timer before ending. Closing the Cursor app must not stop work — always leave `real-estate-plan-auto-advance` armed while any step remains pending/in_progress.

**Auto-advance wiring**
- Long-running Cursor **Goal** tracks this continuous objective.
- `cursor-subscriptions` timer name: `real-estate-plan-auto-advance`  
  - `once: true`, `delaySeconds`: 60 (platform minimum)  
  - Prompt instructs the agent to resume from this file.  
  - **Re-arm** that once-timer at the end of every turn while any step is still `pending` or `in_progress`.
- In-turn chaining: finish as many sequential steps as possible before ending a turn.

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
| 10 | done | Durable GitHub hosting: code on GitHub + CI |
| 11 | done | Phase 2 TX coastal + NC + SC enabled (LA still disabled) |
| 12 | done | Final smoke + IP-log milestone |
| 13 | done | RequestAccess + push feature branch and `main` complete |
| 14 | done | Durable host: https://florida-flood-brief.vercel.app — report + unlock smoked |
| 15 | done | Rebrand to PFC / Parcel Flood Check; repo `justinfinney74/Parcel-Flood-Check` |
| 16 | done | Port full funnel onto PFC `main` + production redeploy; live smoke report/unlock/admin |
| 17 | done | Phase 3: multi-market smoke FL/TX/NC/SC (local + production) via `scripts/smoke-markets.mjs` |
| 18 | done | Phase 3: unlocked brief polish — Justin personal note + title/market + Calendly CTA inside ReportPanel |
| 19 | done | Phase 3: commit/push polish; mark Phase 3 complete; persistence timer may idle only when no pending steps |

## Blockers log

| Date (ET) | Item | Detail |
|-----------|------|--------|
| 2026-12-06 | Optional secrets | Postgres / Mapbox / Resend / real Calendly URL not required for demo; memory-token + Census/OSM used. |
| 2026-12-06 | GitHub rename | Cursor token cannot rename old `Florida-Flood-Brief` casing; product lives at `Parcel-Flood-Check`. |
| 2026-12-06 | Vercel slug | Project still named `florida-flood-brief`; URL https://florida-flood-brief.vercel.app — rename optional. |
| 2026-12-06 | LA market | Louisiana region registered with `enabled: false` until statewide evacuation adapter is ready. |

## Current pointer

- **Repo:** https://github.com/justinfinney74/Parcel-Flood-Check  
- **Production:** https://florida-flood-brief.vercel.app  
- **Phase 1–3:** **done** (steps 1–19)  
- **Next (optional Phase 4 / ops):** durable Postgres leads, Mapbox token, Resend, real Calendly URL, LA enablement, Vercel slug rename — not started; add as steps 20+ when picked up.  
- **Last updated:** 2026-12-06 ~19:26 America/Toronto
