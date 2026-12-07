# Property history research (PFC)

**Date:** 2026-12-07 (America/Toronto)  
**Scope:** Past **sales**, ownership transfers, price changes, and major recorded events for an address — **separate from** assessor tax/parcel rolls (assessed value, taxable value, tax amount).

## Product placement

Part of the **unified address lookup** (`buildRiskReport`): one address → flood, HOI, mortgage, closing costs, utilities, parcel tax/iMap, **property history**, 1031. No separate search tab.

## Candidate sources

| Source class | Examples | What it can provide | Limits |
|--------------|----------|---------------------|--------|
| **County PA GIS sale fields** | Sarasota ParcelHosted `SALE_AMT` / `SALE_DATE`, OR_BOOK/OR_PAGE; Orange Co. “All Sales” MapServer (multi-row book/page/grantor/grantee) | Last or multi recorded sales + deed pointers | Coverage is **county-by-county**; last-sale-only layers common; $0/null on non-arms-length |
| **FL aggregator APIs** | MapWise (paid, PA-sourced, multi-sale fields SALE1…); Florida Property API sales (rolling / incomplete) | Statewide FL sale history without MLS | Requires API key + spend; not free deploy-without-keys |
| **Official records / clerk of court** | County OR / land records search (deed, mortgage, lien) | Ownership transfers, deed type, parties, recording date | Rarely a clean JSON API; HTML portals, CAPTCHAs, ToS; party names are PII |
| **Statewide / commercial deed APIs** | Attom, CoreLogic, LightBox, DataTree | Multi-event sale + mortgage history | **Paid keys**; licensing for display |
| **MLS / listing history** | RESO Web API, local MLS feeds, Bridge/MLS Grid | List/withdraw/price-change events, DOM, photos | **MLS membership + IDX/VOW rules**; not public; cannot scrape Realtor.com/Zillow for production |
| **Open data sale extracts** | Some counties publish annual sales CSV / Hub layers | Bulk comps / verified sales | Spotty coverage; refresh lag; address match fragile |
| **Tax roll “sale” fields** | Same as PA GIS | Often mirrors last sale | Not a substitute for title plant; not tax history |

## Recommended PFC phasing

1. **v1 (public, no key):** Surface **last sale** from county parcel adapters already queried for tax/iMap (e.g. Sarasota `SALE_AMT`/`SALE_DATE` + OR book/page + PA hyperlink). Label as “last recorded sale on assessor GIS — not a full title history.”
2. **v1.5:** County official-records deep-link (constructed search URL) for “view deeds / transfers” without scraping.
3. **v2 (optional keys):** MLS listing-history adapter when `MLS_LISTING_API_URL` supports history events; or licensed deed/sale API for multi-sale timeline.
4. **Always disclose:** Not a title commitment; not abstract of title; verify with closing attorney / title company.

## Separation from tax records

| Tax / parcel (Phase 18) | Property history (this phase) |
|-------------------------|-------------------------------|
| Assessed / taxable / just value | Sale prices over time |
| Tax amount / millage sketches | Ownership transfer events |
| iMap / polygon / account id | Deed book/page, recording dates |
| Roll year valuation | List-price changes (MLS, if licensed) |

Do **not** merge these into one UI blob — two sections in the unified brief.

## Limitations (standing)

- No free nationwide full sale-chain API comparable to a title plant.
- MLS history is contractual, not “open web.”
- Assessor last-sale ≠ complete ownership timeline; quitclaims / related-party can distort price.
- Scraping consumer portals is fragile and often ToS-prohibited — out of scope.
