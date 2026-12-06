# Justin Flood Risk — Intellectual Property Log

**Purpose:** Running record of original authorship, data-transformation methods, estimation algorithms, and original design decisions. Supports copyright evidence, trade-secret documentation, and potential provisional patent filing.

**Standing rule:** Update this file at every meaningful milestone (new feature, algorithm change, data-adapter change, or design decision). Prefer append-only dated entries; never delete prior versions of formulas—supersede them with a new dated section.

**Project path:** `/agent/justin-flood-risk`  
**Timezone for dates:** America/Toronto (ET) unless noted.

---

## 2026-12-06 — Project initiation & Phase 1 scaffold (Florida-wide architecture)

### 1. Original code authored (this milestone)

| Path | Role | Authored |
|------|------|----------|
| `src/lib/db.ts` | Postgres / PGlite query helper with migration bootstrap | 2026-12-06 |
| `src/lib/types.ts` | Domain types for risk report, source status, Justin profile | 2026-12-06 |
| `src/lib/justin.ts` | Agent branding profile (content configurable; structure original) | 2026-12-06 |
| `src/lib/report.ts` | Report orchestration: geocode → parallel lookups → insights | 2026-12-06 |
| `src/lib/data/geocode.ts` | Mapbox + Census geocode with market bbox gating | 2026-12-06 |
| `src/lib/data/fema.ts` | FEMA NFHL point query adapter | 2026-12-06 |
| `src/lib/data/usgs.ts` | USGS EPQS elevation adapter | 2026-12-06 |
| `src/lib/data/evacuation.ts` | ArcGIS evacuation point query (initially Sarasota County) | 2026-12-06 |
| `src/lib/data/claims.ts` | OpenFEMA NFIP claims sample adapter with graceful failure | 2026-12-06 |
| `src/lib/data/premium.ts` | **Original** educational premium band heuristic | 2026-12-06 |
| `src/lib/data/insights.ts` | **Original** surge/resale narrative severity heuristic | 2026-12-06 |
| `src/lib/regions/types.ts` | Multi-state / region config types (config-not-rebuild design) | 2026-12-06 |
| `migrations/001_init.sql` | Leads + searches schema | 2026-12-06 |
| `scripts/migrate.mjs` | Production migrate runner | 2026-12-06 |
| `cursor-app.json` | Declares Postgres for publish-app | 2026-12-06 |
| `docs/IP-LOG.md` | This IP log | 2026-12-06 |
| `AGENTS.md` | Standing IP + multi-state architecture rules for future agents | 2026-12-06 |

*Superseded note: UI, lead gate, admin, and Florida registry landed later the same day — see 2026-12-06 Phase 1 complete entry below.*

### 2. Data-sourcing methods & transformations

Public sources are **not** claimed as IP. **Original IP** is the selection, query shape, normalization, caching policy, lead-gating, and presentation pipeline.

| Source | Access | Transformation (original method) |
|--------|--------|-----------------------------------|
| FEMA NFHL MapServer layer 28 | Public ArcGIS REST, no key | Point-in-polygon at WGS84 lon/lat; map `FLD_ZONE`, `ZONE_SUBTY`, `SFHA_TF`, `STATIC_BFE`; treat `STATIC_BFE ≤ -9000` as null |
| USGS EPQS | Public HTTP JSON | Query feet + wkid 4326; coerce `value` to number; label datum as NAVD88 via EPQS |
| OpenFEMA NFIP claims | Public REST (often rate-limited / intermittently down) | Prefer ZIP filter; else county/state FIPS; sample top N ordered by `yearOfLoss`; sum building+contents paid; **never** claim street-level history (redacted data) |
| Census Geocoder / Mapbox | Public / optional token | Prefer Mapbox autocomplete when token present; Census one-line fallback; append state hint when missing |
| County / state evacuation ArcGIS | Public FeatureServer where available | Point intersect; field-map via region config (not hardcoded forever) |
| NOAA SLOSH / National Surge maps | GeoTIFF downloads, not live point API | **Phase 1:** do not ingest raw GeoTIFF; use evacuation/surge planning layers as proxy and disclose limits |

