import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import {
  COPYRIGHT_NOTICE,
  LIABILITY_DISCLAIMER,
  LEGAL_OWNER_NAME,
  LEGAL_PRODUCT_NAME,
  LEGAL_YEAR,
  SECTION_LABELS,
} from "@/lib/legal";

export const metadata = {
  title: `Terms of Use | ${LEGAL_PRODUCT_NAME}`,
  description: "Proprietary IP and liability terms for Parcel and Property USA.",
};

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-[#0a151a] text-[#f4f7f5]">
      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <p className="text-sm uppercase tracking-[0.2em] text-[#2a9d8f]">Legal</p>
        <h1 className="font-display mt-2 text-4xl text-[#f4f7f5]">Terms of Use</h1>
        <p className="mt-2 text-sm text-[#9bb0b8]">
          Last updated {LEGAL_YEAR}-12-07 · Educational framework — counsel should finalize before
          sale or broad launch.
        </p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-[#9bb0b8]">
          <section>
            <h2 className="text-lg text-[#e8dcc8]">1. Acceptance</h2>
            <p className="mt-2">
              By accessing or using {LEGAL_PRODUCT_NAME}, you agree to these Terms. If you do not
              agree, do not use the app.
            </p>
          </section>

          <section>
            <h2 className="text-lg text-[#e8dcc8]">2. Educational purpose only</h2>
            <p className="mt-2">{LIABILITY_DISCLAIMER}</p>
            <p className="mt-2">
              Covered data categories include: {SECTION_LABELS.join("; ")}.
            </p>
          </section>

          <section>
            <h2 className="text-lg text-[#e8dcc8]">3. Proprietary intellectual property</h2>
            <p className="mt-2">{COPYRIGHT_NOTICE}</p>
            <p className="mt-2">
              You receive a limited, personal, non-exclusive, non-transferable, revocable license to
              use the app to generate briefs for your own real-estate diligence. You may not copy,
              scrape, resell, or republish our compilations, scoring, fee tables, UI, or branding
              without written permission from {LEGAL_OWNER_NAME} or a successor owner.
            </p>
          </section>

          <section>
            <h2 className="text-lg text-[#e8dcc8]">4. No professional relationship</h2>
            <p className="mt-2">
              Use of the app does not create an attorney-client, fiduciary, broker-client, tax
              advisor, or insurer relationship with {LEGAL_OWNER_NAME} unless separately agreed in
              writing.
            </p>
          </section>

          <section>
            <h2 className="text-lg text-[#e8dcc8]">5. Limitation of liability</h2>
            <p className="mt-2">
              To the fullest extent permitted by law, {LEGAL_OWNER_NAME}, operators, licensors, and{" "}
              <strong className="font-medium text-[#e8dcc8]">any future assignees</strong> of this
              application are not liable for indirect, incidental, special, consequential, or
              punitive damages, or for decisions you make based on educational outputs. Aggregate
              liability for direct damages, if any, is limited to the greater of fees you paid for
              the specific use or fifty US dollars (US $50).
            </p>
          </section>

          <section>
            <h2 className="text-lg text-[#e8dcc8]">6. Assignment / sale of the app</h2>
            <p className="mt-2">
              These Terms, IP notices, and liability disclaimers are intended to{" "}
              <strong className="font-medium text-[#e8dcc8]">run with the product</strong>. If{" "}
              {LEGAL_PRODUCT_NAME} is sold or assigned, the buyer/assignee inherits the same
              educational, disclaimed posture. {LEGAL_OWNER_NAME} does not assume personal liability
              for post-assignment use by a third-party operator.
            </p>
          </section>

          <section>
            <h2 className="text-lg text-[#e8dcc8]">7. Privacy</h2>
            <p className="mt-2">
              Lead and usage data are handled as described in the{" "}
              <Link className="text-[#2a9d8f] hover:underline" href="/privacy">
                Privacy Policy
              </Link>
              .
            </p>
          </section>

          <section>
            <h2 className="text-lg text-[#e8dcc8]">8. Changes</h2>
            <p className="mt-2">
              We may update these Terms. Continued use after posting constitutes acceptance.
              Governing law and venue will be set by counsel in a finalized version.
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
