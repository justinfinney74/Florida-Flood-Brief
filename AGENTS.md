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
- PFC branding + Calendly CTA. Contact tagline: “Walk the risk with PFC”.
- Label insurance numbers as educational estimates, not quotes.
- Disclose unavailable data sources.