**Trade-secret-ish process:** parallel fetch → `SourceResult` status envelope (`ok` / `unavailable` / `estimated` / `skipped`) → soft preview fields → lead unlock → full report JSON persisted with lead.

### 3. Insurance premium estimation formula (v0.1.0 — 2026-12-06)

**Status:** Educational heuristic only — **not** FEMA Risk Rating 2.0, **not** a bindable quote.

**Inputs:** FEMA zone string, SFHA boolean, optional zone subtype, optional ground elevation vs static BFE.

**Algorithm v0.1.0:**

1. Default band: `low = 400`, `high = 900` (USD/year).
2. If SFHA **or** zone starts with `A`, `AE`, `AH`, `AO`, `VE`, `V`:
   - If zone starts with `V`: `low = 3500`, `high = 12000`
   - Else: `low = 1200`, `high = 5500`
3. Else if zone is `X` and subtype text contains `0.2` (500-year): `low = 500`, `high = 1600`
4. If elevation and static BFE both present, freeboard `f = elevationFt - staticBfe`:
   - If `f >= 2`: `low *= 0.75`, `high *= 0.8` (round)
   - If `f < 0`: `low *= 1.25`, `high *= 1.4` (round)

**File of record:** `src/lib/data/premium.ts`  
**Supersession rule:** Any change bumps version (e.g. v0.2.0) with date and rationale in a new subsection here; keep v0.1.0 text intact.

### 4. Scoring / narrative severity (v0.1.0 — 2026-12-06)

**Resale severity heuristic** (`src/lib/data/insights.ts`):

- `high` if zone starts with `V` **or** evacuation level `A`
- `elevated` if SFHA **or** evacuation level in `{A, B}` *(note: A already high; B → elevated)*
- `moderate` if zone `X` with `0.2` subtype
- else `low`

Accompanying copy strings are original product voice for Justin’s brand.

### 5. Original design decisions & UI patterns

| Decision | Rationale |
|----------|-----------|
| Soft preview → name/email gate → full report | Lead magnet; differentiates from ungated FEMA MSC / First Street |
| `SourceResult` envelope per section | Honest UX when OpenFEMA/NOAA/county layers fail |
| Multi-state `StateConfig` registry | Adding TX/LA/NC/SC later is configuration + optional adapters, not a rebuild |
| Florida Phase 1 scope (all counties) | FEMA/USGS national; evacuation via FL Know-Your-Zone-class layers + county overrides |
| Concierge branding (Justin note + Calendly) | Personal advisor feel vs Zillow/Risk Factor clone |
| Premium labeled `estimated` + strong disclaimer | Legal/compliance posture; IP is method, not a licensed rating engine |

### 6. What is *not* claimed as IP

- Raw FEMA, USGS, NOAA, Census, OpenFEMA, or county GIS payloads  
- Mapbox / Resend / Next.js / Postgres themselves  
- Official NFIP Risk Rating 2.0 methodology  

---

## 2026-12-06 — Florida Phase 1 complete (working funnel)

### Original code added this milestone

| Path | Role |
|------|------|
| `src/lib/regions/florida.ts`, `index.ts`, `types.ts` | Florida-wide + multi-state registry |
| `src/lib/data/arcgis.ts`, `surge.ts` | Shared ArcGIS helper + FL surge planning layer |
| `src/app/api/suggest|report|unlock|admin/leads` | Funnel + admin APIs |
| `src/components/FloodFunnel.tsx`, `MapPreview.tsx` | Soft preview, lead gate, report UI, map |
| `src/app/page.tsx`, `admin/page.tsx`, `layout.tsx`, `globals.css` | Brand surface + inbox |
| `src/lib/email.ts` | Resend notify (optional) |
| `src/lib/db.ts` | File-backed PGlite + Postgres |

### Design decisions

- Soft preview shows zone + elevation before gate; full brief after name/email.
- Florida statewide Know Your Zone for evacuation; Sarasota County override for richer fields.
- Premium remains educational heuristic v0.1.0 (unchanged).
- Mapbox/Resend optional — Census + graceful email skip keep funnel runnable.

### Deploy notes (not IP)

- Local funnel verified on `127.0.0.1:3000` (PGlite `.data/`).
- Production needs Postgres `DATABASE_URL`; Mapbox/Resend keys optional but recommended.

