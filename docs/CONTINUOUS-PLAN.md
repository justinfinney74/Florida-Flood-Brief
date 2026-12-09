# Continuous plan — Real estate flood app (PFC)

**Owner agent:** Real estate app plan (`bc-01a24b9d-f65c-746b-b133-bf9bf958232d`)  
**Justin priority queue (source of truth for his asks):** `docs/TASK-QUEUE.md` — process that file **first** on every wake. Append new voice/text asks there; work proceeds without requiring Justin on a call.  
**Rule:** Never wait for user input between steps. On every wake, read `TASK-QUEUE.md` then this file, pick the first non-`done` / non-`blocked` Justin item or plan step, execute it, update status, then either continue the next step in the same turn or re-arm the auto-advance timer before ending. Closing the Cursor app must not stop work — always leave `real-estate-plan-auto-advance` armed while any Justin queue item or plan step remains pending/in_progress.

### Standing rule — continuous nationwide upgrade mode (all 56)

Initial feature set (unified lookup: mortgage, flood, insurance, 1031, closing costs, utilities, tax/parcel, iMaps, property history) is the **baseline**, not the finish line. After those sections exist, remain in upgrade mode and expand without waiting for new asks until **all 56 markets** are covered:

- **50 US states**
- **District of Columbia (DC)**
- **All five territories (explicit, no exceptions):** Puerto Rico (**PR**), Guam (**GU**), US Virgin Islands (**VI**), American Samoa (**AS**), Northern Mariana Islands (**MP**)

### Mandate (2026-12-07) — full information parity for every market

Federal-only first-pass is **not** complete. Every one of the **56** markets must reach the **same information level**:

1. **Live county/territory assessor adapter** — public GIS returning market/just (or assessed) value for at least one flagship county/municipio; smoke + IP-LOG.
2. **Local evacuation polygons** — public ArcGIS/MapServer (or equivalent) wired in `StateConfig`; coastal/typhoon where applicable; inland/riverine/EM zones when a free public layer exists. Documented `evac: none` only after a searched public layer is confirmed absent — still queued for revisit, never permanent skip.

- **No skips:** flood polygons (where applicable), fee schedules, utilities, property history, insurance bands — plus the two parity requirements above.
- **Prioritize** by population density and flood/coastal/typhoon risk, but keep marching the full backlog (do not stop at 18 assessor / 13 local-evac markets).
- Wave pattern: register `StateConfig` → wire adapters → `enabled: true` → smoke → IP-LOG → report the landed `regionCode` **and parity delta** (assessor ✓/✗, local evac ✓/✗).
- National layers (FEMA NFHL, USGS EPQS, OpenFEMA) stay shared; state/county/territory layers are config + adapters only.
- Missing local data → temporary educational/federal fallback + disclosure; **immediately queue** the real public GIS adapter.
- **Data sourcing (Justin 2026-12-07):** **Public GIS only**. Paid parcel APIs deferred indefinitely.
- Progress reports (**Justin 2026-12-07 standing instruction**): report **every single market completion individually** as it finishes — assessor deepen, local-evac polygons, or full parity. **One market per update; never batch or summarize** multiple states/territories together. Call out the `regionCode` + what landed + parity delta, then proceed to the next market only after that report.

**Auto-advance wiring**
- Long-running Cursor **Goal** tracks this continuous objective.
- `cursor-subscriptions` timer name: `real-estate-plan-auto-advance`  
  - `once: true`, `delaySeconds`: 60 (platform minimum)  
  - Prompt instructs the agent to resume from this file.  
  - **Re-arm** that once-timer at the end of every turn while any step is still `pending` or `in_progress`.
