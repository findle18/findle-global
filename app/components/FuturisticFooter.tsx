// Futuristic White footer — extracted verbatim from
// app/futuristic-home/FuturisticHome.tsx (Journal redesign, Phase 1,
// 2026-12-01) so the blog pages can reuse the homepage's own footer
// instead of the old shared Footer. The homepage renders this component
// now; its output is identical to the inline markup it replaces.
import FwFooterSocial from './FwFooterSocial';
import BrokerageIdentity from './BrokerageIdentity';

export default function FuturisticFooter() {
  return (
    <footer className="fw-footer">
      <div className="fw-wrap">
        <div className="fw-foot" data-contact-column="brokerage-identity">
          <div>
            <a href="/" className="fw-logo" aria-label="Findle Global home">
              <img className="fw-logo-full" src="/assets/findle-logo.webp" alt="Findle" width={96} height={96} loading="lazy" decoding="async" />
            </a>
            <p style={{ marginTop: 14, maxWidth: 280 }}>
              Pre-construction, resale MLS®, rentals and finance tools.
            </p>
          </div>
          <div>
            <h2>Explore</h2>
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
                <a href="/cities">City guides</a>
              </li>
              <li>
                <a href="/developers">Builders &amp; developers</a>
              </li>
              <li>
                <a href="/guides">Buyer guides</a>
              </li>
              <li>
                <a href="/specials">Findle Specials</a>
              </li>
              <li>
                <a href="/finance/monthly-payment">Mortgage calculators</a>
              </li>
              <li>
                <a href="/rentals">Rental homes</a>
              </li>
              <li>
                <a href="/my-listings">My Listings</a>
              </li>
              <li>
                <a href="/home-evaluation">Home Report</a>
              </li>
            </ul>
          </div>
          <div>
            <h2>Company</h2>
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
              <li>
                <a href="/book">Are You For Real? — Start reading free</a>
              </li>
            </ul>
          </div>
          <div>
            <h2>Contact Us</h2>
            <ul>
              <li>
                <a href="tel:+19058054955">905-805-4955</a>
              </li>
              <li>
                <a href="mailto:connect@findle.global">connect@findle.global</a>
              </li>
              <li>
                <a href="/contact">Contact</a>
              </li>
              <li>
                <a href="/privacy">Privacy</a>
              </li>
              <li>
                <a href="/terms">Terms</a>
              </li>
            </ul>
            <BrokerageIdentity variant="footer" />
          </div>
        </div>
        <p className="fw-disclaimer">
          Brokerage services on this website are provided by Sam Sharma, REALTOR&reg;, Century 21
          Property Zone Realty Inc., Brokerage, 5 Montpelier Street, Unit 313, Brampton, ON
          L6Y 6H4 &middot; RECO licence 9628895. Findle is owned and operated by Sam Sharma Realty;
          brokerage services are provided by Sam Sharma under the brokerage above. Planning estimates only — never
          an offer, never financial advice.
        </p>
        <p className="fw-disclaimer">
          MLS&reg; listing data, where shown under an approved IDX/VOW agreement, is for personal,
          non-commercial use only, is deemed reliable but not guaranteed, and credits the listing
          brokerage. Sold and historical data is available only to registered users who sign in
          and accept the VOW terms in our Terms of Use; it is not shown publicly. Not intended to
          solicit buyers or sellers currently under written agreement. Listing data is for consumers with a bona fide interest in buying, selling or leasing real estate and is not a complete reflection of all MLS® listings.
        </p>
        <div className="fw-wordmark" aria-hidden="true">Findle</div>
        <div className="fw-mono fw-foot-base">
          <span>© 2026 Findle Global</span>
          <FwFooterSocial />
          <span>Pre-construction · Resale · Rentals · Finance</span>
        </div>
      </div>
    </footer>
  );
}