---

## 2026-12-06 — Serverless memory + HMAC report tokens (no-key deploy path)

### Original code added this milestone

| Path | Role |
|------|------|
| `src/lib/store.ts` | Postgres-or-memory store; **HMAC reportToken** so unlock works across serverless cold starts without `DATABASE_URL` |
| `src/app/api/report|unlock|admin/leads` | Rewired through store; client holds `reportToken` |
| `src/components/FloodFunnel.tsx` | Passes `reportToken` through soft preview → unlock |
| `src/components/MapPreview.tsx` | OSM iframe fallback when Mapbox token missing |
| `src/lib/db.ts` | Refuse PGlite on `VERCEL` (serverless FS / process isolation) |
| `src/lib/regions/texas.ts`, `louisiana.ts`, `north-carolina.ts`, `south-carolina.ts` | Phase 2 multi-state stubs (disabled); claims FIPS ready |
| `src/lib/data/claims.ts` | OpenFEMA timeouts + ZIP→state-FIPS filter fallback |

### Design decisions

- **Client-held signed report blob** is the durability strategy when Postgres is absent: memory Map is best-effort within a warm instance; HMAC (`REPORT_TOKEN_SECRET` or demo default) proves integrity for unlock.
- Mapbox remains optional; OSM embed preserves map presence on temporary deploys.
- TX registered `enabled: false` so Phase 2 state expansion does not fork the report pipeline.

### Deploy notes (not IP)

- Temporary Vercel deploy can run without `DATABASE_URL` / Mapbox using memory + reportToken + OSM.
- Verified live (2026-12-06 ET): `https://speedy-bugle-mkkv0yh.tmp.now` — report storage=`memory-token`, unlock with `reportToken` OK (Ringling X; Miami AE/SFHA). Anonymous temp URL expires ~35m unless claimed.
- Permanent Cursor/GitHub publish blocked until a remote repo + auth exist; Postgres still preferred for durable admin inbox.

---

---

## 2026-12-06 — Durable production host live (Vercel)

### Deploy notes (not IP)

- Production URL: `https://florida-flood-brief.vercel.app` (Justin Vercel import of `justinfinney74/Florida-Flood-Brief`).
- Smoke (America/Toronto ~14:36): homepage + `/admin` HTTP 200; `POST /api/report` Sarasota → zone X, `memory-token`; unlock OK with educational premium band.
- Continues no-key path: no `DATABASE_URL` / Mapbox required.


## Changelog of this log

| Date (ET) | Change |
|-----------|--------|
| 2026-12-06 | Created IP log; recorded Phase 1 scaffold, premium v0.1.0, severity v0.1.0, multi-state architecture intent |
| 2026-12-06 | Phase 1 funnel complete entry (UI, APIs, Florida registry, persistence fix) |
| 2026-12-06 | Memory + HMAC reportToken no-key path; TX stub; claims timeouts |
| 2026-12-06 | Continuous plan + auto-advance timer; funnel demo banners; TX Harris coastal ArcGIS prepared (still disabled) |
| 2026-12-06 | Continuous plan step 12 complete: polish redeployed; Ringling X + Miami AE unlock smoke on temp URL; goal closed with hosting still blocked |
| 2026-12-06 | Phase 2: enabled Texas coastal pilot (Houston/Galveston bbox) with Harris County Hurricane Evac Zones; GitHub App grant still required for durable host |
| 2026-12-06 | Phase 2: enabled North Carolina via NCEM Hurricane Evac Study Zones; ArcGIS point query gains 250m buffer fallback for state-plane layers |
| 2026-12-06 | Phase 2: enabled South Carolina via Horry OpenData EvacuationZones_SC FeatureServer |
| 2026-12-06 | Census street-suffix expansion fallback; report UI shows region coverageNotes; LA remains disabled after R6/LADOTD research |
| 2026-12-06 | Durable hosting: pushed to github.com/justinfinney74/Florida-Flood-Brief (main + feature branch) |
| 2026-12-06 | CI success on main for Florida-Flood-Brief; production publish delegated to repo-scoped agent |
| 2026-12-06 | Production Vercel URL live + report/unlock smoke; continuous plan step 14 done |
