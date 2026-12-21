// Preview header (brief §6.1) — ported from Appendix D.
// LOGO (2026-11-11 retheme, Sam: "make the logo bigger"): the four dark
// logo files from the brief never arrived and are never redrawn; the
// header instead renders the existing light-variant logo file
// (/images/findle-logo-light.jpg — the real navy/cyan mark on white) as a
// 56px rounded tile, margin-cropped via CSS zoom (see .logo-tile).
import Link from 'next/link';
import { vipTalkUrl } from '../../../lib/enquiry-intent';
import { L } from './icons';

const NAV: [string, string][] = [
  ['Ask Findle', '/ask'],
  ['Listings', '/directory'],
  ['Coming Soon', '/directory?status=coming-soon'],
  ['My Move', '/my-move'],
  ['Finance', '/finance'],
  ['Blog', '/blogs'],
];

export function PreviewHeader() {
  return (
    <>
      <header className="site-header" data-header>
        <div className="wrap header-row">
          <Link className="logo" href="/" aria-label="Findle — home">
            <span className="logo-tile">
              <img decoding="async" src="/images/findle-logo-light.jpg" alt="Findle" />
            </span>
          </Link>
          <nav className="nav-main" aria-label="Main">
            <ul>
              {NAV.map(([t, h]) => (
                <li key={h}>
                  {/* Finance is the standout nav item (2026-11-26, Sam:
                      Finance must play a bigger, unmissable role): cyan
                      + semibold so it reads as an action, not one link
                      among six. See .nav-finance in redesign.css. */}
                  <Link href={h} className={t === 'Finance' ? 'nav-finance' : undefined}>{t}</Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="header-actions">
            <Link className="btn btn--ghost hide-sm" href="/talk-to-sam">
              Talk to an expert
            </Link>
            {/* "Get VIP access" carries VIP intent (?type=vip), like the
                interior SiteNavbar — the Talk page has a real VIP type
                with a dedicated VIP panel. "Talk to an expert" stays
                plain /talk-to-sam (generic callback intent). */}
            <Link className="btn btn--primary" href={vipTalkUrl()}>
              <span>
                <span className="hide-xs">Get </span>VIP access
              </span>
            </Link>
            <button
              className="menu-btn"
              type="button"
              aria-label="Open menu"
              aria-expanded="false"
              aria-controls="menu"
              data-menu-open
            >
              <L.Menu className="i" strokeWidth={1.5} />
            </button>
          </div>
        </div>
      </header>
      <dialog className="menu" id="menu" aria-label="Menu" data-menu>
        <div className="wrap header-row">
          <Link className="logo" href="/" aria-label="Findle — home">
            <span className="logo-tile">
              <img decoding="async" src="/images/findle-logo-light.jpg" alt="Findle" />
            </span>
          </Link>
          <div className="header-actions">
            <Link className="btn btn--primary" href={vipTalkUrl()}>
              <span>
                <span className="hide-xs">Get </span>VIP access
              </span>
            </Link>
            <button className="menu-btn" type="button" aria-label="Close menu" data-menu-close>
              <L.X className="i" strokeWidth={1.5} />
            </button>
          </div>
        </div>
        <nav className="wrap menu-nav" aria-label="Main">
          <ul>
            {NAV.map(([t, h]) => (
              <li key={h}>
                <Link href={h} className={t === 'Finance' ? 'nav-finance' : undefined}>
                  {t}
                  <L.ArrowRight className="i" strokeWidth={1.5} />
                </Link>
              </li>
            ))}
          </ul>
          {/* Finance entry point in the mobile menu (2026-11-26, Sam:
              Finance must be unmissable): a full-width action above
              "Talk to an expert" so it cannot be missed on mobile. */}
          <Link className="btn btn--ghost btn--block" href="/finance">
            Plan the numbers
            <L.ArrowRight className="i" strokeWidth={1.5} />
          </Link>
          <Link className="btn btn--ghost btn--block" href="/talk-to-sam">
            Talk to an expert
          </Link>
        </nav>
      </dialog>
    </>
  );
}
