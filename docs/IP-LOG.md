# PFC — Intellectual Property Log

**Standing rule:** Append dated entries at each meaningful milestone (feature, data adapter, scoring change, or original UI pattern). Prefer append-only; supersede formulas with new versioned sections.

**Product:** PFC (Parcel Flood Check)  
**Timezone:** America/Toronto (ET)

---

## 2026-12-09 — Orange FL All Sales + Sarasota ownership rows

**Data-sourcing**
- Orange County PA public All Sales MapServer (`Webmap/SALES/5`) for multi-sale grantor/grantee/deed history.
- Sarasota ParcelHosted LEGAL* + SALE/OR fields → ownership/prior-sale on taxes tab.
- Report pipeline mirrors Property History sales onto parcel-tax ownership when thin.

## 2026-12-09 — Search audit log + address validation UX

**Original code**
- `search-audit.ts` + migration `004_search_audit.sql` + `GET /api/audit`; wired from report route.
- Autocomplete suggestions show county/state validation (Mapbox district + Census multi-candidate).

## 2026-12-09 — Shareable brief URL + print/PDF dossier

**Original code**
- `POST /api/share`, `createBriefShare` / `getBriefShare`, migration `003_brief_shares.sql`, page `/b/[shareId]`, `BriefShareActions` (copy link + print).
- Print CSS in `globals.css` for listing-packet PDF via browser print.

## 2026-12-09 — Brief section order: tax/property first, flood/evac last

**UI**
- Soft-preview strip + unlocked `ReportPanel` reorder: **Property Tax And IMAP** is strip #1; Property History next; flood / elevation / evacuation / storm surge / multi-hazard (+ bands) moved to the **bottom**. Data unchanged — presentation only (`strip-sections.ts`, `report/route.ts`, `FloodFunnel.tsx`).

## 2026-12-09 — Taxes tab itemized nationwide requirement (TASK-QUEUE #3)

**Product / UI**
- Taxes tab must show, for **any** searched address nationwide: legal description, current owner name, full ownership history (every transfer with dates + amounts), tax payment history, prior sale history — from public county recorder/assessor (not Bradenton Beach–only).
- `ParcelTaxRecord` extended; `itemizeParcelTaxRecord` normalizes adapter output; `ParcelTaxSection` renders itemized blocks with disclose-when-missing.

## 2026-12-09 — Brief AI chat (Claude Haiku)

**Original UI / code**
- `src/components/BriefChat.tsx` — collapsible “Ask about this brief” panel on unlocked report.
- `src/app/api/chat/route.ts` — serverless Claude Messages call; `ANTHROPIC_API_KEY` server-only; default model `claude-haiku-5-5` (`CLAUDE_MODEL` override).
- `src/lib/chat-context.ts` — grounds replies in address, FEMA, elevation, evacuation/surge, parcel tax/bill, hazards, educational insurance bands.
- `src/lib/chat-rate-limit.ts` — in-memory per-session hourly cap (`CHAT_MAX_PER_HOUR`, default 40).

## 2026-12-08 — Unlock leads: Postgres primary + deletion requests

**Original code / data-sourcing**
- `src/lib/store.ts` — `unlockSearch` always writes `leads` + `searches` when `DATABASE_URL` is set, including reportToken cold-start path (upsert search); returns `storage: postgres | memory-token`. Resend remains secondary notify.
- `migrations/002_deletion_requests.sql` + `requestLeadDeletion` — delete `leads` by email, detach `searches.lead_id`, audit in `deletion_requests`.
- `POST /api/privacy/delete` + Privacy page form — visitor self-serve deletion; optional Resend alert to Justin.
- `src/lib/db.ts` — apply SQL migrations on remote Postgres (same `_migrations` table as PGlite).

## 2026-12-08 — Nationwide tax-bill auto-discovery (Manatee template)

**Original code / data-sourcing**
- `src/lib/data/tax-bill-discovery.ts` — pattern-matched tax-collector host candidates from county+state; ptaxweb POST family (Manatee `secure.taxcollector.com` template) + bounded HTML scrape; validates year/amount; no per-county config; `cache: "no-store"` so each lookup refreshes.
- `src/lib/data/parcel-tax.ts` — after any county adapter, `enrichParcelTaxWithDiscoveredBill` fills `taxAmountUsd` when GIS lacked a bill; Manatee collector fetch uses shared ptaxweb helper.
- UI fallback unchanged: **tax bill not published by county** when amount remains null.
- Smoke (`scripts/smoke-tax-bill-discovery.ts`): Manatee Ave A **$32,708.28 (2026)** working; Hillsborough/Sarasota/Mecklenburg/King → fallback in this run; GIS tax fields remain authoritative when adapters already publish amounts (e.g. Hennepin TOTAL_TAX, Boston gross_tax, Providence total_taxes, DC ANNUALTAX, DuPage TAXAMOUNT).

## 2026-12-08 — Strip + section headings title case (26)

**Original UI**
- All 26 prepared-strip labels and matching section headings use title case (every word capitalized, including **And**): FEMA Flood Zone … Property Tax And IMAP … 1031 Exchange Walkthrough.

## 2026-12-08 — Property Tax and IMAP visible label

**Original UI**
- Strip chip + section heading **Property Tax and IMAP** (was “Parcel Tax and IMAP Estimate”); internal `id: parcelTax` / `#report-section-parcelTax` unchanged. Dropped “Estimate” because published collector bills are not modeled estimates.

## 2026-12-08 — Prepared strip rebuilt to 26 canonical entries

**Original UI / config**
- `src/lib/strip-sections.ts` — canonical ordered strip (26): FEMA flood zone → Elevation → Evacuation → Storm surge → Multi-hazard → 12 NRI hazards → Educational insurance band → HOI → Nationwide Mortgage Rates → Home Price → Closing Costs Estimate → Utility Bill Estimate → Parcel Tax and IMAP Estimate → Property History → 1031 Exchange Walkthrough.
- `src/app/api/report/route.ts` — `unifiedSections` rebuilt to that exact list (removed Listing details / old labels).
- `src/components/FloodFunnel.tsx` — matching section titles + anchors; headings show strip numbers; Closing Costs Estimate (plural) matches strip chip; side-by-side closing layout retained.
- `src/lib/data/hazards.ts` — Coastal Flood; Riverine and Inland Flood labels for strip/section parity.

## 2026-12-08 — Soft-preview chip: FEMA flood zone label

**Original UI**
- `src/app/api/report/route.ts` — unifiedSections flood chip label **FEMA flood zone** (was “Flood zone”); still `id: flood` → `#report-section-flood` / FEMA flood zone section.
- Same file — evacuation chip label **Evacuation zone** (was “Evacuation polygon”); still `id: evac` → `#report-section-evac`.
- `src/lib/data/hazards.ts` — hurricane band/chip label **Hurricane Tropical Cyclone** (was “Hurricane / tropical cyclone”); still `id: hurricane` → `#report-section-hazard-hurricane`.
- Same file — heat band/chip label **Extreme Heat** (was “Extreme heat”); still `id: heat` → `#report-section-hazard-heat`.
- Same file — coastal flood band/chip label **Coastal Flood Community NRI** (was “Coastal flood (community NRI)”); still `id: coastal_flood` → `#report-section-hazard-coastal_flood`.
- Same file — riverine flood band/chip label **Riverine Inland Flood Community** (was “Riverine / inland flood (community NRI)”); still `id: riverine_flood` → `#report-section-hazard-riverine_flood`.
- Same file — strong wind band/chip label **Strong Wind** (was “Strong wind”); still `id: strong_wind` → `#report-section-hazard-strong_wind`.
- `src/components/FloodFunnel.tsx` / `src/app/api/report/route.ts` — HOI section + strip label **Homeowners Insurance Estimate** (dropped redundant “(educational)” from the heading; “Estimate” already signals non-bind).
- Same files — strip item **15. Educational insurance band** (`id: premium` → `#report-section-premium`), after fixed hazard block ending **14. Cold Wave**; lightning/landslide/cold_wave alwaysShow + strip hazard ID list keeps Cold Wave at 14.
- `FloodFunnel.tsx` + report route — strip chip **Mortgage Rates**; section heading **Nationwide Mortgage Rates** (`#report-section-mortgage`).
- Same files — closing strip/section label **Closing Cost Estimate** (dropped “(educational)” parenthetical).
- Same files — utilities strip chip moved after closing as **Utility Bill Estimate**; section heading matches (no educational tag); jump `#report-section-utilities`.
- Report route + FloodFunnel — strip insert **Home Price Estimated Assessed Just Value** (`#report-section-homePrice`) immediately before Closing Cost Estimate; sequential numbers 18–24 with no gaps/duplicates; Listing details keeps alias `#report-section-listing`.


## 2026-12-08 — Closing cost line labels shortened for two-column UI

**Original code / UI**
- `src/lib/data/closing-costs.ts` — concise transfer/mortgage/title/escrow/line labels (e.g. FL “Deed doc stamps” / “Mortgage doc stamps”; “Owner’s title”; “Origination”) so buyer|seller row cells stay readable.
- `src/components/FloodFunnel.tsx` — line amounts show bare `$` figures (county kept on section totals); label wrap uses word-boundary `break-word` only (no mid-glyph stacking).

**Design note**
Side-by-side buyer/seller grid retained; long prose moved out of the chip-width line rows.


## 2026-12-08 — Manatee annual tax bill from Tax Collector

**Original code / data-sourcing**
- `src/lib/data/parcel-tax.ts` — after Manatee PA GIS parcel match (`PARCEL_ID` / `JUSTVAL`), POST property-id search to Manatee County Tax Collector (`secure.taxcollector.com/ptaxweb`) and parse Amount Paid + Due for the latest tax year into `taxAmountUsd` / history.
- `src/components/FloodFunnel.tsx` — when no tax amount is available, Parcel tax section shows **tax bill not published by county** (replaces “Not on GIS layer”).

**Method**
PA open parcels layer has assessed just value but no annual tax bill fields. Tax Collector HTML results table is the published bill source for Manatee (verified on parcel `7439300000` / 2206 Avenue A, Bradenton Beach).


## 2026-12-08 — Closing costs buyer/seller row layout (contained, not tall column)

**Original code / UI**
- `src/components/FloodFunnel.tsx` — `ClosingCostsSection` buyer + seller cards use a fixed `grid-cols-2` horizontal row (`min-w-0 overflow-hidden` on the grid and each card). Line rows keep label | amount on one horizontal flex line; dropped `overflow-wrap:anywhere` (which stacked glyphs into a tall side column). Amounts cap at `max-w-[48%]` with `break-words` so county-tagged figures wrap inside the cell without overflowing or clipping outside the box. Applies to the result template for all addresses.

**Design note**
Restores the original side-by-side buyer/seller composition while keeping all text inside row/box boundaries.


## 2026-12-08 — Commercial gate status chip: not applicable (not “not published”)

**Original code**
- `src/components/FloodFunnel.tsx` — when `applicableToParcel === false`, Section `statusText` is **not applicable** for educational insurance band, homeowners, mortgage P&I, and closing costs (overrides default `unavailable` → “not published”).

**UI**
Commercial parcels show a consistent **not applicable** status chip instead of the documented-none “not published” label.


## 2026-12-07 — Commercial gate: flood insurance band + residential mortgage P&I

**Original code**
- `src/lib/report.ts` — commercial land-use also gates `premium` (educational flood insurance band) and `mortgage` (Freddie Mac PMMS / residential P&I)
- `src/lib/types.ts` — `applicableToParcel` / `occupancyNote` on `PremiumEstimate` + `MortgageContext`
- `src/components/FloodFunnel.tsx` — N/A UI for educational insurance band + mortgage section; soft-preview mortgage teaser N/A
- `src/app/api/report/route.ts` — soft-preview `mortgageNotApplicableReason`; mortgage unifiedSection `not applicable`

**Method**
Same assessor land-use commercial classifier already used for HO-3 / median / closing. Residential NFIP-style band and residential PMMS P&I sketches are labeled not applicable on commercial parcels (e.g. Nashville 305 Broadway restaurant).

## 2026-12-07 — Nationwide commercial occupancy gating + closing-label wrap

**Original code**
- `src/lib/data/utilities.ts` — `classifyAssessorLandUse` + commercial planning bands; residential EIA path; **unverified** when land-use missing/unclear
- `src/lib/report.ts` — commercial land-use gates utilities (commercial bands), HOI (N/A), educational median (withheld), closing costs (N/A); residential sketches no longer apply to commercial parcels
- `src/lib/types.ts` — occupancy fields on utilities / HOI / closing / listing comparison
- `src/components/FloodFunnel.tsx` — occupancy labels; HOI/closing N/A states; **buyer + seller** closing line labels wrap (`min-w-0`, `break-words`, `overflow-wrap:anywhere`) so long names like “transfer/recordation taxes” stay inside the box
- `src/lib/data/parcel-tax.ts` — Manatee `LUC_DESCRIPTION`, Denver `D_CLASS_CN`/`COM_STRUCTURE_TYPE`, OK `accttype`, Sarasota `ZONING`

**Method**
Assessor land-use classifies occupancy nationwide. Commercial → commercial utilities; residential median / HO-3 / residential closing sketches labeled not applicable. Layout fix applies to both buyer and seller closing columns across all markets.

## 2026-12-07 — Territory place geocode (AS/MP smoke)

**Original code**
- `src/lib/data/geocode.ts` — `geocodeTerritoryPlace` Nominatim place fallback for AS/MP/GU/VI/PR when Census has no street coverage
- `scripts/smoke-markets.mjs` — Pago Pago / Garapan place addresses + disclosure assertions

**Smoke:** local `47/47` markets OK including AS/MP after fallback.

## 2026-12-07 — App-finish · documented-none empty-record + disclosures

**Original code**
- `src/lib/regions/federal-only.ts` — user-facing evacuation/surge disclosures (no internal audit jargon in report notes)
- `src/lib/data/evacuation.ts` / `surge.ts` — kind `none` → `unavailable` so soft-preview sourceNotes surface
- `src/app/api/report/route.ts` — sourceNotes include evac + parcel-tax empty; unifiedSections `emptyHint`
- `src/components/FloodFunnel.tsx` — soft-preview “not published”; section status labels
- `src/lib/data/parcel-tax.ts` — AS/MP structural assessor empty records
- `src/lib/regions/northern-mariana-islands.ts` — assessor disclosure wording

**UI / empty-record**
Documented-none markets disclose clearly in soft preview and unlocked brief; empty assessor/evac rows use “not published” rather than silent skip.

## 2026-12-07 — Final-pass lock · ship 47/56 (remaining 9 documented-none)

**Decision (user cutoff):** One final verification pass only; then permanently park unfindable markets and ship.

**Standing:** **47/56** full parity. Permanently documented-none after final pass:
- **IN, KY, ND, NV, OK, SD, VT** — assessors live; local-evac none (FEMA EPZ_10mi = 0; rejected false positives: Cook 50-mi, Washoe incident EOC, Cass 911 ESZ, EPA TUL incident, KYEM empty, USGS/FEMA AS inundation ≠ ASEMA, etc.)
- **AS** — evac none + assessor none (no public CAMA; no ASEMA zone FS)
- **MP** — tsunami evac live; assessor structural none (CNMI no property tax)

**Code / docs**
- `src/lib/regions/federal-only.ts` — FINAL PASS LOCKED notes on IN/KY/NV/ND/OK/SD/VT/AS
- `src/lib/regions/northern-mariana-islands.ts` — assessor structural lock disclosure
- `docs/CONTINUOUS-PLAN.md` — ship 47/56; app-finish only; no re-hunt

**Policy:** Do not invent zones. Do not start new retry scans of these nine unless an independent new public FeatureServer appears.

## 2026-12-07 — NM full parity (Santa Fe OEM Know Your Zone)

**Original code**
- `src/lib/regions/new-mexico.ts` — Santa Fe OEM `NoticesAndEvacuations_KnowYourZone` (zoneid/zonename planning polygons) + Bernalillo assessor flagship
- `src/lib/regions/federal-only.ts` / `index.ts` — NM promoted

**Data-sourcing**
- City of Santa Fe OEM Know Your Zone wildfire evacuation polygons (37 standing zones; quiescent status = No Evacuation Order). Hyde Park route lines excluded.

## 2026-12-07 — WV + MT full parity (Beaver Valley EPZ · Missoula flood zones)

**Original code**
- `src/lib/regions/west-virginia.ts` — WVDHSEM `EPZ_General_Pop` 10-mile BVPS sectors (`Name` 10K–10N) + Kanawha assessor flagship
- `src/lib/regions/montana.ts` — Missoula OEM `Evacution_Zones_Public` filtered `incidenttype='Flood'` (CITY/MRFD/FRFD planning zones); wildfire incident archives excluded
- `src/lib/regions/federal-only.ts` / `index.ts` — WV/MT promoted out of federal-only

**Data-sourcing**
- WV: official WVDHSEM AGO FeatureServer (standard TLS); PEMA BVPS also intersects Hancock WV but WVDHSEM preferred
- MT: Missoula County official Evacuation Zone Viewer layer; flood planning polygons only

## 2026-12-07 — Park rule clarified (in-flight never interrupted)

**Policy:** Parking documented-none / VT / exhausted AS·MP hunts means **do not start new retry scans** after the current pass finishes. It does **not** stall, pause, or kill any search already in progress. Auto-advance may only pick up cleanly reachable app-finish work or newly discovered independent sources — not re-scan parked nones.

## 2026-12-07 — AS + MP hard-blocker deepen · still open

**AS:** ASDOC Manu'a Evacuation app = **routes / shelters / start points only** (polylines/points) — no ASEMA zone polygons. FEMA COP / inundation / USGS pedestrian-time maps ≠ official Know-Your-Zone. No CAMA/value parcel FS on ASDOC. Keep `evac: none`; assessor open.  
**MP:** Public confirmation — CNMI has **no land/building property tax**; PCRP/DPL parcels are tenure/lot only. Assessor valuation **structurally unavailable** until a taxable CAMA publishes. Tsunami evac already live.

## 2026-12-07 — IA HSEMD REP subareas via AGO (full parity · TLS-safe)

### Original code / data-sourcing

| Path | Change |
|------|--------|
| `src/lib/regions/iowa.ts` | IowaHSEMD AGO `subareas` FeatureServer/0 (`Facility` DAEC/QCNS/FCNS + `Subarea`) |
| `src/lib/regions/index.ts` / `federal-only.ts` | IA promoted |

**TLS:** Uses `services6.arcgis.com` (valid cert). **Does not** call `eoc.iowa.gov` (CERT_VERIFY_FAILED; no bypass).  
Smoke: Palo → 1; Cedar Rapids → 23; Center Point → 9; Des Moines → none. Status unused.  
**Parity:** IA assessor ✓ (Polk) · local HSEMD REP ✓ → **full parity**.

## 2026-12-07 — AS + MP remaining-14 close · still open/blocked

**AS:** ASDOC public GIS (villages/soils/flood zones/setbacks) — **no ASEMA evacuation-zone FS**; FEMA `AS_Tsunami_Inundation_Converted` still flow-depth only; **no CAMA/value parcel FS**. Keep `evac: none`; assessor open.  
**MP:** PCRP/CRMOGIS Saipan/Tinian/Rota parcels still tenure/lot only — **no assessed values**. Tsunami evac already live. Assessor open.

## 2026-12-07 — MT→WV remaining-14 deepen · documented-none

Assessor live where previously wired. No new official community/EPZ FeatureServers under standard TLS:

| State | Finding |
|-------|---------|
| **MT** | Routes / wildfire PODs / out-of-state KYZ only |
| **ND** | Cass MN false positive only |
| **NM** | Los Alamos routes only; no WIPP EPZ FS |
| **NV** | Nevada County **CA** Zonehaven only |
| **OK** | No OEM/community zone FS (EPA incident disallowed) |
| **SD** | No Sioux Falls/Pennington/SDOEM zone FS |
| **VT** | Still no VEM/VY polygons — **parked** |
| **WV** | No Kanawha/WVEM zone FS |

Keep `evac: none`. Do not invent from NFHL/routes/shelters/inundation.

## 2026-12-07 — IN + KY remaining-14 deepen · documented-none

**IN:** Assessor Marion live. No IDHS/Indy/Lake/Porter public community or EPZ FeatureServer (Indy flood-rescue 500-yr still disallowed).  
**KY:** Assessor Boone live. No KYEM/LOJIC/Paducah public community or EPZ FeatureServer (Applegate Superfund still disallowed).  
Keep both `evac: none`.

## 2026-12-07 — IA local-evac · still TLS-blocked (no safe AGO alternate)

**Assessor:** Polk live. **Local-evac:** `eoc.iowa.gov` REP subareas remain the only statewide candidate and still fail standard TLS — **no SSL bypass**. Fresh AGO/geodata search: no public DAEC/QCNS/FCNS or HSEMD zone FeatureServer with valid TLS. Butler KYZ templates still empty. Keep `evac: none` / TLS-blocked.

## 2026-12-07 — AR ADH ANO EPZ zones (full parity)

### Original code / data-sourcing

| Path | Change |
|------|--------|
| `src/lib/regions/arkansas.ts` | ADH `ANO_EVACUATION_ZONES` layer 30 (`ZONE` / `CLASS`) |
| `src/lib/regions/index.ts` / `federal-only.ts` | AR promoted |

Smoke: Russellville → H; London → G; Little Rock → none. Fallout shelters unused.  
**Parity:** AR assessor ✓ (CAMP) · local ANO EPZ ✓ → **full parity**.

## 2026-12-07 — AS + MP remaining-15 close · still blocked

**AS:** No new ASEMA evacuation-zone FeatureServer; FEMA inundation still ≠ zones. No public ASG/ASDOC CAMA/value FeatureServer (standard TLS). Assessor + local-evac remain open/blocked.  
**MP:** Saipan Parcels 2020 + Rota Parcels still tenure/lot/geometry only — **no assessed/market value fields**. Tsunami evac already live. Assessor remains open.

## 2026-12-07 — WV local-evac deepen · documented-none

**Assessor:** Kanawha live. **Local-evac:** No Kanawha/Charleston/WVEM public community or EPZ zone FeatureServer (prior SC Charleston route false positives remain disallowed). Keep `evac: none`.

## 2026-12-07 — VT local-evac · still parked

**Assessor:** VCGI live. **Local-evac:** VEM/VCGI AGO re-search — no official Vermont evacuation-zone FeatureServer. Remains **parked** (do not proxy NFHL/dam inundation).

## 2026-12-07 — SD local-evac deepen · documented-none

**Assessor:** Minnehaha live. **Local-evac:** No Sioux Falls / Pennington / Rapid City / SDOEM public community or EPZ zone FeatureServer. Keep `evac: none`.

## 2026-12-07 — OK local-evac deepen · documented-none

**Assessor:** Oklahoma County live. **Local-evac:** EPA `TUL_ER1013_Public` is a **Weatherford anhydrous-ammonia incident** (Nov 2025) — not OEM community/EPZ planning zones. No public Know-Your-Zone FeatureServer. Keep `evac: none`.

## 2026-12-07 — NV local-evac deepen · documented-none

**Assessor:** Clark live. **Local-evac:** AGO hits are **Nevada County CA** Zonehaven/Genasys (`state_abbr=CA`, Grass Valley/Truckee) — not Nevada state. No Clark/Washoe public community zone FeatureServer. Keep `evac: none`.

## 2026-12-07 — NM local-evac deepen · documented-none

**Assessor:** Bernalillo live. **Local-evac:** Los Alamos public layers are **evacuation routes** (Hyde Park / Canyon Road / Wilderness Gate) only — no community or EPZ zone FeatureServer. Keep `evac: none`.

## 2026-12-07 — NE Cooper Nuclear EPZ letter zones (full parity)

### Original code / data-sourcing

| Path | Change |
|------|--------|
| `src/lib/regions/nebraska.ts` | MOSEMA `Cooper_Nuclear_Station_EPZ_WFL1` layer 2 `epz_cooper_Dissolve2` (`zone` A–R) |
| `src/lib/regions/index.ts` / `federal-only.ts` | NE promoted |
| `src/lib/data/evacuation.ts` | Stop rejecting bare level `N` (Maine already URL-filters N; Cooper uses N as a real letter) |

Smoke: Nemaha → L; Brownville → R; Omaha → none. Ring buffers (layer 0) and MO-only sector join (layer 1) unused.  
**Parity:** NE assessor ✓ (Douglas) · local Cooper EPZ ✓ → **full parity**.

## 2026-12-07 — MT + ND local-evac deepen · documented-none

**MT:** AGO — Lolo Peak incident / Jefferson+Carbon routes only; no community zone FeatureServer. Assessor DNRC live.  
**ND:** Cass County Evacuation Zones Public is **Cass MN** (extent ~46–47°N / −94–−93°) — false positive for North Dakota. Assessor Fargo live.  
Keep both `evac: none`.

## 2026-12-07 — KY local-evac deepen · documented-none

**Assessor:** Boone PVA live (unchanged).  
**Local-evac:** Re-audit — EPA R4 `Applegate Evac and SIP Areas` remains Superfund contingency SIP/evac (1 polygon, no zone IDs), not community planning zones. KYEM Response Hub / AGO searches: no public KY EPZ or Know-Your-Zone FeatureServer. Web “Know Your Zone!” hit resolves to **CT DEMHS** hurricane zones (already wired), not Kentucky.  
**Parity:** KY assessor ✓ · local-evac ✗ (documented-none). Keep `evac: none`.

## 2026-12-07 — IN local-evac deepen · documented-none

**Assessor:** Marion live (unchanged).  
**Local-evac:** IndyGIS public `Evacuation_Areas_2022` / `Indy_EvacuationAreas` (72 polys) is **Flood Response Plan 500-year rescue assistance / inundation** (`FloodSource` creek names; depth-at-structure delineation) — **not** community Know-Your-Zone or nuclear EPZ planning zones. IDHS services folder on `gisdata.in.gov` empty; AGO/IDHS searches found no public EPZ/community zone FeatureServer. Shelters / flood-safe routes / NFHL remain disallowed proxies.  
**Parity:** IN assessor ✓ · local-evac ✗ (documented-none). Keep `evac: none`.

## 2026-12-07 — IA local-evac · blocked on TLS (no SSL bypass)

**Assessor:** Polk live (unchanged).  
**Local-evac:** Official Iowa EOC `Public/rep_public` MapServer `subareas` (DAEC/QCNS/FCNS) is the only candidate statewide REP polygon layer found this pass, but **`eoc.iowa.gov` fails standard TLS verification** (`CERTIFICATE_VERIFY_FAILED` / incomplete issuer chain). Per policy: **do not** disable certificate checks or otherwise circumvent TLS.  
**Safe alternates probed (verified TLS):** ArcGIS Online + `geodata.iowa.gov` — no public Iowa EPZ/community zone FeatureServer with features; Butler County `NoticesAndEvacuations_KnowYourZone` / `_public` are **empty Esri templates** (count=0); `EvacuationRoutes_public` is routes/empty — not planning zones. Boone hazmat / NFHL / shelters remain disallowed proxies.  
**Parity:** IA assessor ✓ · local-evac **blocked** (TLS on sole official candidate; no safe substitute). Keep `evac: none`. Next market: IN.

## 2026-12-07 — MP assessor deepen · still no public values

Re-checked PCRP Saipan/Tinian/Rota parcels + BECQ Saipan: lot/tenure IDs only (`PARCEL_ID`, `LANDTENURE`, `LotID`) — **no assessed/market value fields**. Local tsunami evac already live. Assessor remains open; full parity blocked on valuation.

## 2026-12-07 — American Samoa (AS) territory deepen · documented-none / assessor open

**Local-evac:** FEMA R9 `AS_Tsunami_Inundation_Converted` is **flow-depth inundation** (Sheet1__Flow_Depth bands), not ASEMA official evacuation-zone polygons. Keep `evac: none`; do not treat inundation as Know-Your-Zone.  
**Assessor:** No public ASG/ASDOC CAMA/value FeatureServer found this pass. Assessor remains queued.  
Federal-only note updated; full parity blocked on both legs until official ASEMA zones and/or taxable parcel values publish.

## 2026-12-07 — KY→WV remaining-16 revisit · documented-none batch

Re-audited AGO for public community / EPZ planning polygons. Assessors remain live. Keep `evac: none`; do not invent.

| State | Finding |
|-------|---------|
| **KY** | EPA Applegate Superfund SIP/evac ≠ community planning zones |
| **MT** | Routes / Lolo Peak incident only — no community zone FeatureServer |
| **ND** | Cass County MN false positive only |
| **NE** | Cooper letter wedges / buffers only — no subarea FeatureServer |
| **NM** | Los Alamos routes/shelters; Bernalillo CWPP ≠ evacuation zones |
| **NV** | Nevada County **CA** Genasys false positives only |
| **OK** | OFS fire warnings / EPA incident only |
| **SD** | No Sioux Falls / Pennington / Genasys community zone FeatureServer |
| **VT** | Still no official evacuation polygons (parked) |
| **WV** | Charleston hits are SC hurricane routes |

## 2026-12-07 — KS KDEM Wolf Creek EPZ subzones (remaining-16)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/kansas.ts` | KDEM `Wolf_Creek_2023_View_Only` FeatureServer/9 EVAC/EPZ Zones; level=`ZONE_` |
| `src/lib/regions/index.ts` / `federal-only.ts` | KS promoted |

Smoke: Burlington → SW-1; Topeka → none. Assessor Shawnee live.  
**Parity:** KS assessor ✓ · local Wolf Creek EPZ ✓ → **full parity**.

## 2026-12-07 — IN remaining-16 revisit · documented-none

Indiana: no public Indy/IDHS/Genasys community evacuation FeatureServer (shelters/critical infrastructure only). Assessor Marion live. Keep `evac: none`.