- In-turn chaining: finish as many sequential steps as possible before ending a turn.
- **Always-on disk runner (session-independent within this Cloud Agent store):**
  - Queue/heartbeat: `/cursor/stores/self/plan-runner/` (`queue.json`, `worker.heartbeat`, `wake.json`)
  - Detached tmux worker: `npm run plan:worker:start` (session `pfc-plan-runner`)
  - On wake/reconnect: `npm run plan:resume` → requeues stale `running` jobs, restarts worker if dead, prints continue prompt
  - Status mirror: `docs/PLAN-RUNNER-STATUS.md`
  - Job types: `continue-plan`, `smoke-address`, `county-matrix`, `ping`
  - Platform note: Cursor Cloud Agent VMs are still owned by the platform; the disk queue + tmux worker survive **client logout / chat idle** while the VM/store remains. Pair with the once-timer so a new agent turn wakes if the chat goes fully idle.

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
| 23 | done | Phase 5: README ops/smoke docs linking CONTINUOUS-PLAN + OPS-CHECKLIST |
| 24 | done | Phase 5: disclose Resend/emailNotify status on unlocked brief |
| 25 | done | Phase 5: production redeploy smoke — sourceNotes live + FL/TX/NC/SC unlock green |
| 26 | done | Phase 6: show premium method line on unlocked insurance band |
| 27 | blocked | Phase 6: Cursor bind-app-secrets needs repo-scoped run; use Vercel env / OPS-CHECKLIST |
| 28 | done | Phase 6: surface soft-preview sourceNotes when claims/evac/surge unavailable |
| 29 | done | Phase 7: surface Justin phone on unlocked brief contact strip |
| 30 | done | Phase 7: README troubleshooting for CI multi-market smoke job |
| 31 | done | Phase 7: admin empty-state links to OPS-CHECKLIST for durable inbox |
| 32 | done | Phase 8: hide soft-preview sourceNotes after unlock (avoid duplicate claims note) |
| 33 | done | Phase 9: add GA/VA/MD coastal StateConfigs with verified ArcGIS evacuation polygons |
| 34 | done | Phase 9: route markets by Census state code (prefer over bbox) to avoid FL/GA collisions |
| 35 | done | Phase 9: register AL/MS disabled stubs; expand smoke-markets for GA/VA/MD |
| 36 | done | Phase 10: plan + ship nationwide educational mortgage section (15/30 fixed, ARM, FHA, VA, jumbo + example P&I) |
| 37 | done | Phase 10b: refresh rates from Freddie Mac PMMS CSV (with env overrides + fallback); educational product spreads |
| 38 | done | Phase 10c: soft-preview mortgage teaser (30/15 + as-of) from unified lookup |
| 39 | done | Phase 11: location-aware educational homeowners insurance bands by region + risk proxies + property types |
| 40 | done | Phase 11b: calibrate HOI bands toward DOI/NAIC-style public average anchors (educational blend) |
| 41 | done | Phase 11c: soft-preview HOI teaser (annual band + calibration label); full property-type table post-unlock |
| 42 | done | Phase 12: 1031 exchange step-by-step numerical walkthrough in unlocked brief |
| 43 | done | Phase 12b: vacation-home + related-party failure contrast cases on 1031 walkthrough |
| 44 | done | Phase 13a: AL coastal — Mobile Zone 1–4 (GSA CMP) + Baldwin study-area fallback; smoke Mobile/Gulf Shores |
| 45 | done | Phase 13b: enable MS via ALMS multi-layer Zone A/B/C adapter + smoke (Gulfport → zone A) |
| 46 | done | Phase 13c: enable LA via FEMA R6 HES study-area polygons + state-code routing + NOLA smoke (Phase I–III letter zones still queued) |
| 47 | done | Phase 13d: federal-only mode for remaining inland states + DC + five territories (FEMA+USGS+claims; evac=none) |
| 48 | done | Phase 14: West Coast LAST — CA CGS tsunami + OR DOGAMI OTGC-1 + WA WGS tsunami live (33-market smoke); REET polish still queued in WA notes |
| 49 | done | Phase 14b: smoke-markets for CA SF/Santa Cruz + OR Seaside + WA Ocean Shores |
| 50 | done | Phase 15: closing costs calculator (buyer+seller) driven by listing/MLS price + state fee profiles; unlocked brief section |
| 51 | done | Phase 15b: MLS_LISTING_API_URL live wiring + `/api/listing-stub` keyless exercise; 56-market educational medians + address-price fallback |
| 52 | done | Phase 16: unified address lookup UX — one search populates flood/evac, HOI, mortgage, closing costs, 1031, listing details (no separate tabs) |
| 53 | done | Phase 16b: soft-preview teaser strip listing every section that the unified lookup already computed |
| 54 | blocked | Phase 17: go-live — local full sections verified; `docs/DEPLOY-STATUS.md` written; production redeploy needs Vercel token / dashboard |
| 55 | done | Phase 18: research doc for parcel tax + iMaps sources/limitations (`docs/PARCEL-TAX-IMAP-RESEARCH.md`) |
| 56 | done | Phase 18b: parcel tax / assessor adapter types + Sarasota ParcelHosted pilot (assessed, taxable, viewer link) in unified lookup |
| 57 | done | Phase 18c: unlock UI section — tax / assessed value / tax amount + iMap deep-link beside closing costs |
| 58 | done | Phase 18d: MD iMAP + Miami-Dade + HCAD + Galveston city parcel adapters live |
| 59 | done | Phase 19: educational utility bill estimates (electric, gas, water, sewer, trash) by state + size/type in unified lookup |
| 60 | done | Phase 19b: soft-preview teaser for utilities in unified section strip |
| 61 | done | Phase 20: property history research (`docs/PROPERTY-HISTORY-RESEARCH.md`) — MLS vs deed vs PA sale fields; limitations |
| 62 | done | Phase 20b: property history section from county last-sale fields (separate from tax roll); Sarasota pilot |
| 63 | deferred | Phase 20c: MapWise / paid history APIs — **deferred indefinitely** (public GIS only); official-records deep-links still OK when free |
| 64 | done | Standing rule: continuous nationwide upgrade mode (AGENTS.md + this plan) — expand state-by-state after core brief |
| 65 | done | Phase 21: federal-only registration for remaining of **56** (50+DC+PR/GU/VI/AS/MP); deepen local adapters ongoing (AL/LA coastal enabled) |
| 66 | done | Standing rule update: end goal all 56 markets (50 states + DC + five territories PR, GU, VI, AS, MP); full section suite per market |
| 67 | done | Phase 22: legal framework — proprietary IP + liability disclaimers + Terms/Privacy (`docs/LEGAL-FRAMEWORK.md`, `/terms`, `/privacy`, section footers) |
| 68 | pending | Phase 22b: counsel review of Terms/Privacy before sale or broad launch; optional copyright/trademark filing |
| 69 | done | Phase 23: multi-hazard risk assessment — FEMA NRI tract bands (hurricane, tornado, wildfire, earthquake, hail, heat, flood companions, wind, + applicable others) for all 56 markets; hurricane enriched with local evac/surge; each hazard its own unlocked band + soft-preview chips beside flood |
| 70 | done | Phase 23b: USGS ASCE 7-22 PGA + SPC/NOAA tornado tracks (~40 km) + USDA FS WHP 2023 wildfire class overlays |
| 71 | done | Phase 24 Wave A Midwest: HOI/closing/utilities + full Wave A smokes + Detroit/Wayne public assessor; Cook County GIS blocked (timeout/500) |
| 72 | done | Phase 24b Wave B: OK/KS/NE/AR/TN/KY + inland TX profiles/smokes; DCAD Dallas + Nashville assessors; OK County GIS blocked |
| 76 | done | Phase 25: Coastal deepen — Atlantic/Gulf smoke green; handed off to West Coast (public GIS only) |
| 73 | done | Phase 24c Wave C Mountain/Southwest: CO/AZ/NV/UT/NM/ID/MT profiles + smokes; Maricopa Assessor live |
| 74 | done | Phase 24d flagships: Maricopa + OK County AGO + Denver + Clark NV APN + Allegheny/WPRDC; Cook County still timeout-blocked |
| 75 | done | Phase 24e: Wave D PA/WV/NY + Philly OPA; Wave E ND/SD/WY profiles/smokes (MT already Wave C) |
| 77 | done | Phase 24f: Cuyahoga County OH Fiscal Officer Parcel Fabric assessor (tax_market_total → Assessed Just Value headline); Cook County still blocked |
| 78 | done | Phase 24g: Marion County IN (Indy TOTALAV) + Wake County NC (TOTAL_VALUE_ASSD) public assessor adapters; Cook still blocked |
| 79 | done | Phase 24h: Hennepin MN (EMV_TOTAL) + Milwaukee WI (Fair_Mkt_Val) public assessor adapters; Cook still blocked |
| 80 | done | Phase 24i: Franklin County OH Auditor (TOTVALUEBASE / Columbus) public assessor; Cook still blocked; production still awaiting Vercel redeploy |
| 81 | done | Phase 24j: King County WA PARCEL_ADDRESS_PUB (APPRLNDVAL+APPR_IMPR → Assessed Just Value); Cook still blocked; production still awaiting Vercel redeploy |
| 82 | done | Phase 24k: Fulton County GA Tax_ParcelCurrentDigest (TotAppr → Assessed Just Value); Shelby TN Cloudflare-blocked; Cook still blocked; production still awaiting Vercel redeploy |
| 83 | done | Phase 24l: Mecklenburg County NC TaxParcel_camadata (totmarkval/totalvalue → Assessed Just Value); Cook still blocked; production still awaiting Vercel redeploy |
| 84 | done | Phase 24m: Multnomah OR Metro RLIS Taxlots (TOTALVAL → Assessed Just Value; COUNTY='M'); Travis TCAD_public lacks value fields; Cook still blocked; production still awaiting Vercel redeploy |
| 85 | done | Phase 24n: Bexar TX BCAD TotVal + **Hillsborough FL HC_Parcels JUST** live; PR CRIM parcelas connect-timeout from agent (cadastral IDs only / no assessed fields) — queued |
| 90 | done | **Full parity program (wave closed at 44/56):** remaining documented-none/VT/AS/MP parked — no active retry scans; do not invent |
| 91 | done | Parity wave: **CA full parity** — LA County roll (land+imp) + SF Assessor closed roll; CA tsunami evac already live |
| 92 | done | Parity wave: **VA Alexandria TOT_CYR** + SC Charleston ENERGOV — full parity landed earlier |
| 93 | done | Parity wave: **AL Mobile**, **MS Hinds**, **LA East Baton Rouge** assessors live — all three full parity with coastal/local evac |
| 94 | done | Parity wave: VT assessor live / evac parked; MA/NJ/CT/NY/RI/DE/SC/HI/DC/ME/NH full parity landed |
| 95 | done | Parity wave Midwest/Plains: **IL/KS/IA/NE/AR** full parity; IN/KY/MT/ND/NM/NV/OK/SD/WV documented-none (parked — no retry) |
| 97 | done | **App finish:** documented-none disclosures + empty-record handling; territory Nominatim place geocode for AS/MP; build OK; smoke **47/47** pass (incl. VT/AS/MP). Parity closed at **47/56**. |
| 98 | done | **Temporary production preview:** anonymous `vercel deploy --temporary` → https://swift-nickel-dflzm4u.tmp.now (FL Avenue A + AS Pago Pago smoked; AS emptyHints=`not published`). Claim: https://vercel.com/claim-deployment?code=f3fa6e6c-b0f2-4e69-98c0-4e5639b3f702 (~60 min). Durable Vercel prod still blocked (no CLI login). |
| 99 | done | **Durable go-live:** `LIVE_FULL_SECTIONS` on https://florida-flood-brief.vercel.app. **Re-verified 2026-12-08 ~00:37 America/Toronto:** Nashville 305 Broadway → landUse RESTURANT/CAFETERIA; premium/HOI/mortgage `applicableToParcel=false`; median comparison N/A. Anonymous temp preview expired (no CLI login). |
| 96 | done | Parity wave: **DC OTR assessor + HSEMA block-group route assignment** → full parity (disclosed); PR CRIM retry + GU/VI/AS/MP pending |
| 88 | done | Four-county audit fixes (Galveston state-token + GIS centroid; MD iMAP explicit fields; Cuyahoga valued-neighbor; Davidson Public SQ) — local 26/26 pass |
| 89 | done | Always-on plan runner: disk queue + tmux worker + resume hook (`scripts/plan-runner/*`) |
| 86 | done | Local fix pass (no deploy): FEMA NFHL retry+curl HTTP/1.1; Clark aoext_v TOTVAL÷0.35; Multnomah/Meck harden — prod Mult/Meck still `adapter not enabled` until redeploy |
| 87 | done | Eight-county triage: Marion OR OpenDataView adapter; Milwaukee zero withhold; Avenue A geocode Nominatim/lettered candidates; Mult/Meck/Fulton/King/Franklin/Hennepin tip-OK awaiting redeploy |


