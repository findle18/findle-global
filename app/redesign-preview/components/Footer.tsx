// Footer (brief §6.11) — Appendix D.
// LOGO (2026-11-11 retheme): brand block renders the light-variant logo
// tile (see Header.tsx). LinkedIn uses the Lucide line icon: the reference's
// `si8` LinkedIn glyph is not available (no such npm package; LinkedIn was
// removed from current simple-icons).
import Link from 'next/link';
import { BrandIcon, BRAND, L, LINKEDIN_PATH } from './icons';
import { NIDHI_WHATSAPP_URL } from '../../../lib/finance-provider';

const TRUST: [React.ComponentType<{ className?: string; strokeWidth?: number | string }>, string][] = [
  [L.Lock, 'SSL secured'],
  [L.BadgeCheck, 'Verified listings'],
  [L.HardHat, 'Pre-construction specialists'],
  [L.Globe, 'Global reach, local expertise'],
];

const COLS: [string, [string, string][]][] = [
  [
    'Explore',
    [
      ['All Listings', '/directory'],
      ['Coming Soon', '/directory?status=coming-soon'],
      ['Pre-Con Condos', '/directory?q=condo'],
      ['Pre-Con Towns', '/directory?q=town'],
      ['Ask Findle', '/ask'],
      ['My Move', '/my-move'],
      ['Finance hub', '/finance'],
      ['Test My Purchase', '/finance/test-my-purchase'],
      // Direct WhatsApp with Nidhi (2026-11-26, Sam) — her only number
      // is 437-580-0999; see NIDHI_WHATSAPP_URL.
      ['Chat with Nidhi on WhatsApp', NIDHI_WHATSAPP_URL],
      ['Closing cash needed', '/tools/pre-construction-cash-needed'],
    ],
  ],
  [
    'Top markets',
    ['Toronto', 'Mississauga', 'Brampton', 'Vaughan', 'Markham', 'Oakville', 'Milton', 'Barrie'].map(
      (c) => [c, `/directory?city=${c.toLowerCase()}`] as [string, string],
    ),
  ],
  [
    'Company',
    [
      ['About', '/about'],
      ["Buyer's Guide", '/guide'],
      ['Blog', '/blogs'],
      ['Market Insights', '/marketInsights'],
      ['Deposit Schedule Builder', '/tools/deposit-schedule'],
      ['FAQ', '/faq'],
      ['Contact', '/contact'],
      ['Privacy', '/privacy'],
    ],
  ],
];

const SOCIAL: [string, string, string][] = [
  ['Instagram', 'https://www.instagram.com/findle.global/', BRAND.siInstagram.path],
  ['LinkedIn', 'https://www.linkedin.com/company/findle-global/', LINKEDIN_PATH],
  ['YouTube', 'https://www.youtube.com/@FindleGlobal', BRAND.siYoutube.path],
  ['Facebook', 'https://www.facebook.com/profile.php?id=61579885229639', BRAND.siFacebook.path],
  ['X', 'https://twitter.com/FindleGlobal', BRAND.siX.path],
];

export function PreviewFooter() {
  return (
    <footer className="site-footer">
      <div className="wrap">
        <ul className="trust">
          {TRUST.map(([Icon, t]) => (
            <li key={t}>
              <Icon className="i" strokeWidth={1.5} />
              <span>{t}</span>
            </li>
          ))}
        </ul>
        <div className="footer-grid">
          <div className="footer-brand">
            {/* Logo (2026-11-11 retheme): light-variant file as a 60px tile —
                see Header.tsx note; the brief's dark files never arrived. */}
            <Link className="logo logo--footer" href="/" aria-label="Findle — home">
              <span className="logo-tile logo-tile--footer">
                <img decoding="async" src="/images/findle-logo-light.jpg" alt="Findle" />
              </span>
            </Link>
            <p className="footer-tag">Discover Tomorrow, Today.</p>
            <p className="footer-about">
              Ontario&rsquo;s pre-construction marketplace. We connect buyers, investors, and agents to new developments,
              before they go public.
            </p>
            <ul className="markets" aria-label="Available in">
              <li>
                <span className="mk-dot mk-dot--live" aria-hidden="true" />
                Canada
              </li>
              <li>
                <span className="mk-dot" aria-hidden="true" />
                UAE <span className="mk-soon">coming soon</span>
              </li>
              <li>
                <span className="mk-dot" aria-hidden="true" />
                UK <span className="mk-soon">coming soon</span>
              </li>
            </ul>
            <ul className="social">
              {SOCIAL.map(([n, h, path]) => (
                <li key={n}>
                  <Link className="icon-btn" href={h} aria-label={`Findle Global on ${n}`} rel="noopener" target="_blank">
                    <BrandIcon path={path} />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          {COLS.map(([t, links]) => (
            <details key={t} className="fcol" open>
              <summary>
                <h2 className="fcol-title">{t}</h2>
                <L.ChevronRight className="i fcol-chev" strokeWidth={1.5} />
              </summary>
              <ul>
                {links.map(([l, h]) => (
                  <li key={l}>
                    {h.startsWith('http') ? (
                      <a href={h} target="_blank" rel="noopener noreferrer">{l}</a>
                    ) : (
                      <Link href={h}>{l}</Link>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
        <div className="legal">
          <button className="motion-toggle motion-toggle--inline" type="button" aria-pressed="false" data-motion-toggle>
            <span className="mt-icon" aria-hidden="true" />
            <span className="mt-label">Pause motion</span>
          </button>
          <p>© 2026 Findle Global Inc. All rights reserved. Sam Sharma Realty · Century 21 Property Zone Realty Inc., Brokerage.</p>
          <p>
            Findle Global is a real estate technology platform and is not a licensed real estate brokerage. All
            pre-construction project details (pricing, availability, floor plans, incentives) are sourced from developer and
            builder partners and subject to change without notice. Always conduct independent due diligence and consult a
            licensed real estate professional registered with RECO before making purchase decisions.
          </p>
        </div>
      </div>
    </footer>
  );
}