## 2026-12-07 — IL IEMA Quad Cities / Clinton EPZ + DuPage FCVTOTAL (remaining-16)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/illinois.ts` | Layered IEMA `QuadCities` SubArea_ALL/99 + `Clinton` SubArea_ALL/49 |
| `src/lib/data/parcel-tax.ts` | `lookupDuPageIl` — `AssessmentParcels2024_RealEstateFile2024` FCVTOTAL |
| `src/lib/regions/index.ts` / `federal-only.ts` | IL promoted; Cook GIS remains blocked (DuPage flagship) |

Smoke: Cordova → SubArea 3; Clinton → 7; Chicago → none; Wheaton FCVTOTAL 99720.  
**Parity:** IL assessor ✓ (DuPage) · local IEMA EPZ ✓ → **full parity**.

## 2026-12-07 — NH Seabrook protective-action sectors (remaining-16)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/new-hampshire.ts` | `Protective_Action_Sectors` FeatureServer/0; level=`ZONE` |
| `src/lib/regions/index.ts` / `federal-only.ts` | NH promoted (hold lifted for nuclear EPZ layer) |

Smoke: Seabrook → ZONE A; Manchester → none (disclosed). Assessor Manchester TotalValuation live.  
**Parity:** NH assessor ✓ · local Seabrook EPZ ✓ → **full parity**. Hurricane letter zones still unpublished — not invented.

## 2026-12-07 — AR + IA remaining-16 revisit · still documented-none

**Arkansas:** Re-audit — fallout shelters / no community zone or ANO EPZ FeatureServer. Assessor CAMP live. Keep `evac: none`.  
**Iowa:** Re-audit — no community / Duane Arnold EPZ subarea FeatureServer. Assessor Polk live. Keep `evac: none`.

## 2026-12-07 — WY Washakie County evacuation zones (29-state gap)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/wyoming.ts` | washEM `Washakie_Evacuation_Zones_view` FeatureServer/0; level=`Label` |
| `src/lib/regions/index.ts` / `federal-only.ts` | WY promoted from federal-only |

Smoke: Worland → WC36; Cheyenne / Casper → none (disclosed).  
**Parity:** WY assessor ✓ (DOR) · local Washakie ✓ → **full parity**.  
**29-state continental gap local-evac queue complete** (VT parked; NH on hold; AS remains).

## 2026-12-07 — WI WEM Point Beach Nuclear EPZ subareas (29-state gap)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/wisconsin.ts` | WEM SEOC `Sub_Areas_and_Total_Population` FeatureServer/0; level=`BLOCK` |
| `src/lib/regions/index.ts` / `federal-only.ts` | WI promoted; WV documented-none |

Smoke: Two Rivers → 10S; Point Beach → 5; Milwaukee → none (disclosed).  
**Parity:** WI assessor ✓ (Milwaukee) · local Point Beach EPZ ✓ → **full parity**.

## 2026-12-07 — WV local-evac audit (29-state gap) · no public polygons

AGO “Charleston evacuation” hits resolve to South Carolina hurricane routes / Clemson student layers — not West Virginia community zones. No Genasys US-WV layer found. Assessor live. Keep `evac: none`; do not invent.

## 2026-12-07 — UT Davis / Draper / UFA Salt Lake evacuation (29-state gap)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/utah.ts` | Layered Davis `EvacuationZones_view/5` + Draper `DC_Emergency_Areas/11` + UFA `Evacuation_Zones/0` |
| `src/lib/regions/index.ts` / `federal-only.ts` | UT promoted from federal-only |

Smoke: Farmington → FAR 024; SLC → SALT LAKE; Draper → Draper 6th; Provo → none (disclosed).  
**Parity:** UT assessor ✓ (Salt Lake) · local Davis/Draper/UFA ✓ → **full parity**.

## 2026-12-07 — TN TEMA SQN / WBN / ORR sectors (29-state gap)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/tennessee.ts` | Layered TEMA `SQN_Sectors_view` + `WBN_Sectors_view` + `ORR_Sectors_view`; level=`GEO_ID` / `SEC_NAME` |
| `src/lib/regions/index.ts` / `federal-only.ts` | TN promoted; SD documented-none |

Smoke: Soddy-Daisy → Sequoyah D-3; Watts Bar → Watts Bar D-1; Nashville → none (disclosed).  
**Parity:** TN assessor ✓ (Davidson) · local TEMA EPZ ✓ → **full parity**.

## 2026-12-07 — SD local-evac audit (29-state gap) · no public polygons

No Sioux Falls / Rapid City / Minnehaha / Pennington / Black Hills community evacuation FeatureServer; no Genasys US-SD zones; no nuclear EPZ subareas. Assessor Minnehaha live. Keep `evac: none`; do not invent.

## 2026-12-07 — PA PEMA Nuclear EPZ sectors (29-state gap)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/pennsylvania.ts` | PEMA `Nuclear_EPZ_Sectors_Update_25_26` FeatureServer/0; level=`Name` (plant), `countyName`=`Designatio` (sector) |
| `src/lib/regions/index.ts` / `federal-only.ts` | PA promoted; OK documented-none |

Smoke: Limerick → LGS; Peach Bottom → PBAPS; Philadelphia → none (disclosed).  
**Parity:** PA assessor ✓ (Philadelphia OPA) · local PEMA EPZ ✓ → **full parity**.

## 2026-12-07 — OK local-evac audit (29-state gap) · no public polygons

Oklahoma Forestry Fire Warning polygons are incident warnings (not community planning zones). EPA Tulsa ER layers are hazmat monitoring. No Genasys/county community evacuation FeatureServer found. Assessor Oklahoma County live. Keep `evac: none`; do not invent.

## 2026-12-07 — OH Davis-Besse Nuclear EPZ subareas (29-state gap)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/ohio.ts` | `Davis_Besse_EPZ_Subareas_2019` FeatureServer/0; level=`Name`, description=`Desciption` |
| `src/lib/regions/index.ts` / `federal-only.ts` | OH promoted from federal-only |

Smoke: Oak Harbor → SUB AREA 5; Port Clinton → SUB-AREA 9; Columbus → none (disclosed).  
**Parity:** OH assessor ✓ (Franklin Auditor) · local Davis-Besse EPZ ✓ → **full parity**.

## 2026-12-07 — MT/ND/NE/NM/NV local-evac audits (29-state gap) · no public polygons

**Montana:** Jefferson Co routes + Lolo Peak incident only — no community zone FeatureServer. Assessor DNRC live.  
**North Dakota:** AGO “Cass County Evacuation Zones” geolocates to Cass **MN**, not ND. Assessor Fargo live.  
**Nebraska:** No Omaha/Douglas/Genasys zone FeatureServer; Cooper EPZ letter wedges only (no subarea layer). Assessor Douglas live.  
**New Mexico:** Los Alamos EMA = routes/shelters; Bernalillo CWPP = communities-at-risk / route risk — not evacuation zones. Assessor Bernalillo live.  
**Nevada:** Hits are Nevada County **CA** Genasys. Assessor Clark live.  
Keep `evac: none` for all five; do not invent.

## 2026-12-07 — MO Callaway Nuclear EPZ subareas (29-state gap)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/missouri.ts` | Missouri EMGIS `Enriched_Callaway_Subareas_2019` FeatureServer/0; level=`subarea` |
| `src/lib/regions/index.ts` / `federal-only.ts` | MO promoted from federal-only |

Smoke: Callaway plant → C1; Fulton → C9; Kansas City / St. Louis → none (disclosed).  
**Parity:** MO assessor ✓ (Jackson Ascend) · local Callaway EPZ ✓ → **full parity**.

## 2026-12-07 — MI MSP SEOC nuclear EPZ sectors (29-state gap)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/michigan.ts` | MSP SEOC `EPZ` FeatureServer/0 (Cook/Fermi/Palisades 10-mile); `where=EXCLUDE='N'`; level=`Plant`, sector=`SECTOR` |
| `src/lib/regions/index.ts` / `federal-only.ts` | MI promoted from federal-only |

Smoke: Bridgman → Cook; Newport → Fermi; Palisades plant → Palisades; Detroit → none (disclosed).  
**Parity:** MI assessor ✓ (Detroit/Wayne) · local nuclear EPZ ✓ → **full parity**.

## 2026-12-07 — KS + KY local-evac audits (29-state gap) · no public polygons

**Kansas:** AGO + KDEM/Genasys/Johnson-Sedgwick-Shawnee searches found no community evacuation-zone FeatureServer (Wichita Fire folder empty of evac; Douglas hits are Colorado). Assessor Shawnee live. Keep `evac: none`; do not invent.  
**Kentucky:** AGO + Louisville/Boone/Genasys searches found no community zone FeatureServer. EPA Applegate Superfund contingency Evac/SIP polygons are incident-specific — not statewide/county planning zones. Assessor Boone PVA live. Keep `evac: none`; do not invent.

## 2026-12-07 — IL + IN local-evac audits (29-state gap) · no public polygons

**Illinois:** AGO + IEMA/DuPage/Chicago OEM searches found no community evacuation-zone FeatureServer. Hits are DuPage student dashboard (invalid URL), ISU campus assembly points, Chicago research transport network, and NPP route polylines — not planning zones. Cook assessor still blocked. Keep `evac: none`; do not invent.  
**Indiana:** AGO + Indy xmaps IFD/IMPD folders + IDHS/Genasys searches found no public county/state evacuation-zone FeatureServer. Assessor Marion ASSESSORYEAR_TOTALAV live. Keep `evac: none`; do not invent.

## 2026-12-07 — ID Boise County evacuation zones (29-state gap)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/idaho.ts` | Boise County structured evac polygons `ID_Boise_Evacuation_Zones` FeatureServer/0; level=`Zone` |
| `src/lib/regions/index.ts` / `federal-only.ts` | ID promoted from federal-only |

Smoke: Garden Valley → GV-09; Horseshoe Bend → HSB-06; Lowman → LOW-03; Boise city / Ada → none (disclosed).  
**Parity:** ID assessor ✓ (Ada TOTALVALUE) · local Boise County evac ✓ → **full parity**.

## 2026-12-07 — IA local-evac audit (29-state gap) · no public polygons

Searched AGO + Polk `gis4.polkcountyiowa.gov` EOC (Extreme Temp Centers / Debris / FEMA NFHL only) + Boone hazmat facility buffers + UNI campus points. No community evacuation-zone FeatureServer. Do not invent from NFHL or hazmat buffers.  
**Parity:** IA assessor ✓ (Polk AssessedTotalValue) · local evac ✗ (documented none).

## 2026-12-07 — CO El Paso / Gilpin / San Juan evacuation zones (29-state gap)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/colorado.ts` | Layered: El Paso Genasys `Evacuation_Zones` (`zone_id`); Gilpin `EvacuationZones` (`zone_name`); San Juan `SJC_EvacZones2026` (`ZoneLabel`) |
| `src/lib/regions/index.ts` / `federal-only.ts` | CO promoted from federal-only |

Smoke: Colorado Springs → US-CO-ELP-COS-*; Central City → Central City; Silverton → SJC-01: Silverton Vicinity; Denver → none (disclosed).  
Skipped Boulder incident/live notification feeds (not planning-zone polygons).  
**Parity:** CO assessor ✓ (Denver ODC) · local county evac ✓ → **full parity**.

## 2026-12-07 — AZ DEMA Emergency Evacuation Zones (29-state gap)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/arizona.ts` | DEMA `Arizona_Evacuation_Zones` FeatureServer/0; level=`ZoneName`, county=`County` |
| `src/lib/regions/index.ts` / `federal-only.ts` | AZ promoted from federal-only |

Smoke: Phoenix → Phoenix city-*; Flagstaff → Downtown Flagstaff / Flagstaff Townsite; Tucson → Downtown-001.  
Note: `Status` (None/Set/Go) is Ready-Set-Go operational state — not used as level (None would be filtered).  
**Parity:** AZ assessor ✓ (Maricopa FCV) · local DEMA evac ✓ → **full parity**.

## 2026-12-07 — AR local-evac audit (29-state gap) · no public polygons

Searched ADEM Hosted (adaesri), GeoStor FEATURESERVICES (Society/Environment/Water), Pulaski/Benton/Washington/Garland county AGO, and statewide “evacuation zone” FeatureServers. Public hits are fallout shelters, EM districts, wildfire *points*, dam facilities — **not** evacuation-zone polygons. Do not invent from NFHL, dam inundation, or shelter buffers.  
**Parity:** AR assessor ✓ (statewide CAMP `totalvalue`) · local evac ✗ (documented none). Full parity cannot land without a published polygon layer.  
**NH:** on hold — no further NH audit/docs this wave.

## 2026-12-07 — PR CRIM Catastro Digital assessor (TOTALVAL)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupCrimPr` via Catastro Digital portal proxy → `Parcelario/Parcelas/MapServer/654` (`LAND`/`STRUCTURE`/`MACHINERY`/`TOTALVAL`/`TAXABLE`) |
| `src/lib/regions/puerto-rico.ts` | Coverage note: assessor live |

Smoke: San Juan point (−66.1057, 18.4663) → catastro `040-014-160-19-000`, TOTALVAL ≈ $2.02M; Culebra `477-000-001-09-000` → $7,731.  
**Parity:** PR assessor ✓ · local tsunami evac ✓ → **full parity**.  
Note: SIGEJP geometry mirror remains parked; values come from Catastro portal proxy (not sigejp).

## 2026-12-07 — MN Arrowhead county evacuation zones (29-state gap)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/minnesota.ts` | St. Louis `Evacuation_Zones_public` (Name); Lake `Evacuation_Zones_Public` (EvacuationZone); Cook MN public view layer 3 (Zone) |
| `src/lib/regions/index.ts` / `federal-only.ts` | MN promoted from federal-only |

Smoke: Duluth → Downtown Duluth; Two Harbors → City of Two Harbors-2; Grand Marais → Grand Marais 3; Minneapolis → none.  
**Parity:** MN assessor ✓ (Hennepin EMV) · local Arrowhead evac ✓ → **full parity** (metro disclosed none until a public layer appears).

## 2026-12-07 — NH local-evac audit (29-state gap) · no public polygons

Searched NH GRANIT / HSEM / AGO for hurricane or coastal letter-zone FeatureServers. Public layers are coastal flood-risk / SLR / Seabrook nuclear plume&EPZ radii — **not** statewide hurricane evacuation-zone polygons. Do not invent from NFHL or Seabrook plumes.  
**Parity:** NH assessor ✓ (Manchester TotalValuation) · local hurricane evac ✗ (documented none).

## 2026-12-07 — ME MEMA Know Your Zone hurricane evacuation (29-state gap)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/maine.ts` | MEMA/USACE `Hurricane_Evacuation_Zones_RoutesJoin` EVACZONE A/B/C (N filtered) |
| `src/lib/data/evacuation.ts` | Reject unusable levels `N` / “not an evacuation zone” on point + layered paths |
| `src/lib/regions/index.ts` / `federal-only.ts` | ME promoted from federal-only |

Smoke: Portland / Old Orchard Beach → Zone A; inland Farmington → none; Bangor estuary → A (MEMA HES).  
**Parity:** ME assessor ✓ (GeoLibrary ADB) · local hurricane evac ✓ → **full parity**.

## 2026-12-07 — MP CNMI tsunami evacuation zones (evac deepen) · SIGEJP geometry parked

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/northern-mariana-islands.ts` | PCRP `Tsunami_EvacZones_CNMI` FeatureServer/0; fixed level Tsunami Evacuation Zone; Island attribution |
| `src/lib/regions/index.ts` / `federal-only.ts` | MP promoted from federal-only |

Smoke: Garapan Saipan (145.720, 15.209) → Tsunami Evacuation Zone; Tinian harbor → hit; inland Saipan (145.740, 15.185) → none.  
**Parity:** MP local tsunami evac ✓ · assessor ✗ (public Saipan/Tinian parcels = tenure/lot IDs only).

### SIGEJP CRIM geometry download parked (same turn)

Do **not** bulk-download `sigejp.pr.gov` `crim_feb_2025` Parcelas geometry this session. Layer is queryable (≈1.44M polygons, IDs/geometry only) but no local bulk set exists and paid Productos Cartográficos / token-gated Catastro folders are out of scope. Valuation remains available separately via Catastro Digital portal proxy (`Parcelas/MapServer/654` → `LAND`/`STRUCTURE`/`TOTALVAL`) — not the same as the SIGEJP geometry mirror.

## 2026-12-07 — VI USVI_Tsunami impact zones (evac deepen)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/virgin-islands.ts` | USVI_Layers FeatureServer/6 `USVI_Tsunami` impact/evac polygons; fixed level Tsunami Impact Zone |
| `src/lib/regions/index.ts` / `federal-only.ts` | VI promoted from federal-only |

Smoke: Charlotte Amalie (−64.933, 18.341) → Tsunami Impact Zone; Christiansted (−64.702, 17.747) → hit; inland St Croix center (−64.783, 17.724) → none (beyond 2 km query buffer).  
**Parity:** VI assessor ✓ (CaptureCAMA) · local tsunami impact/evac ✓ → **full parity**.  
Note: VITEMA hurricane doctrine is shelter-in-place; no public hurricane letter-zone FeatureServer.

## 2026-12-07 — GU GovGuamGIS tsunami evacuation (evac deepen)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/guam.ts` | GovGuamGIS `Tsunami_Evacuation_Map_WFL1` layer 6 Tsunami Evacuation Zone; fixed level |
| `src/lib/regions/index.ts` / `federal-only.ts` | GU promoted from federal-only |

Smoke: Hagåtña (144.750, 13.475) → Tsunami Evacuation Zone; Piti (144.692, 13.464) → hit; inland Barrigada → none.  
**Parity:** GU assessor ✓ (Parcel26) · local tsunami evac ✓ → **full parity**.  
Note: No public typhoon letter-zone FeatureServer; GHS OCD village route PDFs only.

## 2026-12-07 — PR tsunami desalojo (evac deepen) · VT parked

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/puerto-rico.ts` | Tsunami desalojo `PR_Tsunami_Evacuation_Zones` / Zonas_Desalojo_ALL; fixed level Tsunami Evacuation Zone |
| `src/lib/regions/index.ts` / `federal-only.ts` | PR promoted from federal-only |

Smoke: San Juan coast (−66.105, 18.466) → hit (Municipio San Juan); inland Cayey → none.  
**Parity:** PR assessor ✗ (CRIM values still absent) · local tsunami evac ✓.

### VT parked (same turn)

Exhaustive audit complete — no official VT evacuation polygons. **Parked** awaiting new official GIS; not actively worked. Do not proxy NFHL/dam inundation as evacuation.

## 2026-12-07 — VI CaptureCAMA TotalValue (territory deepen)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupUsviCaptureCama` — CaptureCAMA `USVI10212021` `TotalValue` via `ADDRESS_1` / point (no pagination) |
| `src/lib/regions/federal-only.ts` | VI coverage note: assessor live; local hurricane evac still queued |

Smoke: St Thomas point (−64.933, 18.341) → TAX_ID `105302410300`, TotalValue ≈ $1.60M.  
Smoke: `5035 Norre Gade, St Thomas` → TAX_ID `207200010100`, TotalValue ≈ $2.67M.  
**Parity:** VI assessor ✓ · local evac ✗.

## 2026-12-07 — GU Guam Parcel26 assessor (territory deepen)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupGuamParcel26` — DLM `Parcel26` `Total_Assessed_Value` / appraised via Address + envelope (4326 point SRID rejected) |
| `src/lib/regions/federal-only.ts` | GU coverage note: assessor live; local typhoon/evac still queued |

Smoke: `999 S Marine Corps Dr, Tamuning GU` → Parcel__ `1367768700`, Total_Assessed_Value ≈ $122.1k.  
**Parity:** GU assessor ✓ · local evac ✗.

## 2026-12-07 — NH Manchester TotalValuation (assessor deepen)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupManchesterNh` — Manchester `BaseMapB_WM` parcels `TotalValuation` via `StreetNumberN`/`StreetNameOnly` |

Smoke: `955 Auburn St, Manchester` → ParcelID `0380-0006A`, TotalValuation ≈ $122.6M.  
**Parity:** NH assessor ✓ · local evac ✗.  
**Note:** Prior GRANIT/token blocker superseded by public City of Manchester MapServer values.

## 2026-12-07 — ND Fargo TotalValue + ME GeoLibrary ADB (assessor deepen)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupFargoNd` — City of Fargo `FargoParcels` `TotalValue` via `LandAddr` |
| `src/lib/data/parcel-tax.ts` | `lookupMaineOrganizedTowns` — GeoLibrary polygons (layer 10) → ADB (layer 9) `LAND_VAL`+`BLDG_VAL` join on `GEOCODE`+`MAP_BK_LOT` |

Smoke: `633 1 Ave N, Fargo` → ParcelNo `01-2381-00410-000`, TotalValue ≈ $2.24M.  
Smoke: `396 Congress St, Portland ME` → STATE_ID `05170_032  G001`, LAND+BLDG ≈ $9.18M.  
**Parity:** ND assessor ✓ · local evac ✗; ME assessor ✓ · local evac ✗.  
**Note:** Cass County open Tax Parcels remain value-less; Fargo city FeatureServer is the ND flagship. Prior ME “situs-only” note superseded by ADB table join.

## 2026-12-07 — WV Kanawha Total_Appraised + KY Boone ASSESSVALU (assessor deepen)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupKanawhaWv` — Kanawha Assessor `Parcel_Line_Layer` Tax_Parcels `Total_Appraised` via `Prop_Location` / `Street_Address` |
| `src/lib/data/parcel-tax.ts` | `lookupBooneKy` — Boone PVA `Tax_Parcels` `ASSESSVALU` via `SITENUM`/`STREETNAME` |

Smoke: `300 Virginia St E, Charleston WV` → PARID `11 3001200000000`, Total_Appraised ≈ $58.3M.  
Smoke: `5940 Merchants St, Florence KY` → PIDN `061.00-18-013.01`, ASSESSVALU ≈ $14.0M.  
**Parity:** WV assessor ✓ · local evac ✗; KY assessor ✓ · local evac ✗.  
**Note:** Fayette/Jefferson KY public parcel GIS lack assessed-value fields (portal/subscription); Boone used as KY flagship.

## 2026-12-07 — HI Honolulu ASMTGIS assessor (full parity)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupHonoluluHi` — LEGDAT_ADDRESS / Full_Address / All_Parcels → TMK → CadastralTables ASMTGIS (`landvalue`+`buildingvalue`/`tnettaxval`) |
| `src/lib/regions/hawaii.ts` | Coverage notes: assessor live alongside tsunami evac |

Smoke: `2255 Kalakaua Ave, Honolulu` → TMK `26002006`, tnettaxval ≈ $835.0M (taxyr 2026).  
**Parity:** HI assessor ✓ + local tsunami evac ✓ → **full parity**.

## 2026-12-07 — DC HSEMA block-group route assignment (full parity)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/district-of-columbia.ts` | Evacuation Route Block Group MapServer/2 (`EVAC_ID2`) |
| `src/lib/data/evacuation.ts` | Resolve `EVAC_ID2` → Public Safety Regional Evacuation Routes `NAME` |
| `src/lib/regions/index.ts` / `federal-only.ts` | DC promoted from federal-only |

Smoke: Capitol Hill (−76.989, 38.890) → EVAC_ID2 `31` → **EAST CAPITOL STREET**.  
**Parity:** DC assessor ✓ + local route-assignment polygons ✓ → **full parity** (disclosed: not lettered surge zones; not buffered route lines).  
**Rejected:** buffering Regional Evacuation Routes polylines into corridors (would invent zones).

## 2026-12-07 — VT local-evac unblock attempt (still blocked)

Tried: VEM/VCGI statewide; Vermont Open Geodata Hub “evacuation” search (federated non-VT hits only — FL/RI/etc.); ANR Maps (no evac services); Burlington city ArcGIS folders (Assessor/PublicWorks/e911 — no evacuation polygons); FEMA NFHL/SFHA and dam inundation (flood/inundation ≠ official evacuation zones); university/GIS hub noise.  
**Result:** no official Vermont evacuation-zone polygons. Keep `evac: none`; do not invent.

## 2026-12-07 — SD Minnehaha + MT DNRC + WY DOR parcels (assessor deepen)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupMinnehahaSd` — Equalization AssessedValues `TOTAL` via `FULL_ADDRE` |
| `src/lib/data/parcel-tax.ts` | `lookupMontanaCadastral` — DNRC statewide `TotalValue` via `AddressLine1` |
| `src/lib/data/parcel-tax.ts` | `lookupWyomingParcels` — DOR `Wyoming_Parcels_for_2026` `actualvalu` via `locationad` |

Smoke: `423 S Main Ave, Sioux Falls` → TAG `011734353001000`, TOTAL ≈ $458k.  
Smoke: `16125 Pryor Rd, Billings` → PARCELID `03063012207010000`, TotalValue ≈ $134k.  
Smoke: `809 Seymour Ave, Cheyenne` → parcelnb `13660521100600`, actualvalu ≈ $185k.  
**Parity:** SD/MT/WY assessor ✓ · local evac ✗.  
**Note:** Cass ND Tax Parcels GIS has no assessed-value fields (portal-only); WV/KY PVA FeatureServers still not found this pass.

## 2026-12-07 — KS Shawnee TOTVAL + NE Douglas TOTAL_VALU (assessor deepen)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupShawneeKs` — AppraisalDataPro MapServer/4 `TOTVAL` via `PADDRESS` |
| `src/lib/data/parcel-tax.ts` | `lookupDouglasNe` — SmartGov_Parcels `TOTAL_VALU` via `PROPERTY_A` |

Smoke: `3425 S Kansas Ave, Topeka` → PID `1341803005009000`, TOTVAL ≈ $675.7k.  
Smoke: `26170 West Dodge Rd, Omaha` → PIN `0916435095`, TOTAL_VALU ≈ $1.58M.  
**Parity:** KS/NE assessor ✓ · local evac ✗.  
**Note:** Sedgwick KS MyLocalTaxes WAF-rejects agent queries — Shawnee used as KS flagship.

## 2026-12-07 — AR CAMP + MO Jackson Ascend + IA Polk AssessedTotalValue (assessor deepen)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupArkansasCamp` — AGISO statewide CAMP `totalvalue` / `assessvalue` via `adrlabel` |
| `src/lib/data/parcel-tax.ts` | `lookupJacksonMo` — `ParcelsPointsAscendBackup` Ascend_GisInfo `Market_Value_Total` (Relate MapServer WHERE is broken) |
| `src/lib/data/parcel-tax.ts` | `lookupPolkIa` — situs `StreetName` + Value table `AssessedTotalValue` join (multi-predicate situs WHERE 403s) |

Smoke: `1208 W Main St, Jacksonville AR` → `12J-041.00-058.00`, totalvalue ≈ $2.29M.  
Smoke: `3500 NE Ralph Powell Rd, Lees Summit MO` → `43-810-06-06-00-0-00-000`, Market_Value_Total ≈ $2.60M.  
Smoke: `900 Grand Ave, Des Moines IA` → `782404380001`, AssessedTotalValue ≈ $2.92M.  
**Parity:** AR/MO/IA assessor ✓ · local evac ✗.

## 2026-12-07 — ID Ada TOTALVALUE + NM Bernalillo TOTVALUE (assessor deepen)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupAdaId` — ACHD `OG_parcelbase2` `TOTALVALUE` via `ADDRESS` |
| `src/lib/data/parcel-tax.ts` | `lookupBernalilloNm` — Bernalillo TIDDS Assessor Parcels `TOTVALUE` via `SITUSADD` |

Smoke: `5600 N Glenwood St, Boise` → parcel `O0525110200`, TOTALVALUE ≈ $1.84M.  
Smoke: `2200 Sunport Blvd SE, Albuquerque` → UPC `101605420230220101`, TOTVALUE ≈ $567.1M.  
**Parity:** ID assessor ✓ · local evac ✗; NM assessor ✓ · local evac ✗.  
**Note:** WV/KY public PVA/parcel value FeatureServers not found this pass — remain queued.

## 2026-12-07 — UT Salt Lake LIR TOTAL_MKT_VALUE (assessor deepen)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupSaltLakeUt` — AGRC `Parcels_SaltLake_LIR`; `TOTAL_MKT_VALUE` / `LAND_MKT_VALUE` via `PARCEL_ADD` |

Smoke: `450 S State St, Salt Lake City` → parcel `16063060370000`, TOTAL_MKT_VALUE ≈ $247.5M.  
**Parity:** UT assessor ✓ · local evac ✗ (no public statewide/county evacuation polygons found this pass).

### Inland assessor-only local-evac search (same turn)

Searched AZ/CO/IN/MI/MN/NV/OH/OK/PA/TN/WI (+ territories keywords) for free public evacuation-zone FeatureServers. No usable statewide/county **zone polygons** found (debris-flow / opportunity-zone false positives only). Do not invent inland zones — remain `evac: none` until a real layer appears.

## 2026-12-07 — AK Anchorage assessor + KPB tsunami (full parity)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupAnchorageAk` — PropertyInformation_Hosted `Appraised_Total_Value` |
| `src/lib/regions/alaska.ts` | KPB Tsunami Evacuation Zones (`Area` = Homer/Seward/…) |
| `src/lib/regions/index.ts` / `federal-only.ts` | AK promoted from federal-only |

Smoke: `632 W 6th Ave, Anchorage` → Parcel `00211398000`, appraised ≈ $22.43M; Homer/Seward → tsunami Area hit; Anchorage inland → none.  
**Parity:** AK assessor ✓ + local coastal tsunami evac ✓ → **full parity**.

### HI assessor blocker (same turn)

Honolulu/Oahu public parcels expose TMK/`taxpin`/`qpub_link` only — **no assessed/market value fields** on FeatureServers. Remains assessor-queued; tsunami evac already live.

## 2026-12-07 — HI State GIS tsunami evacuation (evac deepen)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/hawaii.ts` | Hazards MapServer/2 Tsunami Evacuation Zones; `zone_type` + `island` |
| `src/lib/regions/index.ts` / `federal-only.ts` | HI promoted from federal-only |

