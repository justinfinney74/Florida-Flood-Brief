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

## Standing rule: continuous nationwide upgrade mode

After the initial feature set is mapped (unified lookup with mortgage, flood, insurance, 1031, closing costs, utilities, tax/parcel, iMaps, property history), the project stays in **continuous upgrade mode**:

1. Do **not** idle waiting for new feature requests once the core brief sections exist.
2. **End goal — all 56 markets:** the **50 US states**, **DC**, and **all five territories** with **no exceptions**:
   - **Puerto Rico (PR)**
   - **Guam (GU)**
   - **US Virgin Islands (VI)**
   - **American Samoa (AS)**
   - **Northern Mariana Islands (MP)**
   No state or territory is permanently skipped.
3. Expand **state/territory by market (then county/parish/municipio)** using the same wave pattern as FL → Atlantic (GA/VA/MD/NC/SC) → Gulf → West Coast (CA/OR/WA): `StateConfig` + verified public polygons/adapters + Census/FIPS routing + smoke sample + IP-LOG entry. Adapt fee, utility, assessor, and hazard framing to local conditions (e.g. hurricane vs typhoon, territorial tax systems).
4. **Prioritize by market density and flood/coastal risk**, but keep a backlog that eventually covers every code (including inland federal-only or territory-first-pass stubs).
5. For each market — **including each of the five territories** — land: flood polygons where applicable (FEMA NFHL / equivalent), evacuation zones, closing-cost fee schedules, utility rates, assessor/tax + iMap sources, property-history records, and insurance bands — disclose gaps; never block the whole brief on one missing layer.
6. Keep `docs/CONTINUOUS-PLAN.md` as the queue; re-arm `real-estate-plan-auto-advance` while any of the **56** remain incomplete.
7. **Report progress** when each new state or territory lands (plan status + brief note with market code and adapters that went live).
8. **Always-on plan runner (survives client logout within this Cloud Agent store):**
   - Disk queue + heartbeat: `/cursor/stores/self/plan-runner/`
   - Detached worker: `npm run plan:worker:start` (tmux `pfc-plan-runner`)
   - On every agent wake / reconnect: `npm run plan:resume` then continue from `wake.json` / `docs/PLAN-RUNNER-STATUS.md`
   - Also re-arm Cursor timer `real-estate-plan-auto-advance` (platform wake). The disk worker keeps smokes/matrix jobs moving between turns.
