"use client";

import { type FormEvent, useMemo, useState } from "react";
import type { RiskReport } from "@/lib/types";

type ChatMsg = { role: "user" | "assistant"; content: string };

function newSessionId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function BriefChat({ report }: { report: RiskReport }) {
  const sessionId = useMemo(() => newSessionId(), []);
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: "assistant",
      content:
        "Ask about this brief — FEMA zone, evacuation, tax bill, hazards, or insurance estimates. Answers stay grounded in the data above.",
    },
  ]);

  async function send(e: FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || loading) return;
    setInput("");
    setError(null);
    const nextHistory = [...messages, { role: "user" as const, content: text }];
    setMessages(nextHistory);
    setLoading(true);
    try {
      // Send prior turns only — `message` is the new user turn (avoids consecutive user roles).
      const priorHistory = messages
        .filter((m) => m.role === "user" || m.role === "assistant")
        .slice(-12);
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          sessionId,
          message: text,
          report,
          history: priorHistory,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        reply?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(
          data.error ||
            (res.status >= 500
              ? `Chat service error (${res.status})`
              : "Chat failed"),
        );
      }
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: data.reply || "No reply." },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chat failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded-xl border border-[#2a9d8f]/30 bg-[#0b1c24]/80">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-4 py-3 text-left"
      >
        <span className="font-medium text-[#e8dcc8]">Ask about this brief</span>
        <span className="text-xs uppercase tracking-wide text-[#2a9d8f]">
          {open ? "Hide" : "Chat"}
        </span>
      </button>
      {open && (
        <div className="border-t border-[#e8dcc8]/10 px-4 pb-4 pt-2">
          <ul className="mb-3 max-h-64 space-y-2 overflow-y-auto text-sm">
            {messages.map((m, i) => (
              <li
                key={`${m.role}-${i}`}
                className={
                  m.role === "user"
                    ? "rounded-lg bg-[#2a9d8f]/15 px-3 py-2 text-[#f4f7f5]"
                    : "rounded-lg bg-[#122a34] px-3 py-2 text-[#e8dcc8]"
                }
              >
                <p className="text-[10px] uppercase tracking-wide text-[#9bb0b8]">
                  {m.role === "user" ? "You" : "Brief assistant"}
                </p>
                <p className="mt-1 whitespace-pre-wrap">{m.content}</p>
              </li>
            ))}
          </ul>
          {error && <p className="mb-2 text-xs text-red-300">{error}</p>}
          <form onSubmit={send} className="flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="e.g. What is the FEMA zone and tax bill?"
              disabled={loading}
              className="min-w-0 flex-1 rounded-xl border border-[#e8dcc8]/20 bg-[#122a34] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#2a9d8f] disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="shrink-0 rounded-xl bg-[#2a9d8f] px-3 py-2 text-sm font-medium text-[#0a151a] disabled:opacity-50"
            >
              {loading ? "…" : "Send"}
            </button>
          </form>
          <p className="mt-2 text-[10px] text-[#9bb0b8]/80">
            Educational only · grounded in this brief · session rate limit applies
          </p>
        </div>
      )}
    </div>
  );
}
