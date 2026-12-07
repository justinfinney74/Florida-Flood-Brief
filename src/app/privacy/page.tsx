import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { LEGAL_OWNER_NAME, LEGAL_PRODUCT_NAME, LEGAL_YEAR } from "@/lib/legal";

export const metadata = {
  title: `Privacy Policy | ${LEGAL_PRODUCT_NAME}`,
  description: "How Parcel and Property USA handles lead and usage data.",
};

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-[#0a151a] text-[#f4f7f5]">
      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <p className="text-sm uppercase tracking-[0.2em] text-[#2a9d8f]">Legal</p>
        <h1 className="font-display mt-2 text-4xl text-[#f4f7f5]">Privacy Policy</h1>
        <p className="mt-2 text-sm text-[#9bb0b8]">
          Last updated {LEGAL_YEAR}-12-07 · Framework for counsel review.
        </p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-[#9bb0b8]">
          <section>
            <h2 className="text-lg text-[#e8dcc8]">1. What we collect</h2>
            <p className="mt-2">
              When you unlock a brief we may collect your name, email, optional phone, the address
              you researched, technical logs (IP, user agent), and report identifiers. Optional
              analytics may be added later and will be disclosed here.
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
            <h2 className="text-lg text-[#e8dcc8]">5. Your choices</h2>
            <p className="mt-2">
              Contact: PAP USA ({LEGAL_OWNER_NAME}) via the email shown in the app to request access,
              correction, or deletion where applicable law requires.
            </p>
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
