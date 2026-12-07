"use client";

import Link from "next/link";
import { type FormEvent, type ReactNode, useEffect, useMemo, useState } from "react";
import { MapPreview } from "./MapPreview";
import { pfc } from "@/lib/pfc";
import { SAMPLE_ADDRESSES } from "@/lib/sample-addresses";
import type { GeocodeResult, RiskReport } from "@/lib/types";

type Preview = {
  address: string;
  lat: number;
  lng: number;
  floodZoneLabel: string;
  elevationFt: number | null;
  sfha: boolean | null;
  regionCode: string;
  sourceNotes?: string[];
};

type Step = "search" | "preview" | "report";

function writePreviewParams(searchId: string, reportToken: string) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  url.searchParams.set("sid", searchId);
  url.searchParams.set("rt", reportToken);
  window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
}

function clearPreviewParams() {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  url.searchParams.delete("sid");
  url.searchParams.delete("rt");
  const qs = url.searchParams.toString();
  window.history.replaceState({}, "", `${url.pathname}${qs ? `?${qs}` : ""}${url.hash}`);
}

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
  const [linkCopied, setLinkCopied] = useState(false);
  const [resuming, setResuming] = useState(false);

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

  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const sid = url.searchParams.get("sid");
    const rt = url.searchParams.get("rt");
    if (!sid || !rt) return;

    let cancelled = false;
    setResuming(true);
    setError(null);
    void (async () => {
      try {
        const res = await fetch(
          `/api/report/resume?searchId=${encodeURIComponent(sid)}&reportToken=${encodeURIComponent(rt)}`,
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not resume preview");
        if (cancelled) return;
        setSearchId(data.searchId);
        setReportToken(data.reportToken ?? rt);
        setStorageMode(typeof data.storage === "string" ? data.storage : null);
        setPreview(data.preview);
        setQuery(data.preview?.address ?? "");
        setStep("preview");
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Could not resume preview");
          clearPreviewParams();
        }
      } finally {
        if (!cancelled) setResuming(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  async function runReport(address: string) {
    setLoading(true);
    setError(null);
    setLinkCopied(false);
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
      if (data.searchId && data.reportToken) {
        writePreviewParams(data.searchId, data.reportToken);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  async function copyPreviewLink() {
    if (!searchId || !reportToken || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.set("sid", searchId);
    url.searchParams.set("rt", reportToken);
    url.hash = "check";
    try {
      await navigator.clipboard.writeText(url.toString());
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2200);
    } catch {
      setError("Could not copy link — copy the address bar URL instead.");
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
        <p className="text-sm uppercase tracking-[0.22em] text-[#2a9d8f]">PFC</p>
        <h1 className="font-display text-4xl leading-tight text-[#f4f7f5] sm:text-5xl md:text-6xl">
          Parcel Flood Check
        </h1>
        <p className="max-w-2xl text-lg text-[#9bb0b8]">
          Type an address in Florida, the Carolinas, or Houston/Galveston coastal Texas. PFC pulls
          FEMA flood zone, elevation, evacuation context, and an educational insurance band — then
          we can talk through what it means for your deal.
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
              Property address
            </label>
            <input
              id="address"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. 1600 Ringling Blvd, Sarasota, FL"
              className="w-full rounded-xl border border-[#e8dcc8]/20 bg-[#0b1c24] px-4 py-3 text-[#f4f7f5] outline-none ring-[#2a9d8f] placeholder:text-[#9bb0b8]/70 focus:ring-2"
              autoComplete="street-address"
            />
            {suggestions.length > 0 && (
              <ul className="overflow-hidden rounded-xl border border-[#e8dcc8]/15 bg-[#0b1c24]">
                {suggestions.map((s) => (
                  <li key={`${s.address}-${s.lat}`}>
                    <button
                      type="button"
                      className="block w-full px-4 py-3 text-left text-sm hover:bg-[#122a34]"
                      onClick={() => {
                        setQuery(s.address);
                        void runReport(s.address);
                      }}
                    >
                      {s.address}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button
              type="submit"
              disabled={loading || resuming || query.trim().length < 5}
              className="mt-2 inline-flex items-center justify-center rounded-xl bg-[#2a9d8f] px-5 py-3 font-medium text-[#0a151a] transition hover:bg-[#34b3a3] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading || resuming ? "Preparing your brief…" : "Check flood risk"}
            </button>
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="w-full text-xs uppercase tracking-[0.16em] text-[#9bb0b8]">
                Try a sample
              </span>
              {SAMPLE_ADDRESSES.map((sample) => (
                <button
                  key={sample.region}
                  type="button"
                  disabled={loading || resuming}
                  onClick={() => {
                    setQuery(sample.address);
                    void runReport(sample.address);
                  }}
                  className="rounded-lg border border-[#e8dcc8]/20 bg-[#0b1c24]/80 px-3 py-1.5 text-xs text-[#e8dcc8] transition hover:border-[#2a9d8f] hover:text-[#2a9d8f] disabled:opacity-50"
                >
                  {sample.label}
                </button>
              ))}
            </div>
            {!process.env.NEXT_PUBLIC_MAPBOX_TOKEN && (
              <p className="text-xs text-[#9bb0b8]">
                Autocomplete uses Census when Mapbox is unset — enter a full street address.
              </p>
            )}
          </form>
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
              <p className="text-sm text-[#9bb0b8]">{preview.regionCode} · soft preview</p>
              <h2 className="font-display text-2xl text-[#f4f7f5]">{preview.address}</h2>
              <div className="grid grid-cols-3 gap-3 pt-2 text-sm">
                <Stat label="FEMA zone" value={preview.floodZoneLabel} />
                <Stat label="Elevation" value={elevLabel} />
                <Stat
                  label="SFHA"
                  value={preview.sfha == null ? "—" : preview.sfha ? "Yes" : "No"}
                />
              </div>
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
                <h3 className="font-display text-xl">Full flood brief</h3>
                <p>Evacuation level, surge planning context, premium band, claims sample, resale note…</p>
                <div className="h-24 rounded-lg bg-[#0b1c24]/80" />
                <div className="h-16 rounded-lg bg-[#0b1c24]/80" />
              </div>
              <form
                onSubmit={unlock}
                className="absolute inset-0 flex flex-col justify-center gap-3 rounded-2xl bg-[#0b1c24]/82 p-5 backdrop-blur-sm sm:p-6"
              >
                <h3 className="font-display text-2xl text-[#f4f7f5]">Unlock your brief</h3>
                <p className="text-sm text-[#9bb0b8]">
                  Leave your name and email so {pfc.name} can follow up — then the full report
                  opens instantly.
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
                  {loading ? "Unlocking…" : "Send my flood brief"}
                </button>
                <button
                  type="button"
                  onClick={() => void copyPreviewLink()}
                  className="no-print text-left text-xs text-[#9bb0b8] underline-offset-4 hover:text-[#2a9d8f] hover:underline"
                >
                  {linkCopied ? "Preview link copied" : "Copy shareable preview link"}
                </button>
              </form>
            </div>
          )}

          {step === "report" && report && (
            <ReportPanel report={report} emailNotify={emailNotify} />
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
              setLinkCopied(false);
              clearPreviewParams();
            }}
          >
            Check another address
          </button>
        </section>
      )}

      <aside className="anim-rise glass no-print flex flex-col gap-4 rounded-2xl p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="max-w-2xl">
          <p className="font-display text-xl text-[#f4f7f5]">{pfc.contactTagline}</p>
          <p className="mt-2 text-sm leading-relaxed text-[#9bb0b8]">{pfc.note}</p>
          <p className="mt-3 text-xs text-[#9bb0b8]">
            {pfc.title} · {pfc.market}
            {pfc.email ? ` · ${pfc.email}` : ""}
            {pfc.phone ? ` · ${pfc.phone}` : ""}
          </p>
        </div>
        <a
          href={pfc.calendlyUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex shrink-0 items-center justify-center rounded-xl border border-[#e8dcc8]/25 px-5 py-3 text-[#e8dcc8] transition hover:border-[#2a9d8f] hover:text-[#2a9d8f]"
        >
          Book a walkthrough
        </a>
      </aside>

      <p className="no-print text-center text-xs text-[#9bb0b8]/80">
        Educational only — not an official FEMA determination, elevation certificate, or insurance
        quote.{" "}
        <Link className="underline" href="/admin">
          Agent inbox
        </Link>
      </p>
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

function ReportPanel({
  report,
  emailNotify,
}: {
  report: RiskReport;
  emailNotify: { sent: boolean; reason?: string } | null;
}) {
  return (
    <div className="glass print-brief space-y-4 rounded-2xl p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-display text-2xl text-[#f4f7f5]">Your flood brief</h3>
        <button
          type="button"
          onClick={() => window.print()}
          className="no-print rounded-lg border border-[#e8dcc8]/25 px-3 py-2 text-sm text-[#e8dcc8] transition hover:border-[#2a9d8f] hover:text-[#2a9d8f]"
        >
          Print brief
        </button>
      </div>
      {emailNotify && !emailNotify.sent && (
        <p className="rounded-lg border border-[#e8dcc8]/15 bg-[#0b1c24]/70 px-3 py-2 text-xs text-[#9bb0b8]">
          Lead saved for this session
          {emailNotify.reason ? ` — email notify skipped (${emailNotify.reason})` : ""}. Set{" "}
          <code>RESEND_API_KEY</code> when you want PFC notified by email automatically.
        </p>
      )}
      {emailNotify?.sent && (
        <p className="rounded-lg border border-[#2a9d8f]/25 bg-[#0b1c24]/70 px-3 py-2 text-xs text-[#9bb0b8]">
          PFC was emailed about this unlock.
        </p>
      )}
      <Section title="FEMA flood zone" status={report.floodZone.status}>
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
      <Section title="Elevation" status={report.elevation.status}>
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
      <Section title="Evacuation zone" status={report.evacuation.status}>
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
      <Section title="Storm surge context" status={report.surge.status}>
        <p>{report.surge.data?.summary ?? report.surge.note}</p>
        <SourceLine source={report.surge.source} />
      </Section>
      <Section title="Educational insurance band (not a quote)" status={report.premium.status}>
        {report.premium.data ? (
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
        ) : (
          <p>{report.premium.note}</p>
        )}
        <SourceLine source={report.premium.source} />
      </Section>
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
        <p className="text-xs uppercase tracking-[0.16em] text-[#2a9d8f]">
          {pfc.contactTagline}
        </p>
        <p className="mt-2 text-sm leading-relaxed text-[#f4f7f5]/90">{pfc.note}</p>
        <p className="mt-3 text-xs text-[#9bb0b8]">
          {pfc.title} · {pfc.market}
          {pfc.email ? ` · ${pfc.email}` : ""}
          {pfc.phone ? ` · ${pfc.phone}` : ""}
        </p>
        <a
          href={pfc.calendlyUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-4 inline-flex w-full items-center justify-center rounded-xl bg-[#2a9d8f] px-4 py-3 font-medium text-[#0a151a]"
        >
          Book time with PFC
        </a>
      </div>
    </div>
  );
}

function Section({
  title,
  status,
  children,
}: {
  title: string;
  status: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-[#e8dcc8]/10 bg-[#0b1c24]/55 p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h4 className="font-medium text-[#e8dcc8]">{title}</h4>
        <span className="text-[11px] uppercase tracking-wide text-[#9bb0b8]">{status}</span>
      </div>
      <div className="space-y-2 text-sm text-[#f4f7f5]/90">{children}</div>
    </div>
  );
}

function SourceLine({ source }: { source: string }) {
  return <p className="text-[11px] text-[#9bb0b8]">Source: {source}</p>;
}
