// Universal shared nav: ONE nav for homepage, directory and MLS
// surfaces, preserving the Four Doors (Pre-Con / Resale / Rent /
// Finance, kept separate — never mixed) + Saved Homes.
// Design G "Aurora Crown" (Sam picked Dec 23, 2026): frosted glass
// crown, aurora light refracting through it, tabs on a constellation
// thread with glowing nodes. Every tab fully visible on phone — no
// menu button, no horizontal scroll, nothing off-screen.
// Self-contained inline styles + one style tag so it renders
// identically inside every shell. Server component: zero client JS.
// Plain <a> hard navigations, NOT next/link (Dec 23, 2026): with a
// leftover v1/v2 service worker controlling the page, client-side
// RSC taps into /mls, /rentals, /finance failed first tap in Sam's
// and the cloud browser ("couldn't load", reload OK) while
// /directory passed. A hard navigation is reload-equivalent and
// proven to load; it also stops RSC prefetch through the stale
// worker. Reliability of the four doors beats soft-nav speed.
import AuthHeaderSlot from './AuthHeaderSlot';

const DOORS = [
  { key: 'precon', href: '/directory', label: 'Pre-Con', aria: 'Pre-Con — browse Canada pre-construction projects' },
  { key: 'resale', href: '/mls', label: 'Resale', aria: 'Resale — search Ontario resale MLS homes' },
  { key: 'rent', href: '/rentals', label: 'Rent', aria: 'Rent — explore Ontario rental homes' },
  { key: 'finance', href: '/finance', label: 'Finance', aria: 'Finance — mortgage calculators and introductions' },
] as const;
export type SharedNavDoor = (typeof DOORS)[number]['key'];