Smoke: Waikiki → **Tsunami Evacuation Zone**.  
**Parity:** HI assessor ✗ · local evac ✓ (assessor still queued).  

### VT / DC local-evac search (same turn)

- **VT:** No public statewide evacuation-zone FeatureServer found (VEM search empty). Remains `evac: none`, queued.  
- **DC:** DCGIS publishes regional evacuation **routes** (polylines) only — not zone polygons. Remains `evac: none`, queued.

## 2026-12-07 — SC Charleston ENERGOV APPRAISAL (full parity)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupCharlestonSc` — ENERGOV `energov_css` MapServer/4; prefer `APPRAISAL > 0` near point |

Smoke: `200 Meeting St` area → PID `4570802011`, APPRAISAL ≈ $49.85M.  
**Parity:** SC assessor ✓ + local SCEMD/Horry evac ✓ → **full parity**.  
**Note:** Georgetown open data remains cadastral-only; SCDOR/RFA are county aggregates only.

## 2026-12-07 — RI RIEMA hurricane evacuation (full parity)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/rhode-island.ts` | Layered RIEMA `HurrEvacZones` MapServer layers 0–4; field `EVAC` |
| `src/lib/regions/index.ts` / `federal-only.ts` | RI promoted from federal-only |

Smoke: Providence → **B**; Newport harbor → zone hit; Narragansett → **B**.  
**Parity:** RI assessor ✓ (Providence tax roll) + local evac ✓ → **full parity**.

## 2026-12-07 — DE Know Your Zone evacuation (full parity)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/delaware.ts` | `DE_EvacuationZone` FeatureServer; `Zone` A–D + `County_Zon` |
| `src/lib/regions/index.ts` / `federal-only.ts` | DE promoted from federal-only |

Smoke: Lewes / Rehoboth → Zone **A**; Dover → Zone **C**.  
**Parity:** DE assessor ✓ (Kent TOTALASSESSMENT) + local evac ✓ → **full parity**.

## 2026-12-07 — NY coastal hurricane evacuation (full parity)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/new-york.ts` | Layered NYC OEM + Nassau 2024 + Suffolk HES; skip Zone X |
| `src/lib/data/evacuation.ts` | Layered lookup skips unusable levels (X / blank); per-layer error continue |
| `src/lib/data/arcgis.ts` | Buffer-retry SRID/query errors continue instead of hard-fail |
| `src/lib/regions/index.ts` / `federal-only.ts` | NY promoted from federal-only |

Smoke: Battery Park → Zone **1**; Midtown Zone X → no polygon; Long Beach → Nassau Zone 1; Islip → Suffolk **C**; Albany inland → none.  
**Parity:** NY assessor ✓ (NYC PLUTO) + local coastal evac ✓ → **full parity**.

## 2026-12-07 — CT DEMHS/DEEP hurricane evacuation (full parity)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/connecticut.ts` | `Hurricane_Evacuation_Zones_2014` FeatureServer; `Zone` A/B (+ `COUNTY` / `Category`); blank Zone filtered |
| `src/lib/regions/index.ts` / `federal-only.ts` | CT promoted from federal-only to coastal adapter |

Smoke: Bridgeport → Zone **A**; Stamford → Zone **B**; Hartford inland → no polygon (expected).  
**Parity:** CT assessor ✓ (statewide CAMA 2025) + local evac ✓ → **full parity**.

## 2026-12-07 — NJ HES 2020 hurricane evacuation (full parity)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/new-jersey.ts` | `HES_Hurricane_Evacuation_Zones_NJ_2020` FeatureServer; `Zone_Label` |
| `src/lib/regions/index.ts` / `federal-only.ts` | NJ promoted from federal-only to coastal adapter |

Smoke: Atlantic City → **Atlantic-B**; Asbury Park → **Monmouth-D**; Newark → **Essex-F**.  
**Parity:** NJ assessor ✓ (MOD-IV) + local evac ✓ → **full parity**.

## 2026-12-07 — MA MassGIS / MEMA hurricane evacuation (full parity)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/massachusetts.ts` | MassGIS `Hurricane_Evacuation_Zones` FeatureServer; `ZONE` + `TOWN` |
| `src/lib/regions/index.ts` / `federal-only.ts` | MA promoted from federal-only to coastal adapter |

Smoke: Boston Seaport → Zone **A**; Boston City Hall → Zone **B**; Worcester inland → no polygon (expected).  
**Parity:** MA assessor ✓ (Boston Assessing FY26) + local evac ✓ → **full parity**.

## 2026-12-07 — Always-on plan runner (disk queue + detached worker)

### Original code / design

| Path | Role |
|------|------|
| `scripts/plan-runner/lib.mjs` | Persistent queue in `/cursor/stores/self/plan-runner/`; stale-running requeue; status mirror |
| `scripts/plan-runner/worker.mjs` | Polling worker with heartbeat |
| `scripts/plan-runner/handlers.mjs` | `continue-plan`, `smoke-address`, `county-matrix`, `ping` |
| `scripts/plan-runner/start-worker.sh` | tmux `pfc-plan-runner` detach |
| `scripts/plan-runner/resume.mjs` | Wake/reconnect hook |
| `docs/PLAN-RUNNER-STATUS.md` | Repo-visible status snapshot |
| `AGENTS.md` / `docs/CONTINUOUS-PLAN.md` | Wire resume + timer dual persistence |

Survives client logout while the Cloud Agent store/VM remains; not a substitute for Cursor platform automations if the VM is destroyed.

## 2026-12-07 — Full-parity mandate (56 markets) + Hillsborough FL JUST

### Product / plan decision

Justin: bring **every** state and territory to the **same complete information level** — live county assessor adapter **and** local evacuation polygons for all **56** markets. Federal-only first-pass is incomplete. Codified in `docs/CONTINUOUS-PLAN.md` + `AGENTS.md`; steps 90–96 are the systematic backlog.

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupHillsborough` — `maps.hillsboroughcounty.org/…/HC_Parcels` via `str_num`+`str`; `JUST` → Assessed Just Value |
| `docs/CONTINUOUS-PLAN.md` | Parity mandate + backlog lists |
| `AGENTS.md` | Parity bar standing rule |

Smoke: `601 E Kennedy Blvd, Tampa, FL` → FOLIO `1935570000`, JUST ≈ $74.3M (listing promoted).  
**PR:** `sigejp.pr.gov` CRIM connect-timeout; parcelas lack assessed fields — queued (step 96).

## 2026-12-07 — CA full parity (LA + SF) · AL Mobile · DC OTR

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupLaCounty` — `public.gis.lacounty.gov` LACounty_Parcel; `Roll_LandValue`+`Roll_ImpValue`; stem skips leading N/S/E/W |
| `src/lib/data/parcel-tax.ts` | `lookupSfAssessor` — SF open data `wv5m-vpq2` closed roll; land+imp(+fixtures/pers) |
| `src/lib/data/parcel-tax.ts` | `lookupMobileAl` — Address_Points_MS `hsn`+`roadname`→`keyx` join EG_Data_MS Parcels; `fmkt_value` or land+improv |
| `src/lib/data/parcel-tax.ts` | `lookupDcAssessor` — DCGIS Owner Polygons layer 40; `NEWTOTAL` / `ASSESSMENT` via `PREMISEADD` |

### Smokes

- CA LA: `8321 Faust Ave` → AIN `2004001003`, roll ≈ $1.05M; `10866 Wilshire` → ≈ $84.6M  
- CA SF: `100 Van Ness Ave` → parcel `0814020`, closed roll ≈ $242M  
- AL Mobile: `205 Government St` → parcel `R022906400011117.`, ≈ $84.2M  
- DC: `1815 Redwood Ter NW` → SSL `PAR 00790018`, NEWTOTAL $1.826M  

### Parity delta

- **CA:** assessor ✓ + local tsunami evac ✓ → **full parity**  
- **AL:** Mobile assessor ✓ + coastal evac ✓ → **full parity**  
- **DC:** assessor ✓ · local evac ✗ (still federal-only polygons)

## 2026-12-07 — Per-market completion reporting (standing)

Justin: report **every single state/territory completion individually** as it finishes (assessor or local-evac). No batching multiple markets in one update.

## 2026-12-07 — VT VCGI standardized parcels (assessor deepen)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupVtParcels` — VCGI statewide standardized parcels; `HSITEVAL` or `LAND_LV`+`IMPRV_LV` via town-scoped `E911ADDR` |

Smoke: `29 River View Dr, Burlington, VT` → HSITEVAL $280,200.  
**Parity:** VT assessor ✓ · local evac ✗ (queued).  
**Note:** ME/NH skipped this pass — no reachable public assessed-value GIS.

## 2026-12-07 — RI Providence 2026 Property Tax Roll (assessor deepen)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupProvidenceRi` — Providence open-data `p9dd-mw2m`; `total_assmt` via `formated_address` |

Smoke: `25 Dorrance St, Providence, RI` → p_id `6133`, total_assmt ≈ $30.4M.  
**Parity:** RI assessor ✓ · local evac ✗ (queued).

## 2026-12-07 — DE Kent TOTALASSESSMENT (assessor deepen)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupKentDe` — Kent County Parcels FeatureServer; `TOTALASSESSMENT` / land / improve via `LOCATION` |

Smoke: `411 Legislative Ave, Dover, DE` → LOCATIONID `58721`, TOTALASSESSMENT ≈ $12.03M.  
**Parity:** DE assessor ✓ · local evac ✗ (queued).

## 2026-12-07 — CT statewide CAMA 2025 (assessor deepen)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupCtCama` — `Connecticut_CAMA_and_Parcel_Layer_2025`; `Assessed_Total` via town-scoped `Full_Address` |

Smoke: `453 Fairfield Ave, Hartford, CT` → Parcel_ID `190714104`, Assessed_Total ≈ $2.80M.  
**Parity:** CT assessor ✓ · local evac ✗ (queued).

## 2026-12-07 — NJ MOD-IV statewide composite (assessor deepen)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupNjModiv` — NJ GIN `Parcels_Composite_NJ_WM`; `NET_VALUE` / land / improv; city-scoped `PROP_LOC` + ZIP prefer |

Smoke: `491 Delavan Ave, Newark, NJ` → PIN `0714_702_3`, NET_VALUE $247,900 (Essex).  
**Parity:** NJ assessor ✓ · local evac ✗ (queued).

## 2026-12-07 — MA Boston Assessing FY26 (assessor deepen)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupBostonMa` — Boston Assessing `PROPERTY_ASSESSMENT_PARCEL_JOIN_FY26`; `total_value` via `full_address` |

Smoke: `24 Beacon St, Boston, MA` → PID `0501615000`, total_value ≈ $178.0M.  
**Parity:** MA assessor ✓ · local evac ✗ (queued).  
**Note:** SC assessor still blocked this turn — Columbia/Georgetown layers lack assessed values; county GIS roots unreachable.

## 2026-12-07 — LA East Baton Rouge Tax Parcels (full parity)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupEbrLa` — Tax_Parcels_2026 FeatureServer; `SUM_ASSESSED_VALUE` / FMV via exact `PHYSICAL_ADDRESS` match |

Smoke: `2001 S Sherwood Forest Blvd` → assessment `010-0240-6`, assessed ≈ $1.61M; `510 Oneal Ln` ≈ $211k.  
**Parity:** LA assessor ✓ + local HES evac ✓ → **full parity**.

## 2026-12-07 — MS Hinds CAMA (full parity)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupHindsMs` — Hinds County CAMA FeatureServer; `TOTVAL` or `LANDVAL`+`IMPVAL` via `SITEADD` |

Smoke: `226 N State St, Jackson, MS` → PARNO `000300000003000000`, ≈ $999.8k.  
**Parity:** MS assessor ✓ + local ALMS evac ✓ → **full parity**.

## 2026-12-07 — VA Alexandria TOT_CYR (full parity)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupAlexandriaVa` — `maps.alexandriava.gov` alxParcelsWm; `TOT_CYR` / `LAND_CYR` / `IMP_CYR` via `ADDRESS_GIS` |

Smoke: `301 King St, Alexandria, VA` → PID `075.01-01-03`, TOT_CYR ≈ $40.6M.  
**Parity:** VA assessor ✓ + local VDEM evac ✓ → **full parity**.

## 2026-12-07 — NYC PLUTO AssessTot (NY assessor deepen)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupNycPluto` — NYC Open Data PLUTO `64uk-42ks`; preserves WEST/EAST on numbered streets; borough preference from city/ZIP |

Smoke: `200 Broadway` → BBL `1000790015`, AssessTot ≈ $34.5M (MN); `246 West 61 Street` → BBL `1011520058`, ≈ $46.8M.  
**Parity:** NY assessor ✓ · local evac ✗ (queued with Northeast EM layers).

## 2026-12-07 — Bexar County TX (BCAD TotVal) public assessor

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupBexar` — `maps.bexar.org/…/Parcels/MapServer/0` address + point; `TotVal` → Assessed Just Value |

Smoke: `111 Soledad St, San Antonio, TX` → AcctNumb `00909-000-0170`, TotVal ≈ $45.5M. Phase 24n deepen (step 85). Hillsborough FL / PR still queued.

## 2026-12-07 — Four-county assessor audit fixes (Galveston / MD iMAP / Cuyahoga / Davidson)

### Exact errors + fixes (America/Toronto)

| County | What was wrong | Fix |
|--------|----------------|-----|
| Galveston TX | `resolveStateForHint` matched `, GA` inside `, GALVESTON` → regionCode **GA**; Nominatim also mis-routed Moody Ave to League City | Whole-token state-code match; city-guard Nominatim; City of Galveston Parcel GIS centroid fallback; report uses caller street for situs LIKE |
| Maryland iMAP | `outFields=*` returns empty on buffered MapServer queries; address stem `STATE` matched **ESTATES** statewide | Explicit SDAT outFields + city-scoped address query + valued buffered point |
| Cuyahoga OH | `601 Lakeside Ave E` missed (trailing E); point hit empty shell; city hall `$0` tax-exempt | Strip N/S/E/W; skip null parcel_id shells; ≤0 falls back to nearest valued neighbor |
| Davidson/Nashville TN | Census/Nominatim miss `1 Public Square`; Metro stores **`1 PUBLIC SQ`** | Civic Nominatim place/park fallbacks; PropAddr address query with Square→SQ |

### Retest

Local 26-county flagship assessor matrix: **26/26 pass** (soft notes only: Sarasota/Wayne/Clark/Marion IN zero assessed; Allegheny/Franklin/Cuyahoga below $50k promote floor).

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/index.ts` | `addressMentionsStateCode` whole-token USPS codes |
| `src/lib/data/geocode.ts` | Civic Square/Plaza Nominatim; Galveston parcel centroid; city mismatch reject |
| `src/lib/data/parcel-tax.ts` | MD explicit fields; Cuyahoga valued-neighbor; Nashville SQ address query |
| `src/lib/report.ts` | Pass original `address` into parcel/listing lookups |

## 2026-12-07 — Eight-county assessor triage + Marion OR + Milwaukee zeros + Avenue A geocode

### Exact errors (America/Toronto)

| County | What was wrong | Fix |
|--------|----------------|-----|
| Multnomah OR | Prod `skipped`: adapter not enabled (pre-tip deploy). Tip already OK | Tip harden already landed; **needs Justin Vercel redeploy** |
| Marion OR | **No adapter** — Salem outside Metro RLIS; tip returned adapter-not-enabled | New `Parcels_OpenDataView` adapter (`RMVTOTAL` → just; `ASSDVAL` when >0) |
| Mecklenburg NC | Prod adapter-not-enabled; tip OK | Redeploy |
| Fulton GA | Prod adapter-not-enabled (+ intermittent FEMA `fetch failed`); tip OK | Redeploy; FEMA curl fallback already shipped |
| King WA | Prod adapter-not-enabled; tip OK | Redeploy |
| Franklin OH | Prod adapter-not-enabled; tip OK (`100 N High St`) | Redeploy |
| Hennepin MN | Prod adapter-not-enabled; tip OK | Redeploy |
| Milwaukee WI | Tip returned `$0` just value for tax-exempt City Hall (`Fair_Mkt_Val=0`) | Treat ≤0 as unavailable + disclose; residential Bartlett still ~$633.5k |
| Avenue A Bradenton | `1234 Avenue A` is **not a real Manatee parcel**; Census correctly fails. `2413 Avenue A` works | Nominatim house-number-gated fallback + lettered-avenue candidates; do not invent 1234 |

