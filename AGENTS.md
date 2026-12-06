# Agent rules — PFC (Parcel Flood Check)

## Product name

Official app name is **PFC** (Parcel Flood Check). Prefer that over older working titles (Florida Flood Brief, Home Flood Zone USA).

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
