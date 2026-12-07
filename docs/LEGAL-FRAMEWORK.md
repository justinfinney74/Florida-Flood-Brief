# Legal framework — IP + liability (PFC)

**Owner:** Justin  
**Product:** PFC (Parcel Flood Check)  
**Date:** 2026-12-07 (America/Toronto)

Counsel should review before sale, franchise, or broad public marketing. This doc is the product plan for protective posture baked into every section.

## Layer 1 — Proprietary intellectual property

| Asset | Protection posture |
|-------|-------------------|
| Software / source | Proprietary; copyright notice in UI + repo docs; IP-LOG for authorship record |
| Data compilations / scoring / fee tables | Trade-secret + copyright as compilations; not a claim over underlying public records |
| Design, branding, copy | Proprietary; “PFC / Parcel Flood Check” marks reserved |
| UI patterns (lead gate, unified lookup, section suite) | Documented in IP-LOG |

**UI requirements**

- Persistent footer: copyright + “All rights reserved” + link to Terms
- Terms of Use: ownership, license to use (limited, revocable), no scraping/resale of compilations, assignment survives sale
- Notices must remain if the app is assigned to a third party (buyer inherits same IP notices unless renegotiated)

## Layer 2 — Liability disclaimers (no personal exposure)

Every data surface must state clearly that information is:

1. **Educational only**
2. **Derived from public records / models** (disclose estimates)
3. **Not professional advice** (legal, tax, insurance, lending, appraisal, survey)
4. **Not a guarantee** of accuracy, completeness, or fitness
5. **No personal liability** for Justin (and for operators / **future assignees**) for decisions made using the app

**Apply to:** mortgage, HOI, flood/evac, closing costs, utilities, tax/parcel, property history, 1031, and any future section.

**Sale / assignment:** Terms must state that disclaimers and IP notices **run with the product** so a buyer inherits the same disclaimed, educational posture and Justin is not personally liable for post-assignment use (subject to counsel).

## Terms of Use (framework outline)

1. Acceptance of terms by using the app  
2. Educational purpose; no professional relationship  
3. IP ownership (Justin / successors)  
4. License: personal, non-exclusive, non-transferable use of the brief; no reverse engineering / bulk harvesting of compilations  
5. Disclaimers & limitation of liability (as above)  
6. Indemnity for misuse  
7. Third-party data sources (FEMA, USGS, counties, EIA/PMMS, etc.) — no warranty  
8. Lead/contact data use (pointer to Privacy)  
9. Assignment / sale of the application — terms bind successors  
10. Governing law / venue (counsel to set)  
11. Changes to terms  

## Privacy Policy (framework outline)

1. What we collect (name, email, phone, searched address, technical logs)  
2. Why (deliver brief, Justin follow-up, improve product, security)  
3. Sharing (email provider, hosting, Justin; no sale of leads without disclosure)  
4. Retention  
5. Rights / contact  
6. Cookies / analytics if added  
7. Children  
8. Changes; successors/assignees of the business  

## Implementation map

| Artifact | Path |
|----------|------|
| Central copy | `src/lib/legal.ts` |
| Terms page | `/terms` |
| Privacy page | `/privacy` |
| Site footer | `SiteFooter` on all pages |
| Section short disclaimer | Report sections + unlock gate |
| Plan steps | CONTINUOUS-PLAN Phase 22 |

## Not included (counsel)

- Formal copyright registration filing  
- Trademark registration  
- Insurance / E&O for Justin  
- Entity formation (LLC) recommendations — strongly advised before sale  
