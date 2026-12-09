"use client";

import { useState } from "react";
import type { RiskReport } from "@/lib/types";

export function BriefShareActions({
  report,
  searchId,
  reportToken,
}: {
  report: RiskReport;
  searchId?: string | null;
  reportToken?: string | null;
}) {
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [watchEmail, setWatchEmail] = useState("");

  async function share() {
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch("/api/share", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ report, searchId, reportToken }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error || "Share failed");
      await navigator.clipboard.writeText(data.url);
      setStatus("Share link copied — send it to your client.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Share failed");
    } finally {
      setBusy(false);
    }
  }

  function printDossier() {
    setStatus("Opening print / PDF dialog…");
    window.print();
  }

  async function watch() {
    const email = watchEmail.trim();
    if (!email) {
      setStatus("Enter an email to watch ownership/tax changes.");
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch("/api/watch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, report, reportToken }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(data.error || "Watch failed");
      setStatus(data.message || "Watch saved.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Watch failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="no-print space-y-2 rounded-xl border border-[#2a9d8f]/25 bg-[#0b1c24]/70 px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={share}
          disabled={busy}
          className="rounded-lg bg-[#2a9d8f] px-3 py-1.5 text-sm font-medium text-[#0a151a] disabled:opacity-50"
        >
          {busy ? "Working…" : "Copy share link"}
        </button>
        <button
          type="button"
          onClick={printDossier}
          className="rounded-lg border border-[#e8dcc8]/25 px-3 py-1.5 text-sm text-[#e8dcc8]"
        >
          Print / PDF
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          type="email"
          value={watchEmail}
          onChange={(e) => setWatchEmail(e.target.value)}
          placeholder="Email for ownership/tax alerts"
          className="min-w-[12rem] flex-1 rounded-lg border border-[#e8dcc8]/20 bg-[#122a34] px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-[#2a9d8f]"
        />
        <button
          type="button"
          onClick={watch}
          disabled={busy}
          className="rounded-lg border border-[#2a9d8f]/40 px-3 py-1.5 text-sm text-[#2a9d8f] disabled:opacity-50"
        >
          Watch property
        </button>
      </div>
      {status && <p className="text-xs text-[#9bb0b8]">{status}</p>}
    </div>
  );
}