const CSS = `
.sn-crown{position:relative;overflow:visible;border-radius:30px;
 background:radial-gradient(420px 200px at 6% -60px,rgba(34,211,238,.38),transparent 62%),radial-gradient(420px 210px at 96% -50px,rgba(236,72,153,.22),transparent 62%),radial-gradient(380px 200px at 55% 130%,rgba(124,58,237,.16),transparent 65%),linear-gradient(160deg,rgba(255,255,255,.88),rgba(255,255,255,.62));
 backdrop-filter:blur(28px) saturate(1.9);-webkit-backdrop-filter:blur(28px) saturate(1.9);
 border:1px solid rgba(255,255,255,.95);
 box-shadow:0 22px 50px rgba(37,99,235,.16),inset 0 1px 0 #fff,inset 0 -16px 30px rgba(34,211,238,.10)}
.sn-crown:before{content:"";position:absolute;inset:0;height:110px;border-radius:30px;pointer-events:none;
 background:linear-gradient(100deg,transparent,rgba(34,211,238,.42),rgba(236,72,153,.28),transparent);
 filter:blur(26px);transform:rotate(-6deg)}
.sn-top{position:relative;display:flex;align-items:center;gap:10px;padding:13px 16px 0}
.sn-word{font-weight:750;letter-spacing:-.04em;line-height:.95;color:#07102b;font-size:24px}
.sn-word small{display:block;font-size:8px;letter-spacing:.32em;color:#475467;text-transform:uppercase;margin-top:3px;font-weight:700}
.sn-acts{margin-left:auto;display:flex;align-items:center;gap:8px;flex:none}
.sn-acts a{white-space:nowrap;text-decoration:none;border-radius:999px;font-weight:700}
.sn-acts .sn-signin{padding:10px 13px;font-size:13.5px;color:#07102b;background:rgba(255,255,255,.72);border:1px solid #fff;box-shadow:0 6px 18px rgba(8,17,46,.08)}
.sn-call{padding:11px 14px;font-size:13.5px;color:#fff!important;background:linear-gradient(120deg,#07102b,#1d4ed8);box-shadow:0 12px 26px rgba(29,78,216,.32)}
.sn-doors{position:relative;display:flex;padding:22px 8px 13px}
.sn-doors:before{content:"";position:absolute;left:9%;right:9%;top:14px;height:1px;
 background:linear-gradient(90deg,transparent,rgba(37,99,235,.45),rgba(34,211,238,.7),rgba(236,72,153,.45),transparent)}
.sn-door{position:relative;flex:1 1 0;min-width:0;text-align:center;padding:7px 1px 6px;
 font-size:13.5px;font-weight:700;color:#344054;text-decoration:none;white-space:nowrap}
.sn-door:before{content:"";position:absolute;top:-13px;left:50%;width:7px;height:7px;margin-left:-4.5px;
 border-radius:50%;background:#fff;border:2px solid #93c5fd;box-shadow:0 0 0 4px rgba(147,197,253,.22)}
.sn-door[data-active="1"]{color:#07102b;font-weight:850}
.sn-door[data-active="1"]:before{background:#22d3ee;border-color:#fff;box-shadow:0 0 18px rgba(34,211,238,.95),0 0 0 5px rgba(34,211,238,.2)}
.sn-door[data-active="1"]:after{content:"";position:absolute;left:24%;right:24%;bottom:0;height:3px;border-radius:99px;
 background:linear-gradient(90deg,#2563eb,#22d3ee,#ec4899)}
.sn-door[data-saved]{flex:1.38 1 0}
.sn-acts .sn-door:before{display:none}
.sn-crown a:focus-visible{outline:3px solid #0e7490;outline-offset:2px;border-radius:999px}
@media(min-width:641px){
 .sn-top{padding:15px 22px 0}.sn-word{font-size:27px}
 .sn-doors{padding:24px 18px 15px;max-width:820px}
 .sn-door{font-size:15px}.sn-acts .sn-signin{font-size:14px;padding:11px 16px}
 .sn-call{font-size:14px;padding:12px 18px}}
@media(max-width:430px){
 .sn-top{padding:11px 10px 0;gap:6px}.sn-word{font-size:19px}
 .sn-logo{width:34px!important;height:34px!important}
 .sn-acts{gap:5px;min-width:0}.sn-acts .sn-signin{padding:9px 8px;font-size:12px}
 .sn-call{padding:10px 9px;font-size:12px}
 .sn-door{font-size:12px}.sn-doors{padding:20px 2px 11px}}
`;

export default function SharedNav({ active }: { active?: SharedNavDoor }) {
  return (
    <header data-shared-header="findle" style={{ position: 'sticky', top: 0, zIndex: 50, padding: '10px 12px 0' }}>
      <style>{CSS}</style>
      <nav aria-label="Findle — Four doors. One home. Findle." className="sn-crown" style={{ maxWidth: 1240, margin: '0 auto' }}>
        <div className="sn-top">
          <a href="/" aria-label="Findle Global home" style={{ display: 'flex', alignItems: 'center', gap: 9, textDecoration: 'none', flex: 'none' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img decoding="async" className="sn-logo" src="/assets/findle-logo.webp" alt="Findle" width={120} height={120}
              style={{ width: 44, height: 44, borderRadius: '50%', objectFit: 'cover', display: 'block', boxShadow: '0 10px 24px rgba(37,99,235,.28)' }} />
            <span className="sn-word">Findle<small>Global</small></span>
          </a>
          <div className="sn-acts">
            <AuthHeaderSlot signInClassName="sn-signin" />
            <a className="sn-call" href="tel:+19058054955" aria-label="Call Sales Team at 905-805-4955">Call Sales</a>
          </div>
        </div>
        <div className="sn-doors" aria-label="Four doors">
          {DOORS.map((d) => (
            <a className="sn-door" key={d.key} href={d.href} aria-label={d.aria}
              data-active={active === d.key ? '1' : undefined}
              aria-current={active === d.key ? 'page' : undefined}>{d.label}</a>
          ))}
          <a className="sn-door" href="/my" data-saved="1">Saved Homes</a>
        </div>
      </nav>
    </header>
  );
}
