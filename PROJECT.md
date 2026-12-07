# PFC — Parcel Flood Check

**Official name:** PFC (Parcel Flood Check)  
**Owner:** Justin Finney  
**Repo:** https://github.com/justinfinney74/parcel-flood-check

## What it is

A real-estate lead magnet: type a property address → soft flood-risk preview → name/email gate → full brief with Justin’s walkthrough CTA.

The brief pulls public risk context (FEMA flood zone, elevation, evacuation / surge planning where available, educational insurance band, NFIP claims sample) and labels estimates as educational — not quotes or official determinations.

## Markets

- **Live intent:** Florida statewide, plus coastal TX / NC / SC where adapters exist  
- **Later:** additional US states via region config, not a pipeline rewrite

## Stack

Next.js (App Router) + TypeScript. Runs without Postgres (memory + HMAC report tokens) and without Mapbox (Census geocode + OSM). Optional: `DATABASE_URL`, Mapbox, Resend.

## Milestones

1. **Scaffold** — repo layout, manifest, this project brief *(done)*  
2. **Funnel v1** — address search → preview → unlock → full report + admin inbox *(done on main)*  
3. **No-key deploy** — memory-token path + OSM fallback; production host on Vercel *(done)*  
4. **Multi-state** — FL core; TX coastal / NC / SC via `src/lib/regions` configs  
5. **Polish** — Justin branding, Calendly CTA, source disclosures, educational premium labeling  
6. **Ops** — durable DB for leads, optional Mapbox/email secrets, CI

## Related

Prior prototype lived under `Florida-Flood-Brief` / temporary Vercel slug `florida-flood-brief`. Product name going forward is **PFC**.

## Deploy notes

- Vercel project currently linked as `florida-flood-brief` (slug/URL: https://florida-flood-brief.vercel.app).
- The empty `hello` commit (README-only) failed Vercel Next.js build — fixed by the PFC scaffold on `main`.

## Status

**Phase 1–3 complete.** Funnel live at https://florida-flood-brief.vercel.app. Multi-market smoke OK (FL/TX/NC/SC). Unlocked brief includes Justin’s personal note + Calendly. Continuous plan steps 1–19 done. Optional Phase 4: Postgres/Mapbox/Resend/real Calendly/LA.