### Original code

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Marion OR OpenDataView; Milwaukee zero-value withhold |
| `src/lib/data/geocode.ts` | Lettered-avenue Census candidates + Nominatim fallback (house # required) |
| `src/lib/types.ts` | `GeocodeResult.provider` includes `nominatim` |

## 2026-12-07 — FEMA TLS + Clark aoext_v + Multnomah/Meck harden (local fix pass)

### Original code / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/fema.ts` | NFHL Node `fetch` ×3 with cause codes; curl `--http1.1` fallback when `ECONNRESET` / `UND_ERR_CONNECT_TIMEOUT` / bare `fetch failed` |
| `src/lib/data/parcel-tax.ts` | Clark GISMO APN → OpenDoor `aoext_v` `TOTVAL` join (address fallback); NV taxable/just = `TOTVAL÷0.35` (NRS 361.225 / AOExtract); Multnomah street-type normalize + retries; Mecklenburg camadata retries (host `meckgis.mecklenburgcountync.gov`) |

### Exact errors diagnosed (America/Toronto)

| Market | Exact message | Root cause |
|--------|---------------|------------|
| Multnomah OR (prod) | `skipped` — `County assessor adapter not enabled for this market yet. … Denver, Clark NV, Allegheny).` | Production still on pre-Multnomah tip (list stops at Allegheny); tip adapter returns TOTALVAL locally |
| Mecklenburg NC (prod) | Same `County assessor adapter not enabled…` | Same deploy lag; tip adapter returns totmarkval locally |
| FEMA (local Node) | `fetch failed` with cause `ECONNRESET` / `UND_ERR_CONNECT_TIMEOUT` to `hazards.fema.gov` | Intermittent TLS to FEMA ArcGIS from Node; curl HTTP/1.1 recovers |
| Clark NV Venetian APN `16216299004` | GISMO APN ok; `aoext_v` has **no** `TOTVAL` row | Public extract gap for that Strip APN — disclose, do not invent from neighboring situs |

### Premium / scoring

No formula change. NV Assessed Just Value headline uses taxable ≈ assessed÷0.35 when `TOTVAL` present.

## 2026-12-07 — Soft-preview price chrome vs Assessed Just Value

### Original design / UI

| Path | Role |
|------|------|
| `src/components/FloodFunnel.tsx` | Soft-preview eyebrow → discrete `Soft preview · {region}` (no longer `region · unified lookup · soft preview`, which read like a price substitute). Assessed Just Value `priceLine` moved above FEMA chips as the primary headline; `previewCounty()` isolates county for `(Manatee County)` parentheses |

**Root cause (prod check):** `https://florida-flood-brief.vercel.app` still serves pre-`423afcb` JS (`Listing price driver` in `page-8f3a01d1ada08967.js`) — not tip `5e6b72b`. Manatee adapter is fine locally (`assessed_just_value` $2,140,456). Soft-preview chrome was the string users mistook for a missing just-value line; no assessor swallow path.

## 2026-12-07 — prefer-const lint fix (assessor street parsers)

### Original code

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `let name` → `const name` in HCAD `parseStreetParts`, Hennepin `queryHennepinByAddress`, Marion `queryMarionIndyByAddress` (ESLint `prefer-const`; blocked Vercel/CI on `d8da630`) |

Build breaker was Hennepin's never-reassigned `let name` in the same file as Fulton — not a Fulton runtime/data error. Fulton/King/Wake/Ohio/Milwaukee/Mecklenburg/Multnomah had no matching violation.

## 2026-12-07 — Multnomah County OR (Portland) public assessor

### Original / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Oregon Metro RLIS `Taxlots_(Public)` — filter `COUNTY='M'`; `TOTALVAL` → Assessed Just Value; `ASSESSVAL` → assessed/taxable; PortlandMaps iMap by situs |

West Coast deepen (OR flagship). Smoke: 1234 NW 25th Ave, Portland → TLID `1N1E33BB  -13000`, TOTALVAL ≈ $1.38M / ASSESSVAL ≈ $611k. Cook still blocked.

## 2026-12-07 — Mecklenburg County NC (Charlotte) public assessor

### Original / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Mecklenburg `TaxParcel_camadata` — `totmarkval`/`totalvalue` → Assessed Just Value; address prefix + streetnumber/streetname (bare N/S/E/W) match; Spatialest iMap by nc_pin |

Atlantic deepen (Charlotte flagship). Routed before Wake within NC. Smoke: 100 N Tryon St → parcel `08001203`, just ≈ $307.5M (commercial). Cook still blocked.

## 2026-12-07 — Fulton County GA (Atlanta) public assessor

### Original / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Fulton `Tax_ParcelCurrentDigest_GCS_WGS_1984` — `TotAppr` → Assessed Just Value; `TotAssess` → assessed/taxable; qPublic iMap by ParcelID |

Atlantic/coastal deepen (GA flagship Atlanta). Smoke: 100 Peachtree St NW → Parcel `14 007800120723`, TotAppr ≈ $46.0M (digest year may lag). Shelby TN Cloudflare-blocked. Cook still blocked.

## 2026-12-07 — King County WA (Seattle) public assessor

### Original / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | King County `PARCEL_ADDRESS_PUB_AREA_3069` — `APPRLNDVAL`+`APPR_IMPR` → Assessed Just Value; `TAX_LNDVAL`+`TAX_IMPR` → taxable; eRealProperty iMap by PIN |

West Coast deepen (WA flagship). Smoke: 400 Broadway, Seattle → PIN `9826700260`, just ≈ $36.1M (commercial). Cook County still blocked.

## 2026-12-07 — Franklin County OH (Columbus) public assessor

### Original / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Franklin Auditor `Parcel_Features_WebMercator` — `TOTVALUEBASE` → Assessed Just Value; routed before Cuyahoga within OH |

## 2026-12-07 — Hennepin MN + Milwaukee WI public assessors

### Original / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Hennepin Met Council `Parcels_2025` — `EMV_TOTAL` → Assessed Just Value; Milwaukee LIO `Parcels_w_Officials` — `Fair_Mkt_Val` (fallback `AssessedValue`) → Assessed Just Value |

Midwest Wave A deepen (MN/WI). Cook County still blocked.

## 2026-12-07 — Marion County IN + Wake County NC public assessors

### Original / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Marion/Indy `CommonlyUsedLayers` parcels — `ASSESSORYEAR_TOTALAV` → Assessed Just Value; Wake `Property/Parcels` MapServer — `TOTAL_VALUE_ASSD` → Assessed Just Value (+ sale/deed fields when present) |

Continues Midwest Wave A (Marion) and Atlantic coastal deepen (Wake). Cook County still blocked.

## 2026-12-07 — Cuyahoga County (OH) public assessor adapter

### Original / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Cuyahoga CCFO `Parcel_Fabric_Taxparcels` FeatureServer — address on table layer `par_addr_all`, point on polygon layer; `tax_market_total` → `marketOrJustUsd` (headline Assessed Just Value); `tax_assessed_total` → assessed/taxable |

Midwest Wave A flagship after Cook County GIS remains timeout/403-blocked. Educational market value only — not MLS ask.

## 2026-12-07 — Contact branding → PAP USA

### Original design / UI

| Path | Role |
|------|------|
| `src/app/page.tsx` | Nav + About contact block: `Contact: PAP USA` / `Contact Parcel and Property USA`; CTA `Book with PAP USA` |
| `src/components/FloodFunnel.tsx` | Report + aside contact strips: same PAP USA labels (not personal names) |
| `src/lib/justin.ts` | Public contact title/note reference PAP USA (Parcel and Property USA) |
| `src/app/privacy/page.tsx` | Privacy contact line → `Contact: PAP USA` |

Abbreviation is **PAP USA** (Parcel And Property) — not PNP.

## 2026-12-07 — About tagline (address-level, all-in-one)

### Original design / UI

| Path | Role |
|------|------|
| `src/app/page.tsx` | Under “Built for real estate diligence”: discreet tagline “Parcel and Property USA is an address-level, all-in-one property diligence report.” |

## 2026-12-07 — Assessed Just Value headline + county-tagged prices

### Premium estimation & scoring / price display (v2026-12-07-just-primary)

- **Headline rule (nationwide):** Whenever any county assessor adapter returns `marketOrJustUsd` (≥ $50k), `listing.priceUsd` / `priceSource` become that assessed just value. MLS, pasted address prices, and educational medians move to `comparisonPriceUsd` / `comparisonPriceSource` and never replace the headline.
- **Closing costs** use Assessed Just Value as the educational price basis when present.
- **Display format:** `Label: $amount (County Name)` — e.g. `Assessed Just Value: $2,140,456 (Manatee County)` — applied to just value, secondary listing/sale, parcel tax figures, closing-cost bases/totals, property-history sale prices, and 1031 dollar sketches.

### Original code

| Path | Role |
|------|------|
| `src/lib/report.ts` | `promoteAssessedJustValuePrimary` — just value always headlines when available |
| `src/lib/types.ts` | `comparisonPriceUsd` / `comparisonPriceSource` on `ListingDetails` |
| `src/lib/data/listing.ts` | Initialize comparison fields on all listing paths |
| `src/lib/data/closing-costs.ts` | Just-value price basis labeling; secondary comparison note |
| `src/components/FloodFunnel.tsx` | Home price section; `priceLine` / `moneyWithCounty`; removed “listing price driver” |
| `src/app/api/report/route.ts` | Preview exposes comparison + county + last sale |

## 2026-12-07 — Rebrand to Parcel and Property USA (UI only)

### Original design / UI

| Path | Role |
|------|------|
| `src/components/FloodFunnel.tsx` | Hero title → Parcel and Property USA; discreet eyebrow |
| `src/app/page.tsx`, `layout.tsx` | Nav/meta/about → Parcel and Property USA |
| `src/app/terms/page.tsx`, `privacy/page.tsx` | Titles/back links → Parcel and Property USA |
| `src/lib/legal.ts` | Product legal display name → Parcel and Property USA; personal-name liability lines → operators/assignees (not brand-as-person) |
| `src/lib/justin.ts` | Contact `name` emptied — personal names removed, not replaced with brand |
| `src/components/SiteFooter.tsx` | Muted IP caption; product operator wording |

## 2026-12-07 — Remove personal name from user-visible branding

### Original design / UI

| Path | Role |
|------|------|
| `src/components/FloodFunnel.tsx` | Hero without personal name; neutral unlock/CTA/note copy |
| `src/app/page.tsx` | About/contact copy without personal name |
| `src/app/admin/page.tsx` | “Lead inbox” title; no personal name in heading |
| `src/lib/justin.ts` | Personal display name removed (empty) |
| `src/lib/legal.ts` | Personal-name liability phrasing removed |
| `src/lib/data/premium.ts`, `insights.ts` | Neutral agent/heuristic attribution |
| `src/components/SiteFooter.tsx` | IP line muted to match discreet banner treatment |

Internal code identifiers (`justin.ts`, notify helpers, admin password default string) unchanged for compatibility.

## 2026-12-07 — Soften unlocked-brief IP banner

### Original design / UI

| Path | Role |
|------|------|
| `src/components/FloodFunnel.tsx` | ReportPanel: IP line under title as muted 10px caption; full liability + Terms/Privacy moved to footer strip (no bordered cream header box) |

## 2026-12-07 — Manatee County assessor + assessed-just listing backstop

### Original / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Manatee open `General/FeatureServer/0` — `PRIMARY_ADDRESS` match (AVE↔AVENUE) then point; map `JUSTVAL` → assessed/just |
| `src/lib/report.ts` | When listing is `regional_median` only, backstop purchase price with county `marketOrJustUsd`, labeled `assessed_just_value` |
| `src/lib/types.ts` | Extended `priceSource` with `assessed_just_value` |

Educational: JUSTVAL is assessed just value, not MLS ask. Manatee routed before Sarasota spatial fallback so Bradenton Beach is not stolen.

## 2026-12-07 — Phase 15b MLS listing stub + 56-market medians

### Original code / design

| Path | Role |
|------|------|
| `src/app/api/listing-stub/route.ts` | Keyless educational MLS stub (`?address=&state=`) matching listing adapter payload |
| `src/lib/data/listing.ts` | Expanded educational medians for all 56 markets; unwrap `{listing}`/`{data}` API shapes; stub-aware notes |
| `docs/OPS-CHECKLIST.md` | Document `MLS_LISTING_API_URL` → `/api/listing-stub` exercise path |

Paid MLS feeds remain optional; deploy-without-keys keeps address-parse + regional median fallbacks.

## 2026-12-07 — Phase 23b remainder: SPC tornado tracks + USDA WHP

### Original / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/hazards.ts` | Tornado band: NOAA/SPC historical tracks FeatureServer buffer ~40 km (count, F/EF2+, strongest); wildfire band: USDA FS WHP 2023 classified ImageServer identify (geoplatform, keyless) |

Educational overlays only — not forecasts or parcel-level burn/tornado predictions. Completes Phase 23b after USGS ASCE 7-22 PGA.

## 2026-12-07 — Denver / Clark / Allegheny public assessors

### Original / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Denver ODC_PROP_PARCELS_A (appraised/assessed); Clark GISMO APN/acres + portal; Allegheny OPENDATA PIN + optional WPRDC assessment |

Cook County `gis.cookcountyil.gov` / `gis12` still times out from this agent — left blocked.

## 2026-12-07 — Phases 11b/c + 12b + 23b (narrowed open-phase pass)

### Original / data-sourcing / scoring

| Path | Role |
|------|------|
| `src/lib/data/homeowners.ts` | DOI/NAIC-style public average calibration blend (v11b); teaser fields |
| `src/app/api/report/route.ts` / `FloodFunnel.tsx` | Soft-preview HOI teaser (11c) |
| `src/lib/data/exchange1031.ts` | Vacation-home + related-party failure contrast cases (12b) |
| `src/lib/data/hazards.ts` | USGS ASCE 7-22 keyless design PGA overlay on earthquake band (23b) |

Counsel packet (22b), Phase 6 secrets bind, and Vercel go-live explicitly deferred this pass.

## 2026-12-07 — Phase 24 Wave E Plains remainder

### Original / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/homeowners.ts` / `closing-costs.ts` / `utilities.ts` | ND, SD, WY educational profiles |
| `scripts/smoke-markets.mjs` | Bismarck, Sioux Falls, Cheyenne |

MT already covered in Wave C. Phase 24 inland profile deepen A–E complete.

## 2026-12-07 — Phase 24 Wave D Mid-Atlantic inland

### Original / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/homeowners.ts` / `closing-costs.ts` / `utilities.ts` | PA, WV, NY inland educational profiles |
| `src/lib/data/parcel-tax.ts` | Philadelphia OPA `opa_properties_public_pde` |
| `scripts/smoke-markets.mjs` | Philly, Charleston WV, Buffalo |

Public GIS: City of Philadelphia ArcGIS Online OPA properties.

## 2026-12-07 — Oklahoma County assessor via AGO (DNS bypass)

### Original / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupOklahomaCounty` on `TaxParcelsPublics_view` FeatureServer |

Dead DNS: `gis.oklahomacounty.org`, `maps.oklahomacounty.org`. Working: ArcGIS Online org Ok-Co `https://services8.arcgis.com/euhkr1dAJeQBIjV0/arcgis/rest/services/TaxParcelsPublics_view/FeatureServer/0` (currentassessed/market/taxable). Alternate: `okassessor.oklahomacounty.org` Property_Information/MapServer/3.

## 2026-12-07 — Phase 24 Wave C Mountain/Southwest deepen

### Original / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/homeowners.ts` | Wave C HOI (CO/AZ/NV/UT/NM/ID/MT) |
| `src/lib/data/closing-costs.ts` / `utilities.ts` | NV/UT/NM/ID/MT educational profiles |
| `src/lib/data/parcel-tax.ts` | Maricopa County Assessor Parcels (FCV_CUR) |
| `scripts/smoke-markets.mjs` | Las Vegas, Salt Lake, Albuquerque, Boise, Billings |

Public GIS: `gis.mcassessor.maricopa.gov` Parcels MapServer.

## 2026-12-07 — Phase 24 Wave B tornado/hail deepen

### Original / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/homeowners.ts` | Wave B HOI bases (OK/KS/NE/AR/TN/KY) + `TX_INLAND` vs Gulf |
| `src/lib/data/closing-costs.ts` / `utilities.ts` | NE + AR educational profiles (OK/KS/TN/KY already present) |
| `src/lib/data/parcel-tax.ts` | DCAD Dallas (Web Mercator point + address) + Metro Nashville/Davidson parcels |
| `src/lib/regions/federal-only.ts` / `texas.ts` | Wave B coverage notes; DCAD inland TX flagship |

Public GIS only. Oklahoma County assessor DNS unresolved — queued.

## 2026-12-07 — West Coast tsunami adapters (Phase 14)

### Original / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/california.ts` | CGS/Cal OES Tsunami Hazard Area (`Evacuate` Yes* filter) |
| `src/lib/regions/oregon.ts` | DOGAMI OTGC-1 MapServer/12 Local/Distant evacuation zones |
| `src/lib/regions/washington.ts` | WGS/DNR Tsunami Hazard Area FeatureServer/36 |
| `src/lib/regions/index.ts` / `federal-only.ts` | CA/OR/WA override federal-only spread |
| `scripts/smoke-markets.mjs` | SF, Santa Cruz, Seaside OR, Ocean Shores WA |

Public ArcGIS only — `gis.conservation.ca.gov`, `gis.dogami.oregon.gov`, `gis.dnr.wa.gov`. No paid parcel APIs.

## 2026-12-07 — Continuous chain Midwest → Coastal → West Coast

### Original design / planning

Justin: one continuous run — Midwest Wave A first, coastal deepen next, West Coast last. Public GIS only.

## 2026-12-07 — Detroit/Wayne public assessor (Midwest flagship)

### Original / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupDetroit` — Detroit_MP_Parcel_Authoritative FeatureServer |

Fields: assessed/taxable, sale, zoning, floor area. Cook County IL public GIS timed out / 500 — queued.

## 2026-12-07 — Inland Wave A Midwest profiles + smokes

### Original / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/homeowners.ts` | Midwest + Tornado-belt + Mountain HOI bases; `TX_INLAND` vs Gulf coast |
| `src/lib/data/closing-costs.ts` / `utilities.ts` | Inland state educational profiles |
| `scripts/smoke-markets.mjs` | IL/OH/MO/MN + Wave B/C metros; Columbus High St fix |

Wave A verified green on local `:3001` (full smoke suite).

## 2026-12-07 — West Coast queued after Midwest

### Original design / planning

Justin: Phase 14 West Coast deepen runs **after** inland Phase 24 Midwest Wave A (then B–E) — **not in parallel**. West Coast timing open question removed from `docs/CONTINUOUS-PLAN.md`.

## 2026-12-07 — Public GIS only (no paid parcel APIs)

### Original design / planning

Justin decision: flood, NRI/multi-hazard, wildfire, and parcel/assessor data use **public GIS only**. Paid parcel APIs (ATTOM, CoreLogic/Cotality, Regrid, LightBox, BatchData, etc.) **deferred indefinitely**. Phase 24 + `PARCEL-TAX-IMAP-RESEARCH.md` + plan standing rule updated; assessor open question removed.

## 2026-12-07 — Inland states strategy (Phase 24)

### Original design / planning

| Path | Role |
|------|------|
| `docs/CONTINUOUS-PLAN.md` | Inland Waves A–E priority table, coverage checklist, fit vs West Coast, open questions |

Caller-directed: after Gulf coastal close-out, deepen inland (already federal+NRI enabled) before West Coast local polygons. Emphasize riverine/tornado/hail/wildfire vs hurricane letter zones.

## 2026-12-07 — HCAD + Galveston parcel tax adapters (Phase 18d)

### Original / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupHcad` (Harris FeatureServer) + `lookupGalvestonCity` (COG Parcel) |

HCAD: address `site_str_num`/`site_str_name` then point; `total_appraised_val` / `tax_value` / public.hcad.org deep-link.  
Galveston: SITUS WHERE then point; `VAL_TOT`/`VAL_LAND`/`VAL_IMP`; Galveston CAD search link.

## 2026-12-07 — Multi-hazard risk assessment (Phase 23)

### Original / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/hazards.ts` | FEMA NRI census-tract query → per-hazard bands; regional fallbacks; hurricane/flood overlays |
| `src/lib/types.ts` | `HazardBand`, `MultiHazardAssessment`, `hazards` on `RiskReport` |
| `src/lib/report.ts` | Builds hazards after flood/evac/surge |
| `src/app/api/report/route.ts` | Soft-preview chips per hazard band + NRI composite teaser |
| `src/components/FloodFunnel.tsx` | Flood band stays; each hazard rendered as its own section |
| `src/lib/legal.ts` | Liability + section labels include multi-hazard |

**Sources:** FEMA National Risk Index Census Tracts FeatureServer (public, no key) — ratings, scores, annualized frequencies, event counts for hurricane, tornado, wildfire, earthquake, hail, heat, coastal/riverine flood, strong wind, lightning, drought, tsunami, landslide, avalanche, volcano, ice storm, winter weather, cold wave. Hurricane band enriched with existing evacuation/surge adapters; flood companions link parcel NFHL. Territories/NRI misses → educational regional profiles (`estimated`).

### Design / UI

- Soft preview: NRI composite stat beside FEMA flood; unified strip lists each hazard band.
- Unlocked brief: composite header + one educational band section per hazard (same disclaimer footer as other sections).

---

## 2026-12-07 — Alabama coastal evacuation adapter (Phase 13a)

### Original / data-sourcing

| Path | Role |
|------|------|
| `src/lib/regions/alabama.ts` | `enabled: true`; `arcgis-layered` Mobile Zone 1–4 then Baldwin study-area |
| `src/lib/data/evacuation.ts` | Generic layered miss note |
| `src/lib/data/homeowners.ts` | Recognize `Zone 1–5` / Baldwin study-area in HOI proxies |
| `scripts/smoke-markets.mjs` | Mobile + Gulf Shores AL cases |

**Mobile:** AL GSA `CMP/Natural_Hazards` MapServer/6 (`NAME` = Zone 1–4) — official county hurricane evacuation polygons.  
**Baldwin:** No public Zone 1–5 FeatureServer; FEMA R4 has no public `R4_HES_Boundaries` twin of R6. Fallback = AEMA `Activation_Map` Baldwin county footprint, disclosed as study-area context (LA-style).  
**Rejected:** ALMS Evacuation_Zones A/B/C (Mississippi-only in testing).

---

## 2026-12-06 — Repo scaffold

### Original structure

| Path | Role |
|------|------|
| `PROJECT.md` | Product brief + milestones |
| `src/app/*` | Next.js App Router shell branded PFC |
| `docs/IP-LOG.md` | This log |

### Notes

Scaffold only — report pipeline, lead gate, and region adapters not yet ported into this repo.

---

## 2026-12-06 — Product landing page (PFC)

### Original UI

| Path | Role |
|------|------|
| `src/app/page.tsx` | Sticky nav tabs + hero + About / How it works / Contact sections |
| `src/app/globals.css` | Coastal product visual system (Fraunces + Source Sans 3) |

### Design decisions

- Brand-first hero: **PFC** as primary signal, Parcel Flood Check as headline.
- Single-page section nav (Home, About the flood check, How it works, Contact).
- Full-bleed coastal hero plane; no card stack in the first viewport.

---

## 2026-12-06 — Funnel port to main (PFC)

### Original / restored paths

Report pipeline, lead gate, admin, region adapters, and memory-token store restored onto `main` and rebranded **PFC / Parcel Flood Check**. Landing nav retained around the interactive funnel.

### Note

Histories were unrelated (`hello` reset vs prior app branch); port was a tree restore + brand reconcile, not a git merge.

## 2026-12-06 — Production funnel live (PFC)

### Milestone

- Pushed funnel port commit `931723b` to `main` on `justinfinney74/Parcel-Flood-Check`.
- Production https://florida-flood-brief.vercel.app serves interactive Parcel Flood Check (report → lead gate → unlock → admin).
- Live smoke: Ringling Blvd → zone **X**, elevation ~13 ft, `memory-token` storage, unlock OK, `/admin` 200.

### Reasonable defaults noted

- Vercel project slug remains `florida-flood-brief` (rename optional).
- Calendly falls back to `https://calendly.com/` until `NEXT_PUBLIC_CALENDLY_URL` is set.
- No `DATABASE_URL` / Mapbox / Resend — memory-token + Census/OSM paths as designed.

## 2026-12-06 — Phase 3 multi-market + unlocked Justin note

### Original UI

| Path | Role |
|------|------|
| `src/components/FloodFunnel.tsx` | Unlocked `ReportPanel` now embeds Justin’s personal note, title/market line, and Calendly CTA (not only the page aside). |

### Verification

- `scripts/smoke-markets.mjs` OK on local `:3010` and production for FL Sarasota, TX Galveston (AE), NC Kill Devil Hills, SC Charleston — report + unlock.

## 2026-12-06 — Phase 4 ops hardening (no new secrets required)

### Original / ops

| Path | Role |
|------|------|
| `.github/workflows/ci.yml` | After build, start local server and run `scripts/smoke-markets.mjs` |
| `src/lib/justin.ts` | Email/phone/Calendly via `NEXT_PUBLIC_JUSTIN_*` / `NEXT_PUBLIC_CALENDLY_URL` |
| `docs/OPS-CHECKLIST.md` | Secrets matrix + LA enablement path |

LA remains `enabled: false` pending polygon evacuation/surge layer.

## 2026-12-06 — Phase 5–6 disclosures + preview source notes

### Original UI / API

| Path | Role |
|------|------|
| `README.md` | Ops/smoke entrypoints + links to plan/checklist/IP log |
| `src/components/FloodFunnel.tsx` | emailNotify disclosure; premium method line; soft-preview sourceNotes |
| `src/app/api/report/route.ts` | Returns `preview.sourceNotes` for unavailable claims/evac/surge |

### Blocked

Cursor `bind-app-secrets` blocked on this run (`repoUrl` null) — Vercel env remains the secret path.

## 2026-12-06 — Phase 8 preview note de-dupe

### Original UI

| Path | Role |
|------|------|
| `src/components/FloodFunnel.tsx` | Soft-preview `sourceNotes` only while `step === "preview"`; unlocked brief keeps claims/evac sections |

## 2026-12-07 — Phase 9 Gulf/Atlantic coastal configs

### Original / adapters

| Path | Role |
|------|------|
| `src/lib/regions/georgia.ts` | GEMA Hurricane Evacuation Zones (FeatureServer/11), Zone + County |
| `src/lib/regions/virginia.ts` | VDEM 2020 Know Your Zone polygons, Zone + Locality |
| `src/lib/regions/maryland.ts` | MDEM Evacuation_Zones_2019_ServiceHidden, Zone_1 + COUNTY |
| `src/lib/regions/alabama.ts` | Disabled stub — Zone A/B/C split layers need multi-layer adapter |
| `src/lib/regions/mississippi.ts` | Disabled stub — verified polygon service still pending |
| `src/lib/regions/index.ts` | Registry + `resolveStateForPoint(lat,lng,preferredCode)` |

### Data-sourcing

- Point-in-polygon ArcGIS queries; national FEMA NFHL / USGS EPQS / OpenFEMA unchanged.
- Market routing prefers Census/Mapbox state abbreviation over overlapping bboxes.

## 2026-12-07 — Phase 10 nationwide mortgage context

### Original

| Path | Role |
|------|------|
| `src/lib/data/mortgage.ts` | National educational rates + P&I examples (15/30 fixed, ARM, FHA, VA, jumbo) |
| `src/components/FloodFunnel.tsx` | Unlocked brief mortgage table |
| `docs/CONTINUOUS-PLAN.md` | Mortgage rates plan section + steps 36–38 |

### Premium / scoring note

Mortgage figures are educational P&I illustrations only; not Loan Estimates. Flood insurance band remains a separate educational heuristic.

## 2026-12-07 — Phase 11 location-aware homeowners insurance estimates

### Original

| Path | Role |
|------|------|
| `src/lib/data/homeowners.ts` | Regional HOI bands + SFHA/evac adjustments + property-type table |
| `src/components/FloodFunnel.tsx` | Unlocked brief homeowners section |

### Scoring note

Homeowners heuristic is separate from NFIP/flood educational band and from nationwide mortgage P&I illustrations. All three remain labeled educational estimates.

## 2026-12-07 — Phase 12 1031 numerical walkthrough

### Original

| Path | Role |
|------|------|
| `src/lib/data/exchange1031.ts` | Step-by-step §1031 example with dates + dollar amounts |
| `src/components/FloodFunnel.tsx` | Unlocked brief 1031 walkthrough UI |

### Note

Illustrative only — not tax advice. Anchors scenario to the researched address string for deal context.

## 2026-12-07 — Roadmap: West Coast after inland Gulf

### Plan decision

After Alabama, Mississippi, Louisiana enablement and federal-only inland coverage, the next geography wave is **California, Oregon, and Washington (Seattle area)** using the same `StateConfig` + evacuation polygon + Census state-code routing pattern as FL/GA/VA/MD. Recorded in `docs/CONTINUOUS-PLAN.md` steps 44–49.

## 2026-12-07 — Closing costs + unified lookup + go-live notify

### Original

| Path | Role |
|------|------|
| `src/lib/data/listing.ts` | MLS/listing price adapter (API → address parse → regional median) |
| `src/lib/data/closing-costs.ts` | Buyer/seller educational closing-cost profiles by state |
| `src/lib/report.ts` | Single `buildRiskReport` fills listing + closingCosts with other sections |
| `src/components/FloodFunnel.tsx` | Unified address lookup UI + closing costs section |
| `src/lib/email.ts` | `notifyJustinGoLive` |
| `scripts/notify-golive.mjs` | Post-deploy smoke + Justin alert + `docs/DEPLOY-STATUS.md` |

### Data-sourcing / methods

- Closing costs: state heuristic transfer tax, recording, title, escrow, commission, origination — **educational**, not a CD.
- Listing price: optional `MLS_LISTING_API_URL`; else parse `$` from address; else regional median with disclosure.
- Unified lookup: one address → one report pipeline → all sections (flood/evac, HOI, mortgage, closing, 1031, listing).

### Design / UI

Single search field; soft-preview teaser strip names every section the lookup prepares; unlocked brief is one scroll (no tool tabs).

## 2026-12-07 — Parcel tax + iMaps research (Phase 18 plan)

### Research / data-sourcing methods

Documented in `docs/PARCEL-TAX-IMAP-RESEARCH.md`:

- **FL Sarasota** ParcelHosted (JUST/ASSD/TXBL, HYPERLINK, polygon)
- **FL Miami-Dade** PaParcel multi-year assessed/taxable fields
- **MD iMAP** statewide property points (SDAT-linked)
- **TX** HCAD + Galveston CAD parcels; tax amount often separate / TexasTaxAPI
- **NC** NC1Map_Parcels assessed core attrs (secure endpoint risk)
- **VA** VGIN parcels = boundaries/id only — locality assessor required for values
- **Limits:** no free national tax-history API; assessed ≠ list price; millage × taxable is estimate

### Plan

CONTINUOUS-PLAN steps 55–58: research → Sarasota pilot adapter → unlocked UI → expand MD/Miami-Dade/HCAD.

### Original (pilot shipped)

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Sarasota ParcelHosted assessor/iMap adapter in unified lookup |
| `src/components/FloodFunnel.tsx` | Parcel tax & iMap unlocked section |

## 2026-12-07 — Utilities + property history (unified lookup)

### Original

| Path | Role |
|------|------|
| `src/lib/data/utilities.ts` | Educational monthly utility bands by state + size/type |
| `src/lib/data/property-history.ts` | Sale/transfer history section (separate from tax) |
| `docs/PROPERTY-HISTORY-RESEARCH.md` | MLS vs deed vs PA sale sources + limitations |

### Data-sourcing / methods

- Utilities: EIA-style 2024 state residential electric averages; gas/water/sewer/trash planning estimates; usage disclosure.
- Property history: county PA last-sale fields first; multi-sale county layers / MapWise / MLS later; not a title plant.

## 2026-12-07 — Standing rule: continuous nationwide upgrade

### Decision

After the initial unified brief feature set is mapped, PFC remains in continuous upgrade mode: expand coverage state-by-state nationwide (flood/evac, fees, utilities, assessor/iMaps, property history) using the FL → Atlantic → West Coast pattern, without idling for new feature requests. Documented in `AGENTS.md` and `docs/CONTINUOUS-PLAN.md` (steps 64–65).

## 2026-12-07 — Market landed: Louisiana (LA)

### Status before

Stalled / blocked on missing Phase I/II/III evacuation polygons (`enabled: false`). Workers finished without an adapter.

### Original / adapters

| Path | Role |
|------|------|
| `src/lib/regions/louisiana.ts` | `enabled: true`, FEMA R6_HES_Boundaries/45 (`HES_Bndry`, parish name) |
| `scripts/smoke-markets.mjs` | New Orleans sample |

### Data-sourcing

FEMA Region 6 Hurricane Evacuation Study parish footprints (Southeast/Southwest LA). Not timed Phase I–III zones — disclosed in coverage notes. National FEMA/USGS/OpenFEMA FIPS 22 via Census state-code routing (same pattern as MS enablement).

## 2026-12-07 — Miami-Dade PaParcel assessor adapter

### Original / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupMiamiDade` — address WHERE then point; multi-year assessed history |

Fields: `ASSESSED_VAL_CUR/PRI/2_PRI`, `CNTY_TAXABLE_VAL_CUR`, `FOLIO`, PA search deep-link. Triggered for Miami-Dade FL hints.

## 2026-12-07 — MD iMAP assessor adapter

### Original / data-sourcing

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupMarylandImap` via MD_PropertyData MapServer/0 |

Queries SDAT-linked fields `NFMTTLVL` / `NFMLNDVL` / `NFMIMPVL`, `ACCTID`, `SDATWEBADR`. Ocean City coastal sample verified. Tax amount still on collector; sale history sparse on this layer.

## 2026-12-07 — Federal-only nationwide pass (Phase 13d)

### Original

| Path | Role |
|------|------|
| `src/lib/regions/federal-only.ts` | Factory + specs for remaining states, DC, PR/GU/VI/AS/MP |
| `src/lib/regions/index.ts` | Merge federal-only under coastal overrides |

### Progress

Enabled federal-only routing for markets without local evac adapters (including West Coast first pass and all five territories). Smoke: Chicago IL + San Francisco CA. Continuous upgrade continues toward full adapters per market.

## 2026-12-07 — Legal IP + liability framework (Phase 22)

### Original

| Path | Role |
|------|------|
| `src/lib/legal.ts` | Central copyright + liability copy |
| `docs/LEGAL-FRAMEWORK.md` | Terms/Privacy outline; sale/assignment posture |
| `src/app/terms/page.tsx` | Terms of Use |
| `src/app/privacy/page.tsx` | Privacy Policy |
| `src/components/SiteFooter.tsx` | Persistent IP + disclaimer footer |
| `src/components/FloodFunnel.tsx` | Brief banner + per-section disclaimer strip |

### Design / legal decisions

Two layers on every data surface: (1) Justin proprietary IP, (2) educational disclaimers with no personal liability for Justin or future assignees. Terms assignment clause so a sale inherits the same posture.

## 2026-12-07 — Mortgage PMMS live refresh (Phase 10b)

### Original

| Path | Role |
|------|------|
| `src/lib/data/mortgage.ts` | Fetch Freddie Mac `PMMS_history.csv`; env overrides; soft-preview teaser |

### Methods

Weekly PMMS 30yr/15yr from official CSV; ARM/FHA/VA/jumbo educational spreads off 30yr; `next.revalidate` 12h. Not a lender quote.

## 2026-12-07 — Standing rule: all 56 markets (50 + DC + five territories)

### Decision

Continuous upgrade end state is **full coverage of 56 markets**: 50 US states, District of Columbia, and **all five territories with no exceptions** — **Puerto Rico (PR), Guam (GU), US Virgin Islands (VI), American Samoa (AS), Northern Mariana Islands (MP)**. Each gets flood polygons where applicable, evacuation zones, fee schedules, utility rates, assessor/tax sources, property history, and insurance bands (locally adapted). Prioritize density and risk; do not permanently skip any code. Updated in `AGENTS.md` + `docs/CONTINUOUS-PLAN.md` (steps 65–66).

## 2026-12-07 — Market landed: Mississippi (MS)

### Original / adapters

| Path | Role |
|------|------|
| `src/lib/regions/mississippi.ts` | `enabled: true`, `arcgis-layered` ALMS Zone A/B/C |
| `src/lib/data/evacuation.ts` | Multi-layer query (A then B then C) |
| `scripts/smoke-markets.mjs` | Gulfport MS sample |

### Smoke

Gulfport `1600 25th Ave` → region **MS**, evacuation **A**, unified sections (HOI/mortgage/closing/utilities/1031) populated.

## 2026-12-07 — App finish + temporary Vercel preview (47/56)

### Original / ship polish

| Path | Role |
|------|------|
| `src/lib/regions/federal-only.ts` | Public EVAC_NONE_DISCLOSURE; strip audit jargon from coverageNotes |
| `src/lib/data/evacuation.ts` / `surge.ts` | `kind: none` → `status: unavailable` |
| `src/lib/data/parcel-tax.ts` | AS/MP documented-none → unavailable notes |
| `src/lib/data/geocode.ts` | Territory place Nominatim fallback (AS/MP/GU/VI/PR) |
| `src/components/FloodFunnel.tsx` | `emptyHint` + statusLabel `not published` |
| `scripts/smoke-markets.mjs` | AS/MP place addresses + empty-state asserts |
| `docs/DEPLOY-STATUS.md` | TEMP_PREVIEW_LIVE + claim URL |

### Methods

Final verification pass locked nine markets as permanently documented-none. Soft preview maps unavailable local layers to `emptyHint: not published`. Temporary anonymous Vercel deploy smoked FL + AS; durable prod still needs claim/login.

### Smoke

Local 47/47; temp host FL Avenue A + AS Pago Pago HTTP 200 with AS `not published` emptyHints.

## 2026-12-07 — Nationwide commercial land-use gate (median / HOI / closing / utilities)

### Original / adapters

| Path | Role |
|------|------|
| `src/lib/data/utilities.ts` | Expanded `classifyAssessorLandUse` for AZ PUC majors, IL class codes, GA Property_Use letters, Philly OFFICES, Wake SINGLFAM/OFFC/COMM, EXEMPT |
| `src/lib/data/parcel-tax.ts` | Wire landUse: Maricopa PUC, Philly `category_code_description`, Wake LAND_CLASS/TYPE_USE, Cuyahoga luc/zoning, Miami DOR_DESC; new **Chatham/SAGIS** GA digest + **Cook Assessor Socrata** IL; Philly/Maricopa street-stem fix (skip N/S/E/W) |
| `src/lib/report.ts` | (prior) commercial parcel withholds residential median, HOI, closing; utilities occupancy class |

### Data-sourcing methods

- **Chatham GA:** SAGIS `OpenData/Parcels` FeatureServer/27 Parcel Digest 2025 — `FairMarketValue` + `Property_Use` (R*/C*/I*/E*).
- **Cook IL:** Assessor open-data Socrata `pabr-t5kh` (universe by lat/lon) + `uzyt-m557` (assessed totals by PIN); gis12 MapServer still timeout-blocked.
- **Maricopa AZ:** Assessor Parcels MapServer `PUC` (ADOR property use code) → `PUC ####` classifier tokens.
- **Philly PA:** OPA `category_code_description` preferred over zoning; address query orders by `market_value DESC` and skips lone direction stems.

### Premium / educational sketches

Commercial assessor land use → residential educational median, homeowners insurance estimate, and closing-cost estimate marked **not applicable**; utilities use commercial planning envelopes (prior formula; occupancy gate applied nationwide via adapters).

### Smoke (priority commercial suite)

| Market | Parcel landUse | Gate |
|--------|----------------|------|
| TN 305 Broadway | RESTURANT/CAFETERIA | COMMERCIAL-GATE |
| TN 222 2nd Ave | OFFICE BLDG… | COMMERCIAL-GATE |
| FL Sarasota Ringling | DTE | COMMERCIAL-GATE |
| GA Savannah Bay | Property use E1 | COMMERCIAL-GATE |
| IL Chicago Wacker | Class EX | COMMERCIAL-GATE |
| AZ Phoenix Washington | PUC 9720 | COMMERCIAL-GATE |
| PA 1 S Broad | OFFICES | COMMERCIAL-GATE |
| CO Bannock / TX Marilla / CA Market / SC Meeting | commercial text | COMMERCIAL-GATE |
| OK Walker (control) | Residential | RESIDENTIAL |

## 2026-12-07 — Per-line utility provider labels (all markets)

### Original / UI

| Path | Role |
|------|------|
| `src/lib/data/utilities.ts` | `resolveUtilityProviders` county map for electricity / gas / water / sewer / trash; applied on residential + commercial estimate paths |
| `src/lib/types.ts` | `UtilityLine.providerName` / `providerShortName`; estimate-level electric short name retained |
| `src/components/FloodFunnel.tsx` | Line format `Electricity: $X – $Y — FPL` (omit `— provider` when unknown) |
| `src/lib/report.ts` | Passes assessor/hazards county into `estimateUtilities` |

### Method

High-confidence county→provider tables only. TX competitive electric omitted; Maricopa APS/SRP split omitted. Unknown services render without a provider tag — never guessed.

## 2026-12-07 — More county landUse wiring (Wave 2)

### Adapters

Wired assessor land-use fields for Jackson MO (`landuse_cd_descr`), Polk IA (`ClassDescription`), Douglas NE (`BLDG_DESC`/`CLASS`), Fargo ND (`UseCodeDesc`), Salt Lake UT (`PROP_TYPE`), Montana (`PropType`), Arkansas CAMP (`parceltype`), Kent DE (`PropertyUse`), Connecticut CAMA (`State_Use_Description`).

Remaining null where layer lacks usable class text: Shawnee KS, Minnehaha SD (403), Honolulu, Boone KY, Wyoming, EBR LA (value layer), Hinds MS, VT.

## 2026-12-08 — Eight-market landUse remediation (HI KS KY LA MS SD VT WY)

### Original code

| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Wire land-use: KS `LBCSFUNCTION`; KY `ASSESSTYPE`/`ZONINGTX`; VT `DESCPROP`/`CAT`; SD `MRZON1`; HI Zoning overlay; EBR Zoning `ZONING_TYPE`; Hinds/CMPDD Existing Land Use layer 19 (`exlu2019`) with address + point paths; WY Laramie zoning overlay |
| `src/lib/data/arcgis.ts` | `fetchArcGisJson` + optional `insecureTls` for CMPDD incomplete certificate chain; `queryArcGisPoint` accepts same option |
| `src/lib/data/utilities.ts` | Classifier: LBCS 2–9xxx; VT `CAT C/I/U`; zoning `C1–C5` / `CA*` / `RC*` / `ZONING C…` (EBR C5, Minnehaha C) |

### Data-sourcing

| Market | Field / overlay | Commercial sample verified |
|--------|-----------------|----------------------------|
| KS | AppraisalDataPro `LBCSFUNCTION` | 915 SW Harrison, Topeka — 6210 Government offices → commercial gates |
| KY | Boone PVA `ASSESSTYPE` | 61 Logistics Blvd, Walton — COMMERCIAL WAREHOUSE → gates |
| VT | VCGI `CAT` + `DESCPROP` | 130 South Willard, Burlington — CAT C → gates |
| HI | Honolulu Zoning FeatureServer | 2255 Kalakaua — Resort Mixed Use → lodging gates |
| LA | EBR Zoning MapServer `ZONING_TYPE` | 451 Florida Blvd — Zoning C5 → gates |
| MS | CMPDD Jackson Existing Land Use (FS/19) `exlu2019` (TLS-insecure) | 840 Commerce St — General Commercial → gates |
| SD | Minnehaha `MRZON1` (+ User-Agent) | 6001 N Cliff Ave, Sioux Falls — Zoning C → gates |
| WY | Laramie County zoning overlay | 2101 O Neil Ave, Cheyenne — CBD → gates |

### Premium / scoring

No formula change. Commercial occupancy continues to gate educational median, HOI, flood-premium band, mortgage P&I, and closing-cost lines (`applicableToParcel: false` / N/A chip).

## 2026-12-08 — Classifier not_applicable + 56-market CR smoke addresses

### Original code

| Path | Role |
|------|------|
| `src/lib/data/utilities.ts` | Missing assessor landUse → occupancy `not_applicable` (was unverified); expand residential (`RMF#`, ONE FAMILY, bare `R`) and commercial (`COM`, bare `C`, NJ `4A`/`15C`, Boston `E`, Detroit `PC`, Institutional/Municipal/Amusement) |
| `scripts/smoke-56-commercial-residential.ts` | Nationwide 110-case commercial+residential smoke; corrected swapped samples (FL/DE/OH/MN/IA/OK/WY/WA) |

### Method

Truly absent land-use fields do not guess occupancy — gate labeled not applicable. Present but ambiguous codes remain `unverified`.

### Smoke

`npx tsx scripts/smoke-56-commercial-residential.ts` — **110/110 pass** (56 markets × commercial/residential; AS/MP no-assessor) at 2026-12-08 ~01:47 America/Toronto on `6906d93`.

## 2026-12-08 — Prepared-from-search jump links

### Original design / UI decisions
- Soft-preview “Prepared from this one search” chips numbered and linked to matching unlocked brief sections via `report-section-*` anchors + smooth scroll.
- Paths: `src/components/FloodFunnel.tsx` (chip strip + Section `id` anchors for flood, evac, hazard bands, hoi, mortgage, utilities, closing, exchange1031, listing, parcelTax, propertyHistory).

## 2026-12-09 — Palm Beach PAO public parcel + sales adapters

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupPalmBeach` via gis.pbcgov.org `Parcels/PARCEL_INFO` (owner, legal, TOTAL_MARKET/ASSESSED_VAL, last sale BOOK/PAGE/PRICE) |
| `src/lib/data/sale-history-discovery.ts` | `fetchPalmBeachSales` on `Parcels/PARCEL_SALES_PAPA` (public PA sales; MLS excluded) |
| `src/lib/data/parcel-public-fields.ts` | OWNER_NAME1 / OWNER_NAME2 / NAME_LINE_1 keys |

### Data-sourcing methods
- Palm Beach County PAO ArcGIS REST: address (`STREET_NUMBER` + `STREET_NAME`) then point intersect; sales by `PARCEL_NUMBER`.
- Broward BCPA `gisweb.bcpa.net` INTERNAL Owner Name / Sales layers probed: joined `a_BCPA_INFO.*` attrs null on public query; SALES_23 rejects pagination — documented roadblock, no adapter yet.

### Premium / scoring
No formula change.

## 2026-12-09 — Broward tax-roll + Pinellas JOIN + Travis TCAD adapters

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupBroward` (PARCEL_POLY_BCPA_TAXROLL), `lookupPinellas` (Parcel_JOIN), `lookupTravis` (TCAD MapServer) |
| `src/lib/data/sale-history-discovery.ts` | Emit sale events from `priorSaleHistory` / `ownershipHistory` (covers Broward 5-slot sales) |
| `src/lib/data/parcel-public-fields.ts` | `LEGAL_LINE_*`, `legal_desc`, `py_owner_name` keys |

### Data-sourcing methods
- Broward: public ArcGIS Online BCPA tax-roll FeatureServer — owner NAME_LINE_*, LEGAL_LINE_*, just values, SALE_DATE_1..5 / BOOK/PAGE; consideration derived from FL documentary stamp (`STAMP_AMOUNT / 0.007`). Workaround for gisweb.bcpa.net INTERNAL join nulls.
- Pinellas: ArcGIS Online Parcel_JOIN — OWNER1/2 + JUST_MARKET_VALUE / SOH assessed (sale history not on this layer).
- Travis: gis.traviscountytx.gov TCAD Parcels — py_owner_name, legal_desc, market/appraised/assessed, deed_date/deed_num.

### Premium / scoring
No formula change.

## 2026-12-09 — Orange FL OCPA + Miami-Dade transfer deepen

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupOrangeFl` on OCPA `DYNAMIC/Dynamic_Parcels`; Miami-Dade `PRICE_*` / `OR_BK_*` / `OR_PG_*` wired into last sale + ownership/priorSaleHistory |
| `src/lib/data/parcel-public-fields.ts` | `NAME1` owner key |

### Data-sourcing methods
- Orange County FL: vgispublic.ocpafl.org Dynamic_Parcels polygon — NAME1/2, LAND_MKT/BLDG_MKT, TAXABLE/TAXES, SALE_DATE/SALE_ADJ_VALUE (sentinel dates <1950 ignored). Complements existing All Sales MapServer used by sale-history discovery.
- Miami-Dade: existing PaParcel layer deepened to surface recorded transfer prices and official-records book/page (slots 1–3).
- Duval roadblock: Florida_Statewide_Cadastral FeatureServer queries timed out (>30s) from this environment; COJ parcel polygons lack owner/sale CAMA fields.

### Premium / scoring
No formula change.

## 2026-12-09 — Duval workaround + Lee/Collier FDOR South cadastral

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Shared `lookupFdorCadastralCounty`; `lookupDuval` (NbEF7l0gBsrypoec Parcels); `lookupLeeFl` / `lookupCollierFl` (FDOR South District CO_NO 46/21) |
| `src/lib/data/parcel-public-fields.ts` | `S_LEGAL` / `OWN_NAME` keys |

### Data-sourcing methods
- Duval: public ArcGIS Online cadastral extract (owner, legal, JV/AV/TV, two sale slots). Note: hosted layer labels CO_NO as 26; adapter ignores CO_NO filter.
- Lee (46) / Collier (21): FDOR South District FeatureServer — same schema; CO_NO enforced on point fallback.
- Roadblocks: Polk PA GIS unresolved; Tarrant CAD host returns HTML sales page not ArcGIS JSON; Lee county GIS redirects 403.

### Premium / scoring
No formula change.

## 2026-12-09 — Volusia Parcel Ownership + Collin Combined Parcels

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupVolusia` (maps5.vcgov.org Open_Data Parcel Ownership); `lookupCollinTx` (Combined Parcels - Public) |

### Data-sourcing methods
- Volusia: ADRNO+ADRSTR / point on FeatureServer/34 — OWNER1/2, LEGAL1-3, LANDJUST/IMPRJUST/TOTJUST, LASTSALEDT/LASTSALEPRICE, COTXBL.
- Collin: public Combined Parcels — OwnerName, LegalDescription, SiteAddress/CADParcelID (market values not published on this layer; disclose + Collin CAD link).
- Roadblocks: Polk & Seminole via statewide / FL_Parcels FeatureServers timed out (>20s); Tarrant CAD ArcGIS endpoint returns HTML.

### Premium / scoring
No formula change.

## 2026-12-09 — Pasco, Brevard, and Denton CAD adapters

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupPasco` (Pasco_Parcels_With_Assemblage); `lookupBrevard` (Parcel Property MapServer/5); `lookupDentonTx` (Denton County CAD MapServer) |

### Data-sourcing methods
- Pasco: public ArcGIS Online assemblage — OWNER_NAME, LEGAL_DESC, JUST_VALUE/ASSD_VAL_C/TAXABLE_VA, SALE_DATE/SALE_AMOUN/SALE_BOOK/SALE_PAGE.
- Brevard: gis.brevardfl.gov Parcel Property — OWNER_NAME1/2, LEGAL_DESC, LAND_VALUE+BLDG_VALUE (sale history not on layer).
- Denton: gis.dentoncounty.com CAD — owner_name, legal_desc, cert_mkt_val/cert_appr_val/cert_asses_val, property_url to Prodigy detail.

### Premium / scoring
No formula change.

## 2026-12-09 — Lake FL, Williamson WCAD, Nassau FL adapters

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupLakeFl` (lake.k12 TaxParcels); `lookupWilliamsonTx` (gis.wilco.org county_wcad_parcels); `lookupNassauFl` via shared FDOR cadastral helper |

### Data-sourcing methods
- Lake: public TaxParcels backdrop — OwnerName, TotalJustValue, LastSalePrice/Date, LastTaxAmount.
- Williamson: wilco public WCAD parcels — OWNERNME1/2, LegalDesc, CNTASSDVAL/CNTTXBLVAL, Book/Page.
- Nassau: ArcGIS Online Nassau_FL_Parcels cadastral extract (OWN_NAME, JV/AV/TV, SALE_PRC1/2).

### Premium / scoring
No formula change.

## 2026-12-09 — Marion FL + Fort Bend CAD adapters

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupMarionFl` (gis.ocalafl.org Public/Parcels); `lookupFortBendTx` (FBCAD_Public_Data) |
| `src/lib/data/parcel-public-fields.ts` | `OWNERNAME` / lowercase `name` keys |

### Data-sourcing methods
- Marion: Ocala public FeatureServer with countywide extent — name, situs, tot_val/assd_val/taxes, last sale pr_1/yr1/mo1/bk1/pg1.
- Fort Bend: FBCAD_Public_Data — OWNERNAME, LEGAL, TOTALVALUE/LAND/IMP, DEEDDATE/DEEDBOOK/DEEDPAGE (sale amount not published).

### Premium / scoring
No formula change.

## 2026-12-09 — Alachua FL + Montgomery TX MCAD adapters

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupAlachuaFl` (Gainesville_Parcels_35 then ACPA PublicParcel); `lookupMontgomeryTx` (MCAD Tax_Parcel_view) |
| `src/lib/data/parcel-public-fields.ts` | `ownerName`, `Owner_Mail_Name`, `firstName1` keys |

### Data-sourcing methods
- Alachua: Gainesville public parcels for JustValue/ImpValue/SaleDate/SaleAmount; ACPA PublicParcel countywide owner/FULLADDR fallback when city layer misses.
- Montgomery TX: MCAD Tax_Parcel_view — ownerName, situs, legalDescription (market values not published on this view; disclosed).

### Premium / scoring
No formula change.

## 2026-12-09 — Polk FL + Leon FL + Hays TX adapters

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupPolkFl` via FDOR helper on Ownership/polk_parcel; `lookupLeonFl` (TLC_OverlayParnal); `lookupHaysTx` (HaysCADWebService1) |
| `src/lib/data/parcel-public-fields.ts` | `file_as_name` owner key |

### Data-sourcing methods
- Polk: ArcGIS Online Ownership FeatureServer (layer `polk_parcel`, CO_NO=63) — OWN_NAME, S_LEGAL, JV/AV/TV, SALE_PRC1/2 + OR book/page.
- Leon: intervector TLC_OverlayParnal — OWNER1/2, LEGAL*, SITEADDR, PYR_MARKET/LAND/BLDG/TAXABL/TAXES, PRICE_S1/S2 + SALEDTE/BOOK/PAGE.
- Hays: HaysCADWebService1 — file_as_name, legal_desc, market/land_val/imprv_val, situs_* (no sale history on layer; disclosed).
- Seminole/Osceola: Florida_Statewide_Cadastral can return rows with CO_NO filter but ~30–40s latency; no fast county PA FeatureServer found this pass — documented open.

### Premium / scoring
No formula change.

## 2026-12-09 — Hidalgo TX RGV911 parcel adapter

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupHidalgoTx` on RGV911_Web_Apps_MIL1/MapServer/7 |

### Data-sourcing methods
- Hidalgo: public RGV911 Hidalgo Parcels — file_as_name, legal_desc, situs, market, deed_dt/deed_num (sale amount not published; disclosed).

### Premium / scoring
No formula change.

## 2026-12-09 — Flagler FL + Bay FL + El Paso TX adapters

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupFlaglerFl`, `lookupBayFl`, `lookupElPasoTx` |
| `src/lib/data/parcel-public-fields.ts` | `A2OWNAME`, `NAMEREAL`, `LEGALINE1` keys |

### Data-sourcing methods
- Flagler: ArcGIS Online Flagler_Co_Parcels_gdb — file_as_name, Legal, JustVal/Assessed_val, SaleAdj1–3 + saleDt/book/page.
- Bay: gis.baycountyfl.gov TEST_Parcels — A2OWNAME, LEGALINE*, VASJUST/VASTAXABLE, SALE#DATE/PRADJ/GRNTR/GRTEE.
- El Paso: city EPParcels — NAMEREAL, LEGAL_DESC/LOCADDRESS (assessed/market not published; disclosed). EPCAD value layer not found this pass.

### Premium / scoring
No formula change.

## 2026-12-09 — Seminole/Osceola FL_Parcels + Charlotte + Cameron adapters

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | FDOR helper `preferPoint` / `countyName` / `addressTimeoutMs`; `lookupSeminoleFl`, `lookupOsceolaFl`, `lookupCharlotteFl`, `lookupCameronTx` |
| `src/lib/data/parcel-public-fields.ts` | `ownersname`, `shortlegal` keys |

### Data-sourcing methods
- Seminole/Osceola: FL_Parcels FeatureServer — point-first (~2s); CountyName-filtered address capped at 8s (attribute filters otherwise hang).
- Charlotte: agis CCGIS_Web_Layers2022 Property Ownership — ownersname, shortlegal, totvalue/assessedvalue (outFields=* required).
- Cameron: CCAD_Parcels_View — owner, legal1, market/assessed, deedDt/volume/page (sale amount not published).

### Premium / scoring
No formula change.

## 2026-12-09 — Escambia / St Lucie / Martin / Santa Rosa / St Johns / Indian River FL_Parcels

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupEscambiaFl`, `lookupStLucieFl`, `lookupMartinFl`, `lookupSantaRosaFl`, `lookupStJohnsFl`, `lookupIndianRiverFl` |

### Data-sourcing methods
- All six: FL_Parcels FeatureServer with CountyName guard (`Escambia`, `Saint Lucie`, `Martin`, `Santa Rosa`, `Saint Johns`, `Indian River`) — point-first + 8s address timeout. Owner/legal/JV/SALE_PRC public fields.
- Bexar deepen attempt: maps.bexar.org Parcels exposes Owner/TotVal/LandVal/ImprVal only — no sale attrs to add.
- Nueces: no public CAD FeatureServer found this pass.

### Premium / scoring
No formula change.

## 2026-12-09 — Eleven more FL_Parcels county adapters (NW/central)

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupClayFl`, `lookupOkaloosaFl`, `lookupWaltonFl`, `lookupCitrusFl`, `lookupHernandoFl`, `lookupSumterFl`, `lookupHighlandsFl`, `lookupJacksonFl`, `lookupPutnamFl`, `lookupColumbiaFl`, `lookupLevyFl`; Bay ZIP routing tightened |

### Data-sourcing methods
- All eleven: FL_Parcels FeatureServer CountyName point-first pattern (owner, legal, JV, SALE_PRC).
- Bay ZIP regex narrowed from `3244x` to `32401–32413` so Jackson/Marianna does not misroute.

### Premium / scoring
No formula change.

## 2026-12-09 — Remaining rural FL_Parcels counties + Monroe Keys

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupBakerFl` … `lookupWashingtonFl` (+ Monroe/DeSoto/Hendry/etc.); Leon Crawfordville city hint removed in favor of Wakulla |

### Data-sourcing methods
- Twenty-five additional FL counties on FL_Parcels point-first CountyName pattern, including Monroe Keys.
- Nueces TX: still no public statewide/CAD FeatureServer located; documented open.

### Premium / scoring
No formula change.

## 2026-12-09 — Charlotte sale-date deepen + Brazoria TX adapter

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Charlotte URL → CCGIS layer 32 + `lastsaleno70cent` parser; `lookupBrazoriaTx` |

### Data-sourcing methods
- Charlotte: Prior Year Certified Just Values layer exposes last-sale epoch (`lastsaleno70cent`); sale amount still unpublished.
- Brazoria: maps.brazoriacountytx.gov general/Parcels MapServer/1 — py_owner_name, legal_desc, appraised_val, situs_*.
- Nueces: Corpus Christi OpenData `NCad_Parcels` is county boundary polygons only — not a workable CAD workaround.

### Premium / scoring
No formula change.

## 2026-12-09 — Comal TX adapter + Hays ownership deepen

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupComalTx`; Hays supplement query on HAYS_PARCELS for PrevOwnerN/Book/Page |

### Data-sourcing methods
- Comal: ArcGIS Online Comal_County_Parcels layer 40 — OWNER_NAME, LEGAL_DESC, MKT/LAND/IMP, DATE_ACQ (YYYYMM).
- Hays: keep HaysCADWebService1 values; enrich ownership history from HAYS_PARCELS PrevOwnerN + Book/Page.

### Premium / scoring
No formula change.

## 2026-12-09 — Guadalupe / Victoria / Kaufman / Ellis TX CAD adapters

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Shared `lookupTxCadMarketCounty`; `lookupGuadalupeTx`, `lookupVictoriaTx`, `lookupKaufmanTx`, `lookupEllisTx` |

### Data-sourcing methods
- Guadalupe/Victoria/Kaufman: public CAD FeatureServers with file_as_name/market/land/imprv + Deed_Date/Volume/Page.
- Ellis: Ellis_County_Parcel_Ownership — fileasname, ownermarke/ownerland/ownerimpro, deeddt/volume/page.

### Premium / scoring
No formula change.

## 2026-12-09 — Nueces unlock + TX CAD county batch

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupNuecesTx`; `lookupGreggTx`, `lookupMidlandTx`, `lookupParkerTx`, `lookupHuntTx`, `lookupKlebergTx`, `lookupMedinaTx`, `lookupKerrTx`, `lookupWhartonTx`; TX routing |
| `src/lib/data/parcel-public-fields.ts` | Added `file_as_na` owner key |

### Data-sourcing methods
- Nueces primary: ArcGIS Online `Nueces_County_Parcels` — situs_disp address, market/assessed_v, sl_price/sl_dt/deed_num (suppress amount when >20× market as multi-parcel). Fallback: `NuecesCADWebService`.
- Gregg/Midland/Parker/Hunt: county CAD WebService FeatureServers (file_as_name/market/Deed_Date).
- Kleberg/Medina/Kerr/Wharton: j94FvPaik4etwHFk CAD WebService family (same schema).
- Roadblocks: BellCADWebService_Public count=0; JohnsonCADWebService geometry-only blank attrs — not shipped.

### Premium / scoring
No formula change.

## 2026-12-09 — Polk / Shelby / Tyler / Uvalde / Somervell TX CAD

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupPolkTxCad`, `lookupShelbyTx`, `lookupTylerTx`, `lookupUvaldeTx`, `lookupSomervellTx` + routing |

### Data-sourcing methods
- Same j94FvPaik4etwHFk CAD WebService schema: file_as_name, market/land/imprv, Deed_Date/Volume/Page, situs_*.

### Premium / scoring
No formula change.

## 2026-12-09 — Reeves / Lampasas / Newton / Delta TX CAD

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupReevesTx`, `lookupLampasasTx`, `lookupNewtonTx`, `lookupDeltaTx` + routing |

### Data-sourcing methods
- j94FvPaik4etwHFk CAD WebService family (market + Deed_Date).

### Premium / scoring
No formula change.

## 2026-12-09 — Brazoria CAD deepen + Hennepin/Wake/Meck sale history

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Brazoria CAD WebService preferred + county maps fallback; Hennepin → `LAND_PROPERTY` County Parcels; Wake OWNER/sale arrays; Meck ownership/priorSaleHistory |
| `src/lib/data/parcel-public-fields.ts` | OWNER_NM, TAXPAYER_NM, OWNERSHIP |

### Data-sourcing methods
- Brazoria: `BrazoriaCADWebService` file_as_name/market/Deed_Date; fallback maps.brazoriacountytx.gov Parcels.
- Hennepin: gis.hennepin.us LAND_PROPERTY/1 — HOUSE_NO+STREET_NM, MKT_VAL_TOT, TAX_TOT, SALE_PRICE, SALE_DATE (YYYYMM), METES_BNDS*; Met Council point fallback.
- Wake: OWNER/OWNERSHIP + TOTSALPRICE/SALE_DATE/DEED_* into ownershipHistory/priorSaleHistory.
- Meck: existing CAMA saleprice/saledate now populate history arrays (host still 403-prone).

### Premium / scoring
No formula change.

## 2026-12-09 — HCAD owner/legal deepen + Tarrant TADParcels

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupHcad` outFields + ownershipHistory; `lookupTarrantTx` + TX routing |
| `src/lib/data/parcel-public-fields.ts` | owner_name_1/2, OWNER_NAME |

### Data-sourcing methods
- HCAD: gis.hctx.net HCAD/Parcels — owner_name_*, legal_dscr_*, new_owner_date, clerk_id (sale amount not published).
- Tarrant: mapit.tarrantcounty.com Dynamic/TADParcels FeatureServer (~758k) — STREET_NO+STREET_NAM, OWNER_NAME, LEGAL_*, APPRAISEDV/TOTAL_VALU, DEED_DATE/INSTRUMENT_NO.
- Bell/Johnson: still no usable public CAD attrs this pass.

### Premium / scoring
No formula change.

## 2026-12-09 — Bell/Johnson city workarounds + Allegheny WPRDC deepen

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupKilleenTx`, `lookupJoshuaJohnsonTx`, `lookupAlleghenyPa`; Allegheny routing prefers address SQL then PIN fallback |
| `src/lib/data/parcel-public-fields.ts` | ParcelOwne |

### Data-sourcing methods
- Bell: City of Killeen Parcels FeatureServer — ParcelOwne/LEGALDESCR (no values; BellCAD public empty).
- Johnson: Joshua JCAD parcel extract — NAME/SITUS/DEED_DATE/INSTRUMENT (~3.6k city parcels; county CAD attrs blank).
- Allegheny: WPRDC CKAN datastore SQL on assessments resource (FAIRMARKETTOTAL, SALEPRICE + PREVSALE* multi-sale, DEEDBOOK/PAGE, LEGAL*); fallback existing OPENDATA PIN + WPRDC join.

### Premium / scoring
No formula change.

## 2026-12-09 — Leon 3yr sales + Charleston history + Salt Lake Assessor

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `queryLeonSalesByParid` + prefer over Parnal slots; Charleston ownership/priorSaleHistory; `querySaltLakeAssessorByAddress` + Assessor-first `lookupSaltLakeUt` |
| `src/lib/data/parcel-public-fields.ts` | `own_name` |

### Data-sourcing methods
- Leon: intervector `LCPA_Last3YearsSales_D_WM` layers 0–2 by `SALES_PARID` / `TAXPARCELS_ID` — SALES_PRICE, SALES_SALEDT, OLDOWN/OWN1 grantor/grantee.
- Charleston: gisccapps ENERGOV/energov_css MapServer/4 — owner fields + SALE_PRICE into ownershipHistory/priorSaleHistory.
- Salt Lake: apps.saltlakecounty.gov Assessor Parcel_Viewer_external MapServer/5 (ParcelsTaxYear) — HouseNum+StreetName, own_name, total_full_mkt/total_assessed/taxable_value, last_vesting instrument id; AGRC Parcels_SaltLake_LIR fallback (no sale $ on Assessor layer).

### Premium / scoring
No formula change.

## 2026-12-09 — Nashville + Multnomah ownership/sale history arrays

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Deepen `lookupNashvilleDavidson` (Owner/OwnDate/SalePrice/OwnInstr → ownershipHistory/priorSaleHistory); deepen `lookupMultnomahOr` SALEPRICE/SALEDATE history arrays |

### Data-sourcing methods
- Nashville: Metro Cadastral/Parcels Ownership — Owner, OwnDate, SalePrice, OwnInstr/PropInstr.
- Multnomah: Oregon Metro RLIS Taxlots_(Public) COUNTY=M — SALEPRICE/SALEDATE + existing TOTALVAL/ASSESSVAL.

### Premium / scoring
No formula change.

## 2026-12-09 — Fulton/Chatham/Franklin ownership-sale history arrays

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Deepen `lookupFultonGa` Owner ownershipHistory; `lookupChathamGa` Sale_Price history; `lookupFranklinOh` SALEPRICE/SALEDATE history |

### Data-sourcing methods
- Fulton: Tax_ParcelCurrentDigest Owner (no sale $ on digest).
- Chatham: SAGIS OpenData Parcels Sale_Price + Sale_YY/MM/DD.
- Franklin OH: Auditor Parcel_Features SALEPRICE/SALEDATE.

### Premium / scoring
No formula change.

## 2026-12-09 — King WA 3yr multi-sale + Oklahoma sale history

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `queryKingWaSalesByPin` via KingCo_PropertyInfo MapServer/3; deepen `lookupKingWa`; Oklahoma SalePrice/saledate ownershipHistory |

### Data-sourcing methods
- King: PARCEL_ADDRESS_PUB values + gismaps.kingcounty.gov Property/KingCo_PropertyInfo/3 (SaleDate/SalePrice/Sellername/buyername/RecNumber) multi-sale by PIN.
- Oklahoma County: TaxParcelsPublics_view SalePrice + saledate (year) into ownershipHistory/priorSaleHistory.

### Premium / scoring
No formula change.

## 2026-12-09 — Cook IL Assessor Parcel Sales multi-history

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `queryCookIlSalesByPin` via Socrata wvhk-k5uv; deepen `lookupCookIl` ownershipHistory/priorSaleHistory |

### Data-sourcing methods
- Cook: datacatalog.cookcountyil.gov Assessor Parcel Sales (wvhk-k5uv) by PIN — sale_date/sale_price/seller_name/buyer_name/doc_no; joins existing Parcel Universe + Assessed Values.

### Premium / scoring
No formula change.

## 2026-12-09 — Pinellas sale slots + Harker Heights Bell CAD

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Pinellas_Parcel_2022 SALE_PRC1/2 join by FDOR PARCELNO transform; `lookupHarkerHeightsBellTx` + Bell routing |
| `src/lib/data/parcel-public-fields.ts` | `FILE_AS_NA` |

### Data-sourcing methods
- Pinellas: Parcel_JOIN current owner/just values; Pinellas_Parcel_2022 (FDOR-style) two sale slots via PARCELID→PARCELNO (RNG-TWP-SEC → SEC TWP RNG).
- Bell: Harker Heights HH_City_Webmap FeatureServer/12 Bell CAD Parcels (~16.8k) — FILE_AS_NA, appraised_, deed_dt/deed_num, legal_desc (county BellCAD public empty).

### Premium / scoring
No formula change.

## 2026-12-09 — Hillsborough S_DATE + Belton MO + Burleson CAD

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Hillsborough S_DATE deepen; `lookupBeltonMo`; `lookupBurlesonTxCad` + routing |
| `src/lib/data/parcel-public-fields.ts` | `DeedHold` |

### Data-sourcing methods
- Hillsborough: HC_Parcels S_AMT + S_DATE into ownershipHistory/priorSaleHistory.
- Belton MO (Cass): Belton_Parcels FeatureServer/49 — DeedHold/TotVal/SaleDate/BookPage (~8.5k).
- Burleson TX: BurlesonCADWebService market + Deed_Date via shared `lookupTxCadMarketCounty`.

### Premium / scoring
No formula change.

## 2026-12-09 — Bastrop / Falls / Coryell TX CAD WebServices

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupBastropTxCad`, `lookupFallsTxCad`, `lookupCoryellTxCad` + TX routing (Bell-adjacent Central TX) |

### Data-sourcing methods
- BastropCADWebService (~66k) market + Deed_Date via shared `lookupTxCadMarketCounty`.
- FallsCADWebService (~19k) market (+ Deed_Date when present).
- CoryellCADWebService (~32k) market + Deed_Date (Copperas Cove / Gatesville / Bell-adjacent).
- Milam CAD skipped this pass (token-gated public mirror).

### Premium / scoring
No formula change.

## 2026-12-09 — Brevard FL_Parcels sales + Maricopa/Denver history + Hood/Erath/Bosque/Hamilton CAD

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Brevard FL_Parcels SALE_PRC deepen; Maricopa/Denver ownershipHistory; `lookupHoodTxCad`/`Erath`/`Bosque`/`Hamilton` + routing |

### Data-sourcing methods
- Brevard: Parcel Property values + statewide FL_Parcels SALE_PRC1/2 by CountyName=Brevard (multi-sale OR_BOOK).
- Maricopa: SALE_PRICE/SALE_DATE/DEED_NUMBER → ownershipHistory/priorSaleHistory.
- Denver: SALE_PRICE/SALE_DATE → history arrays.
- Hood (~52k) / Erath / Bosque / Hamilton CAD WebServices — market + Deed_Date (Johnson-adjacent Central TX belt).

### Premium / scoring
No formula change.

## 2026-12-09 — FL_Parcels outFields fix + Volusia/Pasco multi-sale + Cleburne/Comanche/Limestone/Ada

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `FL_PARCELS_OUT_FIELDS` / `fdorOutFieldsForUrl`; `queryFlParcelsSalesByCounty`; Volusia/Pasco SALE_PRC deepen; `lookupCleburneJohnsonTx`; `lookupComancheTxCad`/`lookupLimestoneTxCad`; Ada PRIMOWNER ownershipHistory |
| `src/lib/data/parcel-public-fields.ts` | `PRIMOWNER` / `SECOWNER` owner keys |

### Data-sourcing methods
- FL_Parcels statewide extract uses `PARCEL_ID` (not `PARCELNO`); bad outFields caused HTTP 400 and blank sale slots for Seminole/Osceola/etc.
- Shared `queryFlParcelsSalesByCounty` address-then-point (12s) for Volusia/Pasco/Brevard SALE_PRC1/2 + OR_BOOK.
- Cleburne CityParcels (~22k): OwnerName / TotalMarketValue / DeedDate / InstrumentNumber — Johnson CAD countywide blank workaround (alongside Joshua).
- Comanche/Limestone TX CAD WebServices — market + Deed_Date via `lookupTxCadMarketCounty`.
- Ada County ID ACHD OG_parcelbase2: PRIMOWNER → ownershipHistory (sale history not on layer).

### Premium / scoring
No formula change.

## 2026-12-09 — Hill CAD + Lake FL multi-sale deepen

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupHillTxCad` + TX routing; Lake FL `queryFlParcelsSalesByCounty` SALE_PRC deepen |

### Data-sourcing methods
- HillCADWebService (~39k): market + Deed_Date via shared `lookupTxCadMarketCounty` (Hillsboro/Whitney belt).
- Lake FL: TaxParcels backdrop values + FL_Parcels SALE_PRC1/2 multi-sale by CountyName=Lake.

### Premium / scoring
No formula change.

## 2026-12-09 — Bell CAD countywide unlock + Jefferson AL + Marion multi-sale

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupBellTxCad` (replaces empty Public mirror routing); `lookupJeffersonAl`; Marion FL_Parcels SALE_PRC deepen |

### Data-sourcing methods
- BellCADWebService `services7…/EHW2HuuyZNO7DZct` (~169k) market + Deed_Date via `lookupTxCadMarketCounty` — covers Temple/Belton/Killeen/Harker/Nolanville/Salado. Prior `BellCADWebService_Public` remains empty (count 0).
- Jefferson County AL Basemap Parcels (~409k): Bldg_Number+Street_Name → OWNERNAME / Legal_Desc / AssdValue (sale history not on layer).
- Marion FL: Ocala Public/Parcels values + FL_Parcels SALE_PRC1/2 multi-sale.

### Premium / scoring
No formula change.

## 2026-12-09 — Brazos CAD + Sarasota/Manatee/Orange FL multi-sale

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupBrazosTxCad` + TX routing; Sarasota/Manatee/Orange `queryFlParcelsSalesByCounty` SALE_PRC deepen |

### Data-sourcing methods
- BrazosCADWebService (~78k): market + Deed_Date (Bryan / College Station).
- Sarasota ParcelHosted / Manatee PA GIS / Orange OCPA values retained; FL_Parcels SALE_PRC1/2 multi-sale by CountyName when available.

### Premium / scoring
No formula change.

## 2026-12-09 — Walker belt CADs + Hamilton OH + Alachua multi-sale

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupWalkerTxCad`/`Grimes`/`Washington`/`Burnet`/`Gillespie`; `lookupHamiltonOh`; Alachua FL_Parcels SALE_PRC deepen |

### Data-sourcing methods
- Walker (~37k) / Grimes (~27k) / Washington TX (~23k) / Burnet (~51k) / Gillespie (~33k) CAD WebServices — market + Deed_Date via `lookupTxCadMarketCounty`.
- Robertson CAD probed: market null on all ~17k features — skipped/documented.
- Hamilton County OH BOR Parcel_Poly: ADDRNO+ADDRST → Current_Market_Val / SALDAT / SALAMT / PREVOWN1 / ANNUAL_TAXES.
- Alachua: Gainesville JustValue + FL_Parcels SALE_PRC1/2 multi-sale.

### Premium / scoring
No formula change.

## 2026-12-09 — Central/East TX CAD belt + Monroe NY + Charlotte multi-sale

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupBlanco`/`Caldwell`/`Fayette`/`Lavaca`/`Colorado`/`AustinCounty`/`Madison`/`Cherokee`/`Angelina` TxCad; `lookupMonroeNy`; Charlotte FL_Parcels SALE_PRC deepen |

### Data-sourcing methods
- Blanco/Caldwell/Fayette/Lavaca/Colorado/Austin County/Madison/Cherokee/Angelina CAD WebServices — market + Deed_Date.
- Monroe County NY Parcels: PARCELADDRESSNUMBER+STREETNAME → OWNERNAME / TOTALASSESSEDVALUE / DESCRIPTION (sale history not on layer).
- Charlotte CCGIS totvalue + FL_Parcels SALE_PRC1/2 multi-sale (fills sale amounts missing on CCGIS).

### Premium / scoring
No formula change.

## 2026-12-09 — East TX / Gulf CAD expand (Harrison–Waller)

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupHarrisonTxCad`/`Trinity`/`Jasper`/`Orange`/`Hardin`/`Waller` + TX routing |

### Data-sourcing methods
- Harrison (~51k) / Trinity (~26k) / Jasper (~34k) / Orange TX (~47k) / Hardin (~42k) / Waller (~54k) CAD WebServices — market + Deed_Date via `lookupTxCadMarketCounty`.
- Liberty CAD AdditionalLayers probed: address/roads/districts only — no parcel market attrs (skipped).

### Premium / scoring
No formula change.

## 2026-12-09 — Coastal/Hill Country CADs + Montgomery MD sales

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupMatagorda`/`Calhoun`/`Wilson`/`Atascosa`/`Bandera`/`Kendall` TxCad; `lookupMontgomeryMd` (before MD iMAP) |

### Data-sourcing methods
- Matagorda (~37k) / Calhoun (~23k) / Wilson (~29k) / Atascosa (~35k) / Bandera (~33k) / Kendall (~32k) CAD WebServices — market + Deed_Date.
- Jackson CAD probed: market null countywide — skipped.
- Montgomery County MD Parcels (~282k): PREMISE_ADDR → OWNERS_NAME / LAND_ASSMT+IMPROV_ASSMT / SALES_PRICE / TRANSFER_DATE / LIBER-FOLIO (preferred over statewide iMAP for this county).

### Premium / scoring
No formula change.

## 2026-12-09 — Coastal Bend CADs + Prince George's MD sales

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupBee`/`Aransas`/`SanPatricio`/`Kleberg`/`Duval` TxCad; `lookupPrinceGeorgesMd` (before MD iMAP) |

### Data-sourcing methods
- Bee (~23k) / Aransas (~26k) / San Patricio (~49k) / Kleberg (~15k) / Duval TX (~15k) CAD WebServices — market + Deed_Date (TX-only routing for Duval).
- Live Oak / Goliad public utility mirrors disabled; Jim Wells truncated field names (no market); FrioCADTaxParcels sparse — skipped this pass.
- Prince George's MD Property_Flattened (~353k): HOUSE_NUMBER+STREET_NAME → OWNER_NAME / CURR_ASSESS / SALES_PRICE / TRANSFER_DATE (YYYYMMDD) / LIBER-FOLIO / SDAT URL.

### Premium / scoring
No formula change.

## 2026-12-09 — RGV CADs + Baltimore County MD

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupWillacy`/`Starr`/`Zapata`/`Brooks` TxCad; `lookupBaltimoreCountyMd` (before MD iMAP) |

### Data-sourcing methods
- Willacy (~14k) / Starr (~41k) / Zapata (~13k) CAD WebServices — market + Deed_Date; Brooks (~6k) market present (Deed_Date sparse).
- Baltimore County MD CleanedParcels (~363k): ST_NUM+STREETNAME → FULL_OWNER / TOTAL_VALU / PURCH_PRIC / FORMER_OWN / DEED_REF (preferred over statewide iMAP; ZIP 212xx left to city/iMAP to avoid City collision).

### Premium / scoring
No formula change.

## 2026-12-09 — Winter Garden CADs + Hillsborough/PBC multi-sale

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupDimmit`/`LaSalle`/`McMullen`/`Kinney`/`Edwards`/`Real`/`Mills` TxCad; Hillsborough + Palm Beach FL_Parcels SALE_PRC deepen |

### Data-sourcing methods
- Dimmit (~16k) / La Salle (~9k) / McMullen (~4k) / Kinney (~11k) / Edwards (~10k) / Real (~8k) / Mills (~9k) CAD WebServices — market + Deed_Date.
- Hillsborough HC_Parcels + Palm Beach PARCEL_INFO: prefer FL_Parcels SALE_PRC1/2 / OR_BOOK multi-sale when CountyName match returns slots; keep local last-sale fallback.

### Premium / scoring
No formula change.

## 2026-12-09 — West TX CADs + Anne Arundel MD merge

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupMason`/`Kimble`/`Schleicher`/`Sutton`/`Terrell`/`Brewster`/`Presidio`/`Hudspeth` TxCad; `lookupAnneArundelMd` |

### Data-sourcing methods
- Mason (~9k) / Kimble (~10k) / Schleicher (~6k) / Sutton (~6k) / Terrell (~6k) / Brewster (~20k) / Presidio (~19k) / Hudspeth (~24k) CAD WebServices — market + Deed_Date. Winkler token-gated — skipped.
- Anne Arundel Planning_OpenData Parcels (~268k): ASST_HOUSE_NO+STREET → owner / ASST_TRANSFER_DATE / ASST_DEED_REF; merge MD iMAP NFMTTLVL for assessed values (county layer has no assess fields).

### Premium / scoring
No formula change.

## 2026-12-09 — Permian CADs + St. Mary's MD

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupAndrews`/`Gaines`/`Howard`/`Coke`/`TomGreen`/`Concho`/`Coleman`/`Brown` TxCad; `lookupStMarysMd` |

### Data-sourcing methods
- Andrews (~11k) / Gaines (~18k) / Howard TX (~21k) / Coke (~8k) / Tom Green (~59k) / Concho (~8k) / Coleman (~12k) / Brown (~31k) CAD WebServices — market + Deed_Date. Glasscock token-gated; McCulloch public mirror denied — skipped.
- St. Mary's Public/Primary Parcels (~54k): PANumber+PAName → Owners_Name / landvalue+improvevalue / transferdate (MMDDYYYY) / Liber-Folio / SDAT URL (dotted SDE field names).

### Premium / scoring
No formula change.

## 2026-12-09 — North-Central TX CADs + Charles MD

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupCallahan`/`Stephens`/`Young`/`Wilbarger`/`Knox`/`Shackelford`/`Scurry`/`Mitchell` TxCad; `lookupCharlesMd` |

### Data-sourcing methods
- Callahan (~13k) / Stephens (~13k) / Young (~16k) / Wilbarger (~11k) / Knox (~6k) / Shackelford (~6k) / Scurry (~14k) / Mitchell (~8k) CAD WebServices — market + Deed_Date. Wise public denied; Baylor/Throckmorton token — skipped.
- Charles County Tax_Parcels (~75k): STRTNUM+STRTNAM → OWNNAME / LEGAL / DR1LIBER-FOLIO; merge MD iMAP NFMTTLVL for assessed (county layer has no assess/sale amount).

### Premium / scoring
No formula change.

## 2026-12-09 — South Plains CADs + Wicomico MD

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupYoakum`/`Cochran`/`Hockley`/`Hale`/`Lamb`/`Bailey`/`Parmer`/`Castro`/`Swisher` TxCad; `lookupWicomicoMd` |

### Data-sourcing methods
- Yoakum (~7k) / Cochran (~5k) / Hockley (~17k) / Hale (~19k) / Lamb (~14k) / Bailey (~6k) / Parmer (~7k) / Castro (~6k) / Swisher (~6k) CAD WebServices — market + Deed_Date. Garza/Terry market null countywide — skipped.
- Wicomico Parcels1 (~49k): strtnum+strtnam → nfmttlvl / tradate (YYYYMMDD) / considr1 / dr1liber-folio; ownname fields often null on public extract.

### Premium / scoring
No formula change.

## 2026-12-09 — Panhandle CADs + Eastern Shore MD ES_Parcels

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupDeafSmith`/`Gray`/`Ochiltree`/`Moore`/`Oldham`/`Hartley`/`Dallam` TxCad; `lookupEasternShoreMd` (JURSCODE map) |

### Data-sourcing methods
- Deaf Smith (~11k) / Gray (~16k) / Ochiltree (~7k) / Moore (~12k) / Oldham (~4k) / Hartley (~6k) / Dallam (~7k) CAD WebServices — market + Deed_Date. Carson/Roberts token-gated — skipped.
- Eastern Shore Es_Parcels (~199k): ADDRESS + JURSCODE → NFMTTLVL/Txbl_Val for WORC/SOME/TALB/QUEE/DORC/CARO/KENT (no owner/sale on extract; Wicomico uses dedicated layer).

### Premium / scoring
No formula change.

## 2026-12-09 — NE TX CADs + Lubbock CAD MapServer

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupFannin`/`Lamar`/`Cass`/`Marion`/`Titus`/`Camp`/`Franklin`/`Rains`/`Wood`/`Upshur` TxCad; `lookupLubbockCad` |

### Data-sourcing methods
- Fannin (~29k) / Lamar (~37k) / Cass (~35k) / Marion (~19k) / Titus (~21k) / Camp (~12k) / Franklin (~17k) / Rains (~12k) / Wood (~45k) / Upshur (~29k) CAD WebServices — market + Deed_Date. Cooke/RedRiver token — skipped.
- Lubbock CAD MapServer Parcels (~137k): SitusSNo+SitusSNm → OName / TotalValue / SaleDate / DeedDate / Legal (custom schema).

### Premium / scoring
No formula change.

## 2026-12-09 — Van Zandt / Henderson / San Jacinto TX CAD

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupVanZandtTxCad` / `lookupHendersonTxCad` / `lookupSanJacintoTxCad` + TX routing |

### Data-sourcing methods
- Van Zandt CAD WebService (~44k) / Henderson (~108k) / San Jacinto (~36k) — market + Deed_Date via `lookupTxCadMarketCounty` (TASK-QUEUE #3/#4 deepen).

### Premium / scoring
No formula change.

## 2026-12-09 — #3/#4 deepen batch: WA value parcels + TX CAD/Rusk

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupGraysHarborWa`; `lookupSpokaneValleyWa`; `lookupWaValueParcelsCounty` + Mason/Kitsap/Thurston/Island; `lookupRuskTx`; `lookupLeeTxCad` / `lookupZavalaTxCad` / `lookupKenedyTxCad`; Comal+Guadalupe upgraded to CAD WebService |

### Data-sourcing methods
- Grays Harbor WA Parcels___Grays_Harbor_County/1 — VALUE_LAND+VALUE_BLDG + TaxSifter DATA_LINK.
- Spokane Valley Parcels_ExternalValleyViewer — assessed_amt / land_value / owner_name.
- Mason / Kitsap / Thurston / Island WA parcel extracts — shared VALUE_LAND+VALUE_BLDG schema.
- Rusk County TX RUSKCOUNTY/3 PARCELS — Market_Val / Taxable_Va / Sale_Date / Deed_Date / Adjusted_P (custom, not CAD WebService).
- Lee (~15k) / Zavala (~10k) / Kenedy (~0.5k) CAD WebServices — market + Deed_Date.
- Comal (~107k) + Guadalupe (~102k) routing upgraded from county parcel extracts → CAD WebService (Deed_Date deepen for #4).
- Skipped: Hidalgo/LiveOak/Goliad token; Robertson market null; Jim Wells truncated.

### Premium / scoring
No formula change.

## 2026-12-09 — Pierce WA + Skagit WA sold-history

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupPierceWa` (VALUE_LAND/BLDG); `lookupSkagitWa` (AssessedValue/TotalMktValue + SaleDate/SalePrice) |

### Data-sourcing methods
- Pierce County WA PierceCountyParcels (~322k) — VALUE_LAND+VALUE_BLDG via shared WA value helper.
- Skagit County WA Tax_Parcels MapServer/0 — owner, assessed/taxable/market, SaleDate/SalePrice, taxes, living area (#3+#4 deepen).

### Premium / scoring
No formula change.

## 2026-12-09 — WA statewide FIPS fallback + Clackamas OR

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupWaCurrentParcelsFips` (statewide Current_Parcels by FIPS); `lookupClackamasOr` (Taxlots_CMap SALE_PRICE/DOC_DATE) |

### Data-sourcing methods
- WA remaining counties: FIPS-filtered Current_Parcels VALUE_LAND+VALUE_BLDG (Cowlitz/Lewis/Whatcom/Yakima/etc. when dedicated adapters miss).
- Clackamas OR Taxlots_CMap — ASSESSEDVAL/LANDVAL/BLDGVAL + SALE_PRICE/DOC_DATE sold-history deepen.

### Premium / scoring
No formula change.

## 2026-12-09 — Benton AR + Sedgwick KS

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupBentonAr` (ASSESS_VAL/TOTAL_VAL); `lookupSedgwickKs` (TotVal + SaleYR) |

### Data-sourcing methods
- Benton County AR Parcels — owner/ASSESS_VAL/LAND_VAL/IMP_VAL/TOTAL_VAL (NW Arkansas; preferred over statewide CAMP when Benton hinted).
- Sedgwick County KS Parcels_2021 — TotVal/LandVal/ImprVal + SaleYR/SaleTypeDs (sale USD not published).

### Premium / scoring
No formula change.

## 2026-12-09 — Arapahoe CO + Flagler FL_Parcels sale merge

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupArapahoeCo` (TOTALVAL + SALEPRICE); Flagler merges FL_Parcels SALE_PRC1/2 when local sales thin |

### Data-sourcing methods
- Arapahoe County CO Parcels — TOTALVAL/LANDVAL/IMPVAL + SALEDATE/SALEPRICE + OWNER (#3+#4).
- Flagler PA local 3 sale slots; if fewer than 2, merge FDOR FL_Parcels SALE_PRC1/2 / OR_BOOK (#4 deepen).

### Premium / scoring
No formula change.

## 2026-12-09 — El Paso County CO PPACG PropValue

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupElPasoCo` (PPACG_Parcels PropValue; distinct from El Paso TX) |

### Data-sourcing methods
- PPACG Parcels (~265k) for Colorado Springs / El Paso County CO — PropValue + address/building year/sqft. Sale history not on extract.

### Premium / scoring
No formula change.

## 2026-12-09 — Mesa County CO Tax Parcels

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupMesaCo` (TOTVALCUR + SPRICE) |

### Data-sourcing methods
- Mesa County Tax Parcels (~74k valued) — TOTVALCUR/LNDVALCUR/IMPVALCUR + SPRICE + OWNER for Grand Junction metro (#3+#4).

### Premium / scoring
No formula change.

## 2026-12-09 — Garfield + Pueblo CO

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupGarfieldCo` (SCHOOLACTVALUE + SALEPRICE); `lookupPuebloCo` (Land/Improvements ActualValue + Tax) |

### Data-sourcing methods
- Garfield County Parcels — SCHOOLACTVALUE/NONSCHOOLACTVALUE + SALEDATE/SALEPRICE + OWNER/PHYSADDRESS.
- Pueblo County Parcels — LandActualValue+ImprovementsActualValue + assessed + Tax; point-first (situs fields limited).

### Premium / scoring
No formula change.

## 2026-12-09 — MN Open Parcels statewide + Bay FL sale merge

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupMnOpenParcels` (emv_total + sale_value); Bay merges FL_Parcels SALE_PRC1/2 when local sales thin |

### Data-sourcing methods
- MnGeo Open Parcels statewide — EMV land/bldg/total, total_tax, sale_date/sale_value for all MN counties after Hennepin-specific adapter.
- Bay County FL: local 3 sale slots; if fewer than 2, merge FDOR FL_Parcels SALE_PRC1/2 (#4 deepen).

### Premium / scoring
No formula change.

## 2026-12-09 — Utah AGRC LIR multi-county deepen

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupUtahLirCounty` / `lookupUtahLirByCounty` + county slug map; Salt Lake keeps dedicated assessor path |

### Data-sourcing methods
- Utah AGRC Parcels_*_LIR FeatureServers (Utah/Weber/Davis/Washington/Cache/Tooele/Summit/Wasatch + 15 more) — TOTAL_MKT_VALUE / LAND_MKT_VALUE.
- UT routing no longer forces all addresses through Salt Lake assessor.

### Premium / scoring
No formula change.

## 2026-12-09 — Utah LIR slug map +4

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | UT_LIR_COUNTY_SLUGS + Uintah/Emery/Piute/Sevier |

### Data-sourcing methods
- Added Uintah (~22k), Emery (~15k), Piute (~5k), Sevier (~31k) AGRC LIR TOTAL_MKT_VALUE counties to the Utah routing table.

### Premium / scoring
No formula change.

## 2026-12-09 — Stevens County WA Real Property Parcels

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupStevensWa` (market/appraised/taxable + owner/legal) ahead of WA FIPS fallback |

### Data-sourcing methods
- Stevens County RealPropertyParcels_Public — market/appraised_/taxable_va + file_as_na + legal_desc + situs fields.

### Premium / scoring
No formula change.

## 2026-12-09 — Boulder County CO CamaView

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupBoulderCo` (ParcelPropertyView owner/legal + ParcelValueView TotalActualValue) |

### Data-sourcing methods
- Boulder CamaView ParcelPropertyView (str_num+str) / point → OwnerName/LegalDscr; ParcelValueView by ParcelNo → TotalActualValue/Assessed/TaxYear.

### Premium / scoring
No formula change.

## 2026-12-09 — Jefferson County CO Jeffco Parcel multi-sale

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupJeffcoCo` (TOTACTVAL + SLSAMT/SLSDT ×4) |

### Data-sourcing methods
- Jeffco Parcel FeatureServer/21 — TOTACTVAL/ASMASDTOT + up to four sale amount/date slots (SLSAMT/SLSDT) + OWNNAM/PRPADDRESS (#3+#4 deepen).

### Premium / scoring
No formula change.

## 2026-12-09 — Adams County CO Property_Sales deepen

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupAdamsCo` (Parcels owner/legal + Property_Sales salep/saledt multi-sale) |

### Data-sourcing methods
- Adams Parcels FeatureServer/0 — owner/legal/situs (no assessed values on extract).
- Adams Property_Sales table — salep/saledt/grantor/grantee by parcelnb (#4 sold-history deepen).

### Premium / scoring
No formula change.

## 2026-12-09 — Gilpin County CO Legacy Tax Parcels

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupGilpinCo` (ttlactval + saleprice/saledate) |

### Data-sourcing methods
- Gilpin Legacy Tax Parcels — ttlactval/ttlassdval + saleprice/saledate + owner (#3+#4).

### Premium / scoring
No formula change.

## 2026-12-09 — Claude Haiku chat hardening

### Original code
| Path | Role |
|------|------|
| `src/app/api/chat/route.ts` | Strip trailing user turns; lean Zod report schema; 400 vs 502/504 split |
| `src/components/BriefChat.tsx` | Send prior history only; surface 5xx error text |
| `src/lib/chat-rate-limit.ts` | Guard `CHAT_MAX_PER_HOUR` against NaN/non-positive |

### Data-sourcing methods
No assessor change.

### Premium / scoring
No formula change.

### Original design / UI decisions
Chat still collapses to a single grounded user turn before Anthropic so roles never go user→user.

## 2026-12-09 — Pierce Tax_Parcels + Clark WA Taxlots

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Pierce Tax_Parcels Land_Value+Improvement_Value; `lookupClarkWa` MktTotVal+SaleAmount |

### Data-sourcing methods
- Pierce services2 Tax_Parcels (prefer over DNR VALUE extract).
- Clark TaxlotsforPublicUse — MktTotVal/TaxTotVal + SaleDate/SaleAmount + LegalShort.

### Premium / scoring
No formula change.

## 2026-12-09 — Weld CO + NYS Tax Parcels statewide

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupWeldCo` TOTALACT/SALEP; `lookupNysTaxParcels` FULL_MARKET_VAL statewide NY fallback |

### Data-sourcing methods
- Weld Parcels_open_data — TOTALACT/TOTALASD + SALEP/SALEDT + NAME/LEGAL (#3+#4).
- NYS_Tax_Parcels_Public layer 1 — FULL_MARKET_VAL/TOTAL_AV + PRIMARY_OWNER for NY outside NYC/Monroe (sale $ not published; disclosed).

### Premium / scoring
No formula change.

## 2026-12-09 — Broomfield CO + Routt CO parcels

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupBroomfieldCo` FINALACTUALVALUE+SALEPRICE; `lookupRouttCo` land/imps+salePrice |

### Data-sourcing methods
- Broomfield Parcels — FINALACTUALVALUE/FINALTAXABLEVALUE + SALEPRICE/SALEDATE + OWNERNAME/LEGALSUMMARY.
- Routt Parcels — totalLandValue+totalImpsValue + salePrice/saleDate + ownCareOf (~16k valued).

### Premium / scoring
No formula change.

## 2026-12-09 — Lancaster PA + Canadian OK

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupLancasterPa` TOTLASSESS+SALE_PRICE; `lookupCanadianOk` total_val (no sale $) |

### Data-sourcing methods
- Lancaster PA Parcels_HUBnew — TOTLASSESS + SALE_PRICE/SALE_DATE (YYYYMMDD) + DEED_BK_PG.
- Canadian OK Parcel Data External — total_val/taxable_val + owners_name/legal (sale amounts not published).

### Premium / scoring
No formula change.

## 2026-12-09 — York PA + Berks PA

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupYorkPa` AprTotVal+SalePrice/PreviousOwner; `lookupBerksPa` VALUTOTAL+DEEDAMOUNT |

### Data-sourcing methods
- York Parcels — AprTotVal/TaxTotVal + SalePrice + PreviousOwner (sale date not on extract).
- Berks_County_Parcels_V2 — VALUTOTAL/VALULAND/VALUBLDG + DEEDAMOUNT/DEED_DATE + book/page.

### Premium / scoring
No formula change.

## 2026-12-09 — Cumberland PA + Lehigh PA

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupCumberlandPa` TOTAL_VAL+SALEPRICE/TOTALTAX; `lookupLehighPa` TAXASMT+SPRICE |

### Data-sourcing methods
- Cumberland Tax_Parcels — TOTAL_VAL/LAND_VAL/BLDG_VAL + SALEPRICE/SALEDATE + TOTALTAX.
- LeCo_Parcels_2024 — TAXASMT/TAXAPR + SPRICE (sale date not published; SPRICE≤1 treated as non-arm’s-length).

### Premium / scoring
No formula change.

## 2026-12-09 — Justin queue 14/14 close · market-layers sidecar abandoned

### Original design / process
- Sidecar **Hunt remaining market layers** (`bc-a69fc8ab-56bc-51b6-b950-4f318a505a57`) marked **abandoned** — no further retries.
- Goal covered by finished **Hunt remaining 10 markets** (`bc-de56e32d-febc-5a02-93e0-17fa6852f295`) and finished **Hunt remaining-9 evac layers** (47/56 documented-none lock).
- TASK-QUEUE #3 + #4 marked **done**; final tally **14/14 done**.

## 2026-12-09 — Nationwide prior-sale binding harden + Sarasota sales merge

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax-itemize.ts` | Merge ownership + last-sale into `priorSaleHistory` so adapters that ship `priorSaleHistory: []` still render sales nationwide |
| `src/lib/report.ts` | Always MERGE property-history sale events into ownership/prior (dedupe); re-itemize after merge |
| `src/components/FloodFunnel.tsx` | UI fallback: Prior Sale History falls back to ownership rows / last-sale fields |
| `src/lib/data/parcel-tax.ts` | Sarasota: merge ParcelHosted + FL_Parcels + `PropertySalesPublic_Scpao`; FL_Parcels point-first |

### Data-sourcing methods
- Sarasota PropertySalesPublic_Scpao — ACCOUNT / envelope query for `Sales_Amount` + `Sales_Date`.
- FL_Parcels — point-first `SALE_PRC1/2` deepen (attribute WHERE secondary).

### Original design / UI decisions
- Prior Sale History must not render empty when ownership or last-sale signals exist (nationwide binding rule).

## 2026-12-09 — Dauphin County PA DC_Parcels adapter

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupDauphinPa` + Harrisburg/Hershey routing — land+building assessed, owner/situs; disclose sale-amount gap |

### Data-sourcing methods
- Dauphin `DC_Parcels` FeatureServer — `land`/`building` + `last_name`/`first_name` + house#/street situs; no sale consideration on layer.

## 2026-12-09 — TX Galveston NAME + DC OWNERNAME/SALEPRICE wiring

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Galveston outFields include `NAME`/`LEGAL`; DC outFields include `OWNERNAME`/`OWNNAME2` + sale rows; NW/SE quadrant ranking |
| `src/lib/data/parcel-public-fields.ts` | Add `NAME` / `OWNNAME2` to owner key list |

### Data-sourcing methods
- Galveston city Parcel FS — `NAME` owner (sale amounts not on layer).
- DC OTR Owner Polygons — `OWNERNAME` + `SALEPRICE`/`SALEDATE`.

## 2026-12-09 — Orleans LA + Mobile/Hinds ownership harden

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupOrleansLa` TaxParcel; Mobile AL + Hinds MS ownershipHistory stubs |
| `src/lib/data/parcel-tax-itemize.ts` | Owner-only ownership backfill when adapters omit history arrays |
| `src/lib/data/parcel-public-fields.ts` | OWNNAME / OWNERNME1/2 keys |

### Data-sourcing methods
- Orleans NOLA LandBaseServices TaxParcel — SITEADDRESS + OWNERNME1 + LNDVALUE/CNTASSDVAL (outFields `*`; sale amounts not published).

## 2026-12-11 — Market-layer nationwide hunt: FL envelope + Stark/Sonoma/NJ/Douglas deepen

### Original code
| Path | Role |
|------|------|
| `src/lib/data/arcgis.ts` | New `queryArcGisEnvelope` helper for large shared regional layers |
| `src/lib/data/parcel-tax.ts` | FL_Parcels query order flipped to envelope → attribute → point; `lookupFdorCadastralCounty` prefers envelope for FL_Parcels; `queryFlParcelsSalesByCounty` same; `lookupStarkOh` + routing; `lookupSonomaCa` + routing; NJ MOD-IV `OWNER_NAME`/`SALE_PRICE` deepen; Douglas NE OWNER/LEGAL/BLDG/ACRES deepen without breaking Omaha routing |

### Data-sourcing methods
- **FL_Parcels** (`services5.arcgis.com/.../FL_Parcels`) — bare point queries often time out on this statewide extract; prefer small 4326 envelope + `CountyName`/`PHY_ADDR1` + explicit `outFields` (`JV`/`SALE_PRC1/2`/`OWN_NAME`).
- **Stark County OH Auditor** `StarkCountyParcels` FeatureServer — `APPRAISED_TOTAL_VALUE` / `ASSESSED_TOTAL_VALUE` + `MOST_RECENT_SALE_PRICE`/`DATE` + `OWNER`/`PREVIOUS_OWNER`/`LEGAL_DESCRIPTION` (address `SITE_ADDRESS1`, spatial fallback envelope; explicit outFields lists often 400 → use `*`).
- **Sonoma County CA** `Parcels_Public` FeatureServer — `Value601NetValue` + `SaleSalesPrice`/`SaleRecordingDate` + prior sale slots.
- **NJ GIN MOD-IV** `Parcels_Composite_NJ_WM` — already live; deepen `OWNER_NAME` + `SALE_PRICE`/`SALES_CODE` into ownership/prior-sale history.
- **Douglas County NE** SmartGov MapServer — expand outFields for `OWNER_NAME`/`LEGAL*`/`BLDG_YRBLT`/`BLDG_SF`/`ACRES`; address-first then envelope; sale consideration still not on extract.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance figures remain educational estimates.
- Douglas Omaha NE routing (`regionCode === "NE"`) preserved; deepen is additive only.

## 2026-12-11 — Summit OH + Anoka MN adapters; Stark multi-sale deepen

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupSummitOh` (cntmarval/ownernme1); `lookupAnokaMn` Met Council EMV+SALE; Stark `StarkCountySales` multi-sale merge by PARID; Summit-before-Stark routing (Akron bbox) |
| `src/lib/data/parcel-public-fields.ts` | Add `ownernme1`/`ownernme2`/`prprtydscrp`/`ABB_LEGAL` keys |

### Data-sourcing methods
- Summit OH Tax_Parcels FeatureServer — `cntmarval`/`cntassdval` + `ownernme1` + `prprtydscrp` (envelope/address; sale dollars not on extract; public TaxParcelSales layer query broken).
- Anoka MN Met Council `Parcels` layer 0 — `EMV_TOTAL` + `SALE_VALUE`/`SALE_DATE` + `OWNER_NAME` (ANUMBER+ST_NAME; skip N/S/E/W stem; CTU city filter).
- Stark StarkCountySales FeatureServer — multi-sale deepen by PARID (`SALE_PRICE`/`TRANSFER_DATE`/`FORMER_OWNER`/`NEW_OWNER`).

### Premium / scoring
No formula change.

### Original design / UI decisions
- Douglas Omaha NE routing unchanged and re-smoked green.
- Soft-preview → lead unlock → full report unchanged; insurance figures remain educational estimates.

## 2026-12-11 — Dakota MN + Ramsey MN adapters; Summit sales deepen

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupDakotaMn` TOTALVAL+SALE_VALUE; `lookupRamseyMn` EMVTotal+SalePrice; Summit `Tax_Parcel_Sales` saleamnt deepen by parcelid |

### Data-sourcing methods
- Dakota County Tax Parcels MapServer/71 — SITEADDRESS + TOTALVAL/LANDVAL/BLDGVAL + SALE_VALUE/SALE_DATE + FULLNAME + Legal (envelope fallback).
- Ramsey County Tax Parcels FeatureServer/4 — SiteAddress/BuildingNumber + EMVTotal + SalePrice/LastSaleDate + OwnerName + TaxDescription.
- Summit Tax_Parcel_Sales hosted FS — saleamnt/transdt/grantor/grantee/liber/page by parcelid (10s timeout; graceful empty).

### Premium / scoring
No formula change.

### Original design / UI decisions
- Douglas Omaha NE re-smoked unchanged.
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-11 — Lucas OH TaxParcels + Marion OR SALEPRICE deepen

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupLucasOh` TOTALVALUE + Lucas_Sales SALEAMNT; Marion OR switched to Assessor Parcels with OWNERNAME/SALEPRICE/INSTDATE (legacy OpenDataView fallback) |

### Data-sourcing methods
- Lucas County TaxParcels FeatureServer (JasonClay) — Lucas_Parcels_CAMA TOTALVALUE/CNTASSDVAL/OWNERNME1 + Lucas_Sales SALEAMNT/TRANSDT by ASSESSORNUM (skip NUMPARCELS>1).
- Marion County OR Assessor Parcels (`SXXjryU22GsO8OEC/.../Parcels`) — STREETNUM+SITUS then envelope; SALEPRICE capped vs outliers; legacy OpenDataView envelope fallback.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Douglas Omaha NE re-smoked unchanged.
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-11 — Scott + Washington MN Met Council adapters

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Shared `lookupMetcMnCounty` for Anoka/Scott/Washington Met Council Parcels (EMV_TOTAL + SALE_VALUE); sale outlier cap vs EMV |

### Data-sourcing methods
- Met Council `parcels/Parcels` FeatureServer layers 0/5/6 — ANUMBER+ST_NAME (+ CTU_NAME) then envelope; OWNER_NAME + SALE_VALUE/SALE_DATE.
- SALE_VALUE dropped when >$50M or >40× EMV (multi-parcel / industrial transfers).

### Premium / scoring
No formula change.

### Original design / UI decisions
- Douglas Omaha NE re-smoked unchanged.
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-11 — Carver MN + Dane WI + Greene OH adapters

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupCarverMn` Met Council layer 1; `lookupDaneWi` TaxParcels land+improvement; `lookupGreeneOh` Appraised_Total+Sale_Price; Summit `\bSTOW\b` routing fix (was stealing Jamestown) |

### Data-sourcing methods
- Met Council Parcels/1 Carver — EMV_TOTAL + SALE_VALUE (shared MetC helper).
- Dane County TaxParcels MapServer/0 — PropertyAddress + Sum_LandValue/Sum_ImprovementValue + Owner/LegalDescription (no sale $ on extract).
- Greene County OH OpenData MapServer/1 — Address_Number+Address_Street then envelope; Appraised_Total + Sale_Price/Sale_Date + Owner_Name.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Douglas Omaha NE re-smoked unchanged.
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-11 — Lorain OH + Napa CA; CT CAMA sale/owner deepen

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupLorainOh` MARKETTOTAL+LASTSALEPRICE; `lookupNapaCa` TotalLandImprValue; CT CAMA Owner/Sale_Price/Prior_Sale + envelope fallback; `formatEpochSaleDate` MM/DD/YYYY |

### Data-sourcing methods
- Lorain OwnershipParcels_2025_Public_View/1 — SITEADDRESS then envelope; MARKETTOTAL + LASTSALEPRICE/LASTSALEDATE + OWNERNME1.
- Napa Public Parcels/1 — StreetAddr/FullSitusAddress1; TotalLandImprValue + NetAssessedValues + YearBuilt (no sale $).
- CT CAMA 2025 — Sale_Price/Sale_Date + Prior_Sale_* + Owner; envelope before point.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Douglas Omaha NE re-smoked unchanged.
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-11 — Lake OH + Trumbull OH + Solano CA adapters

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupLakeOh` A_VAL_TOTAL+A_SALE_AMOUNT; `lookupTrumbullOh` MKT_Total_Value+SaleAmount; `lookupSolanoCa` valtv; Solano-before-Napa routing |

### Data-sourcing methods
- Lake County LCGIS_SHARE_2023/0 — G_FULLADDRESS + A_VAL_* + A_SALE_AMOUNT/A_SALE_DATE + A_OWNER_NAME.
- Trumbull TaxParcels MapServer/0 — mlocStrNo+mlocStrName; MKT_Total_Value + SaleAmount/InstumentDate + OwnName.
- Solano Parcels FeatureServer/0 — p_address; valtv/valland/valimp (no sale $ on extract).

### Premium / scoring
No formula change.

### Original design / UI decisions
- Douglas Omaha NE re-smoked unchanged.
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-11 — Delaware OH adapter; DuPage IL address/envelope deepen

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupDelawareOh` MARKET_TOT+SALE_AMNT; DuPage PROPADDRL1+envelope+FCVLAND/FCVIMP; Cook/DuPage routing fix |

### Data-sourcing methods
- Delaware County OH Parcel FeatureServer (delcoa) — ADDR1; MARKET_TOT/LAN/IMP + SALE_AMNT/SALE_DATE + OWNER1.
- DuPage AssessmentParcels2024 — PROPADDRL1 (was broken PROPSTNAME); envelope fallback; FCVTOTAL + land/imp.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Douglas Omaha NE re-smoked unchanged.
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-11 — Whatcom WA Public Tax Parcels adapter

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupWhatcomWa` market/appraised_val_total + owner/legal/yr_blt (envelope-first) |

### Data-sourcing methods
- WhatcomCo_Property MapServer/1 Public Tax Parcels — situs_num+situs_street then envelope; market + market_land/improvement + title_owner_name + legal_description. Sale $ not on extract.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Douglas Omaha NE re-smoked unchanged.
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-11 — Clark NV AGO sale/owner deepen

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Clark AGO Parcels merge (`SALE_PRICE`/`SALE_DATE`/`OWNER`/`YB_TOTAL_TAXABLE_VAL`); `queryClarkNvAgoByApn`/`ByAddress`; `formatEpochSaleDate` MM/YYYY (`10/2021`→`2021-10-01`) |

### Data-sourcing methods
- Clark County NV GISMO AssessorMapv2 + OpenDoor aoext_v TOTVAL (assessed; taxable ≈ TOTVAL÷0.35) unchanged.
- Deepen: public AGO `Clark_County_Parcels` FeatureServer/0 (`services.arcgis.com/jjSk6t82vIntwDbs`) — APN or FULL_ADDRESS match, then envelope; SALE_PRICE + SALE_DATE + OWNER + YB_TOTAL_TAXABLE_VAL fallback when aoext missing.
- Smoke: 1542 Plain Sight Ave → market ~$277k, owner Anderson Kyle, sale $270k / 2021-10-01. Douglas Omaha NE re-smoked green.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-11 — Vanderburgh County IN (Evansville) assessor adapter

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupVanderburghIn` tot_assess + LastSalePrice/LastSaleDate; Vanderburgh-before-Marion IN routing |

### Data-sourcing methods
- Evansville `PROPERTY/PARCELS` MapServer/0 (`maps.evansvillegis.com`) — prop_street then envelope/point; tot_assess (land/imp) + OWNER1 + Legal_Description + LastSalePrice/LastSaleDate + WEBURL iMap.
- Smoke: 701 Marigold Ct → assessed $239,400, owner KIRKWOOD MATTHEW D, sale $430,000 / 2026-10-30. Douglas + Clark re-smoked green.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-11 — Monroe County IN (Bloomington) assessor adapter

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupMonroeIn` tot_assessed_value + latest_sale_price; Monroe-before-Marion IN routing |

### Data-sourcing methods
- City of Bloomington / Monroe AGO `Monroe_County_Parcels` FeatureServer/1 — property_street then envelope/point; tot_assessed_value (land/improv) + owner + legal_desc + latest_sale_price/date + deedbook/page + plat_map.
- Smoke: 812 W 4th St → assessed $233,400, owner Hawks Abigail & Asa, sale $236,861 / 2026-12-01. Douglas + Vanderburgh re-smoked green.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-11 — Ottawa County OH Auditor adapter

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupOttawaOh` Appraised_Total_100 + Consideration + Current_Tax; Ottawa-before-Lucas routing (lng overlap) |

### Data-sourcing methods
- Ottawa `AGS_ottawa_co_oh_GISMap` MapServer/76 Parcels — Location_Address then envelope/point; Appraised_Total_100 (land/impr) + Taxable_Total_100 + Current_Tax + Consideration/Date_Conveyed + Owner_Contact_Name + Legal_Description + Auditor_Link.
- Smoke: 2209 N Reiman Rd (Genoa) → appraised $218,360, sale $330,000 / 2026-09-09, tax ~$4,093. Lucas Toledo + Douglas re-smoked green.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-11 — Rock County WI Tax Parcel Layer adapter

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupRockWi` TOTAL_VALUE + owner/legal; Rock-before-Dane routing; Court-street address parse (avoid COURT→CT strip) |

### Data-sourcing methods
- Rock `Tax_Parcel_Layer` FeatureServer/26 — LP_ADDNUM+LP_STREETNAME then envelope (TOTAL_VALUE>0 + LP_ADDNUM filter); TOTAL_LAND/TOTAL_IMP + FIRST/LAST_NAME + LEGALDESC01 + URL taxsearch.
- Sale $ not on extract. Smoke: 3012 W Court St Janesville → $294,700, owner RYAN P MULLEN, year 2026. Douglas re-smoked green.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-11 — Wood County OH Vision Parcels adapter

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupWoodOh` Total_Land+Total_Improved + Transfer_Price; Wood-before-Lucas routing (Perrysburg overlap) |

### Data-sourcing methods
- Wood `Services_for_Web_Apps/Vision_Parcels` MapServer/0 — Street_Number+Street_Name then envelope/point; Total_Land/Improved + Owner_Name + Legal_Description + Transfer_Price/Sale_Date.
- Smoke: 904 Alberta, Bowling Green → market $263,300, sale $335,000 / 2025-05-16, owner RAPP. Lucas + Douglas re-smoked green.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-11 — Butler OH + Montgomery OH + Allen IN + Washoe NV + Waukesha WI adapters

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupButlerOh` VCurYr/MKTVCurYr+PRICE; `lookupMontgomeryOh` CAMA APPRTOTAL+SALE; `lookupAllenIn` Total_Value+Sales_Price; `lookupWashoeNv` TOTALAPR+SALEPRICE; `lookupWaukeshaWi` CNTASSDVALUE; Oracle `dd-MMM-yy` sale-date parse; routing before Hamilton/Greene/Clark/Marion/Milwaukee |

### Data-sourcing methods
- Butler `basemap_wgs84` MapServer/1 — ADRNO+ADRSTR / LOCATION then envelope; VCurYr/MKTVCurYr + PRICE/SALEDT + OWNER + LEGAL*.
- Montgomery Auditor CAMA MapServer/15 (non-spatial) — PARLOC address; APPRTOTAL/ASSDTOTAL + SALE_PRICE/SALE_DATE/SALE_OLDOWN + OWNER_NAME1 + LEGAL* (polygon join layer 7 timeout-prone).
- Allen AC_Parcel_iMap FeatureServer/20 — PropertyAddress1 then envelope; Total_Value + Sales_Price/Sale_Date + OwnerofRecord + Legal_Description.
- WashoeGIS Parcels FeatureServer/0 — STREETNUM+STREET / FullAddress then envelope; TOTALAPR/TOTALASS + SALEPRICE/SALEDATE + FIRSTNAME/LASTNAME.
- Waukesha Web_Tax_Parcel FeatureServer/2 — SITEADRESS then envelope; CNTASSDVALUE/ESTFMKVALUE + OWNERNAMEFULL (sale $ not on extract).

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-11 — Mahoning OH + Kent MI adapters

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupMahoningOh` TOTALMARKET+SALEAMOUNT (outFields=* quirk); `lookupKentMi` SEVTRIBUNAL1 (+2× market headline); routing before Trumbull/Wayne |

### Data-sourcing methods
- Mahoning PUBLIC_WEBSITE_CADASTRAL MapServer/2 — MVP_ADDRESS then envelope; TOTALMARKET/MARKETLAND/MARKETIMPR + SALEAMOUNT/SALEDATE + OWNNAME* + LEGAL. Named outFields rejected by server.
- Kent via Grand Rapids Cityworks MapServer/13 — PROPADDRESSNUMBER+PROPADDSTREET then envelope; SEVTRIBUNAL1/TAXABLETRIBUNAL1 + OWNERNAME1 + LEGAL_DESC (sale $ not on extract).

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-11 — Greenville SC + Pima AZ adapters

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupGreenvilleSc` FAIRMKTVAL+SLPRICE; `lookupPimaAz` FCV+MAIL1/LEGAL; SC Greenville-before-Charleston routing; Pima-before-Maricopa |

### Data-sourcing methods
- Greenville_Base MapServer/37 Tax Parcel — STRNUM+LOCATE then envelope; FAIRMKTVAL/TAXMKTVAL + SLPRICE/DEEDDATE + OWNAM1/POWNNM + DESCR + CUBOOK/CUPAGE + TOTTAX.
- Pima GISOpenData LandRecords MapServer/12 Parcels-Regional — ADDRESS_OL then envelope; FCV + MAIL1 owner + LEGAL1–5 (sale $ not on extract).

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-11 — Plains/metro deepen: Linn IA, Sarpy NE, Sheboygan WI, Racine WI, Genesee MI, St. Louis County MO

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupLinnIa` ValueTotal+TaxNet+OwnerDeed; `lookupSarpyNe` CNTASSDVAL+TOTCNTTXOD; `lookupSheboyganWi` FMVAL; `lookupRacineWi` FAIRMKTVAL+CNTASSDVAL; `lookupGeneseeMi` SEV (+2× market); `lookupStlcoMo` TOTAPVAL+TOTASSMT; routing before Polk/Douglas/Milwaukee/Detroit/Jackson |

### Data-sourcing methods
- Linn IA RealEstateParcel FeatureServer — SitusAddress then envelope; ValueTotal/ValueAssessedTotal/ValueTaxableTotal + TaxNet + OwnerDeed + LegalDescription + RecorderBook/Page/Date (sale $ not published).
- Sarpy NE LandRecordsSearch MapServer/5 Tax Parcels — SITEADDRESS then envelope; CNTASSDVAL/CNTTXBLVAL + TOTCNTTXOD + OWNERNME1 + PRPRTYDSCRP (sale $ not on extract).
- Sheboygan WI ParcelsOD FeatureServer — SITEADDRESS then envelope; FMVAL + OWNERNME1 + CNVYNAME (sale $ not on extract).
- Racine WI DataPortal Parcels MapServer/0 — SITEADDRESS then envelope; FAIRMKTVAL + CNTASSDVAL + TOTCNTTXOD + OWNERNME1 + PRPRTYDSCRP (sale $ not on extract).
- Genesee MI Parcels2025County FeatureServer — PropNum+PropStreet then envelope; SEV/Assessment + OwnName + PropComb (sale $ not on extract; educational true-cash ≈ 2× SEV).
- St. Louis County MO Pardata_JurisFeb2024 FeatureServer/5 — PROP_ADRNU+PROP_ADD then envelope; TOTAPVAL/TOTASSMT + OWNER_NAME + LEGAL (sale consideration not published).

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Prefer envelope + attribute over point on large shared layers; Sarpy routes before Douglas; Sheboygan/Racine before Milwaukee metro cluster; Genesee before Wayne; St. Louis County before Jackson MO catch-all.

## 2026-12-11 — Plains/metro deepen II: Peoria IL, Scott/Story IA, Ottawa/Kalamazoo MI, Fond du Lac WI

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupPeoriaIl` total_assessed_value; `lookupScottIa` TotVal+SalePrice; `lookupStoryIa` AssessedTotalValue; `lookupOttawaMi` SEVValue (+2×); `lookupKalamazooMi` SAR1_MBOR (+2×); `lookupFondDuLacWi` TOTAL_VAL; routing before DuPage/Polk/Kent/Milwaukee |

### Data-sourcing methods
- Peoria IL Tax_Parcels FeatureServer/5 — HOUSE_+STREET then envelope; total_assessed_value + land/improvements + owner_name + LEGAL (sale $ not on extract).
- Scott IA Cadastral FeatureServer/3 — PropertyAddress then envelope; TotVal + SalePrice/SaleDate + DeedHold + LegalDesc* (sale consideration published).
- Story IA parcels MapServer — FullSitus then envelope; AssessedTotalValue/FullTotalValue + NetTaxes + OwnerName + Legal + DeededBook/Page/Date (sale $ not published).
- Ottawa MI ParcelsPublic FeatureServer — AddressNumber+StreetName then envelope; SEVValue/AssessedValue + OwnerName + LegalDesc (educational true-cash ≈ 2× SEV).
- Kalamazoo MI Parcels_2025 FeatureServer/11 — PSSNUMBER+PSSSTREET then envelope; SAR1_MBOR + TAX + ONERNAME1 + legaldesc (educational true-cash ≈ 2×).
- Fond du Lac WI Parcels_Hub FeatureServer — ST_NUMBER+ST_NAME then envelope; TOTAL_VAL + OWN_FULL + DESC_ (sale $ not on extract).

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Prefer envelope + attribute; Scott IA is a sale-history deepen for Quad Cities.

## 2026-12-11 — WI statewide parcels deepen + Riley KS

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupWisconsinStatewide` CONAME-filtered V1200 statewide extract; metro routing for Brown/Outagamie/Winnebago/Eau Claire/La Crosse/Portage/Marathon + remaining-WI fallback; `lookupRileyKs` TotalVal18 |

### Data-sourcing methods
- Wisconsin_Statewide_Parcels_DB FeatureServer/0 (V1200_WisconsinParcels_2026) — ADDNUM+STREETNAME with `UPPER(CONAME)=…` then envelope; ESTFMKVALUE + CNTASSDVALUE + LNDVALUE/IMPVALUE + NETPRPTA + OWNERNME1. Sale $ not on extract. Dedicated Milwaukee/Waukesha/Dane/Rock/Sheboygan/Racine/Fond du Lac adapters remain preferred when routed first.
- Riley County KS Parcels FeatureServer — Property_A then envelope; TotalVal18/LandVal18/BldgVal18 + Party_Name + Legal_Desc (2018 roll fields on this public extract; sale $ not published).

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Prefer envelope + CONAME attribute filter on the large statewide WI layer.

## 2026-12-11 — Plains/metro deepen III: Macomb MI, Rock Island IL, St. Joseph IN, Billings MT

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupMacombMi` mborsev_0 (+2×); `lookupRockIslandIl` EMV+net_sale_p; `lookupStJosephIn` REALLANDVA+REALIMPROV+SALESPRICE; `lookupBillingsMt` TotalValue; routing before Wayne/DuPage/Allen/MT cadastral |

### Data-sourcing methods
- Macomb MI Tax Parcels FeatureServer/10 — propstreetcombined/ADDRESS then envelope; mborsev_0/mbortax + ownername1 + LEGAL (educational true-cash ≈ 2× SEV; sale $ not on extract).
- Rock Island IL Parcels_Online5 FeatureServer — site_addre then envelope; EMV/EAV + net_sale_p/gross_sale/date_of_sa + owner1_nam + legal (sale consideration published).
- St. Joseph IN South Bend LandRecords/Parcels MapServer/1 — PROP_ADDR then envelope; REALLANDVA+REALIMPROV + SALESPRICE/SALEDATE + OWNERNAME + LEGALDESC.
- Billings / Yellowstone MT Billings_Parcels_FP FeatureServer — AddressLin then envelope; TotalValue + owner + legal (sale $ not on extract). Prefer before statewide Montana cadastral.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Prefer envelope + attribute; Macomb before Wayne/Detroit; Rock Island before Peoria/DuPage; St. Joseph before Allen/Marion; Billings before MT statewide.

## 2026-12-11 — Plains/metro deepen IV: Johnson KS, Lancaster NE, Pennington SD

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupJohnsonKs` CNTASSDVAL; `lookupLancasterNe` CNTASSDVAL+OWNERNME1; `lookupPenningtonSd` ValueTotal+Grantee*; routing before Shawnee KS / Douglas NE / Minnehaha SD |

### Data-sourcing methods
- Johnson County KS AIMS ParcelValue FeatureServer — SITEADDRESS then envelope/point; CNTASSDVAL (owner/sale not on extract). Note: layer native SR is KS State Plane; WGS84 spatial hits are unreliable — address match is primary.
- Lancaster County NE (Lincoln) TaxParcels FeatureServer — SITEADDRESS then envelope; CNTASSDVAL/CNTTXBLVAL + OWNERNME1 + PRPRTYDSCRP (sale $ not on extract).
- Pennington County SD / Rapid City OpenData TaxParcels FeatureServer — PropAddress then envelope; ValueTotal/ValueLand/ValueNAStructure + Grantee* owner + LegalDescription + deed book/page (sale $ not on extract).

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Prefer envelope + attribute; Johnson before Sedgwick/Shawnee KS fallback; Lancaster before Douglas; Pennington before Minnehaha SD catch-all.

## 2026-12-11 — Plains/metro deepen V: Washington OR + Weber UT

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupWashingtonOr` TOTALVAL+SALEPRICE; `lookupWeberUt` TOT_MARKET; routing before Multnomah/Clackamas and Salt Lake/LIR |

### Data-sourcing methods
- Washington County OR Urban_Services_Framework Taxlots FeatureServer/151 — SITESTRNO+SITEADDR then envelope; TOTALVAL/LANDVAL/BLDGVAL + SALEPRICE/SALEDATE + OWNERNAME + LEGAL_DESCRIPTION.
- Weber County UT Assessor Assessed_Values_Map_2026 FeatureServer — PROP_STREET then envelope; TOT_MARKET/TOT_TAXABLE + NAME_ONE (sale $ not on extract). Prefer before Utah AGRC LIR fallback.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Prefer envelope + attribute; Washington OR west-metro before Multnomah catch; Weber deepen before statewide UT LIR.

## 2026-12-12 — Plains/metro deepen VI: Tulsa OK, Douglas KS, Spokane County WA

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupTulsaOk` TotalAcctValue+SalePrice; `lookupDouglasKs` Orion situs/owner + TotalValue Joinpin join; `lookupSpokaneWa` countywide assessed_amt; routing before OKC/Shawnee KS/Spokane Valley remainder |

### Data-sourcing methods
- Tulsa County OK INCOG Parcels_TulsaCo FeatureServer — PropertyAddress then envelope; TotalAcctValue/TaxableValue + SalePrice/SaleDate + Owner + Legal.
- Douglas County KS OrionCustomLayers MapServer/0 (situs/owner1/legal) joined to MapServer/18 TotalValue via Joinpin (sale $ not on extract).
- Spokane County WA AGO Parcels FeatureServer — site_address then envelope; assessed_amt/taxable_amt/land_value (owner/sale not on extract). Spokane Valley city layer remains preferred when routed first.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Prefer envelope + attribute; Tulsa before Oklahoma County; Douglas KS before Sedgwick/Shawnee; Spokane County after Spokane Valley city.

## 2026-12-12 — Plains/metro deepen VII: Utah County UT + Deschutes OR

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupUtahCountyUt` MKT_CUR_VALUE via Provo FS layers 1/2; `lookupDeschutesOr` taxlot + GIS_ROLLVALUES/OWNERS/SALES joins; routing before Weber/Salt Lake/LIR and Portland-metro OR |

### Data-sourcing methods
- Utah County UT — Provo City Parcel FeatureServer/1 (Provo) + /2 (Outside Provo); SITE_HOUSE_NUM+SITE_STREET_NAME then envelope; MKT_CUR_VALUE/MKT_LAND_VALUE/MKT_IMP_VALUE + OWNER_NAME + LEGAL_DESCR (sale $ not on extract). Prefer before Utah AGRC LIR.
- Deschutes County OR Hosted/Taxlots — GIS_ASSESSOR_ACCOUNT address → taxlot; join GIS_ROLLVALUES (rmv_total/av_total), GIS_OWNERS, GIS_SALES (total_sales_price_*); geometry envelope/point fallback on Taxlots/0.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Prefer envelope + attribute; Utah County before Weber/Salt Lake; Deschutes before Washington/Multnomah OR cluster.

## 2026-12-12 — Plains/metro deepen VIII: Cache UT + Yakima WA

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupCacheUt` land/building market; `lookupYakimaWa` Property MKT_* + Party/Legal/Sales joins; routing before Utah County/LIR and WA statewide FIPS |

### Data-sourcing methods
- Cache County UT BaseMap/Parcels_Current FeatureServer — property_address then envelope; land_market_value+building_market_value + owner_name + legal (sale $ not on extract). Prefer before Utah LIR.
- Yakima County WA Assessor Taxlots — Property table SITUS_ADDR (MKT_LAND+MKT_IMPVT); optional Taxlots envelope; join Party/Legal/Sales by ASSESSOR_N. Prefer before WA statewide Current_Parcels FIPS extract.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Prefer envelope + attribute; Cache before Utah County/Weber; Yakima before statewide WA fallback.

## 2026-12-12 — Plains/metro deepen IX: Canyon ID + Snohomish WA + Cass ND

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupCanyonId` FCVTotal (address-primary State Plane); `lookupSnohomishWa` MKTTL before King; `lookupCassNd` CassNDParcels + CassSales Assessed_Val/AdjSale_Amnt before City of Fargo |

### Data-sourcing methods
- Canyon County ID Horrocks ROE Parcels FeatureServer/2 — SiteNum+SiteStreet / SiteAddres (WGS84 envelope unreliable on Idaho State Plane); Parcel_Admin_FCVLand+FCVImp+FCVTotal + OwnerName + Legal (sale $ not on extract). Prefer before Ada County.
- Snohomish County WA Tax_Parcels MapServer — SITUSHOUSE+SITUSSTRT then envelope (STATUS=A); MKTTL/MKLND/MKIMP + TVR + TAXPRNAME (sale $ not on extract). Routed before King County (northern bbox overlap).
- Cass County ND CassNDParcels FeatureServer + Public/CassSales MapServer — PropertyAddress prefix (preserves N/S/E/W grids) then envelope; Assessed_Val + AdjSale_Amnt/Sale_Date/Grantor/Grantee by PARCELID. Prefer for West Fargo/county remainder; City of Fargo layer remains for Fargo city.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Prefer envelope + attribute; Canyon address-primary; Snohomish before King; Cass before Fargo city.

## 2026-12-12 — Plains/metro deepen X: Missoula MT + Benton OR

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupMissoulaMt` DNRC COUNTYCD=4 → StateCadastral geocode→taxid → Finance market_2026/tax; `lookupBentonOr` TaxlotOwners + Appraisal Sales; routing before statewide MT / Marion OR |

### Data-sourcing methods
- Missoula County MT — Montana DNRC cadastral (COUNTYCD=4) for situs/owner/PARCELID; Missoula StateCadastral geocode→taxid; Finance AllTaxesOperational market_2026/taxable_2026/tax_2026 (land/impr_2026 often null on extract). Prefer before statewide MT cadastral.
- Benton County OR — Public/TaxlotOwners FeatureServer (Situs_Addr1 + Party_Name); Public/Appraisal MapServer Sales by MapTaxlot (SALE_PRICE/DATE_SALE/DEED). Assessed RMV not published on this public extract.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Prefer envelope + attribute; Missoula before MT statewide; Benton before Marion Salem cluster.

## 2026-12-12 — Plains/metro deepen XI: Josephine OR + Lake IL

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupJosephineOr` RMV+ASSD+sale; `lookupLakeIl` assess_total_assyr (+ sale_amt*); Lake address parser preserves NORTH/SOUTH street names; routing before Marion/Cook clusters |

### Data-sourcing methods
- Josephine County OR Assessor_Taxlots FeatureServer — SITUS then envelope; RMV/APPR_VALUE/ASSD_VALUE/LAND_MKT/IMP_VALUE + SALE_PRICE/SALE_DATE + NAME + Taxes.
- Lake County IL GISMapping/WABParcels MapServer/12 — situs_addr_line_1 then envelope; assess_total/land/bldg_assyr (+ taxyr) + sale_amt1/2 + sale_date1/2 + taxpayer_name. IL assessed ≈ 1/3 market (disclosed). Prefer before Cook northern bbox.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Prefer envelope + attribute; Josephine southern OR; Lake IL before Cook.

## 2026-12-12 — Plains/metro deepen XII: Lane OR + Nez Perce ID

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupLaneOr` Eugene RLID totval + AT sales join; `lookupNezPerceId` Idaho Public_Idaho_Parcels_ VAL_TOTAL filtered to Nez Perce; OR Lane + ID Nez Perce routing |

### Data-sourcing methods
- Lane County OR via Eugene gis.eugene-or.gov PDDTaxlots FeatureServer — address then envelope; totval / landval / impval / aav + owner + situs. Related AT AddressParcelSales for last sale when parcel joins.
- Nez Perce County ID via statewide Idaho Public Parcels FeatureServer (county filter) — PARCEL_ID + VAL_TOTAL + OWNER_NAME + situs; Twin Falls dedicated FS unavailable / statewide lacks Twin Falls coverage so Nez Perce used as northern ID VAL_TOTAL path.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Prefer envelope + attribute; Lane before Marion Salem cluster; Nez Perce before Ada fallback.

## 2026-12-12 — Plains/metro deepen XIII: Jackson OR + Gallatin/Flathead MT

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupJacksonOr` Taxlots2 LANDRMV+IMPRMV; shared `lookupMontanaDnrcCounty` + `lookupGallatinMt` (COUNTYCD=6) / `lookupFlatheadMt` (COUNTYCD=7); OR Jackson + MT Gallatin/Flathead routing |

### Data-sourcing methods
- Jackson County OR jcportal Property/Taxlots2 FeatureServer/1 — SITEADD / ADDRESSNUM+STREETNAME then point (State Plane 6827 address-primary); LANDRMV+IMPRMV as RMV, ASSESSEDVALUE, FEEOWNER.
- Gallatin (Bozeman) + Flathead (Kalispell) via Montana DNRC DNRALL/Cadastral FeatureServer — COUNTYCD filter + AddressLine1 then envelope; TotalValue / TotalLandValue / TotalBuildingValue + OwnerName + LegalDescriptionShort. Prefer before statewide MT cadastral / Missoula.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Prefer envelope + attribute; Jackson before Josephine; Gallatin/Flathead before Missoula statewide fallback.

## 2026-12-12 — Plains/metro deepen XIV: Cascade MT + Gooding ID

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupCascadeMt` DNRC COUNTYCD=2; `lookupGoodingId` Idaho Public VAL_TOTAL; MT Cascade + ID Gooding routing |

### Data-sourcing methods
- Cascade County MT (Great Falls) — DNRC DNRALL/Cadastral COUNTYCD=2 AddressLine1 then envelope; TotalValue + OwnerName (reuses shared Montana DNRC helper).
- Gooding County ID (Wendell / Hagerman / Bliss) — Idaho Public_Idaho_Parcels_ County='Gooding' VAL_TOTAL; Twin Falls dedicated FS unavailable so Magic Valley coverage via Gooding.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Cascade before Missoula/statewide MT; Gooding before Ada ID fallback.

## 2026-12-12 — Plains/metro deepen XV: Lewis & Clark / Silver Bow MT + Valley / Washington ID

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupLewisClarkMt` (COUNTYCD=5), `lookupSilverBowMt` (COUNTYCD=1); shared `lookupIdahoPublicCounty` + `lookupValleyId` / `lookupWashingtonId`; MT + ID routing |

### Data-sourcing methods
- Lewis and Clark (Helena) + Silver Bow (Butte) — DNRC DNRALL/Cadastral COUNTYCD filters with AddressLine1 then envelope; TotalValue + OwnerName via shared Montana DNRC helper.
- Valley (McCall) + Washington (Weiser) ID — Idaho Public_Idaho_Parcels_ County filter VAL_TOTAL via shared Idaho Public county helper (SITE_ADD then envelope).

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Prefer county-filtered DNRC/Idaho Public before statewide Ada/MT fallbacks.

## 2026-12-12 — Plains/metro deepen XVI: Ravalli/Park/Lake MT + Teton ID

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupRavalliMt` (13), `lookupParkMt` (49), `lookupLakeMt` (15); `lookupTetonId` via Idaho Public helper; MT + ID routing |

### Data-sourcing methods
- Ravalli (Hamilton), Park (Livingston), Lake (Polson) — DNRC DNRALL/Cadastral COUNTYCD filters + AddressLine1/envelope; TotalValue + OwnerName.
- Teton County ID (Driggs / Victor) — Idaho Public_Idaho_Parcels_ County='Teton' VAL_TOTAL via shared Idaho Public county helper.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Ravalli/Park/Lake before Missoula/statewide MT; Teton before Ada ID fallback.

## 2026-12-12 — Plains/metro deepen XVII: Bear Lake ID

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupBearLakeId` via Idaho Public helper; ID Bear Lake routing (Montpelier / Paris / Georgetown / Fish Haven) |

### Data-sourcing methods
- Bear Lake County ID — Idaho Public_Idaho_Parcels_ County='Bear Lake' VAL_TOTAL (SITE_ADD then envelope).

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Bear Lake before Ada ID fallback.

## 2026-12-12 — Plains/metro deepen XVIII: Madison/Glacier/Hill/Deer Lodge MT + Lincoln ID

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupMadisonMt` (25), `lookupGlacierMt` (38), `lookupHillMt` (12), `lookupDeerLodgeMt` (30); `lookupLincolnId` via Idaho Public; MT + ID routing |

### Data-sourcing methods
- Madison (Ennis), Glacier (Cut Bank), Hill (Havre), Deer Lodge (Anaconda) — DNRC DNRALL/Cadastral COUNTYCD filters + AddressLine1/envelope; TotalValue + OwnerName.
- Lincoln County ID (Shoshone / Dietrich / Richfield) — Idaho Public_Idaho_Parcels_ County='Lincoln' VAL_TOTAL.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- County-filtered DNRC/Idaho Public before statewide fallbacks.

## 2026-12-12 — Plains/metro deepen XIX: Johnson IA + Beaverhead/Powell MT

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupJohnsonIa` Assessor Land_Records TotalValue_Full + assessed/taxable + DeedDate; `lookupBeaverheadMt` (18) / `lookupPowellMt` (28); IA + MT routing |

### Data-sourcing methods
- Johnson County IA (Iowa City / Coralville / North Liberty) — Assessor/Land_Records MapServer/9 SiteAddress/HouseNumber+Street then envelope; TotalValue_Full / TotalValue_Assessed / TotalValue_Taxable + DeedHolder + DeedDate (MMDDYYYY) + legal. State Plane address-primary.
- Beaverhead (Dillon) + Powell (Deer Lodge city) — DNRC DNRALL/Cadastral COUNTYCD filters via shared Montana helper.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Johnson IA before Polk fallback; Beaverhead/Powell before Missoula/statewide MT.

## 2026-12-12 — Plains/metro deepen XX: Marshall / Mills / Dallas IA

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupMarshallIa` WebParcels assessed_value; `lookupMillsIa` Value_/DeedHold; `lookupDallasIa` AppraisedValue envelope + Sales Sale1; IA routing before Polk |

### Data-sourcing methods
- Marshall County IA WebParcels MapServer — property_address then envelope; assessed_value / taxable_value + title_owner + legal.
- Mills County IA Parcels FeatureServer — Location then envelope; Value_ + DeedHold + LegalDesc (Malvern / Glenwood / Tabor).
- Dallas County IA Assessor AppraisedValue MapServer/3 — envelope/point only (no public situs/owner); Appr_Total/Land/Dwelling; optional Sales MapServer Sale1 by ParcelPin (Waukee / Adel / Perry metro).

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Disclose Dallas situs/owner unavailable on public GIS extract.

## 2026-12-12 — Plains/metro deepen XXI: Jackson / Cedar / Muscatine IA

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupJacksonIa` value_/DEEDHOLD; `lookupCedarIa` CURR_TOTAL + HOUSENUM/ADDRESS; `lookupMuscatineIa` NetValue + SLSAMT; Cedar routed before Linn bbox |

### Data-sourcing methods
- Jackson County IA (Maquoketa) — Parcels FeatureServer location then envelope; value_ + DEEDHOLD + legal.
- Cedar County IA (Tipton / West Branch) — Cedar_County_IA_Parcels_and_Muni FeatureServer HOUSENUM+ADDRESS then envelope; CURR_TOTAL/LAND/DWELL + DEEDHOLDER.
- Muscatine County IA — MAGIC Countywide_ParcelLayers/44 HOUSENUM+ADDRESS then envelope; NetValue + SLSAMT/SLSDATE + DEEDHLDR.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Cedar city/ZIP hints before Linn envelope to avoid Lisbon/Mount Vernon misroute.

## 2026-12-12 — Plains/metro deepen XXII: Hardin / Benton / Cass IA

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupHardinIa` Assessed_Value + Net_Taxable; `lookupBentonIa` TotalValue + DEEDHOLD; `lookupCassIa` value_ + SalePrice; Benton city/ZIP before Linn bbox |

### Data-sourcing methods
- Hardin County IA (Iowa Falls / Eldora) — Schneider HardinCountyIA_WFS ADDRESS then envelope; Assessed_Value + Net_Taxable + OWNERNME1.
- Benton County IA (Vinton / Atkins) — Schneider BentonCountyIA_WFS ADDRESS then envelope; TotalValue + Land/Dwelling/Building + DEEDHOLD; routed before Linn so Atkins ZIP 52206 is not swallowed by Linn bbox.
- Cass County IA (Atlantic) — Schneider CassCountyIA_WFS location/streetnum then envelope; value_/TOTALVALUE + SalePrice/SaleDate (deedhold often blank on public extract).

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Disclose Cass owner name often unavailable on public GIS extract.

## 2026-12-12 — Plains/metro deepen XXIII: Chickasaw / Humboldt / Delaware IA

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupChickasawIa` NetAssessVal + deedhold; `lookupHumboldtIa` value_ + deedhold; `lookupDelawareIa` VALUATION + LAND/DWELLING + DEEDHOLD |

### Data-sourcing methods
- Chickasaw County IA (New Hampton / Fredericksburg / Ionia) — Schneider ChickasawCountyIA_WFS address then envelope; NetAssessVal + deedhold.
- Humboldt County IA (Dakota City / Humboldt) — Schneider HumboldtCountyIA_WFS location/streetnum then envelope; value_ + deedhold.
- Delaware County IA (Manchester) — Schneider DelawareCountyIA_WFS MapServer/2 LOCATION/STREETNUM then envelope; VALUATION + LAND/DWELLING/BUILDING + DEEDHOLD.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-12 — Plains/metro deepen XXIV: Clayton / Clinton / Butler IA

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupClaytonIa` AssessedTotalValue + SiteAddress; `lookupClintonIa` NetAssessed_Value + Sale_Price; `lookupButlerIa` ASV envelope (no situs) |

### Data-sourcing methods
- Clayton County IA (Strawberry Point / North Buena Vista) — Schneider ClaytonCountyIA_WFS SiteAddress then envelope; AssessedTotalValue + land/dwelling/building + Deedhold.
- Clinton County IA (Wheatland / Lost Nation / Delmar) — Schneider ClintonCountyIA_WFS Situs_Addr then envelope; NetAssessed_Value + Sale_Price/SALEDATE + Deed_Holder + deed book/page.
- Butler County IA (Allison / Parkersburg) — Schneider ButlerCountyIA_WFS envelope/point only (no public situs); ASV / AssdLandVal+AssdImpVal+AssdDwellVal + OwnerName + optional SalePrice.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Disclose Butler IA situs unavailable on public GIS extract.

## 2026-12-12 — Plains/metro deepen XXV: Mahaska / Harrison / Guthrie IA

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupMahaskaIa` Value + LOCATION; `lookupHarrisonIa` TOTALVAL + taxablevalue; `lookupGuthrieIa` land+dwellings+buildings sum via deedaddr1 |

### Data-sourcing methods
- Mahaska County IA (Oskaloosa / Rose Hill) — Schneider MahaskaCountyIA_WFS LOCATION/streetnum then envelope; Value + DEEDHOLD/LEGALDESC.
- Harrison County IA (Woodbine / Modale) — Schneider HarrisonCountyIA_WFS LOCATION/STREETNUM then envelope; TOTALVAL + LANDVAL/BUILDVAL/DWELLVAL + taxablevalue + DEEDHOLD.
- Guthrie County IA (Coon Rapids / Guthrie Center) — Schneider GuthrieCountyIA_WFS MapServer/1 deedaddr1 then envelope; land+dwellings+buildings component sum + deedhold (situs may be deed/mailing).

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Disclose Guthrie situs may be deed/mailing on public extract.

## 2026-12-12 — Plains/metro deepen XXVI: Lyon / Wright / Webster IA

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupLyonIa` AssessedValue; `lookupWrightIa` TOTALVALUATION string parse; `lookupWebsterIa` FullTotalValue; shared `parseMoneyish` |

### Data-sourcing methods
- Lyon County IA (Rock Rapids / Lester) — Schneider LyonCountyIA_WFS MapServer/1 Location/StreetNum then envelope; AssessedValue + deedhold/legaldesc.
- Wright County IA (Clarion / Belmond) — Schneider WrightCountyIA_WFS MapServer/2 PROPERTYADDRESS then envelope; TOTALVALUATION/LAND/BUILD/DWELLING as money strings + Deedhold.
- Webster County IA (Fort Dodge) — Schneider WebsterCountyIA_WFS MapServer/58 ADDRESS/FullSitus then envelope; FullTotalValue + DeedHold (+ ExemptValue note).

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-12 — Plains/metro deepen XXVII: Franklin / Jasper IA + Hall NE

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupFranklinIa` ASSESSED_VALUE; `lookupJasperIa` AssessedTotalValue (before Story ZIP 50208); `lookupHallNe` NE StatewideParcels County_ID=079 |

### Data-sourcing methods
- Franklin County IA (Hampton) — Schneider FranklinCountyIA_WFS MapServer/4 PRIMARY_ADDRESS/Property_A then envelope; ASSESSED_VALUE + TAXABLE_VALUE + PRIMARY_NAME.
- Jasper County IA (Newton) — Schneider JasperCountyIA_WFS MapServer/12 FullSitus then envelope; AssessedTotalValue + Land/Dwell/Bldg + DeedHold; routed before Story (ZIP 50208 was misclaimed by Story).
- Hall County NE (Grand Island / Wood River) — Nebraska StatewideParcelsExternal MapServer/0 filtered County_ID=079; Total_Assessed_Value + Land/Improvements + Sales_Value (owner not on statewide extract).

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Disclose Hall NE owner name unavailable on statewide parcel extract.

## 2026-12-12 — Plains/metro deepen XXVIII: Buffalo / Dodge / Adams NE

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | Shared `lookupNeStatewideCounty` + `queryNeStatewideByAddress`; `lookupBuffaloNe` 019; `lookupDodgeNe` 053; `lookupAdamsNe` 001; Hall refactored onto shared helper |

### Data-sourcing methods
- Buffalo County NE (Kearney / Odessa) — StatewideParcelsExternal County_ID=019; Total_Assessed_Value + Sales_Value.
- Dodge County NE (Fremont) — StatewideParcelsExternal County_ID=053; Total_Assessed_Value + Sales_Value.
- Adams County NE (Hastings) — StatewideParcelsExternal County_ID=001; Total_Assessed_Value + Sales_Value.
- Hall NE left behaviorally unchanged via shared helper.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
- Disclose NE statewide extract omits owner name.

## 2026-12-12 — Plains/metro deepen XXIX: Madison / Platte / Lincoln NE

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupMadisonNe` 119; `lookupPlatteNe` 141; `lookupLincolnNe` 111 (North Platte — not Lancaster city) via shared statewide helper |

### Data-sourcing methods
- Madison County NE (Norfolk / Battle Creek) — StatewideParcelsExternal County_ID=119.
- Platte County NE (Columbus) — StatewideParcelsExternal County_ID=141.
- Lincoln County NE (North Platte / Brady) — StatewideParcelsExternal County_ID=111; Lancaster city Lincoln remains on dedicated TaxParcels adapter (checked first).

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-12 — Plains/metro deepen XXX: Scotts Bluff / Dakota / Gage NE

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupScottsBluffNe` 157; `lookupDakotaNe` 043; `lookupGageNe` 067 via shared statewide helper |

### Data-sourcing methods
- Scotts Bluff County NE (Scottsbluff / Minatare) — StatewideParcelsExternal County_ID=157.
- Dakota County NE (South Sioux City / Emerson) — StatewideParcelsExternal County_ID=043.
- Gage County NE (Beatrice) — StatewideParcelsExternal County_ID=067.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-12 — Plains/metro deepen XXXI: Seward / York / Dawson NE

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupSewardNe` 159; `lookupYorkNe` 185; `lookupDawsonNe` 047 via shared statewide helper |

### Data-sourcing methods
- Seward County NE (Seward / Milford) — StatewideParcelsExternal County_ID=159.
- York County NE (York) — StatewideParcelsExternal County_ID=185.
- Dawson County NE (Lexington / Cozad / Gothenburg) — StatewideParcelsExternal County_ID=047.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-12 — Plains/metro deepen XXXII: Red Willow / Box Butte / Cheyenne NE

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupRedWillowNe` 145; `lookupBoxButteNe` 013; `lookupCheyenneNe` 033 via shared statewide helper |

### Data-sourcing methods
- Red Willow County NE (McCook) — StatewideParcelsExternal County_ID=145.
- Box Butte County NE (Alliance) — StatewideParcelsExternal County_ID=013.
- Cheyenne County NE (Sidney) — StatewideParcelsExternal County_ID=033.
- Saline NE deferred (sparse situs on County_ID=151 extract).

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-12 — Plains/metro deepen XXXIII: Keith / Cass / Saunders NE

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupKeithNe` 101; `lookupCassNe` 025; `lookupSaundersNe` 155 via shared statewide helper |

### Data-sourcing methods
- Keith County NE (Ogallala) — StatewideParcelsExternal County_ID=101.
- Cass County NE (Plattsmouth) — StatewideParcelsExternal County_ID=025.
- Saunders County NE (Wahoo / Ashland) — StatewideParcelsExternal County_ID=155.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-12 — Plains/metro deepen XXXIV: Phelps / Custer / Holt NE

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupPhelpsNe` 137; `lookupCusterNe` 041; `lookupHoltNe` 089 via shared statewide helper |

### Data-sourcing methods
- Phelps County NE (Holdrege) — StatewideParcelsExternal County_ID=137.
- Custer County NE (Broken Bow) — StatewideParcelsExternal County_ID=041.
- Holt County NE (O'Neill) — StatewideParcelsExternal County_ID=089.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-12 — Plains/metro deepen XXXV: Washington / Otoe / Colfax NE

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupWashingtonNe` 177; `lookupOtoeNe` 131; `lookupColfaxNe` 037 via shared statewide helper |

### Data-sourcing methods
- Washington County NE (Blair) — StatewideParcelsExternal County_ID=177.
- Otoe County NE (Nebraska City) — StatewideParcelsExternal County_ID=131.
- Colfax County NE (Schuyler) — StatewideParcelsExternal County_ID=037.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-12 — Plains/metro deepen XXXVI: Butler / Nemaha / Thayer NE

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupButlerNe` 023; `lookupNemahaNe` 127; `lookupThayerNe` 169 via shared statewide helper |

### Data-sourcing methods
- Butler County NE (David City) — StatewideParcelsExternal County_ID=023.
- Nemaha County NE (Auburn) — StatewideParcelsExternal County_ID=127.
- Thayer County NE (Hebron) — StatewideParcelsExternal County_ID=169.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-12 — Plains/metro deepen XXXVII: Jefferson / Fillmore / Nuckolls NE

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupJeffersonNe` 095; `lookupFillmoreNe` 059; `lookupNuckollsNe` 129 via shared statewide helper |

### Data-sourcing methods
- Jefferson County NE (Fairbury) — StatewideParcelsExternal County_ID=095.
- Fillmore County NE (Geneva) — StatewideParcelsExternal County_ID=059.
- Nuckolls County NE (Superior) — StatewideParcelsExternal County_ID=129.
- SD/KS public GIS hosts remain egress-blocked this turn; continue NE statewide + retry later.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-12 — Plains/metro deepen XXXVIII: Webster / Clay / Hamilton NE

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupWebsterNe` 181 (early before Adams ZIP 68970 collision); `lookupClayNe` 035; `lookupHamiltonNe` 081 |

### Data-sourcing methods
- Webster County NE (Red Cloud) — StatewideParcelsExternal County_ID=181; removed erroneous Adams ZIP 68970 claim.
- Clay County NE (Clay Center) — StatewideParcelsExternal County_ID=035.
- Hamilton County NE (Aurora) — StatewideParcelsExternal County_ID=081.
- SD/KS GIS hosts still blocked this turn.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-12 — Plains/metro deepen XXXIX: Merrick / Pierce / Dixon NE

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupMerrickNe` 121; `lookupPierceNe` 139; `lookupDixonNe` 051 via shared statewide helper |

### Data-sourcing methods
- Merrick County NE (Central City) — StatewideParcelsExternal County_ID=121.
- Pierce County NE (Pierce) — StatewideParcelsExternal County_ID=139.
- Dixon County NE (Ponca) — StatewideParcelsExternal County_ID=051.
- SD/KS GIS hosts still egress-blocked; continue NE statewide.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-12 — Plains/metro deepen XL: Antelope / Cedar / Knox NE

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupAntelopeNe` 003; `lookupCedarNe` 027; `lookupKnoxNe` 107; allow numeric township road stems in `queryNeStatewideByAddress` |

### Data-sourcing methods
- Antelope County NE (Clearwater/Neligh) — StatewideParcelsExternal County_ID=003.
- Cedar County NE (Hartington) — StatewideParcelsExternal County_ID=027.
- Knox County NE (Creighton) — StatewideParcelsExternal County_ID=107.
- Address matcher now accepts numeric NE road names (e.g. `56229 885 RD`).
- SD/KS GIS hosts still egress-blocked.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-12 — Plains/metro deepen XLI: Boone / Wayne / Cuming NE

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupBooneNe` 011; `lookupWayneNe` 179; `lookupCumingNe` 039 via shared statewide helper |

### Data-sourcing methods
- Boone County NE (Albion) — StatewideParcelsExternal County_ID=011.
- Wayne County NE (Wayne) — StatewideParcelsExternal County_ID=179.
- Cuming County NE (West Point) — StatewideParcelsExternal County_ID=039.
- SD/KS GIS hosts still egress-blocked.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-12 — Plains/metro deepen XLII: Stanton / Burt / Thurston NE

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupStantonNe` 167; `lookupBurtNe` 021; `lookupThurstonNe` 173 via shared statewide helper |

### Data-sourcing methods
- Stanton County NE (Stanton) — StatewideParcelsExternal County_ID=167.
- Burt County NE (Tekamah) — StatewideParcelsExternal County_ID=021.
- Thurston County NE (Pender) — StatewideParcelsExternal County_ID=173.
- SD/KS GIS hosts still egress-blocked.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-12 — Plains/metro deepen XLIII: Richardson / Pawnee / Johnson NE

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupRichardsonNe` 147; `lookupPawneeNe` 133; `lookupJohnsonNe` 097 via shared statewide helper |

### Data-sourcing methods
- Richardson County NE (Falls City) — StatewideParcelsExternal County_ID=147.
- Pawnee County NE (Pawnee City) — StatewideParcelsExternal County_ID=133.
- Johnson County NE (Tecumseh) — StatewideParcelsExternal County_ID=097.
- SD/KS GIS hosts still egress-blocked.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-12 — Plains/metro deepen XLIV: Polk / Nance / Howard NE

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupPolkNe` 143; `lookupNanceNe` 125; `lookupHowardNe` 093 via shared statewide helper |

### Data-sourcing methods
- Polk County NE (Osceola) — StatewideParcelsExternal County_ID=143.
- Nance County NE (Fullerton) — StatewideParcelsExternal County_ID=125.
- Howard County NE (St Paul) — StatewideParcelsExternal County_ID=093.
- SD/KS GIS hosts still egress-blocked.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-12 — Plains/metro deepen XLV: Valley / Greeley / Garfield NE

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupValleyNe` 175; `lookupGreeleyNe` 077; `lookupGarfieldNe` 071 via shared statewide helper |

### Data-sourcing methods
- Valley County NE (Ord) — StatewideParcelsExternal County_ID=175.
- Greeley County NE (Greeley) — StatewideParcelsExternal County_ID=077.
- Garfield County NE (Burwell) — StatewideParcelsExternal County_ID=071.
- SD/KS GIS hosts still egress-blocked.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-12 — Plains/metro deepen XLVI: Boyd / Cherry / Keya Paha NE

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupBoydNe` 015; `lookupCherryNe` 031; `lookupKeyaPahaNe` 103 via shared statewide helper |

### Data-sourcing methods
- Boyd County NE (Butte) — StatewideParcelsExternal County_ID=015.
- Cherry County NE (Valentine) — StatewideParcelsExternal County_ID=031.
- Keya Paha County NE (Springview) — StatewideParcelsExternal County_ID=103.
- SD/KS GIS hosts still egress-blocked.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-12 — Plains/metro deepen XLVII: Rock / Brown / Blaine NE

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupRockNe` 149; `lookupBrownNe` 017; `lookupBlaineNe` 009; match `N.0` house-number suffixes in `queryNeStatewideByAddress` |

### Data-sourcing methods
- Rock County NE (Bassett) — StatewideParcelsExternal County_ID=149.
- Brown County NE (Ainsworth) — StatewideParcelsExternal County_ID=017.
- Blaine County NE (Brewster) — StatewideParcelsExternal County_ID=009.
- Address matcher now accepts `88007.0 …` style NE house numbers.
- SD/KS GIS hosts still egress-blocked.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-12 — Plains/metro deepen XLVIII: Loup / Thomas / Hooker NE

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupLoupNe` 115; `lookupThomasNe` 171; `lookupHookerNe` 091; tighten Valley `ORD` city match so Thedford is not stolen |

### Data-sourcing methods
- Loup County NE (Taylor) — StatewideParcelsExternal County_ID=115.
- Thomas County NE (Thedford) — StatewideParcelsExternal County_ID=171.
- Hooker County NE (Mullen) — StatewideParcelsExternal County_ID=091.
- Valley Ord city hint now requires word-boundary `ORD, NE` (avoid Thedford substring).
- SD/KS GIS hosts still egress-blocked.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-12 — Plains/metro deepen XLIX: Grant / Arthur / Logan NE

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupGrantNe` 075; `lookupArthurNe` 005; `lookupLoganNe` 113 via shared statewide helper |

### Data-sourcing methods
- Grant County NE (Hyannis) — StatewideParcelsExternal County_ID=075.
- Arthur County NE (Arthur) — StatewideParcelsExternal County_ID=005.
- Logan County NE (Stapleton) — StatewideParcelsExternal County_ID=113.
- SD/KS GIS hosts still egress-blocked.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.

## 2026-12-12 — Plains/metro deepen L: McPherson / Banner / Dawes NE

### Original code
| Path | Role |
|------|------|
| `src/lib/data/parcel-tax.ts` | `lookupMcPhersonNe` 117; `lookupBannerNe` 007; `lookupDawesNe` 045 via shared statewide helper |

### Data-sourcing methods
- McPherson County NE (Tryon) — StatewideParcelsExternal County_ID=117.
- Banner County NE (Harrisburg) — StatewideParcelsExternal County_ID=007.
- Dawes County NE (Chadron) — StatewideParcelsExternal County_ID=045.
- SD/KS GIS hosts still egress-blocked.

### Premium / scoring
No formula change.

### Original design / UI decisions
- Soft-preview → lead unlock → full report unchanged; insurance educational.