## Blockers log

| Date (ET) | Item | Detail |
|-----------|------|--------|
| 2026-12-06 | Optional secrets | Postgres / Mapbox / Resend / real Calendly URL not required for demo; memory-token + Census/OSM used. |
| 2026-12-06 | GitHub rename | Cursor token cannot rename old `Florida-Flood-Brief` casing; product lives at `Parcel-Flood-Check`. |
| 2026-12-06 | Vercel slug | Project still named `florida-flood-brief`; URL https://florida-flood-brief.vercel.app — rename optional. |
| 2026-12-06 | Cursor bind-app-secrets | This agent run has `repoUrl: null`, so Cursor publish secret binding is blocked; configure secrets in Vercel per OPS-CHECKLIST. |
| 2026-12-07 | Vercel go-live | Agent has no Vercel CLI credentials; cannot push https://florida-flood-brief.vercel.app. Local smoke + DEPLOY-STATUS.md + issue #1 comment used instead. |
| 2026-12-07 | LA Phase I–III zones | No verified public FeatureServer for timed Phase I/II/III letter polygons (GOHSEP PDF/Hub; LADOTD routes are lines). **Mitigated:** LA enabled on FEMA R6 HES parish study-area polygons with disclosure. |
| 2026-12-07 | AL Baldwin Zone 1–5 | Official Baldwin letter polygons are county JPG/map only; no public FeatureServer. **Mitigated:** AEMA Baldwin county footprint as disclosed study-area fallback (FEMA R4 has no public R4_HES_Boundaries twin of R6). Mobile Zone 1–4 live via AL GSA CMP. |
| 2026-12-07 | Cook County IL assessor GIS | `gis.cookcountyil.gov` times out / HTTP 500 from this agent — no verified public FeatureServer for Cook parcels yet. **Mitigated:** Midwest Wave A uses federal NFHL+NRI + educational profiles; Detroit/Wayne public parcels wired as MI flagship; Cook queued when public endpoint is stable. |
| 2026-12-07 | Puerto Rico CRIM parcels | **Geometry path parked:** `sigejp.pr.gov` `crim_feb_2025` is reachable (≈1.44M polygons; IDs/geometry only — no values). No local bulk shapefile; Productos Cartográficos token/paid. Do not re-attempt SIGEJP bulk download this session. **Valuation path (separate):** Catastro Digital portal proxy `Parcelario/Parcelas/MapServer/654` returns `LAND`/`STRUCTURE`/`TOTALVAL`/`TAXABLE` (direct REST token-required). Assessor deepen queued on portal-proxy path, not SIGEJP geometry. |
| 2026-12-07 | Maine assessor values | **Resolved:** Maine GeoLibrary Organized Towns ADB (layer 9) exposes `LAND_VAL`/`BLDG_VAL`; join from polygon layer 10 on `GEOCODE`+`MAP_BK_LOT`. Portland smoke live. |
| 2026-12-07 | New Hampshire assessor values | **Resolved:** City of Manchester `BaseMapB_WM` parcels MapServer/3 exposes `TotalValuation` / LandValuation / BuildingsImprovementsValuation (public). |
| 2026-12-07 | Oklahoma County assessor GIS | `gis.oklahomacounty.org` / `maps.oklahomacounty.org` DNS NXDOMAIN. **Resolved:** public AGO `TaxParcelsPublics_view` FeatureServer (`services8.arcgis.com/.../euhkr1dAJeQBIjV0`) + `okassessor.oklahomacounty.org` Property_Information MapServer/3 also reachable; adapter uses AGO view. |
| 2026-12-07 | VT local evac polygons | **Parked (not active):** exhaustive town/state/federal/university/county audit found **no** official VT evacuation-zone polygons. Keep `evac: none` + NRI/NFHL. **Resume only when** VEM/town publishes official polygons — do not invent from NFHL/dam inundation. |
| 2026-12-07 | AR local evac polygons | **Documented-none:** ADEM/GeoStor/county AGO audit found no public evacuation-zone FeatureServer (shelters/EM districts/wildfire points only). Assessor CAMP live. Keep `evac: none`; do not invent. |
| 2026-12-07 | NH local-evac deepen | **On hold:** stop further NH audit/docs this wave. Assessor Manchester live; hurricane letter zones previously documented-none. |
| 2026-12-07 | IA local evac polygons | **Documented-none:** Polk EOC FeatureServer = shelters/debris/NFHL only; Boone hazmat buffers ≠ community zones; no Genasys/HSEMD public polygons. Assessor Polk live. Keep `evac: none`; do not invent. |
| 2026-12-07 | IL local evac polygons | **Documented-none:** No community zone FeatureServer (DuPage dashboard invalid; ISU assembly points; Chicago research network; NPP routes only). Cook assessor still blocked. |
| 2026-12-07 | IN local evac polygons | **Documented-none:** No public Indy/IDHS/Genasys evacuation-zone FeatureServer. Assessor Marion live. |
| 2026-12-07 | KS local evac polygons | **Documented-none:** No KDEM/county community evacuation-zone FeatureServer (Genasys false positives only). Assessor Shawnee live. |
| 2026-12-07 | KY local evac polygons | **Documented-none:** No Louisville/Boone/statewide zone FeatureServer; EPA Applegate Superfund Evac/SIP only. Assessor Boone PVA live. |
| 2026-12-07 | DC local evac polygons | **Resolved:** DCGIS_APPS `Evacuation_Route_Map` layer 2 = census block-group → `EVAC_ID2` route assignment (not buffered lines). Wired with disclosure; route NAME resolved from Public Safety layer 8. |
| 2026-12-07 | HI assessor values | **Resolved:** Honolulu CadastralTables ASMTGIS (`landvalue`/`buildingvalue`/`tnettaxval`) via LEGDAT_ADDRESS / All_Parcels TMK join. |
| 2026-12-07 | ND Cass assessor values | Cass OpenData Tax Parcels remain value-less. **Resolved (flagship):** City of Fargo `FargoParcels` FeatureServer exposes `TotalValue` / LandValue+BldgValue. |
| 2026-12-07 | WV/KY PVA GIS | **Resolved (flagships):** Kanawha Assessor `Total_Appraised` + Boone PVA `ASSESSVALU` wired. Fayette/Jefferson KY public GIS still lack assessed-value fields (portal/subscription). |

