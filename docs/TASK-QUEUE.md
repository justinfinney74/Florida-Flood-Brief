# Standing task queue — VT/DC Evac + HI Assessor (PFC)

## BLANKET NO-IDLE RULE (governs everything)

**Nothing in this project goes idle when Justin closes the app or ends the call.**

This rule covers **EVERY** item in the queue below (1–14 and any later appends) **and** every piece of work discussed on the call that produced or updated this file, including:
- All original items (Claude chat, visitor DB + deletion, nationwide tax auto-pull, sold-history, caching, county-fallback UX, realtor usability)
- Items **8–10** (source/last-updated stamps, shareable brief link, print/PDF export)
- Items **11–13** (saved-search alerts, comparison mode, search audit log)
- Item **14** (address autocomplete with county/state validation)
- The **tab/section reorder** (tax/property first; flood/evac last)
- The **MLS exclusion** and **public-record inclusion** rules
- The nationwide **thoroughness mandate** (exhaust assessor / recorder / GIS / public portals; thoroughness > speed)

**How it runs (whole queue, not per-item):**
1. Detached execution + Cursor once-timer `real-estate-plan-auto-advance` at **60 seconds**.
2. On every wake: drain the first non-`done` / non-`blocked` work; commit/push; **re-arm the same 60s timer** while **any** queue item remains open.
3. Do **not** wait for Justin to stay on a call or keep the app open. Session close must not abandon work.

---

**Source of truth for Justin’s standing asks.**  
When Justin adds work by voice or text, **append it here** immediately. Agents work **down this list in order**.

**Persistence mechanics:**
- This file is committed/pushed on the working branch and mirrored to `/cursor/stores/self/justin-task-queue/TASK-QUEUE.md`.
- Plan-runner wake + the 60s auto-advance timer keep the **entire** queue moving after logout/call idle.
- Items stay `pending`/`in_progress` until done — never session-tied.

**Standing rule — roadblocks (applies to every queue item, including Claude chat and tax auto-pull):**
1. When any task hits a roadblock, **keep trying repeatedly** to find a workaround (alternate public source, adapter pattern, timeout/fallback path, config tweak, etc.).
2. If no workaround can be found after **persistent attempts**, move on to the **next** queued item.
3. **Document the roadblock** in this file’s notes and/or append log: what was tried, why it failed, and what remains open — then continue draining the queue. Do not idle waiting for Justin.

**Standing rule — tax / property / sale-history data sources (items 3–4 and related UI):**

**Justin mandate (2026-12-09) — exhaust every public-record avenue:**
- For **any** searched address nationwide, dig through **every** public avenue — county assessor, county recorder, GIS parcel viewers, tax-collector portals, and **any other public source** — until current owner, past owners, sale/transfer history, tax payment history, legal description, tax/parcel ID, assessed values, and related public fields **pop up with no snags or gaps**.
- **Thoroughness beats speed.** Justin does not care how long it takes; do not cut corners for latency.
- Apply the **roadblock rule**: keep trying workarounds; document dead ends (what was tried + why it failed); then move on to the next queue item when truly stuck.
- **No MLS data.**

**EXCLUDE (never pull or display from MLS feeds):**
- All MLS-sourced data — comps, listing history, days on market, agent remarks, price-change timelines, and similar fields from iRealist or any other MLS / IDX / listing feed.

**INCLUDE (public records only, nationwide, any searched address):**
- Current owner name; past owners; full sale/transfer history with dates and amounts; tax payment history; legal description; tax ID / parcel ID; assessed / taxable / just (market) values; and **any other public county recorder, assessor, GIS, or related public-portal data** available for that address.
- Prefer exhausting alternate public portals before disclosing a gap. No paid parcel APIs unless Justin reopens them.

**How agents use this file**
1. On every wake: read this queue first, then `docs/CONTINUOUS-PLAN.md` for nationwide parity backlog.
2. Pick the first non-`done` / non-`blocked` item below; mark `in_progress`; execute; update status + notes; commit/push.
3. Re-arm `real-estate-plan-auto-advance` (once, 60s) while any Justin queue item remains `pending` or `in_progress`.
4. Do **not** invent new Justin-priority items — only append what he requests (or clarify as a sub-bullet under an existing item).
5. Nationwide 56-market parity work continues from `CONTINUOUS-PLAN.md` when this queue is idle or only human-gated.
6. On roadblocks: follow the standing roadblock rule above (retry → document → advance).

**Status values:** `pending` | `in_progress` | `done` | `blocked`

---

## Justin priority queue

