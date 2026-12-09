# Standing task queue — VT/DC Evac + HI Assessor (PFC)

**Source of truth for Justin’s standing asks.**  
When Justin adds work by voice or text, **append it here** immediately. Agents work **down this list in order** without waiting for him to stay on a call or keep the app open. Closing Cursor / ending a call must **not** abandon queued items.

**Detached persistence (all items, including sold-history):**
- This file is committed/pushed on the working branch and mirrored to `/cursor/stores/self/justin-task-queue/TASK-QUEUE.md`.
- Cursor once-timer `real-estate-plan-auto-advance` (60s) + plan-runner wake keep draining the queue after logout/call idle.
- Items stay `pending`/`in_progress` until done — never session-tied; never drop because the app or call closed.

**How agents use this file**
1. On every wake: read this queue first, then `docs/CONTINUOUS-PLAN.md` for nationwide parity backlog.
2. Pick the first non-`done` / non-`blocked` item below; mark `in_progress`; execute; update status + notes; commit/push.
3. Re-arm `real-estate-plan-auto-advance` (once, 60s) while any Justin queue item remains `pending` or `in_progress`.
4. Do **not** invent new Justin-priority items — only append what he requests (or clarify as a sub-bullet under an existing item).
5. Nationwide 56-market parity work continues from `CONTINUOUS-PLAN.md` when this queue is idle or only human-gated.

**Status values:** `pending` | `in_progress` | `done` | `blocked`

---

## Justin priority queue

| # | Status | Item | Notes |
|---|--------|------|-------|
| 1 | in_progress | **Claude AI chat integration** | Code on branch `cursor/claude-chat-haiku-232d` (commit `30b4514`): Haiku (`claude-haiku-5-5`), `/api/chat`, `BriefChat`, grounding, server-only key, session cap. Remaining: Justin sets `ANTHROPIC_API_KEY` on Vercel (optional `CLAUDE_MODEL`, `CHAT_MAX_PER_HOUR`); merge/deploy when he wants; smoke unlocked brief chat. |
| 2 | pending | **Database wiring for visitor info + deletion endpoint** | Postgres-primary unlock leads; deletion requests / privacy path. Verify end-to-end on Vercel with `DATABASE_URL`; confirm deletion endpoint usable; close gaps if any. |
| 3 | pending | **Nationwide property tax auto-pull with automatic updates** | Manatee-template tax-bill discovery already scaffolded. Deepen coverage, cache/refresh behavior, and automatic updates so bills stay current without manual re-entry. Public GIS / county portals only. |
| 4 | pending | **Property sold-history auto-pull (nationwide)** | **Anchored detached** (same as chat): queued on branch + store mirror; auto-advance must not skip/abandon on app/call close. Automatically pull **sold / sale history** from every available public source — county recorder/assessor deed & transfer records, public MLS/listing archives where freely accessible, auction and tax-sale notices, and other public sale records — nationwide, with the same auto-update / refresh approach as the tax pull. Disclose gaps; no paid parcel APIs unless Justin reopens them. Execute after items 1–3; keep re-arming the timer until this item is `done`. |

---

## Append log (newest last)

- **2026-12-09** — Queue created per Justin. Seeded items 1–3 (chat, visitor DB + deletion, nationwide tax auto-pull).
- **2026-12-09** — Appended item 4: property sold-history auto-pull from all available public sources (county, MLS/public listings, sale records), nationwide + auto-update like tax.
- **2026-12-09** — Anchored item 4 detached like Claude chat: store mirror + auto-advance / plan-runner wake; must run to completion independent of app/call.