## Current pointer

- **Repo:** https://github.com/justinfinney74/Parcel-Flood-Check  
- **Production:** https://florida-flood-brief.vercel.app  
- **Mandate:** full parity (assessor + local evac) for all **56** — federal-only is incomplete  
- **Assessor live (50 states + DC):** AK, AL, AR, AZ, CA, CO, CT, DE, FL, GA, **HI (+Honolulu ASMTGIS)**, IA, ID, IN, **KY (+Boone PVA)**, KS, LA, MA, MD, **ME (+GeoLibrary ADB)**, MI, MN, MO, MS, **MT (+DNRC)**, NC, **ND (+Fargo)**, NE, **NH (+Manchester)**, NJ, NM, NV, NY, OH, OK, OR, PA, RI, SC, **SD (+Minnehaha)**, TN, TX, UT, VA, VT, WA, WI, **WV (+Kanawha)**, **WY (+DOR 2026)** + **DC OTR**  
- **Local evac polygons (48):** all **47** full-parity markets + **MP** (PCRP tsunami).  
- **Full parity (both):** AK, AL, **AR**, **AZ**, CA, **CO**, CT, **DC**, DE, FL, GA, **GU**, **HI**, **IA**, **ID**, **IL**, **KS**, LA, MA, MD, **ME**, **MI**, **MN**, **MO**, MS, **MT**, **NE**, **NH**, **NM**, NJ, NY, NC, **OH**, OR, **PA**, **PR**, RI, SC, **TN**, TX, **UT**, VA, **VI**, WA, **WI**, **WV**, **WY** (47). MP local-evac ✓ · assessor ✗ (no property tax).  
- **Mandate outcome (user cutoff triggered 2026-12-07 ~22:34 America/Toronto):** final verification pass found **no** new clean public community/EPZ/tsunami+assessor sources for the remaining nine. Permanently **documented-none**; **ship at 47/56**. Do not invent.  
- **Permanently parked (9):** IN, KY, ND, NV, OK, SD, VT (evac); AS (evac + assessor); MP (assessor structural — no property tax; tsunami evac already live).  
- **Next:** only **step 68** (counsel review) remains pending — human-gated. Step 99 `LIVE_FULL_SECTIONS` re-checked 2026-12-08 ~01:47 America/Toronto (Broadway median/HOI N/A). Anonymous temp preview **EXPIRED** (do not refresh). **Do not re-hunt** parked documented-nones.  
- **Shipped on branch:** `cursor/landuse-eight-markets-232d` @ `587c692` — eight landUse markets + classifier `not_applicable` + CR smoke **110/110**. PR create via agent token denied (`Resource not accessible`); open from GitHub UI if desired.  
- **Persistence:** `real-estate-plan-auto-advance` — idle wake for human-gated step 68 only; never re-open remaining-9 hunts  
- **Last updated:** 2026-12-08 ~01:48 America/Toronto · durable prod LIVE · CR smoke **110/110**  
- **Temp preview:** EXPIRED — do not refresh without Vercel login  
- **Local preview:** http://127.0.0.1:3001  
- **Price display:** Assessed Just Value headlines when assessor returns just/market

