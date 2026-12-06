# Agent rules — Justin Flood Risk

## Standing rule: Intellectual property log

**Always** maintain `docs/IP-LOG.md` as development proceeds.

At each meaningful milestone (new feature, adapter, algorithm tweak, or original UI pattern), append a dated entry that records:

1. **Original code** — paths written or substantially rewritten, with date  
2. **Data-sourcing methods** — which public APIs (FEMA / USGS / NOAA / OpenFEMA / county GIS), how queries are shaped, and how results are transformed/normalized  
3. **Premium estimation & scoring** — versioned formulas with dates; never overwrite prior formula text (supersede with a new version section)  
4. **Original design / UI decisions** — lead-gate flow, branding patterns, multi-state config choices  

This log supports copyright records, trade-secret documentation, and a potential provisional patent filing.

Do **not** skip the IP log update when shipping code for this project.

## Architecture rule: multi-state by configuration

- Phase 1 market: **entire state of Florida** (not Sarasota-only).  
- National sources (FEMA NFHL, USGS EPQS, OpenFEMA) stay shared.  
- State/county-specific layers (evacuation, local surge planning) live in `src/lib/regions/` configs.  
- Adding another US state later must be **config + optional adapters**, not a rewrite of the report pipeline.  
- Phase 2 stubs (`TX`, `LA`, `NC`, `SC`) may be registered with `enabled: false` until adapters exist.

## Deploy without keys

- Without `DATABASE_URL`, use `src/lib/store.ts` memory + HMAC `reportToken` (client-held) so unlock survives serverless cold starts.  
- Without Mapbox, use Census geocode + OSM map embed.  
- Do not enable PGlite on Vercel.

## Continuous plan (auto-advance)

- Source of truth: `docs/CONTINUOUS-PLAN.md` — execute steps in order; update statuses in that file.  
- Do **not** wait for user follow-ups between steps. Chain as many steps as possible in one turn.  
- When a turn must end and work remains, re-arm `cursor-subscriptions` timer `real-estate-plan-auto-advance` (`once: true`, `delaySeconds: 60`) with the continue prompt from that plan file.  
- Mark hard blockers in the plan’s blockers log; skip to the next unblocked step.

## Product rules

- Soft-preview → name/email lead gate → full report.  
- Justin branding + personal note + Calendly CTA.  
- Label insurance numbers as educational estimates, not quotes.  
- Disclose when a data source is unavailable.
