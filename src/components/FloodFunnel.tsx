"use client";

import Link from "next/link";
import { type FormEvent, type ReactNode, useEffect, useMemo, useState } from "react";
import { BriefChat } from "./BriefChat";
import { BriefShareActions } from "./BriefShareActions";
import { CompareMode } from "./CompareMode";
import { MapPreview } from "./MapPreview";
import { justin } from "@/lib/justin";
import {
  COPYRIGHT_NOTICE,
  IP_SHORT,
  LIABILITY_DISCLAIMER,
  SECTION_DISCLAIMER_SHORT,
} from "@/lib/legal";
import type { GeocodeResult, RiskReport } from "@/lib/types";
import {
  STRIP_HAZARD_IDS,
  STRIP_HAZARD_LABELS,
  stripNumberForId,
} from "@/lib/strip-sections";

type UnifiedSection = {
  id: string;
  label: string;
  ready: boolean;
  /** Soft-preview empty-state hint: "not published" vs still "pending". */
  emptyHint?: string;
};

type Preview = {
  address: string;
  lat: number;
  lng: number;
  floodZoneLabel: string;
  elevationFt: number | null;
  sfha: boolean | null;
  regionCode: string;
  sourceNotes?: string[];
  unifiedSections?: UnifiedSection[];
  listingPriceUsd?: number | null;
  listingPriceSource?: string | null;
  comparisonPriceUsd?: number | null;
  comparisonPriceSource?: string | null;
  comparisonNotApplicableReason?: string | null;
  lastSalePriceUsd?: number | null;
  lastSaleDate?: string | null;
  county?: string | null;
  hazardComposite?: {
    rating: string | null;
    score: number | null;
    bandCount: number;
  } | null;
  mortgageTeaser?: {
    asOfLabel: string;
    fixed30?: number;
    fixed15?: number;
  } | null;
  mortgageNotApplicableReason?: string | null;
  homeownersTeaser?: {
    annualLowUsd: number;
    annualHighUsd: number;
    calibrationLabel?: string | null;
  } | null;
  homeownersNotApplicableReason?: string | null;
};

type Step = "search" | "preview" | "report";