## Full-parity backlog (assessor — PARKED)

**AS, MP** permanently documented-none (MP structural: no property tax). Cook IL still timeout-blocked as non-flagship; DuPage IL flagship live.

## Local-evac backlog (PARKED — FINAL PASS LOCKED)

**IN, KY, ND, NV, OK, SD, VT, AS** — permanently documented-none after final pass. **Do not retry.** Resume only if an independent new public FeatureServer appears.

## Mortgage rates (nationwide)

**Goal:** Add educational nationwide mortgage cost context to the unlocked brief (and later soft preview), covering common loan types with example P&I payments by loan amount. Label clearly as educational — not a Loan Estimate or lender quote.

**Products in scope**
- 30-year fixed, 15-year fixed
- 5/1 ARM (illustrative start rate only)
- FHA 30-year and VA 30-year (rate/P&I illustration; MIP/funding fee called out as excluded)
- Jumbo 30-year fixed

**Example principals:** $250k · $400k · $600k (P&I only; taxes/insurance/HOA excluded)

**Data approach**
1. **Now (shipped in code):** `src/lib/data/mortgage.ts` educational snapshot + `MORTGAGE_RATE_*` / `MORTGAGE_RATES_AS_OF` env overrides.
2. **Next:** Pull weekly Freddie Mac Primary Mortgage Market Survey (PMMS) for 30yr/15yr; map ARM/FHA/VA/jumbo from documented spreads or a licensed feed.
3. **Not in scope yet:** borrower credit pricing, discount points, state taxes, escrow, DTI eligibility.

