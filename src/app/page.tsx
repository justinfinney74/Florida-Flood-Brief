import { FloodFunnel } from "@/components/FloodFunnel";
import { SiteFooter } from "@/components/SiteFooter";
import { IP_SHORT } from "@/lib/legal";

const nav = [
  { href: "#check", label: "Check an address" },
  { href: "#about", label: "About" },
  { href: "#how", label: "How it works" },
  { href: "#contact", label: "Contact: PAP USA" },
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
] as const;

export default function HomePage() {
  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[#e8dcc8]/15 bg-[#0b1c24]/90 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <a href="#check" className="flex items-baseline gap-2 no-underline">
            <span className="font-display text-xl text-[#f4f7f5]">Parcel and Property USA</span>
          </a>
          <nav aria-label="Primary">
            <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-2 p-0 text-sm text-[#9bb0b8]">
              {nav.map((item) => (
                <li key={item.href}>
                  <a className="hover:text-[#2a9d8f]" href={item.href}>
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>

      <div id="check">
        <FloodFunnel />
      </div>

      <section id="about" className="mx-auto w-full max-w-5xl px-4 pb-12 sm:px-6">
        <p className="text-sm uppercase tracking-[0.18em] text-[#2a9d8f]">About</p>
        <h2 className="font-display mt-2 text-3xl text-[#f4f7f5]">Built for real estate diligence</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#9bb0b8]">
          Parcel and Property USA is an address-level, all-in-one property diligence report.
        </p>
        <p className="mt-3 max-w-2xl text-[#9bb0b8]">
          One address opens public FEMA zone, elevation, evacuation or surge notes where available,
          and an educational insurance band. Estimates are labeled as educational — not quotes or
          official determinations.
        </p>
      </section>

      <section id="how" className="mx-auto w-full max-w-5xl px-4 pb-12 sm:px-6">
        <p className="text-sm uppercase tracking-[0.18em] text-[#2a9d8f]">How it works</p>
        <h2 className="font-display mt-2 text-3xl text-[#f4f7f5]">Address in. Brief out.</h2>
        <ol className="mt-4 grid list-none gap-4 p-0 sm:grid-cols-3">
          <li className="glass rounded-2xl p-4">
            <p className="font-display text-2xl text-[#e8dcc8]">01</p>
            <p className="mt-2 font-medium text-[#f4f7f5]">Enter the address</p>
            <p className="mt-1 text-sm text-[#9bb0b8]">
              FL, GA, VA, MD, Carolinas, and TX coastal where adapters exist.
            </p>
          </li>
          <li className="glass rounded-2xl p-4">
            <p className="font-display text-2xl text-[#e8dcc8]">02</p>
            <p className="mt-2 font-medium text-[#f4f7f5]">Scan the soft preview</p>
            <p className="mt-1 text-sm text-[#9bb0b8]">Zone and elevation first — know if the parcel warrants a deeper look.</p>
          </li>
          <li className="glass rounded-2xl p-4">
            <p className="font-display text-2xl text-[#e8dcc8]">03</p>
            <p className="mt-2 font-medium text-[#f4f7f5]">Unlock the full brief</p>
            <p className="mt-1 text-sm text-[#9bb0b8]">Name and email open the full report plus a walkthrough CTA.</p>
          </li>
        </ol>
      </section>

      <section id="contact" className="mx-auto w-full max-w-5xl px-4 pb-8 sm:px-6">
        <div className="glass flex flex-col gap-4 rounded-2xl p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <p className="text-sm uppercase tracking-[0.18em] text-[#2a9d8f]">
              Contact: PAP USA
            </p>
            <h2 className="font-display mt-2 text-2xl text-[#f4f7f5]">
              Contact Parcel and Property USA
            </h2>
            <p className="mt-2 max-w-xl text-sm text-[#9bb0b8]">
              Listing questions, flood-zone letters, or how estimates map to the deal — book a short
              briefing with PAP USA (Parcel and Property USA).
            </p>
            <p className="mt-3 text-[11px] text-[#9bb0b8]/80">{IP_SHORT}</p>
          </div>
          <a
            href={process.env.NEXT_PUBLIC_CALENDLY_URL?.trim() || "https://calendly.com/"}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center justify-center rounded-xl bg-[#2a9d8f] px-5 py-3 font-medium text-[#0a151a]"
          >
            Book with PAP USA
          </a>
        </div>
      </section>
      <SiteFooter />
    </>
  );
}
