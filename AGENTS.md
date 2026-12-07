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

## Product rules

- Soft preview → name/email lead gate → full report.
- Justin branding + Calendly CTA.
- Label insurance numbers as educational estimates, not quotes.
- Disclose unavailable data sources.
- **Unified address lookup:** one address → flood/evac, HOI, mortgage, closing costs, utilities, parcel tax/iMaps, property history, 1031 — no separate tool tabs.

## Standing rule: continuous nationwide upgrade mode

After the initial feature set is mapped (unified lookup with mortgage, flood, insurance, 1031, closing costs, utilities, tax/parcel, iMaps, property history), the project stays in **continuous upgrade mode**:

1. Do **not** idle waiting for new feature requests once the core brief sections exist.
2. Expand coverage **state by state (then county by county)** across the entire US using the same pattern as FL → Atlantic (GA/VA/MD/NC/SC) → Gulf → West Coast (CA/OR/WA): `StateConfig` + verified public polygons/adapters + Census state-code routing + smoke sample + IP-LOG entry.
3. For each new market, land what the public data supports: flood (national FEMA), evacuation/surge polygons, closing-cost fee schedules, utility rate sketches, assessor/iMap adapters, property-history sale fields — disclose gaps; never block the whole brief on one missing layer.
4. Keep `docs/CONTINUOUS-PLAN.md` as the queue; re-arm `real-estate-plan-auto-advance` while geo/product steps remain.
5. **Report progress** when each new state or region lands (plan status + brief spoken/chat note with market code and what adapters went live).