**UI:** Unlocked `ReportPanel` section “Nationwide mortgage context (educational)” with rate list + payment table.

## Homeowners insurance (by address)

**Goal:** For every researched address, show educational **homeowners** (non-flood) insurance cost estimates tailored to the market and local risk signals, alongside the existing flood insurance band and nationwide mortgage context.

**What ships in the unlocked brief**
- Baseline annual band for the address’s region (FL, GA, VA, MD, NC, SC, TX coastal, …)
- Adjustments from FEMA SFHA / VE and evacuation zone letter (wind/coastal proxies)
- Property-type table: single-family, condo, townhome, manufactured
- Clear disclosure: not a binder; **flood coverage not included** (separate flood band remains)

**Data approach**
1. **Now:** heuristic in `src/lib/data/homeowners.ts` driven by `regionCode` + flood + evac.
2. **Next:** calibrate with state DOI / NAIC average premium publications; optional carrier-feed later.
3. **Out of scope for v1:** live carrier rating, roof-age APIs, claims history, credit scoring.

**Joins:** Flood brief + mortgage P&I table + HOI estimate = deal cost context for Justin’s walkthrough.

## 1031 exchanges (educational walkthrough)

**Goal:** Unlocked-brief section that walks a concrete §1031 like-kind exchange with dollar amounts and calendar dates — not abstract definitions only.

**Shipped example mechanics**
- Relinquished sale **$620,000**, costs **$37,200**, loan payoff **$240,000**, QI cash **~$342,800**, illustrated gain **~$272,800**
- Identify by **day 45 (2026-05-30)**; close replacement by **day 180 (2026-10-12)**
- Replacement **$780,000** with QI cash + new loan; contrast **$50,000 boot** recognition case
- QI requirement, eligibility (investment use), equal-or-up value/equity for full deferral

**Joins:** Flood brief + HOI estimate + mortgage P&I + 1031 walkthrough for Justin deal conversations.

## Geographic expansion roadmap

Order of market expansion (do not skip ahead of data readiness):

1. **Done — Atlantic/Gulf coastal wave:** FL, GA/VA/MD, NC/SC, TX coastal pilot, MS, LA (R6 HES), AL (Mobile Zone 1–4 + Baldwin study-area).
2. **Done — Federal-only first pass (Phase 13d / 21):** all remaining of **56** registered (FEMA NFHL + USGS + OpenFEMA; local evac=`none` until polygons exist). Multi-hazard NRI bands now apply nationwide (Phase 23).
3. **Active continuous chain (Justin 2026-12-07):** **Midwest → Coastal deepen → West Coast** as **one run**, no stops between phases. Public GIS only throughout.
4. **Midwest first (Phase 24 Wave A):** IL, OH, IN, MI, WI, MN, IA, MO — profiles, smokes, flagship public assessors.
5. **Then Coastal deepen (Phase 25):** Atlantic/Gulf already enabled; deepen remaining public GIS gaps (assessor pilots, coverage notes, smoke polish) — **not** a restart of coastal enablement.
6. **Then West Coast last (Phase 14):** CA/OR/WA local tsunami/evac/wildfire polygons + REET polish — **only after Midwest and coastal deepen**.

