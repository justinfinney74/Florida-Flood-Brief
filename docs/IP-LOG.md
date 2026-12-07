# PFC — Intellectual Property Log

**Standing rule:** Append dated entries at each meaningful milestone (feature, data adapter, scoring change, or original UI pattern). Prefer append-only; supersede formulas with new versioned sections.

**Product:** PFC (Parcel Flood Check)  
**Timezone:** America/Toronto (ET)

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

---

## 2026-12-06 — Phase 9 funnel ops (samples, resume, print, CSV)

### Original code / UI

| Path | Role |
|------|------|
| `src/lib/sample-addresses.ts` | Shared FL/TX/NC/SC demo addresses (aligned with smoke script) |
| `src/app/api/report/resume/route.ts` | Resume soft-preview from HMAC `reportToken` without unlocking |
| `src/components/FloodFunnel.tsx` | Sample chips; `sid`/`rt` URL sync; copy preview link; print button |
| `src/app/globals.css` | `@media print` rules hiding chrome; `.print-brief` ink styles |
| `src/app/admin/page.tsx` | Client CSV export of loaded leads (America/Toronto timestamps) |

### Data-sourcing methods

No new external APIs. Resume verifies existing HMAC token payload (report embedded) via `verifyReportToken`.

### Design decisions

- Shareable preview links reopen the gate, not the unlocked brief (lead still required).
- Print path is browser print CSS — no PDF dependency for MVP.

---

## 2026-12-06 — Phase 10 PFC-only branding

### Original code / UI

| Path | Role |
|------|------|
| `src/lib/pfc.ts` (replaces `justin.ts`) | Brand profile: name PFC, contactTagline “Walk the risk with PFC” |
| `src/lib/types.ts` | `PfcProfile` replaces `JustinProfile` |
| `src/lib/email.ts` | `notifyPfcLead` + `PFC_NOTIFY_EMAIL` |
| `src/components/FloodFunnel.tsx` | Contact aside + unlocked CTA use PFC tagline/copy |
| `src/app/page.tsx` | Contact headline “Walk the risk with PFC” |
| `src/app/admin/page.tsx` | “PFC · Lead inbox”; default password `pfc-flood-admin` |

### Design decisions

- Public-facing brand is **PFC only** — no personal name in UI, metadata, or product docs.
- Contact surfaces share the fixed tagline “Walk the risk with PFC”.
