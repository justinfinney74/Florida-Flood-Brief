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
| 20 | done | Phase 4: add CI job that runs multi-market smoke against a local `next start` (no secrets) |
| 21 | done | Phase 4: Justin contact fields via env (`NEXT_PUBLIC_JUSTIN_EMAIL` / phone) with safe placeholders |
| 22 | done | Phase 4: document LA enablement path + ops secrets checklist; leave LA disabled |
| 23 | in_progress | Phase 5: README ops/smoke docs linking CONTINUOUS-PLAN + OPS-CHECKLIST |
| 24 | pending | Phase 5: disclose Resend/emailNotify status on unlocked brief |
| 25 | pending | Phase 5: production redeploy smoke — Justin note + multi-market still green |
| 26 | pending | Phase 6: show premium method line on unlocked insurance band |
| 27 | pending | Phase 6: bind optional app secret names for publish path (no values) |
| 28 | pending | Phase 6: soft soft-preview source-unavailable notes when claims path fails |

## Blockers log

| Date (ET) | Item | Detail |
|-----------|------|--------|
| 2026-12-06 | Optional secrets | Postgres / Mapbox / Resend / real Calendly URL not required for demo; memory-token + Census/OSM used. |
| 2026-12-06 | GitHub rename | Cursor token cannot rename old `Florida-Flood-Brief` casing; product lives at `Parcel-Flood-Check`. |
| 2026-12-06 | Vercel slug | Project still named `florida-flood-brief`; URL https://florida-flood-brief.vercel.app — rename optional. |
| 2026-12-06 | LA market | Louisiana region registered with `enabled: false` until statewide evacuation adapter is ready. |
| 2026-12-06 | Cursor bind-app-secrets | This agent run has `repoUrl: null`, so Cursor publish secret binding is blocked; configure secrets in Vercel per OPS-CHECKLIST. |

## Current pointer

- **Repo:** https://github.com/justinfinney74/Parcel-Flood-Check  
- **Production:** https://florida-flood-brief.vercel.app  
- **Phase 5:** in_progress (step 25 prod smoke) · **Phase 6:** done except step 27 blocked  
- **Persistence:** keep `real-estate-plan-auto-advance` subscribed while any step is pending/in_progress.  
- **Last updated:** 2026-12-06 ~19:32 America/Toronto