export function FloodFunnel() {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<GeocodeResult[]>([]);
  const [step, setStep] = useState<Step>("search");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchId, setSearchId] = useState<string | null>(null);
  const [reportToken, setReportToken] = useState<string | null>(null);
  const [storageMode, setStorageMode] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [report, setReport] = useState<RiskReport | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [emailNotify, setEmailNotify] = useState<{ sent: boolean; reason?: string } | null>(
    null,
  );

  useEffect(() => {
    if (query.trim().length < 4) {
      setSuggestions([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/suggest?q=${encodeURIComponent(query.trim())}`);
        const data = await res.json();
        setSuggestions(data.suggestions ?? []);
      } catch {
        setSuggestions([]);
      }
    }, 280);
    return () => clearTimeout(t);
  }, [query]);

  async function runReport(address: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not build preview");
      setSearchId(data.searchId);
      setReportToken(data.reportToken ?? null);
      setStorageMode(typeof data.storage === "string" ? data.storage : null);
      setPreview(data.preview);
      setStep("preview");
      setSuggestions([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  async function unlock(e: FormEvent) {
    e.preventDefault();
    if (!searchId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          searchId,
          reportToken,
          name,
          email,
          phone: phone || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not unlock report");
      setReport(data.report);
      setEmailNotify(
        data.emailNotify && typeof data.emailNotify === "object"
          ? {
              sent: Boolean(data.emailNotify.sent),
              reason:
                typeof data.emailNotify.reason === "string"
                  ? data.emailNotify.reason
                  : undefined,
            }
          : null,
      );
      setStep("report");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unlock failed");
    } finally {
      setLoading(false);
    }
  }

  const elevLabel = useMemo(() => {
    if (preview?.elevationFt == null) return "—";
    return `${preview.elevationFt.toFixed(1)} ft`;
  }, [preview]);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 pb-20 pt-10 sm:px-6">
      <header className="anim-rise flex flex-col gap-4">
        <p className="text-sm uppercase tracking-[0.22em] text-[#2a9d8f]">
          Property diligence
        </p>
        <h1 className="font-display text-4xl leading-tight text-[#f4f7f5] sm:text-5xl md:text-6xl">
          Parcel and Property USA
        </h1>
        <p className="max-w-2xl text-lg text-[#9bb0b8]">
          One address lookup builds the full deal brief: flood and evacuation, insurance, mortgage,
          closing costs, utilities, parcel tax/iMap, property history, 1031 notes, and listing
          details — all from a single search.
        </p>
        {storageMode === "memory-token" && (
          <p className="max-w-2xl text-xs leading-relaxed text-[#9bb0b8]/90">
            Demo storage: signed report tokens (no Postgres). Unlock still works across serverless
            restarts; the admin inbox may look empty after cold starts until a database is connected.
          </p>
        )}
      </header>

      {step === "search" && (
        <section className="anim-rise-delay glass relative overflow-hidden rounded-2xl p-5 sm:p-7">
          <div className="pointer-events-none absolute inset-0 opacity-40">
            <div className="h-full w-full bg-[radial-gradient(circle_at_20%_20%,rgba(42,157,143,0.25),transparent_45%)]" />
          </div>
          <form
            className="relative flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (query.trim().length >= 5) void runReport(query.trim());
            }}
          >
            <label className="text-sm text-[#9bb0b8]" htmlFor="address">
              MLS / property address — unified lookup
            </label>
            <input
              id="address"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. 1600 Ringling Blvd, Sarasota, FL"
              className="w-full rounded-xl border border-[#e8dcc8]/20 bg-[#0b1c24] px-4 py-3 text-[#f4f7f5] outline-none ring-[#2a9d8f] placeholder:text-[#9bb0b8]/70 focus:ring-2"
              autoComplete="street-address"
            />
            <p className="text-xs leading-relaxed text-[#9bb0b8]">
              Returns flood + evacuation, insurance, mortgage, closing costs, utility estimates,
              parcel tax/iMap, property history, 1031 notes, and listing details together — not
              separate searches.
            </p>
            {suggestions.length > 0 && (
              <ul className="overflow-hidden rounded-xl border border-[#e8dcc8]/15 bg-[#0b1c24]">
                {suggestions.map((s) => {
                  const countyState = [
                    s.county
                      ? /county|parish/i.test(s.county)
                        ? s.county
                        : `${s.county} County`
                      : null,
                    s.state,
                  ]
                    .filter(Boolean)
                    .join(", ");
                  return (
                    <li key={`${s.address}-${s.lat}`}>
                      <button
                        type="button"
                        className="block w-full px-4 py-3 text-left text-sm hover:bg-[#122a34]"
                        onClick={() => {
                          setQuery(s.address);
                          void runReport(s.address);
                        }}
                      >
                        <span className="block text-[#f4f7f5]">{s.address}</span>
                        <span className="mt-0.5 block text-[11px] text-[#2a9d8f]">
                          {s.validated
                            ? `Validated · ${countyState || s.city || s.state || "match"}`
                            : `Check county/state · ${countyState || s.city || "confirm before lookup"}`}
                          {s.provider ? ` · ${s.provider}` : ""}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <button
              type="submit"
              disabled={loading || query.trim().length < 5}
              className="mt-2 inline-flex items-center justify-center rounded-xl bg-[#2a9d8f] px-5 py-3 font-medium text-[#0a151a] transition hover:bg-[#34b3a3] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? "Running unified lookup…" : "Look up this address"}
            </button>
            <p className="text-xs text-[#9bb0b8]">
              Pick a validated suggestion when possible — county/state check helps avoid
              pulling the wrong parcel from a typo.
              {!process.env.NEXT_PUBLIC_MAPBOX_TOKEN
                ? " Autocomplete uses Census when Mapbox is unset."
                : ""}
            </p>
          </form>
          <div className="mt-6">
            <CompareMode />
          </div>
        </section>
      )}

      {error && (
        <p className="rounded-xl border border-[#b23a3a]/40 bg-[#b23a3a]/10 px-4 py-3 text-sm text-[#f4f7f5]">
          {error}
        </p>
      )}

      {step !== "search" && preview && (
        <section className="anim-rise grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="glass overflow-hidden rounded-2xl">
            <MapPreview lat={preview.lat} lng={preview.lng} className="h-64 w-full sm:h-80" />
            <div className="space-y-2 p-5">
              <p className="text-xs uppercase tracking-[0.14em] text-[#2a9d8f]">
                Soft preview · {preview.regionCode}
              </p>
              <h2 className="font-display text-2xl text-[#f4f7f5]">{preview.address}</h2>
              {(() => {
                const county = previewCounty(preview);
                const hasJust =
                  preview.listingPriceSource === "assessed_just_value" &&
                  preview.listingPriceUsd != null;
                // Primary headline is always Assessed Just Value when the assessor
                // promoted listing.priceUsd — never replace with soft-preview chrome.
                const justUsd = hasJust ? preview.listingPriceUsd : null;
                return (
                  <p className="pt-1 text-base font-medium leading-snug text-[#e8dcc8]">
                    {priceLine("Assessed Just Value", justUsd, county)}
                  </p>
                );
              })()}
              <div className="grid grid-cols-2 gap-3 pt-2 text-sm sm:grid-cols-4">
                <Stat label="FEMA flood" value={preview.floodZoneLabel} />
                <Stat label="Elevation" value={elevLabel} />
                <Stat
                  label="SFHA"
                  value={preview.sfha == null ? "—" : preview.sfha ? "Yes" : "No"}
                />
                <Stat
                  label="NRI composite"
                  value={preview.hazardComposite?.rating ?? "—"}
                />
              </div>
              <div className="space-y-1 pt-2 text-sm text-[#9bb0b8]">
                {(() => {
                  const county = previewCounty(preview);
                  const hasJust =
                    preview.listingPriceSource === "assessed_just_value";
                  const secondaryUsd = hasJust
                    ? preview.comparisonPriceUsd
                    : preview.listingPriceUsd;
                  const secondarySource = hasJust
                    ? preview.comparisonPriceSource
                    : preview.listingPriceSource;
                  if (preview.comparisonNotApplicableReason) {
                    return (
                      <p>
                        <span className="text-[#e8dcc8]">
                          Educational median: not applicable (commercial parcel)
                        </span>
                        <span className="text-[#9bb0b8]/80">
                          {" "}
                          · residential comps withheld
                        </span>
                      </p>
                    );
                  }
                  if (
                    secondaryUsd == null ||
                    secondarySource === "assessed_just_value" ||
                    !secondarySource
                  ) {
                    return null;
                  }
                  const secondaryLabel =
                    secondarySource === "mls"
                      ? "MLS / listing"
                      : secondarySource === "address_parse"
                        ? "Pasted listing price"
                        : "Educational median";
                  return (
                    <p>
                      <span className="text-[#e8dcc8]">
                        {priceLine(secondaryLabel, secondaryUsd, county)}
                      </span>
                      <span className="text-[#9bb0b8]/80">
                        {" "}
                        · secondary data point only
                        {secondarySource === "regional_median"
                          ? " · residential planning median"
                          : ""}
                      </span>
                    </p>
                  );
                })()}
                {preview.lastSalePriceUsd != null &&
                  preview.lastSalePriceUsd >= 50_000 &&
                  preview.lastSalePriceUsd !== preview.listingPriceUsd && (
                    <p>
                      <span className="text-[#e8dcc8]">
                        {priceLine(
                          preview.lastSaleDate
                            ? `Assessor last sale ${preview.lastSaleDate}`
                            : "Assessor last sale",
                          preview.lastSalePriceUsd,
                          previewCounty(preview),
                        )}
                      </span>
                      <span className="text-[#9bb0b8]/80">
                        {" "}
                        · secondary data point only
                      </span>
                    </p>
                  )}
              </div>
              {preview.mortgageNotApplicableReason ? (
                <p className="pt-1 text-sm text-[#9bb0b8]">
                  Mortgage teaser:{" "}
                  <span className="text-[#e8dcc8]">not applicable (commercial parcel)</span>
                  <span className="text-[#9bb0b8]/80"> · residential P&amp;I withheld</span>
                </p>
              ) : (
                preview.mortgageTeaser?.fixed30 != null && (
                  <p className="pt-1 text-sm text-[#9bb0b8]">
                    Mortgage teaser:{" "}
                    <span className="text-[#e8dcc8]">
                      30-yr {preview.mortgageTeaser.fixed30.toFixed(2)}%
                      {preview.mortgageTeaser.fixed15 != null
                        ? ` · 15-yr ${preview.mortgageTeaser.fixed15.toFixed(2)}%`
                        : ""}
                    </span>
                    {preview.mortgageTeaser.asOfLabel
                      ? ` · ${preview.mortgageTeaser.asOfLabel}`
                      : ""}
                  </p>
                )
              )}
              {preview.homeownersNotApplicableReason ? (
                <p className="pt-1 text-sm text-[#9bb0b8]">
                  Homeowners teaser:{" "}
                  <span className="text-[#e8dcc8]">not applicable (commercial parcel)</span>
                  <span className="text-[#9bb0b8]/80"> · residential HO-3 withheld</span>
                </p>
              ) : (
                preview.homeownersTeaser?.annualLowUsd != null && (
                  <p className="pt-1 text-sm text-[#9bb0b8]">
                    Homeowners teaser:{" "}
                    <span className="text-[#e8dcc8]">
                      ${preview.homeownersTeaser.annualLowUsd.toLocaleString()}–
                      ${preview.homeownersTeaser.annualHighUsd.toLocaleString()}/yr
                    </span>
                    {preview.homeownersTeaser.calibrationLabel
                      ? ` · ${preview.homeownersTeaser.calibrationLabel}`
                      : " · educational band"}
                  </p>
                )
              )}
              {preview.unifiedSections && preview.unifiedSections.length > 0 && (
                <div className="pt-3">
                  <p className="text-xs uppercase tracking-[0.14em] text-[#2a9d8f]">
                    Prepared from this one search
                  </p>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {preview.unifiedSections.map((s, index) => (
                      <li key={s.id}>
                        <a
                          href={`#report-section-${s.id}`}
                          className={`inline-block rounded-md border px-2.5 py-1 text-xs no-underline transition hover:border-[#2a9d8f] hover:text-[#2a9d8f] ${
                            s.ready
                              ? "border-[#2a9d8f]/40 text-[#e8dcc8]"
                              : "border-[#e8dcc8]/15 text-[#9bb0b8]"
                          }`}
                          onClick={(e) => {
                            const el = document.getElementById(
                              `report-section-${s.id}`,
                            );
                            if (!el) return;
                            e.preventDefault();
                            el.scrollIntoView({
                              behavior: "smooth",
                              block: "start",
                            });
                          }}
                        >
                          {index + 1}. {s.label}
                          {s.ready ? "" : ` · ${s.emptyHint || "pending"}`}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {step === "preview" &&
                preview.sourceNotes &&
                preview.sourceNotes.length > 0 && (
                <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-[#9bb0b8]">
                  {preview.sourceNotes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {step === "preview" && (
            <div className="glass relative rounded-2xl p-5 sm:p-6">
              <div className="locked-blur space-y-3 opacity-70">
                <h3 className="font-display text-xl">Full deal brief</h3>
                <p>
                  Flood &amp; evacuation, homeowners band, mortgage examples, closing costs, 1031
                  walkthrough, listing details…
                </p>
                <div className="h-24 rounded-lg bg-[#0b1c24]/80" />
                <div className="h-16 rounded-lg bg-[#0b1c24]/80" />
              </div>
              <form
                onSubmit={unlock}
                className="absolute inset-0 flex flex-col justify-center gap-3 rounded-2xl bg-[#0b1c24]/82 p-5 backdrop-blur-sm sm:p-6"
              >
                <h3 className="font-display text-2xl text-[#f4f7f5]">Unlock your brief</h3>
                <p className="text-sm text-[#9bb0b8]">
                  Leave your name and email for follow-up — every section from this lookup opens in
                  one brief.
                </p>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Name"
                  className="rounded-xl border border-[#e8dcc8]/20 bg-[#122a34] px-3 py-2.5 outline-none focus:ring-2 focus:ring-[#2a9d8f]"
                />
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email"
                  className="rounded-xl border border-[#e8dcc8]/20 bg-[#122a34] px-3 py-2.5 outline-none focus:ring-2 focus:ring-[#2a9d8f]"
                />
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Phone (optional)"
                  className="rounded-xl border border-[#e8dcc8]/20 bg-[#122a34] px-3 py-2.5 outline-none focus:ring-2 focus:ring-[#2a9d8f]"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-xl bg-[#2a9d8f] px-4 py-3 font-medium text-[#0a151a] disabled:opacity-50"
                >
                  {loading ? "Unlocking…" : "Open full brief"}
                </button>
                <p className="text-[10px] leading-relaxed text-[#9bb0b8]">
                  By unlocking you agree this brief is educational only (not advice or a guarantee)
                  and acknowledge{" "}
                  <Link className="text-[#2a9d8f] underline-offset-2 hover:underline" href="/terms">
                    Terms
                  </Link>{" "}
                  &{" "}
                  <Link
                    className="text-[#2a9d8f] underline-offset-2 hover:underline"
                    href="/privacy"
                  >
                    Privacy
                  </Link>
                  . {IP_SHORT}
                </p>
              </form>
            </div>
          )}

          {step === "report" && report && (
            <ReportPanel
              report={report}
              emailNotify={emailNotify}
              searchId={searchId}
              reportToken={reportToken}
            />
          )}
          <button
            type="button"
            className="no-print justify-self-start text-sm text-[#2a9d8f] underline-offset-4 hover:underline lg:col-span-2"
            onClick={() => {
              setStep("search");
              setPreview(null);
              setReport(null);
              setEmailNotify(null);
              setError(null);
            }}
          >
            Check another address
          </button>
        </section>
      )}

      <aside className="anim-rise glass flex flex-col gap-4 rounded-2xl p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="max-w-2xl">
          <p className="text-xs uppercase tracking-[0.16em] text-[#2a9d8f]">Contact: PAP USA</p>
          <p className="font-display mt-2 text-xl text-[#f4f7f5]">
            Contact Parcel and Property USA
          </p>
          <p className="mt-2 text-sm leading-relaxed text-[#9bb0b8]">{justin.note}</p>
        </div>
        <a
          href={justin.calendlyUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex shrink-0 items-center justify-center rounded-xl border border-[#e8dcc8]/25 px-5 py-3 text-[#e8dcc8] transition hover:border-[#2a9d8f] hover:text-[#2a9d8f]"
        >
          Book with PAP USA
        </a>
      </aside>

      <div className="space-y-2 text-center text-xs leading-relaxed text-[#9bb0b8]/80">
        <p>{SECTION_DISCLAIMER_SHORT}</p>
        <p className="mx-auto max-w-3xl text-[10px] text-[#9bb0b8]/70">{COPYRIGHT_NOTICE}</p>
        <p>
          <Link className="text-[#2a9d8f] underline-offset-2 hover:underline" href="/terms">
            Terms
          </Link>
          {" · "}
          <Link className="text-[#2a9d8f] underline-offset-2 hover:underline" href="/privacy">
            Privacy
          </Link>
          {" · "}
          <Link className="underline" href="/admin">
            Agent inbox
          </Link>
        </p>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-[#0b1c24]/70 px-3 py-2">
      <div className="text-[11px] uppercase tracking-wide text-[#9bb0b8]">{label}</div>
      <div className="mt-1 font-medium text-[#f4f7f5]">{value}</div>
    </div>
  );
}

export function ReportPanel({
  report,
  emailNotify,
  searchId,
  reportToken,
  shareMode = false,
}: {
  report: RiskReport;
  emailNotify?: { sent: boolean; reason?: string } | null;
  searchId?: string | null;
  reportToken?: string | null;
  shareMode?: boolean;
}) {
  const county = resolveReportCounty(report);
  return (
    <div className="glass print-dossier space-y-4 rounded-2xl p-5 sm:p-6">
      <div>
        <h3 className="font-display text-2xl text-[#f4f7f5]">
          {shareMode ? "Property dossier" : "Your flood brief"}
        </h3>
        <p className="mt-1 max-w-2xl text-[10px] leading-snug tracking-wide text-[#9bb0b8]/55">
          {IP_SHORT}
        </p>
      </div>
      <BriefShareActions
        report={report}
        searchId={searchId}
        reportToken={reportToken}
      />
      {emailNotify && !emailNotify.sent && (
        <p className="rounded-lg border border-[#e8dcc8]/15 bg-[#0b1c24]/70 px-3 py-2 text-xs text-[#9bb0b8]">
          Lead saved for this session
          {emailNotify.reason ? ` — email notify skipped (${emailNotify.reason})` : ""}. Set{" "}
          <code>RESEND_API_KEY</code> when you want unlock email notify enabled.
        </p>
      )}
      {emailNotify?.sent && (
        <p className="rounded-lg border border-[#2a9d8f]/25 bg-[#0b1c24]/70 px-3 py-2 text-xs text-[#9bb0b8]">
          Unlock notification email was sent.
        </p>
      )}
      <BriefChat report={report} />
      {/* Lead: tax + property (strip #1+) */}
      {report.parcelTax && <ParcelTaxSection parcelTax={report.parcelTax} />}
      {report.propertyHistory && (
        <PropertyHistorySection propertyHistory={report.propertyHistory} county={county} />
      )}
      {report.listing && (
        <HomePriceSection
          listing={report.listing}
          parcelTax={report.parcelTax}
          county={county}
        />
      )}
      <Section
        id="report-section-premium"
        title="Educational Insurance Band"
        number={stripNumberForId("premium") ?? undefined}
        status={report.premium.status}
        statusText={
          report.premium.data?.applicableToParcel === false
            ? "not applicable"
            : undefined
        }
      >
        {!report.premium.data ||
        report.premium.data.applicableToParcel === false ||
        report.premium.status === "unavailable" ? (
          <>
            <p className="text-xs uppercase tracking-[0.14em] text-[#2a9d8f]">
              {report.premium.data?.applicableToParcel === false
                ? "Not applicable · commercial parcel"
                : "Unavailable"}
            </p>
            <p className="mt-2">
              {report.premium.note ?? report.premium.data?.occupancyNote}
            </p>
          </>
        ) : (
          <>
            <p className="text-lg text-[#e8dcc8]">
              ${report.premium.data.annualLowUsd.toLocaleString()} – $
              {report.premium.data.annualHighUsd.toLocaleString()} / year
            </p>
            <p className="mt-1 text-xs uppercase tracking-[0.14em] text-[#2a9d8f]">
              Educational estimate · not Risk Rating 2.0 · not a binder
            </p>
            <p className="mt-1 text-sm text-[#9bb0b8]">{report.premium.data.method}</p>
            <p className="text-sm text-[#9bb0b8]">{report.premium.data.disclaimer}</p>
          </>
        )}
        <SourceLine source={report.premium.source} />
      </Section>
      {report.homeowners && <HomeownersSection homeowners={report.homeowners} />}
      {report.mortgage && <MortgageSection mortgage={report.mortgage} />}
      {report.closingCosts && (
        <ClosingCostsSection closingCosts={report.closingCosts} county={county} />
      )}
      {report.utilities && <UtilitiesSection utilities={report.utilities} />}
      {report.exchange1031 && (
        <Exchange1031Section exchange1031={report.exchange1031} county={county} />
      )}
      {/* Tail: flood / storm / evacuation / multi-hazard */}
      <Section
        id="report-section-flood"
        title="FEMA Flood Zone"
        number={stripNumberForId("flood") ?? undefined}
        status={report.floodZone.status}
      >
        {report.floodZone.data ? (
          <p>
            Zone <strong>{report.floodZone.data.fldZone}</strong>
            {report.floodZone.data.zoneSubtype ? ` — ${report.floodZone.data.zoneSubtype}` : ""}.
            SFHA: {report.floodZone.data.sfha ? "Yes" : "No"}
            {report.floodZone.data.staticBfe != null
              ? `. Static BFE ~ ${report.floodZone.data.staticBfe} ft`
              : ""}
            .
          </p>
        ) : (
          <p>{report.floodZone.note}</p>
        )}
        <SourceLine source={report.floodZone.source} />
      </Section>
      <Section
        id="report-section-elevation"
        title="Elevation"
        number={stripNumberForId("elevation") ?? undefined}
        status={report.elevation.status}
      >
        {report.elevation.data ? (
          <p>
            {report.elevation.data.elevationFt.toFixed(2)} {report.elevation.data.units} (
            {report.elevation.data.datum})
          </p>
        ) : (
          <p>{report.elevation.note}</p>
        )}
        <SourceLine source={report.elevation.source} />
      </Section>
      <Section
        id="report-section-evac"
        title="Evacuation Zone"
        number={stripNumberForId("evac") ?? undefined}
        status={report.evacuation.status}
      >
        {report.evacuation.data ? (
          <p>
            Level <strong>{report.evacuation.data.level}</strong>
            {report.evacuation.data.stormCategory
              ? ` · Category ${report.evacuation.data.stormCategory}`
              : ""}
            {report.evacuation.data.surgeHeightFt != null
              ? ` · surge up to ~${report.evacuation.data.surgeHeightFt} ft`
              : ""}
          </p>
        ) : (
          <p>{report.evacuation.note}</p>
        )}
        <SourceLine source={report.evacuation.source} />
      </Section>
      <Section
        id="report-section-surge"
        title="Storm Surge"
        number={stripNumberForId("surge") ?? undefined}
        status={report.surge.status}
      >
        <p>{report.surge.data?.summary ?? report.surge.note}</p>
        <SourceLine source={report.surge.source} />
      </Section>
      {report.hazards && <MultiHazardSection hazards={report.hazards} />}
      <Section title="NFIP claims sample" status={report.claims.status}>
        {report.claims.data ? (
          <p>
            Sample of {report.claims.data.sampleSize} redacted claims
            {report.claims.data.zip ? ` in ZIP ${report.claims.data.zip}` : ""} · paid sum in sample
            ~ ${report.claims.data.totalPaidSampleUsd.toLocaleString()}. {report.claims.data.note}
          </p>
        ) : (
          <p>{report.claims.note}</p>
        )}
        <SourceLine source={report.claims.source} />
      </Section>
      <Section title="Resale / diligence note" status={report.resale.status}>
        <p>
          Severity: <strong>{report.resale.data?.severity}</strong>. {report.resale.data?.impactSummary}
        </p>
      </Section>
      {report.coverageNotes?.length > 0 && (
        <Section title={`${report.regionCode} coverage notes`} status="ok">
          <ul className="list-disc space-y-1 pl-4 text-[#9bb0b8]">
            {report.coverageNotes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </Section>
      )}
      <div className="rounded-xl border border-[#2a9d8f]/35 bg-[#0b1c24]/80 p-4">
        <p className="text-xs uppercase tracking-[0.16em] text-[#2a9d8f]">Contact: PAP USA</p>
        <p className="mt-1 font-display text-lg text-[#f4f7f5]">
          Contact Parcel and Property USA
        </p>
        <p className="mt-2 text-sm leading-relaxed text-[#f4f7f5]/90">{justin.note}</p>
        <p className="mt-3 text-xs text-[#9bb0b8]">
          {justin.title} · {justin.market}
          {justin.email ? ` · ${justin.email}` : ""}
          {justin.phone ? ` · ${justin.phone}` : ""}
        </p>
        <a
          href={justin.calendlyUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-4 inline-flex w-full items-center justify-center rounded-xl bg-[#2a9d8f] px-4 py-3 font-medium text-[#0a151a]"
        >
          Book with PAP USA
        </a>
      </div>
      <footer className="border-t border-[#e8dcc8]/10 pt-3 text-[10px] leading-relaxed text-[#9bb0b8]/60">
        <p>{LIABILITY_DISCLAIMER}</p>
        <p className="mt-2">
          <Link className="text-[#9bb0b8]/80 underline-offset-2 hover:text-[#2a9d8f] hover:underline" href="/terms">
            Terms of Use
          </Link>
          {" · "}
          <Link className="text-[#9bb0b8]/80 underline-offset-2 hover:text-[#2a9d8f] hover:underline" href="/privacy">
            Privacy Policy
          </Link>
        </p>
      </footer>
    </div>
  );
}

function MultiHazardSection({
  hazards,
}: {
  hazards: RiskReport["hazards"];
}) {
  const data = hazards.data;
  if (!data) {
    return (
      <Section
        id="report-section-hazards"
        title="Multi-Hazard Risk Assessment"
        number={stripNumberForId("hazards") ?? undefined}
        status={hazards.status}
      >
        <p>{hazards.note ?? "Hazard bands unavailable for this address."}</p>
        <SourceLine source={hazards.source} />
      </Section>
    );
  }
  const stripHazardSet = new Set<string>(STRIP_HAZARD_IDS);
  const stripBands = STRIP_HAZARD_IDS.map((hid) => {
    const band = data.bands.find((b) => b.id === hid);
    return {
      id: hid,
      label: STRIP_HAZARD_LABELS[hid],
      status: band?.status ?? "unavailable",
      band,
    };
  });
  const extraBands = data.bands.filter((b) => !stripHazardSet.has(b.id));
  return (
    <>
      <Section
        id="report-section-hazards"
        title="Multi-Hazard Risk Assessment"
        number={stripNumberForId("hazards") ?? undefined}
        status={hazards.status}
      >
        <p className="text-lg text-[#e8dcc8]">
          {data.compositeRating ?? "Composite rating unavailable"}
          {data.compositeScore != null ? ` · score ${data.compositeScore.toFixed(1)}` : ""}
        </p>
        <p className="mt-1 text-xs uppercase tracking-[0.14em] text-[#2a9d8f]">
          {data.regionCode}
          {data.county ? ` · ${data.county}` : ""}
          {data.tractFips ? ` · tract ${data.tractFips}` : ""} · {data.bands.length} hazard
          bands
        </p>
        <p className="mt-2 text-sm text-[#9bb0b8]">{data.method}</p>
        <p className="text-sm text-[#9bb0b8]">{data.disclaimer}</p>
        <SourceLine source={hazards.source} />
      </Section>
      {stripBands.map(({ id, label, status, band }) => (
        <Section
          key={id}
          id={`report-section-hazard-${id}`}
          title={label}
          number={stripNumberForId(`hazard-${id}`) ?? undefined}
          status={status}
        >
          {band ? (
            <>
          <p>
            Rating: <strong>{band.rating ?? "—"}</strong>
            {band.score != null ? ` · NRI score ${band.score.toFixed(1)}` : ""}
            {band.severity !== "unknown" && band.severity !== "none"
              ? ` · severity ${band.severity.replace("_", " ")}`
              : ""}
          </p>
          {(band.annualFrequency != null || band.eventCount != null) && (
            <p className="text-sm text-[#9bb0b8]">
              {band.annualFrequency != null && band.annualFrequency > 0
                ? band.annualFrequency >= 1
                  ? `Annualized frequency ~${band.annualFrequency.toFixed(2)} / yr`
                  : `Annualized frequency ~${(band.annualFrequency * 100).toFixed(2)}%`
                : null}
              {band.eventCount != null && band.eventCount > 0
                ? `${band.annualFrequency ? " · " : ""}${Math.round(band.eventCount)} NRI historical events`
                : null}
            </p>
          )}
          <p>{band.summary}</p>
          {band.localOverlay && (
            <p className="text-sm text-[#e8dcc8]">Local overlay: {band.localOverlay}</p>
          )}
          {band.note && <p className="text-sm text-[#9bb0b8]">{band.note}</p>}
          <SourceLine source={band.source} />
            </>
          ) : (
            <p>Hazard band not published for this address.</p>
          )}
        </Section>
      ))}
      {extraBands.map((band) => (
        <Section
          key={band.id}
          id={`report-section-hazard-${band.id}`}
          title={band.label}
          status={band.status}
        >
          <p>
            Rating: <strong>{band.rating ?? "—"}</strong>
            {band.score != null ? ` · NRI score ${band.score.toFixed(1)}` : ""}
            {band.severity !== "unknown" && band.severity !== "none"
              ? ` · severity ${band.severity.replace("_", " ")}`
              : ""}
          </p>
          {(band.annualFrequency != null || band.eventCount != null) && (
            <p className="text-sm text-[#9bb0b8]">
              {band.annualFrequency != null && band.annualFrequency > 0
                ? band.annualFrequency >= 1
                  ? `Annualized frequency ~${band.annualFrequency.toFixed(2)} / yr`
                  : `Annualized frequency ~${(band.annualFrequency * 100).toFixed(2)}%`
                : null}
              {band.eventCount != null && band.eventCount > 0
                ? `${band.annualFrequency ? " · " : ""}${Math.round(band.eventCount)} NRI historical events`
                : null}
            </p>
          )}
          <p>{band.summary}</p>
          {band.localOverlay && (
            <p className="text-sm text-[#e8dcc8]">Local overlay: {band.localOverlay}</p>
          )}
          {band.note && <p className="text-sm text-[#9bb0b8]">{band.note}</p>}
          <SourceLine source={band.source} />
        </Section>
      ))}
    </>
  );
}

function HomeownersSection({
  homeowners,
}: {
  homeowners: RiskReport["homeowners"];
}) {
  const data = homeowners.data;
  if (!data || data.applicableToParcel === false || homeowners.status === "unavailable") {
    return (
      <Section
        id="report-section-hoi"
        title="Homeowners Insurance Estimate"
        number={stripNumberForId("hoi") ?? undefined}
        status={homeowners.status}
        statusText={data?.applicableToParcel === false ? "not applicable" : undefined}
      >
        <p className="text-xs uppercase tracking-[0.14em] text-[#2a9d8f]">
          {data?.applicableToParcel === false
            ? "Not applicable · commercial parcel"
            : "Unavailable"}
        </p>
        <p className="mt-2">{homeowners.note ?? data?.occupancyNote}</p>
        <SourceLine source={homeowners.source} />
      </Section>
    );
  }
  return (
    <Section
      id="report-section-hoi"
      title="Homeowners Insurance Estimate"
      number={stripNumberForId("hoi") ?? undefined}
      status={homeowners.status}
    >
      <p className="text-lg text-[#e8dcc8]">
        ${data.annualLowUsd.toLocaleString()} – ${data.annualHighUsd.toLocaleString()} / year
      </p>
      <p className="mt-1 text-xs uppercase tracking-[0.14em] text-[#2a9d8f]">
        {data.regionCode} area · single-family baseline · flood policy not included
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-[#9bb0b8]">
        {data.factors.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
      <div className="mt-3 overflow-x-auto">
        <table className="min-w-full text-left text-xs text-[#f4f7f5]/90">
          <thead className="text-[#9bb0b8]">
            <tr>
              <th className="py-1 pr-3 font-medium">Property type</th>
              <th className="py-1 pr-3 font-medium">Est. annual</th>
              <th className="py-1 font-medium">Note</th>
            </tr>
          </thead>
          <tbody>
            {data.byPropertyType.map((row) => (
              <tr key={row.propertyType} className="border-t border-[#e8dcc8]/10">
                <td className="py-1.5 pr-3">{row.label}</td>
                <td className="py-1.5 pr-3 tabular-nums text-[#e8dcc8]">
                  ${row.annualLowUsd.toLocaleString()} – ${row.annualHighUsd.toLocaleString()}
                </td>
                <td className="py-1.5 text-[#9bb0b8]">{row.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-sm text-[#9bb0b8]">{data.method}</p>
      <p className="text-sm text-[#9bb0b8]">{data.disclaimer}</p>
      <SourceLine source={homeowners.source} />
    </Section>
  );
}

function MortgageSection({
  mortgage,
}: {
  mortgage: RiskReport["mortgage"];
}) {
  const data = mortgage.data;
  if (!data || data.applicableToParcel === false || mortgage.status === "unavailable") {
    return (
      <Section
        id="report-section-mortgage"
        title="Nationwide Mortgage Rates"
        number={stripNumberForId("mortgage") ?? undefined}
        status={mortgage.status}
        statusText={data?.applicableToParcel === false ? "not applicable" : undefined}
      >
        <p className="text-xs uppercase tracking-[0.14em] text-[#2a9d8f]">
          {data?.applicableToParcel === false
            ? "Not applicable · commercial parcel"
            : "Unavailable"}
        </p>
        <p className="mt-2">{mortgage.note ?? data?.occupancyNote}</p>
        <SourceLine source={mortgage.source} />
      </Section>
    );
  }

  const amounts = data.exampleLoanAmountsUsd;
  return (
    <Section
      id="report-section-mortgage"
      title="Nationwide Mortgage Rates"
      number={stripNumberForId("mortgage") ?? undefined}
      status={mortgage.status}
    >
      <p className="text-xs uppercase tracking-[0.14em] text-[#2a9d8f]">
        P&amp;I only · {data.scope} · {data.asOfLabel}
      </p>
      <ul className="mt-2 space-y-1 text-sm text-[#9bb0b8]">
        {data.products.map((p) => (
          <li key={p.id}>
            <span className="text-[#f4f7f5]">{p.label}</span> · {p.rateAprPct.toFixed(2)}% ·{" "}
            {p.termYears} yr — {p.note}
          </li>
        ))}
      </ul>
      <div className="mt-3 overflow-x-auto">
        <table className="min-w-full text-left text-xs text-[#f4f7f5]/90">
          <thead className="text-[#9bb0b8]">
            <tr>
              <th className="py-1 pr-3 font-medium">Product</th>
              {amounts.map((a) => (
                <th key={a} className="py-1 pr-3 font-medium">
                  ${a.toLocaleString()} loan
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.products.map((p) => (
              <tr key={p.id} className="border-t border-[#e8dcc8]/10">
                <td className="py-1.5 pr-3">{p.label}</td>
                {amounts.map((a) => {
                  const ex = data.examples.find(
                    (e) => e.productId === p.id && e.loanAmountUsd === a,
                  );
                  return (
                    <td key={a} className="py-1.5 pr-3 tabular-nums text-[#e8dcc8]">
                      {ex ? `$${ex.monthlyPiUsd.toLocaleString()}/mo` : "—"}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-sm text-[#9bb0b8]">{data.disclaimer}</p>
      <SourceLine source={mortgage.source} />
    </Section>
  );
}

function money(n: number | undefined): string | null {
  if (n == null) return null;
  return `$${n.toLocaleString()}`;
}

/** Normalize assessor/NRI county strings to a display label with "County" when needed. */
function countyDisplayName(county: string | null | undefined): string | null {
  if (!county?.trim()) return null;
  const c = county.trim();
  if (/county/i.test(c) || /\(.*\)/.test(c)) return c;
  return `${c} County`;
}

/**
 * Soft-preview county for `Label: $amount (County)` lines.
 * Prefer API `preview.county` (parcel tax / hazards); never invent a price label
 * from the "soft preview" chrome.
 */
function previewCounty(preview: Preview): string | null {
  if (preview.county?.trim()) return preview.county.trim();
  return null;
}

/** `$2,140,456 (Manatee County)` — amount first, county in parentheses after. */
function moneyWithCounty(
  n: number | null | undefined,
  county: string | null | undefined,
): string | null {
  if (n == null || !Number.isFinite(n)) return null;
  const amt = `$${Math.round(n).toLocaleString()}`;
  const c = countyDisplayName(county);
  return c ? `${amt} (${c})` : amt;
}

/** `Assessed Just Value: $2,140,456 (Manatee County)` */
function priceLine(
  label: string,
  n: number | null | undefined,
  county: string | null | undefined,
  fallback = "Unavailable",
): string {
  const formatted = moneyWithCounty(n, county);
  if (formatted) return `${label}: ${formatted}`;
  const c = countyDisplayName(county);
  return c ? `${label}: ${fallback} (${c})` : `${label}: ${fallback}`;
}

function resolveReportCounty(report: RiskReport): string | null {
  return (
    report.parcelTax?.data?.county ??
    report.propertyHistory?.data?.county ??
    report.hazards?.data?.county ??
    null
  );
}

function UtilitiesSection({
  utilities,
}: {
  utilities: RiskReport["utilities"];
}) {
  const data = utilities.data;
  if (!data) {
    return (
      <Section
        id="report-section-utilities"
        title="Utility Bill Estimate"
        number={stripNumberForId("utilities") ?? undefined}
        status={utilities.status}
      >
        <p>{utilities.note}</p>
        <SourceLine source={utilities.source} />
      </Section>
    );
  }
  const occupancyClass = data.occupancyClass ?? "unverified";
  const occupancyLabel =
    data.occupancyLabel ??
    (occupancyClass === "commercial"
      ? "Commercial"
      : occupancyClass === "residential"
        ? "Residential"
        : "Unverified occupancy");

  return (
    <Section
      id="report-section-utilities"
      title="Utility Bill Estimate"
      number={stripNumberForId("utilities") ?? undefined}
      status={utilities.status}
    >
      <p className="text-xs uppercase tracking-[0.14em] text-[#2a9d8f]">
        {occupancyLabel}
        {occupancyClass === "unverified" ? " · confirm use with assessor" : ""}
      </p>
      <p className="mt-1 text-lg text-[#e8dcc8]">
        Utility bill estimate: $
        {data.totalMonthlyLowUsd.toLocaleString()} – $
        {data.totalMonthlyHighUsd.toLocaleString()} / mo
      </p>
      <p className="mt-1 text-xs uppercase tracking-[0.14em] text-[#9bb0b8]">
        {data.regionCode} · {data.propertyTypeLabel}
        {data.livingAreaSqft ? ` · ${data.livingAreaSqft.toLocaleString()} sq ft` : ""}
        {data.landUse ? ` · land use ${data.landUse}` : ""}
      </p>
      <ul className="mt-3 space-y-2 text-sm text-[#9bb0b8]">
        {data.lines.map((line) => {
          const amount = `$${line.monthlyLowUsd.toLocaleString()} – $${line.monthlyHighUsd.toLocaleString()}`;
          const providerTag = line.providerShortName
            ? ` — ${line.providerShortName}`
            : "";
          return (
            <li key={line.id}>
              <p className="text-[#e8dcc8]">
                {line.label}: {amount}
                {providerTag}
              </p>
              <p className="text-xs opacity-80">
                {line.providerName
                  ? line.providerName === line.providerShortName
                    ? line.basis
                    : `${line.providerName} · ${line.basis}`
                  : line.basis}
              </p>
            </li>
          );
        })}
      </ul>
      <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-[#9bb0b8]">
        {data.assumptions.map((a) => (
          <li key={a}>{a}</li>
        ))}
      </ul>
      <p className="mt-2 text-sm text-[#9bb0b8]">{data.sourcesNote}</p>
      <p className="text-sm text-[#9bb0b8]">{data.disclaimer}</p>
      <SourceLine source={utilities.source} />
    </Section>
  );
}

function PropertyHistorySection({
  propertyHistory,
  county,
}: {
  propertyHistory: RiskReport["propertyHistory"];
  county: string | null;
}) {
  const data = propertyHistory.data;
  if (!data) {
    return (
      <Section
        id="report-section-propertyHistory"
        title="Property History"
        number={stripNumberForId("propertyHistory") ?? undefined}
        status={propertyHistory.status}
      >
        <p>{propertyHistory.note}</p>
        <SourceLine source={propertyHistory.source} />
      </Section>
    );
  }
  const countyName = county ?? data.county;
  return (
    <Section
      id="report-section-propertyHistory"
      title="Property History"
      number={stripNumberForId("propertyHistory") ?? undefined}
      status={propertyHistory.status}
    >
      <p className="text-xs uppercase tracking-[0.14em] text-[#2a9d8f]">
        Separate from tax/assessed-value section
        {countyDisplayName(countyName) ? ` · ${countyDisplayName(countyName)}` : ""}
        {data.parcelId ? ` · parcel ${data.parcelId}` : ""}
      </p>
      {data.events.length === 0 ? (
        <p className="mt-2 text-sm text-[#9bb0b8]">
          No recorded sale events on the public adapter for this address yet.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {data.events.map((ev) => (
            <li
              key={ev.id}
              className="rounded-lg border border-[#e8dcc8]/10 bg-[#0b1c24]/50 p-3 text-sm"
            >
              <p className="text-xs uppercase tracking-[0.14em] text-[#2a9d8f]">
                {ev.kind}
                {ev.dateLabel ? ` · ${ev.dateLabel}` : ""}
              </p>
              <p className="mt-1 text-[#e8dcc8]">
                {ev.priceUsd != null
                  ? priceLine(
                      ev.kind === "sale" ? "Sale price" : "Price",
                      ev.priceUsd,
                      countyName,
                    )
                  : priceLine("Price", null, countyName, "Price not published")}
                {ev.deedRef ? ` · ${ev.deedRef}` : ""}
              </p>
              <p className="mt-1 text-xs text-[#9bb0b8]">{ev.detail}</p>
            </li>
          ))}
        </ul>
      )}
      {data.officialRecordsUrl && (
        <p className="mt-3 text-sm">
          <a
            href={data.officialRecordsUrl}
            target="_blank"
            rel="noreferrer"
            className="text-[#2a9d8f] underline-offset-2 hover:underline"
          >
            Open parcel / records link
          </a>
        </p>
      )}
      <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-[#9bb0b8]">
        {data.limitations.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      <p className="mt-2 text-sm text-[#9bb0b8]">{data.method}</p>
      <p className="text-sm text-[#9bb0b8]">{data.disclaimer}</p>
      <SourceLine source={propertyHistory.source} />
    </Section>
  );
}

function ParcelTaxSection({
  parcelTax,
}: {
  parcelTax: RiskReport["parcelTax"];
}) {
  const data = parcelTax.data;
  if (!data) {
    return (
      <Section
        id="report-section-parcelTax"
        title="Property Tax And IMAP"
        number={stripNumberForId("parcelTax") ?? undefined}
        status={parcelTax.status}
      >
        <p>{parcelTax.note}</p>
        <SourceLine source={parcelTax.source} />
      </Section>
    );
  }

  const county = data.county;
  const countyLabel = countyDisplayName(county);

  return (
    <Section
      id="report-section-parcelTax"
      title="Property Tax And IMAP"
      number={stripNumberForId("parcelTax") ?? undefined}
      status={parcelTax.status}
    >
      <p className="text-xs uppercase tracking-[0.14em] text-[#2a9d8f]">
        {countyLabel ?? data.county} · {data.regionCode}
        {data.parcelId ? ` · parcel ${data.parcelId}` : ""}
      </p>
      {data.situsAddress && (
        <p className="mt-1 text-sm text-[#9bb0b8]">Assessor situs: {data.situsAddress}</p>
      )}
      <div className="mt-3 space-y-2 text-sm text-[#9bb0b8]">
        <p>
          <span className="text-[#e8dcc8]">Current owner: </span>
          {data.ownerName?.trim() || "not published by county on this lookup"}
        </p>
        <p>
          <span className="text-[#e8dcc8]">Legal description: </span>
          {data.legalDescription?.trim() ||
            "not published by county on this lookup"}
        </p>
        <p>
          <span className="text-[#e8dcc8]">
            {priceLine("Assessed", data.assessedUsd, county, "—")}
          </span>
        </p>
        <p>
          <span className="text-[#e8dcc8]">
            {priceLine("Taxable", data.taxableUsd, county, "—")}
          </span>
        </p>
        <p>
          <span className="text-[#e8dcc8]">
            {priceLine("Assessed Just Value", data.marketOrJustUsd, county, "—")}
          </span>
        </p>
        <p>
          <span className="text-[#e8dcc8]">
            {data.taxAmountUsd != null
              ? priceLine("Tax amount", data.taxAmountUsd, county)
              : priceLine(
                  "Tax amount",
                  null,
                  county,
                  data.taxAmountEstimated
                    ? "est. n/a"
                    : "tax bill not published by county",
                )}
          </span>
        </p>
      </div>

      <div className="mt-4 space-y-3 text-sm">
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-[#2a9d8f]">
            Ownership history
          </p>
          {(data.ownershipHistory?.length ?? 0) === 0 ? (
            <p className="mt-1 text-[#9bb0b8]">
              Full transfer chain not published by county on this lookup
              (recorder/assessor).
            </p>
          ) : (
            <ul className="mt-1 space-y-1 text-[#9bb0b8]">
              {data.ownershipHistory!.map((t) => (
                <li key={t.id}>
                  <span className="text-[#e8dcc8]">
                    {t.dateLabel ?? "date n/a"}
                    {t.amountUsd != null
                      ? ` · $${Math.round(t.amountUsd).toLocaleString()}`
                      : " · amount n/a"}
                  </span>
                  {t.grantee ? ` · to ${t.grantee}` : ""}
                  {t.grantor ? ` · from ${t.grantor}` : ""}
                  {t.deedRef ? ` · ${t.deedRef}` : ""}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-[#2a9d8f]">
            Tax payment history
          </p>
          {(data.taxPaymentHistory?.length ?? 0) === 0 ? (
            <p className="mt-1 text-[#9bb0b8]">
              Tax payment history not published by county on this lookup.
            </p>
          ) : (
            <ul className="mt-1 space-y-1 text-[#9bb0b8]">
              {data.taxPaymentHistory!.map((p) => (
                <li key={p.id}>
                  <span className="text-[#e8dcc8]">
                    {p.year ?? "year n/a"}
                    {p.amountUsd != null
                      ? ` · $${Math.round(p.amountUsd).toLocaleString()}`
                      : " · amount n/a"}
                  </span>
                  {p.status ? ` · ${p.status}` : ""}
                  {p.paidDateLabel ? ` · paid ${p.paidDateLabel}` : ""}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-[#2a9d8f]">
            Prior sale history
          </p>
          {(() => {
            // Nationwide UI fallback: some adapters / older tokens ship ownership
            // rows but leave priorSaleHistory empty — never show a blank prior
            // block when a sale signal is already on the parcel tax record.
            const priorRows =
              (data.priorSaleHistory?.length ?? 0) > 0
                ? data.priorSaleHistory!
                : (data.ownershipHistory ?? []).filter(
                    (t) =>
                      t.amountUsd != null ||
                      t.dateLabel != null ||
                      Boolean(t.deedRef),
                  );
            const fallbackLastSale =
              priorRows.length === 0 &&
              (data.lastSalePriceUsd != null || data.lastSaleDate)
                ? [
                    {
                      id: "ui-last-sale",
                      dateLabel: data.lastSaleDate,
                      amountUsd: data.lastSalePriceUsd,
                      deedRef:
                        data.deedBook || data.deedPage
                          ? `OR ${data.deedBook ?? "—"}/${data.deedPage ?? "—"}`
                          : null,
                    },
                  ]
                : [];
            const rows = priorRows.length ? priorRows : fallbackLastSale;
            if (rows.length === 0) {
              return (
                <p className="mt-1 text-[#9bb0b8]">
                  Prior sale history not published by county on this lookup.
                </p>
              );
            }
            return (
              <ul className="mt-1 space-y-1 text-[#9bb0b8]">
                {rows.map((s) => (
                  <li key={`sale-${s.id}`}>
                    <span className="text-[#e8dcc8]">
                      {s.dateLabel ?? "date n/a"}
                      {s.amountUsd != null
                        ? ` · $${Math.round(s.amountUsd).toLocaleString()}`
                        : " · amount n/a"}
                    </span>
                    {"deedRef" in s && s.deedRef ? ` · ${s.deedRef}` : ""}
                  </li>
                ))}
              </ul>
            );
          })()}
        </div>
      </div>

      {data.imapUrl && (
        <p className="mt-3 text-sm">
          <a
            href={data.imapUrl}
            target="_blank"
            rel="noreferrer"
            className="text-[#2a9d8f] underline-offset-2 hover:underline"
          >
            Open {data.imapLabel}
          </a>
        </p>
      )}
      <p className="mt-2 text-sm text-[#9bb0b8]">{data.method}</p>
      <p className="text-sm text-[#9bb0b8]">{data.disclaimer}</p>
      {(data.sourceLabel || data.fetchedAt) && (
        <p className="mt-2 text-[10px] uppercase tracking-wide text-[#9bb0b8]/80">
          Source: {data.sourceLabel || parcelTax.source}
          {data.fetchedAt
            ? ` · refreshed ${new Date(data.fetchedAt).toLocaleString("en-US", {
                timeZone: "America/Toronto",
                dateStyle: "medium",
                timeStyle: "short",
              })} America/Toronto`
            : ""}
        </p>
      )}
      <SourceLine source={parcelTax.source} />
    </Section>
  );
}

function HomePriceSection({
  listing,
  parcelTax,
  county,
}: {
  listing: RiskReport["listing"];
  parcelTax: RiskReport["parcelTax"];
  county: string | null;
}) {
  const data = listing.data;
  const countyName = county ?? parcelTax?.data?.county ?? null;
  const justUsd =
    data?.priceSource === "assessed_just_value"
      ? data.priceUsd
      : (parcelTax?.data?.marketOrJustUsd ?? null);
  const hasJust =
    typeof justUsd === "number" && Number.isFinite(justUsd) && justUsd > 0;
  const secondaryUsd =
    data?.comparisonNotApplicableReason
      ? null
      : data?.priceSource === "assessed_just_value"
        ? data.comparisonPriceUsd
        : data?.priceUsd ?? null;
  const secondarySource =
    data?.comparisonNotApplicableReason
      ? null
      : data?.priceSource === "assessed_just_value"
        ? (data.comparisonPriceSource ?? null)
        : data?.priceSource ?? null;
  const lastSale = parcelTax?.data?.lastSalePriceUsd ?? null;
  const lastSaleDate = parcelTax?.data?.lastSaleDate ?? null;
  const secondaryLabel =
    secondarySource === "mls"
      ? "MLS / listing"
      : secondarySource === "address_parse"
        ? "Pasted listing price"
        : secondarySource === "regional_median"
          ? "Educational median"
          : "Comparison";

  return (
    <Section
      id="report-section-homePrice"
      title="Home Price"
      number={stripNumberForId("homePrice") ?? undefined}
      status={listing.status}
    >
      <p className="text-lg tabular-nums text-[#e8dcc8]">
        {priceLine(
          "Assessed Just Value",
          hasJust ? justUsd : null,
          countyName,
        )}
      </p>
      <p className="mt-1 text-sm text-[#9bb0b8]">
        County assessor just / market value — educational headline for every market.
        Not an appraisal, MLS ask, or insurance quote.
      </p>
      {data?.comparisonNotApplicableReason ? (
        <p className="mt-3 text-sm text-[#9bb0b8]">
          <span className="text-[#e8dcc8]">
            Educational median: not applicable (commercial parcel)
          </span>
          <span className="text-[#9bb0b8]/80"> · residential comps withheld</span>
        </p>
      ) : (
        secondaryUsd != null &&
        secondarySource != null &&
        Math.round(secondaryUsd) !== Math.round(justUsd ?? 0) && (
          <p className="mt-3 text-sm text-[#9bb0b8]">
            <span className="text-[#e8dcc8]">
              {priceLine(secondaryLabel, secondaryUsd, countyName)}
            </span>
            <span className="text-[#9bb0b8]/80"> · secondary data point only</span>
          </p>
        )
      )}
      {lastSale != null &&
        lastSale >= 50_000 &&
        (!hasJust || Math.round(lastSale) !== Math.round(justUsd)) && (
          <p className="mt-1 text-sm text-[#9bb0b8]">
            <span className="text-[#e8dcc8]">
              {priceLine(
                lastSaleDate ? `Assessor last sale ${lastSaleDate}` : "Assessor last sale",
                lastSale,
                countyName,
              )}
            </span>
            <span className="text-[#9bb0b8]/80"> · secondary data point only</span>
          </p>
        )}
      {data?.notes?.length ? (
        <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-[#9bb0b8]">
          {data.notes.slice(0, 4).map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      ) : null}
      <SourceLine source={listing.source} />
    </Section>
  );
}

function ClosingCostLineRow({
  label,
  amountUsd,
}: {
  label: string;
  amountUsd: number;
}) {
  return (
    <li className="flex min-w-0 items-baseline justify-between gap-2">
      <span className="min-w-0 flex-1 hyphens-none break-words leading-snug [overflow-wrap:break-word]">
        {label}
      </span>
      <span className="shrink-0 whitespace-nowrap tabular-nums text-[#e8dcc8]">
        {amountUsd != null && Number.isFinite(amountUsd)
          ? `$${Math.round(amountUsd).toLocaleString()}`
          : "—"}
      </span>
    </li>
  );
}

function ClosingCostsSection({
  closingCosts,
  county,
}: {
  closingCosts: RiskReport["closingCosts"];
  county: string | null;
}) {
  const data = closingCosts.data;
  if (!data || data.applicableToParcel === false || closingCosts.status === "unavailable") {
    return (
      <Section
        id="report-section-closing"
        title="Closing Costs Estimate"
        number={stripNumberForId("closing") ?? undefined}
        status={closingCosts.status}
        statusText={data?.applicableToParcel === false ? "not applicable" : undefined}
      >
        <p className="text-xs uppercase tracking-[0.14em] text-[#2a9d8f]">
          {data?.applicableToParcel === false
            ? "Not applicable · commercial parcel"
            : "Unavailable"}
        </p>
        <p className="mt-2">{closingCosts.note ?? data?.occupancyNote}</p>
        <SourceLine source={closingCosts.source} />
      </Section>
    );
  }

  const priceBasisLabel =
    data.priceSource === "assessed_just_value"
      ? "Assessed Just Value"
      : `Educational price basis (${data.priceSource.replace(/_/g, " ")})`;

  return (
    <Section
      id="report-section-closing"
      title="Closing Costs Estimate"
      number={stripNumberForId("closing") ?? undefined}
      status={closingCosts.status}
    >
      <p className="text-sm text-[#9bb0b8]">
        {data.regionCode} · {data.propertyTypeLabel}
      </p>
      <p className="mt-1 text-sm tabular-nums text-[#e8dcc8]">
        {priceLine(priceBasisLabel, data.priceUsd, county)}
      </p>
      <div className="mt-3 grid min-w-0 grid-cols-2 gap-3 overflow-hidden">
        <div className="min-w-0 overflow-hidden rounded-lg border border-[#e8dcc8]/10 bg-[#0b1c24]/50 p-3">
          <p className="text-xs uppercase tracking-[0.14em] text-[#2a9d8f]">Buyer-side total</p>
          <p className="mt-1 break-words text-lg tabular-nums text-[#e8dcc8]">
            {moneyWithCounty(data.buyerTotalUsd, county) ?? "—"}
          </p>
          <ul className="mt-2 min-w-0 space-y-1.5 text-xs text-[#9bb0b8]">
            {data.buyerLines.map((line) => (
              <ClosingCostLineRow
                key={line.id}
                label={line.label}
                amountUsd={line.amountUsd}
              />
            ))}
          </ul>
        </div>
        <div className="min-w-0 overflow-hidden rounded-lg border border-[#e8dcc8]/10 bg-[#0b1c24]/50 p-3">
          <p className="text-xs uppercase tracking-[0.14em] text-[#2a9d8f]">Seller-side total</p>
          <p className="mt-1 break-words text-lg tabular-nums text-[#e8dcc8]">
            {moneyWithCounty(data.sellerTotalUsd, county) ?? "—"}
          </p>
          <ul className="mt-2 min-w-0 space-y-1.5 text-xs text-[#9bb0b8]">
            {data.sellerLines.map((line) => (
              <ClosingCostLineRow
                key={line.id}
                label={line.label}
                amountUsd={line.amountUsd}
              />
            ))}
          </ul>
        </div>
      </div>
      <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-[#9bb0b8]">
        {data.assumptions.map((a) => (
          <li key={a} className="break-words">
            {a}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm text-[#9bb0b8]">{data.method}</p>
      <p className="text-sm text-[#9bb0b8]">{data.disclaimer}</p>
      <SourceLine source={closingCosts.source} />
    </Section>
  );
}

function Exchange1031Section({
  exchange1031,
  county,
}: {
  exchange1031: RiskReport["exchange1031"];
  county: string | null;
}) {
  const data = exchange1031.data;
  if (!data) {
    return (
      <Section
        id="report-section-exchange1031"
        title="1031 Exchange Walkthrough"
        number={stripNumberForId("exchange1031") ?? undefined}
        status={exchange1031.status}
      >
        <p>{exchange1031.note}</p>
        <SourceLine source={exchange1031.source} />
      </Section>
    );
  }

  return (
    <Section
      id="report-section-exchange1031"
      title="1031 Exchange Walkthrough"
      number={stripNumberForId("exchange1031") ?? undefined}
      status={exchange1031.status}
    >
      <p className="text-sm text-[#f4f7f5]/90">{data.scenarioSummary}</p>
      <p className="mt-1 text-xs text-[#9bb0b8]">
        Anchored to researched address: {data.relinquishedAddress} ({data.regionCode})
      </p>
      <ol className="mt-4 space-y-3 p-0">
        {data.steps.map((s) => (
          <li
            key={s.step}
            className="list-none rounded-lg border border-[#e8dcc8]/10 bg-[#0b1c24]/50 p-3"
          >
            <p className="text-xs uppercase tracking-[0.14em] text-[#2a9d8f]">
              Step {s.step} · {s.dateLabel}
            </p>
            <p className="mt-1 font-medium text-[#f4f7f5]">{s.title}</p>
            <p className="mt-1 text-sm text-[#9bb0b8]">{s.detail}</p>
            {s.dollars && (
              <ul className="mt-2 grid gap-1 text-xs tabular-nums text-[#e8dcc8] sm:grid-cols-2">
                {money(s.dollars.salePriceUsd) && (
                  <li>{priceLine("Sale price", s.dollars.salePriceUsd, county)}</li>
                )}
                {money(s.dollars.sellingCostsUsd) && (
                  <li>{priceLine("Selling costs", s.dollars.sellingCostsUsd, county)}</li>
                )}
                {money(s.dollars.mortgagePayoffUsd) && (
                  <li>{priceLine("Loan payoff", s.dollars.mortgagePayoffUsd, county)}</li>
                )}
                {money(s.dollars.netCashToQiUsd) && (
                  <li>{priceLine("Cash to QI", s.dollars.netCashToQiUsd, county)}</li>
                )}
                {money(s.dollars.illustratedAdjustedBasisUsd) && (
                  <li>{priceLine("Illustrated basis", s.dollars.illustratedAdjustedBasisUsd, county)}</li>
                )}
                {money(s.dollars.illustratedRealizedGainUsd) && (
                  <li>{priceLine("Illustrated gain", s.dollars.illustratedRealizedGainUsd, county)}</li>
                )}
                {money(s.dollars.replacementPriceUsd) && (
                  <li>{priceLine("Replacement price", s.dollars.replacementPriceUsd, county)}</li>
                )}
                {money(s.dollars.cashFromQiUsd) && (
                  <li>{priceLine("QI cash applied", s.dollars.cashFromQiUsd, county)}</li>
                )}
                {money(s.dollars.newMortgageUsd) && (
                  <li>{priceLine("New loan", s.dollars.newMortgageUsd, county)}</li>
                )}
                {money(s.dollars.deferredGainIfCompleteUsd) && (
                  <li>{priceLine("Gain deferred", s.dollars.deferredGainIfCompleteUsd, county)}</li>
                )}
                {money(s.dollars.taxIfTaxableSaleSketchUsd) && (
                  <li>{priceLine("Taxable-sale sketch (20%)", s.dollars.taxIfTaxableSaleSketchUsd, county)}</li>
                )}
                {money(s.dollars.bootCashKeptUsd) && (
                  <li>{priceLine("Cash boot", s.dollars.bootCashKeptUsd, county)}</li>
                )}
                {money(s.dollars.gainRecognizedUsd) != null &&
                  s.dollars.gainRecognizedUsd !== undefined && (
                    <li>{priceLine("Gain recognized", s.dollars.gainRecognizedUsd, county)}</li>
                  )}
                {s.dollars.identifiedProperties?.map((p) => (
                  <li key={p.label}>
                    ID: {p.label} — {moneyWithCounty(p.priceUsd, county)}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
      <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-[#9bb0b8]">
        {data.rulesOfThumb.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      {data.failureCases && data.failureCases.length > 0 && (
        <div className="mt-4 space-y-3">
          <p className="text-xs uppercase tracking-[0.14em] text-[#c45c26]">
            Failure contrasts (Phase 12b)
          </p>
          {data.failureCases.map((fc) => (
            <div
              key={fc.id}
              className="rounded-lg border border-[#c45c26]/25 bg-[#0b1c24]/50 p-3"
            >
              <p className="font-medium text-[#f4f7f5]">{fc.title}</p>
              <p className="mt-1 text-xs text-[#c45c26]">{fc.outcome}</p>
              <p className="mt-1 text-sm text-[#9bb0b8]">{fc.detail}</p>
              {fc.dollars && (
                <ul className="mt-2 grid gap-1 text-xs tabular-nums text-[#e8dcc8] sm:grid-cols-2">
                  {money(fc.dollars.salePriceUsd) && (
                    <li>{priceLine("Sale price", fc.dollars.salePriceUsd, county)}</li>
                  )}
                  {money(fc.dollars.illustratedRealizedGainUsd) && (
                    <li>{priceLine("Illustrated gain", fc.dollars.illustratedRealizedGainUsd, county)}</li>
                  )}
                  {money(fc.dollars.gainRecognizedUsd) && (
                    <li>{priceLine("Gain recognized", fc.dollars.gainRecognizedUsd, county)}</li>
                  )}
                  {money(fc.dollars.taxIfTaxableSaleSketchUsd) && (
                    <li>{priceLine("Tax sketch (20%)", fc.dollars.taxIfTaxableSaleSketchUsd, county)}</li>
                  )}
                  {money(fc.dollars.replacementPriceUsd) && (
                    <li>{priceLine("Replacement", fc.dollars.replacementPriceUsd, county)}</li>
                  )}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
      <p className="mt-2 text-sm text-[#9bb0b8]">{data.disclaimer}</p>
      <SourceLine source={exchange1031.source} />
    </Section>
  );
}

function statusLabel(status: string): string {
  if (status === "unavailable") return "not published";
  if (status === "skipped") return "not available";
  if (status === "estimated") return "estimated";
  if (status === "ok") return "ok";
  return status;
}

function Section({
  title,
  status,
  children,
  statusText,
  id,
  number,
}: {
  title: string;
  status: string;
  children: ReactNode;
  /** Optional override for the status chip (e.g. 1031 educational/example). */
  statusText?: string;
  /** Anchor id for “Prepared from this one search” jump links. */
  id?: string;
  /** 1-based strip number shown beside the heading. */
  number?: number;
}) {
  return (
    <div
      id={id}
      className="scroll-mt-24 rounded-xl border border-[#e8dcc8]/10 bg-[#0b1c24]/55 p-4"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h4 className="font-medium text-[#e8dcc8]">
          {number != null ? `${number}. ${title}` : title}
        </h4>
        <span className="text-[11px] uppercase tracking-wide text-[#9bb0b8]">
          {statusText ?? statusLabel(status)}
        </span>
      </div>
      <div className="space-y-2 text-sm text-[#f4f7f5]/90">{children}</div>
      <p className="mt-3 border-t border-[#e8dcc8]/10 pt-2 text-[10px] leading-relaxed text-[#9bb0b8]/85">
        {SECTION_DISCLAIMER_SHORT}
      </p>
    </div>
  );
}

function SourceLine({ source }: { source: string }) {
  return <p className="text-[11px] text-[#9bb0b8]">Source: {source}</p>;
}
