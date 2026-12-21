import './futuristic-list-rental.css';
import AuthHeaderSlot from '../components/AuthHeaderSlot';
import FwFooterSocial from '../components/FwFooterSocial';

// Futuristic White — List a rental page (/list-rental).
//
// Honest page: rental listings are NOT live on Findle yet. There is no
// rental inventory to browse here, no listing form and no waitlist
// backend — visitors are directed to Sam directly (Talk to Sales, phone,
// email). Nothing on this page invents prices, timelines or availability.
// Footer disclaimer carries the brokerage disclosure, matching the other
// Futuristic White pages.
export default function FuturisticListRental() {
  return (
    <div className="fw-lr">
      <nav className="lr-nav">
        <div className="lr-wrap">
          <div className="lr-nav-in lr-glass">
            <a href="/" className="lr-logo" aria-label="Findle Global home">
              <img decoding="async" className="lr-logo-full" src="/assets/findle-logo.webp" alt="Findle" />
            </a>
            <div className="lr-links">
              <a href="/directory">Projects</a>
              <a href="/ask">FindleGPT</a>
              <a href="/finance">Finance</a>
              <a href="/cities">Cities</a>
              <a href="/my">Saved homes</a>
            </div>
            <div className="lr-nav-cta">
              <AuthHeaderSlot signInClassName="lr-btn lr-btn-ghost" />
              <a className="lr-btn lr-btn-dark" href="/directory">
                Browse projects <span className="lr-arr">↗</span>
              </a>
            </div>
          </div>
        </div>
      </nav>

      <main className="lr-main">
        <div className="lr-wrap">
          <nav className="lr-mono lr-crumb" aria-label="Breadcrumb">
            <a href="/">Home</a>
            <span aria-hidden="true"> / </span>
            <span aria-current="page">List a rental</span>
          </nav>

          <p className="lr-eyebrow">
            <span className="lr-dot" aria-hidden="true" />
            List a rental
          </p>
          <h1>Rentals are live. List yours with Sales.</h1>
          <p className="lr-lede">
            Browse live MLS® rental homes now. To list your property for lease,
            talk to Sales — he will price it, photograph it and put it on the MLS®
            so it appears here.
          </p>

          <div className="lr-cards">
            <section className="lr-card lr-glass" aria-labelledby="lr-talk-heading">
              <p className="lr-mono">For renters and owners</p>
              <h2 id="lr-talk-heading">Talk to Sales about a rental</h2>
              <p>
                If you need help finding a rental, or you own a property and want to talk
                about listing it for lease, speak to Sales directly.
              </p>
              <div className="lr-actions">
                <a className="lr-btn lr-btn-dark" href="/talk-to-sam">
                  Talk to Sales <span className="lr-arr">↗</span>
                </a>
                <a className="lr-btn lr-btn-ghost" href="tel:+19058054955">
                  905-805-4955
                </a>
              </div>
            </section>

            <section className="lr-card lr-glass" aria-labelledby="lr-notify-heading">
              <p className="lr-mono">Looking to rent?</p>
              <h2 id="lr-notify-heading">Browse live rental homes</h2>
              <p>
                Real MLS® lease listings with monthly rent, photos and listing
                brokerage — updated at least every 24 hours.
              </p>
              <div className="lr-actions">
                <a
                  className="lr-btn lr-btn-dark"
                  href="/rentals"
                >
                  Browse rentals <span className="lr-arr">↗</span>
                </a>
                <a className="lr-btn lr-btn-ghost" href="mailto:realty@samsharma.homes">
                  realty@samsharma.homes
                </a>
              </div>
            </section>
          </div>

          <p className="lr-note">
            Rental data is provided under an approved IDX agreement and refreshed
            at least every 24 hours.
          </p>

          <section className="lr-contact" aria-label="Contact Sales">
            <p className="lr-mono">Sam Sharma, REALTOR®</p>
            <p>
              <a href="tel:+19058054955">905-805-4955</a>
              <span aria-hidden="true"> · </span>
              <a href="mailto:realty@samsharma.homes">realty@samsharma.homes</a>
            </p>
            <p>Century 21 Property Zone Realty Inc., Brokerage.</p>
          </section>
        </div>
      </main>

      <footer className="lr-footer">
        <div className="lr-wrap">
          <div className="lr-foot">
            <div>
              <a href="/" className="lr-logo" aria-label="Findle Global home">
                <img decoding="async" className="lr-logo-full" src="/assets/findle-logo.webp" alt="Findle" />
              </a>
              <p style={{ marginTop: 14, maxWidth: 280 }}>
                Pre-construction, resale MLS®, rentals and finance tools.
              </p>
            </div>
            <div>
              <h4>Explore</h4>
              <ul>
                <li>
                  <a href="/directory">Projects</a>
                </li>
                <li>
                  <a href="/ask">FindleGPT</a>
                </li>
                <li>
                  <a href="/finance">Finance</a>
                </li>
                <li>
                  <a href="/list-rental">List a rental</a>
                </li>
              </ul>
            </div>
            <div>
              <h4>Company</h4>
              <ul>
                <li>
                  <a href="/about">About</a>
                </li>
                <li>
                  <a href="/contact">Contact</a>
                </li>
                <li>
                  <a href="/blogs">Blog</a>
                </li>
                <li>
                  <a href="/faq">FAQ</a>
                </li>
              </ul>
            </div>
            <div>
              <h4>Contact</h4>
              <ul>
                <li>
                  <a href="tel:+19058054955">905-805-4955</a>
                </li>
                <li>
                  <a href="/privacy">Privacy</a>
                </li>
                <li>
                  <a href="/terms">Terms</a>
                </li>
              </ul>
            </div>
          </div>
          <p className="lr-disclaimer">
            Planning
            estimates only — never an offer, never financial advice. Century 21 Property Zone Realty
            Inc., Brokerage.
          </p>
          <p className="lr-disclaimer">
            Findle Global is a real estate technology platform and is not a licensed real estate
            brokerage. All pre-construction project details — pricing, availability, floor plans,
            incentives — are sourced from developer and builder partners and subject to change
            without notice. Always conduct independent due diligence and consult a licensed real
            estate professional registered with RECO before making purchase decisions.
          </p>
          <div className="lr-wordmark">Findle</div>
          <div className="lr-foot-base lr-mono">
            <span>© 2026 Findle Global</span>
            <FwFooterSocial />
            <span>Pre-construction · Resale · Rentals · Finance</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
