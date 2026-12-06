const nav = [
  { href: "#home", label: "Home" },
  { href: "#about", label: "About the flood check" },
  { href: "#how", label: "How it works" },
  { href: "#contact", label: "Contact" },
] as const;

export default function HomePage() {
  return (
    <>
      <header className="site-nav">
        <a className="site-nav__brand" href="#home" aria-label="PFC home">
          <span className="site-nav__mark">PFC</span>
          <span className="site-nav__name">Parcel Flood Check</span>
        </a>
        <nav aria-label="Primary">
          <ul className="site-nav__links">
            {nav.map((item) => (
              <li key={item.href}>
                <a href={item.href}>{item.label}</a>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <main>
        <section className="hero" id="home" aria-label="PFC hero">
          <div className="hero__inner">
            <p className="hero__brand">PFC</p>
            <h1 className="hero__headline">Parcel Flood Check</h1>
            <p className="hero__lede">
              See flood zone, elevation, and deal-risk context for any address — then unlock a full
              brief before you write the offer.
            </p>
            <div className="hero__cta">
              <a className="btn btn--primary" href="#how">
                See how it works
              </a>
              <a className="btn btn--ghost" href="#contact">
                Talk with Justin
              </a>
            </div>
          </div>
        </section>

        <section className="section" id="about">
          <p className="section__eyebrow">About the flood check</p>
          <h2 className="section__title">Built for real estate diligence</h2>
          <p className="section__copy">
            PFC pulls public flood context for a parcel — FEMA zone, ground elevation, evacuation or
            surge notes where available, and an educational insurance band. Numbers are labeled as
            estimates, not quotes or official determinations, so you can brief clients with clear
            sourcing.
          </p>
        </section>

        <section className="section" id="how">
          <p className="section__eyebrow">How it works</p>
          <h2 className="section__title">Address in. Brief out.</h2>
          <p className="section__copy">
            A short path from curiosity to a shareable flood brief — soft preview first, full report
            after a light lead gate.
          </p>
          <div className="steps">
            <article className="step">
              <p className="step__n">01</p>
              <h3 className="step__title">Enter the address</h3>
              <p className="step__copy">
                Start with a Florida property — coastal TX, NC, and SC coverage expands by market.
              </p>
            </article>
            <article className="step">
              <p className="step__n">02</p>
              <h3 className="step__title">Scan the soft preview</h3>
              <p className="step__copy">
                Zone and elevation land first so you know if the parcel warrants a deeper look.
              </p>
            </article>
            <article className="step">
              <p className="step__n">03</p>
              <h3 className="step__title">Unlock the full brief</h3>
              <p className="step__copy">
                Leave a name and email to open evacuation context, educational premium band, and
                Justin’s walkthrough CTA.
              </p>
            </article>
          </div>
        </section>

        <section className="section" id="contact">
          <div className="contact-panel">
            <div>
              <p className="section__eyebrow">Contact</p>
              <h2 className="section__title" style={{ maxWidth: "12ch" }}>
                Walk the risk with Justin
              </h2>
              <p>
                Questions about a listing, a flood zone letter, or how insurance estimates map to
                the deal? Book a short briefing.
              </p>
            </div>
            <div>
              <a
                className="btn btn--primary"
                href="https://calendly.com/"
                target="_blank"
                rel="noreferrer"
              >
                Book a walkthrough
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        PFC · Parcel Flood Check · Educational flood context for deals — not a FEMA determination
        or insurance quote.
      </footer>
    </>
  );
}
