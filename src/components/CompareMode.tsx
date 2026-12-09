"use client";

import { useState } from "react";

type ComparePreview = {
  address: string;
  regionCode?: string | null;
  county?: string | null;
  ownerName?: string | null;
  parcelId?: string | null;
  justUsd?: number | null;
  taxAmountUsd?: number | null;
  floodZoneLabel?: string | null;
  error?: string;
};

/**
 * Side-by-side 2–3 address comparison for buyers touring options (TASK-QUEUE #12).
 */
export function CompareMode() {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [c, setC] = useState("");
  const [rows, setRows] = useState<ComparePreview[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    const addresses = [a, b, c].map((x) => x.trim()).filter((x) => x.length >= 5);
    if (addresses.length < 2) {
      setError("Enter at least two addresses to compare.");
      return;
    }
    if (addresses.length > 3) {
      setError("Compare up to three addresses.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const results: ComparePreview[] = [];
      for (const address of addresses) {
        try {
          const res = await fetch("/api/report", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ address }),
          });
          const data = await res.json();
          if (!res.ok) {
            results.push({ address, error: data.error || "Lookup failed" });
            continue;
          }
          const p = data.preview ?? {};
          results.push({
            address: p.address || address,
            regionCode: p.regionCode ?? null,
            county: p.county ?? null,
            ownerName: p.ownerName ?? null,
            parcelId: p.parcelId ?? null,
            justUsd: p.listingPriceUsd ?? null,
            taxAmountUsd: p.taxAmountUsd ?? null,
            floodZoneLabel: p.floodZoneLabel ?? null,
          });
        } catch (e) {
          results.push({
            address,
            error: e instanceof Error ? e.message : "Lookup failed",
          });
        }
      }
      setRows(results);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="glass space-y-3 rounded-2xl p-5">
      <h2 className="font-display text-xl text-[#f4f7f5]">Compare addresses</h2>
      <p className="text-sm text-[#9bb0b8]">
        Stack two or three properties side by side for buyers touring options.
      </p>
      <div className="grid gap-2 sm:grid-cols-3">
        <input
          value={a}
          onChange={(e) => setA(e.target.value)}
          placeholder="Address 1"
          className="rounded-xl border border-[#e8dcc8]/20 bg-[#0b1c24] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#2a9d8f]"
        />
        <input
          value={b}
          onChange={(e) => setB(e.target.value)}
          placeholder="Address 2"
          className="rounded-xl border border-[#e8dcc8]/20 bg-[#0b1c24] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#2a9d8f]"
        />
        <input
          value={c}
          onChange={(e) => setC(e.target.value)}
          placeholder="Address 3 (optional)"
          className="rounded-xl border border-[#e8dcc8]/20 bg-[#0b1c24] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#2a9d8f]"
        />
      </div>
      <button
        type="button"
        onClick={run}
        disabled={loading}
        className="rounded-xl bg-[#2a9d8f] px-4 py-2 text-sm font-medium text-[#0a151a] disabled:opacity-50"
      >
        {loading ? "Comparing…" : "Compare"}
      </button>
      {error && <p className="text-sm text-red-300">{error}</p>}
      {rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm text-[#e8dcc8]">
            <thead className="text-xs uppercase tracking-wide text-[#9bb0b8]">
              <tr>
                <th className="py-2 pr-3">Field</th>
                {rows.map((r) => (
                  <th key={r.address} className="py-2 pr-3">
                    {r.address}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ["County", (r) => r.county || r.regionCode || "—"],
                  ["Owner", (r) => r.ownerName || "—"],
                  ["Parcel / tax ID", (r) => r.parcelId || "—"],
                  [
                    "Assessed just",
                    (r) =>
                      r.justUsd != null
                        ? `$${Math.round(r.justUsd).toLocaleString()}`
                        : "—",
                  ],
                  [
                    "Tax amount",
                    (r) =>
                      r.taxAmountUsd != null
                        ? `$${Math.round(r.taxAmountUsd).toLocaleString()}`
                        : "—",
                  ],
                  ["FEMA zone", (r) => r.floodZoneLabel || "—"],
                  ["Error", (r) => r.error || ""],
                ] as Array<[string, (r: ComparePreview) => string]>
              ).map(([label, fn]) => (
                <tr key={label} className="border-t border-[#e8dcc8]/10">
                  <td className="py-2 pr-3 text-[#9bb0b8]">{label}</td>
                  {rows.map((r) => (
                    <td key={`${label}-${r.address}`} className="py-2 pr-3">
                      {fn(r) || "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