**Architecture rule:** add states via config + adapters only — do not rewrite the report pipeline.

## Inland states strategy (Phase 24)

**Why now:** Atlantic/Gulf coastal polygons are live. Inland markets are already *enabled* via federal-only configs + NRI, but still feel “thin” (generic HOI/closing/utilities, no local assessor, evac=none). Caller asked to develop inland next.

**Product rule for inland:** Same unified lookup as coastal — flood (NFHL), multi-hazard bands, HOI, mortgage, closing, utilities, parcel tax/iMap when adapter exists, property history, 1031. Hurricane/evac bands often correctly empty or low; **riverine flood, tornado, hail, heat, wildfire, winter** carry the diligence story.

### Prioritization (density × hazard relevance)

| Wave | Markets (state codes) | Why first | App focus |
|------|------------------------|-----------|-----------|
| **A — Midwest riverine metros** | IL, OH, IN, MI, WI, MN, IA, MO | Largest inland deal volume; Mississippi/Ohio/Great Lakes floodplains | NFHL + NRI riverine/ice/winter; Cook / Cuyahoga / Wayne assessor pilots; HOI/closing/utility profiles |
| **B — Tornado / hail belt** | OK, KS, NE, AR, TN, KY, **inland TX (DFW, Austin, and non-coastal TX)** | Severe convective risk dominates diligence vs hurricane; **DFW is inland Texas (Justin confirmed) — not coastal** | NRI tornado/hail/wind; no Harris hurricane-evac overlay inland; Oklahoma County / Davidson / Shelby / Dallas CAD assessors; inland-TX HOI (not coastal wind band) |
| **C — Mountain / Southwest** | CO, AZ, NV, UT, NM, ID | Wildfire, drought, heat, seismic fringe | NRI wildfire/heat/drought/quake; Maricopa / Denver / Clark assessors; water/utility framing |
| **D — Interior Mid-Atlantic & Northeast inland** | PA, WV, inland NY, inland VA/MD already partly coastal-configured | Population + riverine/winter | NFHL + NRI winter/landslide where rated; Philly / Allegheny assessors |
| **E — Plains / Rockies remainder** | ND, SD, MT, WY, plus leftover inland counties | Complete the 50 without skips | Keep federal+NRI; light profiles; queue assessors |

**Already coastal-configured (do not re-do as inland):** FL, GA, SC, NC, VA, MD, AL, MS, LA, and **TX Gulf coast only** (Harris / Galveston Bay pilot polygons). **Inland Texas (DFW, Austin, etc.) is Wave B — not coastal.** West Coast (CA/OR/WA) and territories stay on their own waves.

### What “covered” means for an inland state

Minimum (already true for federal-only): Census state routing · FEMA NFHL · USGS elev · OpenFEMA claims · multi-hazard NRI bands · educational HOI/mortgage/closing/utilities/1031 · disclosure that local evac is none.

Deepen checklist (Phase 24 work items):
1. **State educational profiles** — HOI base, closing transfer/title customs, EIA-style utilities (not national default).
2. **Smoke metros** — at least one address per Wave A/B/C state in `smoke-markets.mjs`.
3. **Assessor / iMap adapters** — one flagship county per wave (Cook IL, Maricopa AZ, Oklahoma County OK, Denver CO, Dallas CAD, …) **only when a free public ArcGIS/MapServer exists**. If none → skip with disclosure; do **not** fill gaps with paid parcel APIs.
4. **Hazard framing** — public layers only: FEMA NFHL, FEMA NRI, USGS, NOAA/state GIS where free. Do **not** invent inland “evac zones.” **Inland TX:** no Harris hurricane-evac / surge overlays or coastal HOI wind bands for DFW/Austin — hurricane band = NRI only + disclosure that local surge polygons are Gulf-coast-only.
5. **Coverage notes** on `StateConfig` — inland narrative (riverine/tornado/wildfire) instead of generic federal-only blurbs; TX notes must split coastal pilot vs inland DFW.

### Fit in overall plan (strict continuous chain)

```
Midwest Phase 24 Wave A (IL/OH/IN/MI/WI/MN/IA/MO)  ← done
        ↓ (no stop)
Coastal deepen Phase 25 (Atlantic/Gulf public-GIS gaps)  ← done
        ↓ (no stop)
West Coast Phase 14 (CA/OR/WA local polygons)  ← done (last geo wave)
        ↓
Inland Waves B→E backlog · hazard deepen 23b · territories · counsel (68) · Vercel (54)
```

Midwest → Coastal deepen → West Coast continuous chain is complete for local tsunami polygons. Inland B–E is the next deepen backlog unless Justin reorders.

Continuous nationwide rule still applies: no permanent skips; federal+NRI first-pass already satisfies “on the map”; Phase 24 is **quality deepen**, not first enablement.

### Resolved

