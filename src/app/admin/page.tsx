"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";

type LeadRow = {
  searchId: string;
  address: string;
  unlocked: boolean;
  createdAt: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  floodZone: string | null;
};

function csvEscape(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function downloadLeadsCsv(leads: LeadRow[]) {
  const header = ["when_et", "name", "email", "phone", "address", "flood_zone", "unlocked", "search_id"];
  const rows = leads.map((l) => [
    new Date(l.createdAt).toLocaleString("en-US", { timeZone: "America/Toronto" }),
    l.name ?? "",
    l.email ?? "",
    l.phone ?? "",
    l.address,
    l.floodZone ?? "",
    l.unlocked ? "yes" : "no",
    l.searchId,
  ]);
  const body = [header, ...rows].map((row) => row.map((cell) => csvEscape(String(cell))).join(",")).join("\n");
  const blob = new Blob([body], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `pfc-leads-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function AdminPage() {
  const [password, setPassword] = useState("");
  const [leads, setLeads] = useState<LeadRow[] | null>(null);
  const [storage, setStorage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function load(e?: FormEvent) {
    e?.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/leads", {
        headers: { "x-admin-password": password },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unauthorized");
      setLeads(data.leads);
      setStorage(typeof data.storage === "string" ? data.storage : null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
      setLeads(null);
      setStorage(null);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <h1 className="font-display text-3xl text-[#f4f7f5]">PFC · Lead inbox</h1>
      <p className="mt-2 text-sm text-[#9bb0b8]">
        Password defaults to <code>pfc-flood-admin</code> unless ADMIN_PASSWORD is set.
      </p>
      {storage === "memory-token" && (
        <p className="mt-3 text-sm text-[#9bb0b8]">
          Storage mode <code>memory-token</code>: leads only persist on a warm instance. Connect
          Postgres (<code>DATABASE_URL</code>) for a durable inbox across deploys.
        </p>
      )}

      <form onSubmit={load} className="glass mt-6 flex flex-wrap gap-3 rounded-xl p-4">
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Admin password"
          className="min-w-[220px] flex-1 rounded-lg border border-[#e8dcc8]/20 bg-[#0b1c24] px-3 py-2"
        />
        <button
          type="submit"
          disabled={loading}
          className="rounded-lg bg-[#2a9d8f] px-4 py-2 font-medium text-[#0a151a]"
        >
          {loading ? "Loading…" : "Load leads"}
        </button>
        {leads && leads.length > 0 && (
          <button
            type="button"
            onClick={() => downloadLeadsCsv(leads)}
            className="rounded-lg border border-[#e8dcc8]/25 px-4 py-2 text-[#e8dcc8] transition hover:border-[#2a9d8f] hover:text-[#2a9d8f]"
          >
            Export CSV
          </button>
        )}
      </form>

      {error && <p className="mt-4 text-sm text-[#b23a3a]">{error}</p>}

      {leads && (
        <div className="glass mt-6 overflow-x-auto rounded-xl">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-[#e8dcc8]/15 text-[#9bb0b8]">
              <tr>
                <th className="px-3 py-3">When</th>
                <th className="px-3 py-3">Lead</th>
                <th className="px-3 py-3">Address</th>
                <th className="px-3 py-3">Zone</th>
                <th className="px-3 py-3">Unlocked</th>
              </tr>
            </thead>
            <tbody>
              {leads.length === 0 && (
                <tr>
                  <td className="px-3 py-4 text-[#9bb0b8]" colSpan={5}>
                    {storage === "memory-token"
                      ? "No leads in this instance’s memory. Unlock a report on this same deployment, or attach Postgres for a durable inbox (see docs/OPS-CHECKLIST.md)."
                      : "No searches yet."}
                  </td>
                </tr>
              )}
              {leads.map((l) => (
                <tr key={l.searchId} className="border-b border-[#e8dcc8]/08">
                  <td className="px-3 py-3 whitespace-nowrap text-[#9bb0b8]">
                    {new Date(l.createdAt).toLocaleString("en-US", {
                      timeZone: "America/Toronto",
                    })}
                  </td>
                  <td className="px-3 py-3">
                    <div>{l.name ?? "—"}</div>
                    <div className="text-[#9bb0b8]">{l.email ?? ""}</div>
                    <div className="text-[#9bb0b8]">{l.phone ?? ""}</div>
                  </td>
                  <td className="px-3 py-3">{l.address}</td>
                  <td className="px-3 py-3">{l.floodZone ?? "—"}</td>
                  <td className="px-3 py-3">{l.unlocked ? "Yes" : "No"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="mt-8">
        <Link href="/" className="text-[#2a9d8f] underline">
          ← Back to funnel
        </Link>
      </p>
    </main>
  );
}