| # | Status | Item | Notes |
|---|--------|------|-------|
| 1 | in_progress | **Claude AI chat integration** | Code on branch `cursor/claude-chat-haiku-232d` (commit `30b4514`): Haiku (`claude-haiku-5-5`), `/api/chat`, `BriefChat`, grounding, server-only key, session cap. Remaining: Justin sets `ANTHROPIC_API_KEY` on Vercel (optional `CLAUDE_MODEL`, `CHAT_MAX_PER_HOUR`); merge/deploy when he wants; smoke unlocked brief chat. Roadblock rule applies (e.g. missing key → document + continue other items). |
| 2 | pending | **Database wiring for visitor info + deletion endpoint** | Postgres-primary unlock leads; deletion requests / privacy path. Verify end-to-end on Vercel with `DATABASE_URL`; confirm deletion endpoint usable; close gaps if any. |
| 3 | in_progress | **Nationwide property tax auto-pull with automatic updates** | **Justin mandate:** exhaust **every** public-record avenue nationwide (assessor, recorder, GIS parcel viewers, tax collector, other public portals) so any address search returns current/past owners, sale history, tax history, legal description, tax ID, assessed values — **no snags/gaps**; **thoroughness > speed**; **no MLS**. Itemized taxes tab for every address (not Bradenton Beach–only). Auto-discover/refresh. Roadblock rule: retry workarounds → document dead ends → advance. |
| 4 | pending | **Property sold-history auto-pull (nationwide)** | **Anchored detached.** Pull sold/transfer history from **county recorder/assessor** deed & transfer records (+ public auction/tax-sale notices when county-published) — **not** MLS/iRealist listing history. Same inclusion/exclusion standing rule as item 3. Auto-update like tax pull; disclose gaps; no paid parcel APIs unless Justin reopens them. |
| 5 | pending | **Caching layer for repeat address searches** | Cache county tax, ownership, and sale-history results so the same property is not re-queried on every search — save API calls and county lookup volume. Invalidate/refresh on a sensible TTL so auto-update still lands. |
| 6 | pending | **Fallback handling for poor/missing county online records** | Detect when a jurisdiction’s data is incomplete, poorly formatted, or unavailable; surface a **clear message** in the UI instead of failing silently. Pair with item 3 disclose-when-missing and item 4 sale-history gaps. |
| 7 | in_progress | **Usability pass for realtors, buyers, and sellers** | Make the app very user-friendly for that audience. **Full authority** to restructure layout and presentation using information the app **already has** — no new data sources required; better organization and display only. **Landed:** strip + unlocked brief reorder — **#1 Property Tax And IMAP**, then Property History / home price / insurance / mortgage / closing / utilities / 1031; **flood, elevation, evac, surge, multi-hazard at bottom**. |
| 8 | pending | **Source + last-updated stamp on every data field** | **Anchored detached** (same no-idle wake as chat/sold-history). Show which **county source** each record came from and **when it was last refreshed** — county data freshness varies. Apply across tax/ownership/sale/flood fields as available. |
| 9 | pending | **Shareable brief link** | **Anchored detached.** Generate a clean, client-facing URL for a **single property’s page** that a realtor can text or email without exposing the rest of the app. |
| 10 | pending | **One-tap print / PDF export** | **Anchored detached.** One-tap print or PDF export of the **full property dossier** for listing packets. |
| 11 | pending | **Saved-search alerts** | Notify when a tracked property’s **ownership or tax record** changes. Covered by **BLANKET NO-IDLE** (detached + 60s auto-advance). |
| 12 | pending | **Comparison mode** | Stack **two or three addresses** side by side for buyers touring options. Covered by **BLANKET NO-IDLE**. |
| 13 | pending | **Search audit log** | Audit log of **every search run** — what was pulled and when — for client accountability. Covered by **BLANKET NO-IDLE**. |
| 14 | pending | **Address autocomplete + county/state validation** | As the user types an address, suggest matches and **validate county and state** so a typo does not send the property-data pull chasing the wrong parcel. Covered by **BLANKET NO-IDLE** (detached + 60s auto-advance). **Last item** in the current queue. |

---

## Append log (newest last)

- **2026-12-09** — Queue created per Justin. Seeded items 1–3 (chat, visitor DB + deletion, nationwide tax auto-pull).
- **2026-12-09** — Appended item 4: property sold-history auto-pull from all available public sources (county, MLS/public listings, sale records), nationwide + auto-update like tax.
- **2026-12-09** — Anchored item 4 detached like Claude chat: store mirror + auto-advance / plan-runner wake; must run to completion independent of app/call.
- **2026-12-09** — Item 3 upgraded: taxes tab must show legal description, current owner, full ownership history (every transfer w/ dates+amounts), tax payment history, and prior sale history for **any** nationwide address from public recorder/assessor records; status → `in_progress`.
- **2026-12-09** — Appended items 5–6: repeat-address caching (tax/ownership/sale history); fallback UX for poorly formatted / missing county online records.
- **2026-12-09** — Standing roadblock rule added: retry workarounds persistently; if still stuck, document what was tried + why it failed, move to next queue item. Applies to all items including Claude chat and tax auto-pull.
- **2026-12-09** — Appended item 7: usability pass for realtors / buyers / sellers — restructure layout & presentation from existing data only (after #5–#6).
- **2026-12-09** — Item 7: tab/section order — tax+property first (#1 Property Tax And IMAP); flood/storm/evac/multi-hazard moved to bottom.
- **2026-12-09** — Standing data-source rule for tax/property/sale history: **EXCLUDE** all MLS (comps, listing history, DOM, agent remarks, price-change timelines / iRealist). **INCLUDE** public county recorder+assessor: current/past owners, full transfer history w/ dates+amounts, tax payments, legal description, tax ID, assessed values, and any other public county fields nationwide. Updated items 3–4.
- **2026-12-09** — Justin mandate on items 3–4: exhaust every public-record avenue (assessor, recorder, GIS, other public sources) nationwide so all records pop with no snags/gaps; thoroughness beats speed; no MLS; roadblock rule (retry → document dead ends → advance). Item 3 notes updated in place.
- **2026-12-09** — Appended items 8–10: source/last-updated stamps on every field; shareable client-facing brief URL; one-tap print/PDF dossier export.
- **2026-12-09** — Anchored items 8–10 with the same no-idle detached persistence + auto-advance wake as other queue items (survive app/call close).
- **2026-12-09** — **BLANKET NO-IDLE RULE** written at top of this file: entire queue (1–10) + call work (tab reorder, MLS exclusion, public-record inclusion, thoroughness mandate) must run to completion via detached execution + 60s auto-advance; nothing idles on app/call close.
- **2026-12-09** — Appended items 11–13 under blanket no-idle: saved-search ownership/tax alerts; 2–3 address comparison mode; search audit log (what/when) for client accountability.
- **2026-12-09** — Appended item 14 (last): address autocomplete with county/state validation to prevent wrong-parcel pulls; blanket no-idle applies.