- **DFW / inland TX (2026-12-07):** Justin confirmed **Dallas–Fort Worth counts as inland Texas**, not coastal. Phase 24 Wave B owns DFW/Austin/non-coastal TX. Gulf hurricane-evac polygons and coastal HOI wind bands apply only in the Harris/Galveston coastal corridor.
- **Public GIS only (2026-12-07):** Justin chose **public GIS layers as the sole data source** for flood, NRI/hazards, wildfire, and parcel/assessor work. **Paid parcel APIs deferred indefinitely** — not optional-later in Phase 24; reopen only on explicit ask.
- **West Coast after Midwest (2026-12-07):** West Coast queued behind Midwest — **not parallel**.
- **Continuous chain (2026-12-07):** Justin set full sequence **Midwest → Coastal deepen → West Coast last**, one continuous run, public GIS only.

### Open questions (do not block Wave A)

1. **Justin lead geography** — besides DFW (inland TX), which inland metros should soft-preview / Calendly framing emphasize first (Chicago, Phoenix, Denver, Nashville)?
2. **Inland “storm” UX** — keep hurricane band visible (often NRI Not Applicable / low inland) for consistency, or soft-hide non-applicable hazards inland to reduce noise?

## Closing costs (buyer + seller)

**Goal:** From the same address lookup, estimate **buyer-side** and **seller-side** closing costs using location-specific transfer taxes, recording fees, title/escrow sketches, and typical % fees. Drive math from listing/MLS price + property type when available; otherwise educational regional median (disclosed).

**Shipped shape:** `listing` + `closingCosts` on `RiskReport`; unlocked UI beside mortgage / HOI / 1031.

## Unified address lookup (Phase 16)

**Product rule:** One address input. One `/api/report` build. Soft preview → lead gate → full brief. **No separate tabs or secondary searches** for mortgage, HOI, flood/evac, 1031, closing costs, or listing details — every section is populated from that single lookup’s `RiskReport`.

**Flow**
1. User types / picks an address (Census or Mapbox suggest).
2. `buildRiskReport(address)` geocodes once, then fills FEMA, USGS, evac/surge, claims, premium, HOI, mortgage, listing, closing costs, 1031, resale.
3. Soft preview shows map + flood/elev teasers and a **section strip** of what the unified lookup already prepared.
4. Unlock returns the same stored report — all sections render in one scrollable brief.

**Do not:** add per-section search boxes, multi-step wizards, or tabbed “tools” that re-query the address.

## Justin go-live alert (Phase 17)

After production deploy of the full-section brief, run `node scripts/notify-golive.mjs https://florida-flood-brief.vercel.app` to smoke unlock, write `docs/DEPLOY-STATUS.md` (`LIVE_FULL_SECTIONS`), and email Justin via Resend when `RESEND_API_KEY` is set.

## Parcel tax records & iMaps (Phase 18)

**Goal:** Unified address lookup also pulls **county assessor** assessed/taxable value, tax history when published, tax amount when available, and **parcel GIS / iMap** context (polygon + viewer deep-link), shown with closing costs, insurance, flood, 1031, and mortgage.

**Research:** `docs/PARCEL-TAX-IMAP-RESEARCH.md` — **public ArcGIS PA layers only** (Sarasota, Miami-Dade, MD iMAP, HCAD, Galveston city GIS, NC1Map, …). Gaps stay disclosed skips. **Paid** LightBox / PropertyLayer / TexasTaxAPI / ATTOM / Regrid / etc. **deferred indefinitely** (Justin 2026-12-07).

**Implementation rule:** county adapters + normalize into `RiskReport.parcelTax` / map overlay — do not add a second search UI.

## Utility bill estimates (Phase 19)

**Goal:** Unified lookup includes educational **monthly** electricity, gas, water, sewer, and trash bands from state/regional averages, scaled by living area and property type. Disclose usage-dependence.

**Data:** EIA-style state residential electric bills (2024 Table 5A style); gas/water/sewer/trash as planning estimates (no single official national water/trash bill series). See `src/lib/data/utilities.ts`.

## Legal protection — IP + liability (Phase 22)

**Two layers baked into every section** (see `docs/LEGAL-FRAMEWORK.md`, `src/lib/legal.ts`):

1. **Proprietary IP** — content, data compilations, code, design, branding owned by Justin; copyright/ownership notices in footer, unlock gate, unlocked brief, Terms.
2. **Liability disclaimers** — educational only; public records / estimates; not professional advice; not a guarantee; **no personal liability** for Justin **or future assignees** for decisions based on the app. Applies to mortgage, insurance, flood, closing costs, utilities, tax/parcel, property history, 1031.

**Terms of Use + Privacy Policy** at `/terms` and `/privacy` — assignment clause so a buyer inherits the same disclaimed posture. Counsel review before sale (step 68).

## Property history (Phase 20)

**Goal:** Past **sales**, ownership transfers, price changes, and major recorded events — **separate from** tax/assessed-value section.

**Research:** `docs/PROPERTY-HISTORY-RESEARCH.md`

- Public PA GIS often exposes **last sale** (Sarasota) or county **All Sales** layers (e.g. Orange Co. OCPA) with book/page/grantor/grantee.
- Full chain / MLS list-price history needs clerk OR portals, MLS IDX contracts, or paid APIs (MapWise, LightBox, etc.).
- Limitations: not a title commitment; scraping consumer portals out of scope; deploy-without-keys prefers county GIS first.
