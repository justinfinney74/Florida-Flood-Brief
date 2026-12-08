"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { SiteFooter } from "@/components/SiteFooter";
import { LEGAL_OWNER_NAME, LEGAL_PRODUCT_NAME, LEGAL_YEAR } from "@/lib/legal";

export default function PrivacyPage() {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [reason, setReason] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">(
    "idle",
  );
  const [message, setMessage] = useState<string | null>(null);

  async function submitDeletion(e: FormEvent) {
    e.preventDefault();
    setStatus("loading");
    setMessage(null);
    try {
      const res = await fetch("/api/privacy/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          name: name || null,
          reason: reason || null,
        }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(data.error || "Request failed");
      setStatus("done");
      setMessage(data.message || "Deletion request completed.");
      setEmail("");
      setName("");
      setReason("");
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "Request failed");
    }
  }

  return (
    <div className="min-h-screen bg-[#0a151a] text-[#f4f7f5]">
      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <p className="text-sm uppercase tracking-[0.2em] text-[#2a9d8f]">Legal</p>
        <h1 className="font-display mt-2 text-4xl text-[#f4f7f5]">Privacy Policy</h1>
        <p className="mt-2 text-sm text-[#9bb0b8]">
          Last updated {LEGAL_YEAR}-12-08 · Framework for counsel review.
        </p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-[#9bb0b8]">
          <section>
            <h2 className="text-lg text-[#e8dcc8]">1. What we collect</h2>
            <p className="mt-2">
              When you unlock a brief we collect your name, email, optional phone, the address you
              researched, and report identifiers. These are stored in our configured database when
              available (primary), and may also generate an email alert to {LEGAL_OWNER_NAME}.
              Optional analytics may be added later and will be disclosed here.
            </p>
          </section>

          <section>
            <h2 className="text-lg text-[#e8dcc8]">2. How we use data</h2>
            <p className="mt-2">
              To deliver your flood/deal brief, allow {LEGAL_OWNER_NAME} to follow up, operate and
              secure the service, and improve educational estimates. We do not sell personal
              information as a standalone product without clear disclosure and a lawful basis.
            </p>
          </section>

          <section>
            <h2 className="text-lg text-[#e8dcc8]">3. Sharing</h2>
            <p className="mt-2">
              Processors may include hosting (e.g. Vercel), email (e.g. Resend), and databases you
              configure. Public-record lookups (FEMA, USGS, county GIS, etc.) receive the geocoded
              location needed to query those services — not your email.
            </p>
          </section>

          <section>
            <h2 className="text-lg text-[#e8dcc8]">4. Retention & successors</h2>
            <p className="mt-2">
              Leads and reports are retained as needed for follow-up and legitimate business
              records. If {LEGAL_PRODUCT_NAME} is sold or assigned, personal data may transfer to
              the successor under the same privacy commitments unless you are notified of material
              changes.
            </p>
          </section>

          <section>
            <h2 className="text-lg text-[#e8dcc8]">5. Your choices — request deletion</h2>
            <p className="mt-2">
              Use the form below to request deletion of lead contact records (name, email, phone)
              tied to your email. You may also contact PAP USA ({LEGAL_OWNER_NAME}) via the email
              shown in the app.
            </p>
            <form
              onSubmit={submitDeletion}
              className="mt-4 space-y-3 rounded-xl border border-[#e8dcc8]/15 bg-[#0b1c24]/70 p-4"
            >
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email used to unlock"
                className="w-full rounded-xl border border-[#e8dcc8]/20 bg-[#122a34] px-3 py-2.5 outline-none focus:ring-2 focus:ring-[#2a9d8f]"
              />
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Name (optional)"
                className="w-full rounded-xl border border-[#e8dcc8]/20 bg-[#122a34] px-3 py-2.5 outline-none focus:ring-2 focus:ring-[#2a9d8f]"
              />
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason (optional)"
                rows={3}
                className="w-full rounded-xl border border-[#e8dcc8]/20 bg-[#122a34] px-3 py-2.5 outline-none focus:ring-2 focus:ring-[#2a9d8f]"
              />
              <button
                type="submit"
                disabled={status === "loading"}
                className="rounded-xl bg-[#2a9d8f] px-4 py-2.5 font-medium text-[#0a151a] disabled:opacity-50"
              >
                {status === "loading" ? "Submitting…" : "Request deletion"}
              </button>
              {message && (
                <p
                  className={
                    status === "error" ? "text-sm text-red-300" : "text-sm text-[#2a9d8f]"
                  }
                >
                  {message}
                </p>
              )}
            </form>
          </section>

          <section>
            <h2 className="text-lg text-[#e8dcc8]">6. Related terms</h2>
            <p className="mt-2">
              Use of the app is also governed by the{" "}
              <Link className="text-[#2a9d8f] hover:underline" href="/terms">
                Terms of Use
              </Link>{" "}
              (IP ownership and liability disclaimers).
            </p>
          </section>
        </div>

        <p className="mt-10 text-sm">
          <Link className="text-[#2a9d8f] hover:underline" href="/">
            ← Back to Parcel and Property USA
          </Link>
        </p>
      </main>
      <SiteFooter />
    </div>
  );
}
