# Agent rules — PFC (Parcel Flood Check)

## Product name

Official app name is **PFC** (Parcel Flood Check). Use that name in UI, docs, and package metadata.

## IP log

Always append to `docs/IP-LOG.md` at meaningful milestones.

## Architecture

- Multi-state via `src/lib/regions/` config when adapters land — not a pipeline rewrite.
- Without `DATABASE_URL`: memory + HMAC `reportToken`.
- Without Mapbox: Census geocode + OSM.
- Do not enable PGlite on Vercel.
- **Public GIS only** for flood, NRI/hazards, wildfire, and parcel/assessor layers. Paid parcel APIs (ATTOM, CoreLogic, Regrid, LightBox, etc.) are **deferred indefinitely** until Justin reopens them.

## Product rules

- Soft preview → name/email lead gate → full report.
- Justin branding + Calendly CTA.
- Label insurance numbers as educational estimates, not quotes.
- Disclose unavailable data sources.
- **Legal posture (every section):** proprietary IP notices (Justin) + liability disclaimers (educational / public records / not advice / not a guarantee / no personal liability for Justin or assignees). Keep `/terms` + `/privacy` linked. See `docs/LEGAL-FRAMEWORK.md` and `src/lib/legal.ts`.
- **Unified address lookup:** one address → flood/evac, multi-hazard bands (hurricane, tornado, wildfire, earthquake, hail, heat, + NRI-mapped others), HOI, mortgage, closing costs, utilities, parcel tax/iMaps, property history, 1031 — no separate tool tabs.
- **Multi-hazard:** FEMA NRI tract ratings for all 56 markets; hurricane enriched with local evac/surge polygons; each hazard is its own educational band beside flood.

## Standing rule: Justin task queue (source of truth)

- **File:** `docs/TASK-QUEUE.md` — Justin’s standing priority list for VT/DC Evac + HI Assessor / PFC.
- **BLANKET NO-IDLE** (top of that file): every queue item and every call mandate runs to completion via detached execution + `real-estate-plan-auto-advance` (60s). Nothing idles when Justin closes the app or ends the call.
- When Justin adds work by voice or text, **append it there** immediately and keep working down the list.
- Do **not** wait for him to stay on a call or keep the app open; finish/commit/push queued items independently.
- On wake: process `TASK-QUEUE.md` first, then continue nationwide parity from `docs/CONTINUOUS-PLAN.md` when the Justin queue is idle or only human-gated.
- **Roadblocks:** keep trying workarounds repeatedly; if still stuck after persistent attempts, document what was tried and why it failed in `TASK-QUEUE.md`, then move to the next queued item (applies to chat, tax auto-pull, and every other item).
- **Tax/property/sale history sources:** **EXCLUDE** all MLS (comps, listing history, DOM, agent remarks, price-change timelines, iRealist or any MLS feed). **INCLUDE** / exhaust every public avenue (county assessor, recorder, GIS parcel viewers, tax collector, other public portals) so current/past owners, sale history, tax history, legal description, tax ID, assessed values, and related public fields pop up with **no snags or gaps** for every searched address nationwide. **Thoroughness beats speed.** Roadblock rule: retry → document dead ends → advance.

## Standing rule: continuous nationwide upgrade mode

After the initial feature set is mapped (unified lookup with mortgage, flood, insurance, 1031, closing costs, utilities, tax/parcel, iMaps, property history), the project stays in **continuous upgrade mode**:

1. Do **not** idle waiting for new feature requests once the core brief sections exist.
2. **End goal — all 56 markets at full information parity:** the **50 US states**, **DC**, and **all five territories** (**PR, GU, VI, AS, MP**) with **no exceptions**.
3. **Parity bar (Justin 2026-12-07):** every market must have (a) a **live public-GIS county/territory assessor adapter** returning market/just or assessed value, and (b) **local evacuation polygons** wired in region config (or a researched public-layer absence queued for revisit — never a permanent skip). Federal-only first-pass is incomplete.
4. Expand **state/territory by market (then county/parish/municipio)** using the FL → Atlantic → Gulf → West Coast pattern: `StateConfig` + verified public polygons/adapters + Census/FIPS routing + smoke + IP-LOG. Adapt fees/utilities/assessor/hazard framing locally.
5. **Prioritize by density and flood/coastal risk**, but keep marching the full backlog until all 56 hit the parity bar.
6. For each market land: flood (where applicable), local evac, closing fees, utilities, assessor/iMap, property history, insurance bands — disclose gaps; never block the brief on one missing layer.
7. Keep `docs/CONTINUOUS-PLAN.md` as the queue; re-arm `real-estate-plan-auto-advance` while any of the **56** lack full parity.
8. **Report every market individually** the moment it lands — assessor adapter **or** local-evac polygons **or** full parity. One market per update; **do not batch or summarize** multiple states/territories in a single progress report. Name the `regionCode`, what landed, and parity delta (assessor ✓/✗, local evac ✓/✗), then move to the next market only after that callout.
9. **Always-on plan runner:** `/cursor/stores/self/plan-runner/` + `npm run plan:worker:start` + `npm run plan:resume` on wake; re-arm Cursor timer `real-estate-plan-auto-advance`.
