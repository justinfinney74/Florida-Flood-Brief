# Parcel tax records & iMaps research (PFC)

**Date:** 2026-12-07 (America/Toronto)  
**Goal:** From the unified address lookup, also return county assessor tax history, assessed/taxable value, tax amount, and parcel GIS / iMap context beside flood, HOI, mortgage, closing costs, and 1031.

## Architecture (planned)

- County-scoped adapters under `src/lib/regions/` (or `src/lib/data/parcel/`) — same multi-state config rule as evacuation.
- Query by lat/lng intersect first; fall back to situs address / account id when the layer supports it.
- Normalize to: parcel id, assessed value, taxable value, annual tax (if published), valuation year(s), owner (optional), acres, land use, iMap/viewer URL, source attribution.
- Soft preview teaser + unlocked section inside the **same** unified brief (no separate search).
- Disclose: public roll data; not a tax bill guarantee; millage/exemptions change annually.

## High-access public sources (no commercial key)

| Market | Source | What we can get | Limits |
|--------|--------|-----------------|--------|
| **FL – Sarasota** | [ParcelHosted FeatureServer](https://services3.arcgis.com/icrWMv7eBkctFu1f/arcgis/rest/services/ParcelHosted/FeatureServer/0) | `ACCOUNT`, `JUST`, `ASSD`, `TXBL`, `EXEMPTIONS`, `SALE_AMT`/`SALE_DATE`, beds/baths/living, `HYPERLINK`, polygon | County-only; tax **amount** may need millage × taxable or tax collector site; SR 2882 |
| **FL – Miami-Dade** | [MDC.PaParcel](https://gis.miamidade.gov/arcgis/rest/services/MD_Communications/MapServer/1) | Multi-year `ASSESSED_VAL_*`, `TOTAL_VAL_*`, `CNTY_TAXABLE_VAL_*`, folio | Strong history fields; annual tax still often separate; state-plane |
| **FL statewide sketch** | SWFWMD / other WMD parcel layers | Mixed assessed fields (`ASSD_TOT`, etc.) | Incomplete tax; not a substitute for county PA |
| **MD statewide** | [MD iMAP Property Data](https://mdgeodata.md.gov/imap/rest/services/PlanningCadastre/MD_PropertyData/MapServer/0) | Parcel points + SDAT assessment linkage (`ACCTID`, last assessed, etc.) | Excellent **iMap** branding fit; full tax history / bill amount may need SDAT deep fields or downloads; dense statewide layer |
| **GA – Fulton** | Tax_HistoricParcelInfo table + parcel viewer services | Multi-year `Assessed`, `ApprValue`, land/impr | Metro Atlanta — **not** Savannah coastal first market; Chatham/Savannah needs its own PA layer |
| **VA** | [VGIN statewide parcels](https://hub.arcgis.com/datasets/29627d7c051a47dc8ce71b4484531ab3) | Boundaries + locality + parcel id | **No tax/assessment attributes** in statewide layer — must use locality assessor (e.g. Virginia Beach) for values |
| **TX – Harris (Houston)** | [HCAD Parcels FeatureServer](https://www.gis.hctx.net/arcgishcpid/rest/services/HCAD/Parcels/FeatureServer/0) | Parcel polys, owner, appraisal attributes | Tax **rates/estimates** often need tax office or commercial TexasTaxAPI |
| **TX – Galveston** | Galveston CAD parcel MapServer | Boundaries; CAD updates ~2×/year | Attribute richness TBD per layer; tax amount separate |
| **NC** | [NC1Map_Parcels](https://services.gis.nc.gov/secure/rest/services/NC1Map_Parcels/FeatureServer) | Statewide polys/pts with ownership, acreage, **assessed value** core attrs | “Secure” REST path — egress/auth may block serverless; tax bill ≠ assessed |
| **SC / MS / AL / LA** | County PA / open data Hub (varies) | Spotty | Expect per-parish/county adapters; many HTML-only collectors |

## Commercial / paid (**deferred indefinitely** — Justin 2026-12-07)

PFC uses **public GIS only**. Do not wire paid parcel vendors unless Justin reopens spend:

- **LightBox** Historical Assessed Value API — multi-year assessed land/impr/total nationwide (key required).
- **PropertyLayer** — valuations[] history + taxes bills[] (key required).
- **TexasTaxAPI** — TX lookup by address/parcel with units, rates, estimated tax (paid).
- **ATTOM / CoreLogic (Cotality) / Regrid / BatchData / RentCast property records / MapWise** — nationwide parcel/ownership/AVM stacks (paid).

Prefer public ArcGIS county/state layers only — “deploy without keys” is the standing rule, not a temporary preference.

## iMaps / GIS mapping UX

1. Reuse existing map preview pin; optionally overlay parcel polygon GeoJSON from the assessor query (`returnGeometry=true`, outSR=4326).
2. Deep-link county iMap / PA viewer when `HYPERLINK` or a constructed viewer URL exists (Sarasota `HYPERLINK`, MD iMAP FINDER, HCAD public map).
3. Label clearly as **county GIS / iMap**, not a survey.

## Phased enablement (PFC)

1. **Pilot:** Sarasota County ParcelHosted (Justin’s core FL market) — assessed/taxable + viewer link + polygon.
2. **FL expand:** Miami-Dade (history fields) + other coastal counties with open PA FeatureServers as adapters appear.
3. **MD:** MD iMAP property points for statewide MD addresses.
4. **TX coastal:** HCAD + Galveston CAD for Houston/Galveston brief.
5. **NC:** NC1Map if serverless can reach the secure endpoint; else county fallbacks.
6. **GA/VA/SC:** county-by-county — do not assume statewide tax attributes.
7. **Federal-only / weak counties:** section status `unavailable` with disclosure (same pattern as missing evac).

## Limitations (always disclose)

- Assessor **assessed/taxable value ≠ list price** and ≠ closing-cost price driver unless we explicitly choose it.
- **Annual tax due** is often on the tax collector site, not the PA GIS layer; millage × taxable is an estimate.
- Ownership PII: prefer minimizing owner display unless product requires it; still public record.
- Layer CRS, rate limits, and schema drift are normal — adapters must field-map per county.
- No single free national assessor API with full tax history; commercial fills gaps.
