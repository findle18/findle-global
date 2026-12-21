'use client';
// Visual Doors wow hero (Sam approved Dec 16, 2026 — preview first).
// Four portal doors: Pre-construction / Resale MLS® / Rent / Finance,
// kept fully separate. Live counts passed from SimpleHome (never
// hardcoded; omitted when a query fails). Search routes per active door.
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { useLiveCounts } from '../../lib/use-live-counts';
// PR1: visual-doors.css imported by SimpleHome (server) so hero
// styles ship in the first CSS chunk, not a client chunk.

type DoorKey = 'pre' | 'resale' | 'rent' | 'fin';
const CITIES = ['Brampton','Mississauga','Toronto','Caledon','Oakville','Milton','Vaughan','Whitby'];
const PLACEHOLDERS = ['Brampton under $900K?','Mississauga condos?','Vaughan new releases?','Can I afford $800K?'];

export default function VisualDoorsHero({ countText: serverCount, resaleText: serverResale, rentalText: serverRental }: {
  countText: string | null; resaleText: string | null; rentalText: string | null;
}) {
  // Dec 19: ISR-prerendered homepage may ship without counts (queries
  // skipped at build); fill gaps from /api/live-counts after load.
  const live = useLiveCounts({ precon: serverCount, resale: serverResale, rentals: serverRental });
  const countText = live.precon;
  const resaleText = live.resale;
  const rentalText = live.rentals;
  const router = useRouter();
  const [active, setActive] = useState<DoorKey>('pre');
  const [q, setQ] = useState('');
  const [ph, setPh] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const t = setInterval(() => setPh((p) => (p + 1) % PLACEHOLDERS.length), 2800);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const c = canvasRef.current; if (!c) return;
    const x = c.getContext('2d'); if (!x) return;
    // Batch 1: honour reduced-motion (static frame, no rAF loop),
    // pause offscreen / hidden tab, cap backing-store DPR at 1.5.
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let W = 0, H = 0, raf = 0, running = false, onScreen = true;
    type P = { x: number; y: number; vx: number; vy: number; r: number };
    let pts: P[] = [];
    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      W = c.width = Math.round(c.offsetWidth * dpr); H = c.height = Math.round(c.offsetHeight * dpr);
      pts = Array.from({ length: 60 }, () => ({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - .5) * .35, vy: (Math.random() - .5) * .35, r: Math.random() * 2 + 1 }));
    };
    size(); addEventListener('resize', size);
    const draw = () => {
      x.clearRect(0, 0, W, H);
      pts.forEach((p) => {
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0 || p.x > W) p.vx *= -1;
        if (p.y < 0 || p.y > H) p.vy *= -1;
        x.beginPath(); x.arc(p.x, p.y, p.r, 0, 7); x.fillStyle = '#a5f3fc'; x.fill();
      });
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
        const a = pts[i], b = pts[j], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < 150) { x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.strokeStyle = `rgba(53,211,238,${(1 - d / 150) * .35})`; x.stroke(); }
      }
    };
    const tick = () => {
      if (!running) return;
      draw();
      raf = requestAnimationFrame(tick);
    };
    const update = () => {
      const should = !reduced && onScreen && !document.hidden;
      if (should && !running) { running = true; raf = requestAnimationFrame(tick); }
      if (!should && running) { running = false; cancelAnimationFrame(raf); }
    };
    if (reduced) draw(); else update();
    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((es) => { onScreen = es.some((e) => e.isIntersecting); update(); })
      : null;
    io?.observe(c);
    document.addEventListener('visibilitychange', update);
    return () => { running = false; cancelAnimationFrame(raf); removeEventListener('resize', size); io?.disconnect(); document.removeEventListener('visibilitychange', update); };
  }, []);

  const doors: { k: DoorKey; small: string; title: string; body: string; count: string; img: string; href: string }[] = [
    { k: 'pre', small: 'Buy new · Canada', title: 'Pre-Con', body: 'Across Canada. Early access, deposits planned, rebate checked.', count: countText ? `${countText}+ projects` : 'Browse projects', img: '/images/visual-doors/precon.webp', href: '/directory' },
    { k: 'resale', small: 'Buy now · Ontario', title: 'Resale MLS®', body: 'Ontario MLS® live listings, map pins, sold history with free sign-in.', count: resaleText ? `${resaleText} homes` : 'Search resale', img: '/images/visual-doors/resale.webp', href: '/mls' },
    { k: 'rent', small: 'Live now · Ontario', title: 'Rent', body: 'Ontario rentals, clear monthly cost, no bidding games.', count: rentalText ? `${rentalText} rentals` : 'Explore rentals', img: '/images/visual-doors/rent.webp', href: '/rentals' },
    { k: 'fin', small: 'Know first', title: 'Finance', body: 'Can I afford it? Cash needed, in plain numbers.', count: 'Check my cash', img: '/images/visual-doors/finance.webp', href: '/finance' },
  ];

  const journeys: Record<DoorKey, { title: string; cta: string; href: string; steps: [string, string][] }> = {
    pre: { title: 'Your pre-construction journey', cta: countText ? `Explore ${countText}+ projects →` : 'Explore projects →', href: '/directory', steps: [['Pick your city', 'See only new-build projects — never mixed with resale.'], ['Plan the deposit', 'Exact schedule and cash needed, before you sign.'], ['Register early', 'First access to releases, pricing and incentives.']] },
    resale: { title: 'Your resale journey', cta: resaleText ? `Search ${resaleText} resale homes →` : 'Search resale homes →', href: '/mls', steps: [['Search the map', 'Live MLS® pins with price, beds and brokerage shown.'], ['Check sold history', 'Free sign-in unlocks what homes really sold for.'], ['Book a showing', 'Send preferred times — confirmed by a real person.']] },
    rent: { title: 'Your rental journey', cta: rentalText ? `Search ${rentalText} rentals →` : 'Search rentals →', href: '/rentals', steps: [['Set your monthly budget', 'Rentals only, clear monthly cost up front.'], ['Compare areas', 'See what the same budget gets across the GTA.'], ['Apply with confidence', 'Know the documents landlords actually ask for.']] },
    fin: { title: 'Your finance journey', cta: 'Check my cash →', href: '/finance', steps: [['See cash needed', 'Down payment rules in plain numbers, no jargon.'], ['Check the HST rebate', 'Eligibility and deadline, counted down live.'], ['Talk to a pro', 'Introduction only — your details stay yours.']] },
  };
  const j = journeys[active];

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const v = q.trim();
    if (active === 'fin') { router.push('/finance'); return; }
    const base = active === 'pre' ? '/directory' : active === 'rent' ? '/rentals' : '/mls';
    if (!v) { router.push(base); return; }
    const p = new URLSearchParams();
    p.set(CITIES.some((c) => c.toLowerCase() === v.toLowerCase()) && active !== 'pre' ? 'city' : 'q', v);
    router.push(`${base}?${p}`);
  };

  // Sam, Dec 19: pre-con projects named in the ticker too, with the
  // real directory count (exact, no "+"). If the count query fails the
  // entry still shows without a number — never an invented total.
  const ticker = [
    countText ? `${countText} PRE-CON PROJECTS` : 'PRE-CON PROJECTS ACROSS CANADA',
    resaleText ? `${resaleText} RESALE HOMES` : 'RESALE HOMES IN ONTARIO',
    rentalText ? `${rentalText} RENTALS` : 'RENTALS IN ONTARIO',
    'HST REBATE ENDS MAR 31, 2027',
    'NEW RELEASES WEEKLY',
  ].filter(Boolean) as string[];

  return (
    <section className="vd" aria-label="Four doors — Pre-Con, Resale, Rent, Finance">
      <div className="vd-hero">
        <canvas ref={canvasRef} className="vd-stars" aria-hidden="true" />
        <p className="vd-kicker">Discover tomorrow today</p>
        <h1>Four doors.<br /><em>One home.</em><br />Findle.</h1>
        <p className="vd-sub">Canada&rsquo;s Pre-Con projects, Ontario Resale MLS® homes, Rent and Mortgage Finance — four separate searches, one intelligent place to begin.</p>
        <div className="vd-searchwrap">
          <form className="vd-search" onSubmit={submit} role="search">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={PLACEHOLDERS[ph]} aria-label="Search Findle" autoComplete="off" />
            <button className="vd-go" type="submit" aria-label="Search Findle — pre-construction, resale, rent and finance">→</button>
          </form>
          <div className="vd-chips">
            <button type="button" onClick={() => { setActive('pre'); setQ('Brampton'); }}>Brampton · under $900K</button>
            <button type="button" onClick={() => { setActive('resale'); setQ('Mississauga'); }}>Mississauga condos</button>
            <a href="/directory">New releases this week</a>
            <a href="/tools/hst-rebate-calculator">HST rebate check</a>
          </div>
        </div>
        <div className="vd-live">
          {/* Sam, Dec 19: hero pills must mention pre-con projects with
              the real count, beside resale/rentals. Exact count (same
              source as the /directory total); label-only fallback if
              the count is unavailable — never hardcoded. */}
          <a href="/directory"><i>●</i> {countText ? `${countText} pre-con projects` : 'Pre-con projects'}</a>
          {/* Batch 1 CLS: pills always present, label-only fallback. */}
          <a href="/mls"><i>●</i> {resaleText ? `${resaleText} resale` : 'Resale homes'}</a>
          <a href="/rentals"><i>●</i> {rentalText ? `${rentalText} rentals` : 'Rentals'}</a>
        </div>
        <div className="vd-ticker" aria-hidden="true"><div>{[...ticker, ...ticker].map((t, i) => <span key={i}>● {t}</span>)}</div></div>
        <div className="vd-sky" aria-hidden="true">
          <svg viewBox="0 0 1200 120" preserveAspectRatio="none"><path d="M0 120V80h40V50h30v40h35V30h28v60h42V65h30v25h38V40h26v50h44V70h32v20h36V35h28v55h40V60h34v30h38V45h30v45h42V75h36v15h40V55h28v35h44V70h30v20h38V38h26v52h42V66h32v24h40V48h30v42h44V72h36v18h40V58h28v32h44V120Z" fill="#0b3552" /></svg>
        </div>
      </div>

      <div className="vd-main">
        <h2>Choose your door</h2>
        <p className="vd-hint">Tap a door to enter.</p>
        <div className="vd-doorswrap">
          <svg className="vd-paths" viewBox="0 0 400 760" preserveAspectRatio="none" aria-hidden="true">
            <path d="M95 120 C 200 200, 200 260, 305 340" /><path d="M305 420 C 200 500, 200 560, 95 640" />
            <circle r="5"><animateMotion dur="3.2s" repeatCount="indefinite" path="M95 120 C 200 200, 200 260, 305 340" /></circle>
            <circle r="5"><animateMotion dur="3.8s" repeatCount="indefinite" path="M305 420 C 200 500, 200 560, 95 640" /></circle>
          </svg>
          <div className="vd-doors">
            {doors.map((d) => (
              <a key={d.k} href={d.href} aria-label={`${d.title} — ${d.count}`}
                className={active === d.k ? 'vd-door vd-active' : 'vd-door'} onClick={() => setActive(d.k)}>
                {/* Batch 1: doors below hero — all lazy/async/low so they
                    never compete with hero LCP text paint. */}
                <Image src={d.img} alt="" width={560} height={340}
                  sizes="(max-width: 800px) 45vw, 260px"
                  loading="lazy" decoding="async" fetchPriority="low" />
                <span className="vd-glow" /><span className="vd-leaf vd-l" /><span className="vd-leaf vd-r" />
                <span className="vd-in"><small>{d.small}</small><strong>{d.title}</strong><span>{d.body}</span><span className="vd-count">{d.count} →</span></span>
              </a>
            ))}
          </div>
        </div>
        <section className="vd-journey" aria-live="polite">
          <h3>{j.title}</h3>
          <div className="vd-steps">
            {j.steps.map((s, i) => (
              <div className="vd-step" key={s[0]}><span className="vd-num">{i + 1}</span><span><b>{s[0]}</b><span>{s[1]}</span></span></div>
            ))}
          </div>
          <a className="vd-cta" href={j.href}>{j.cta}</a>
        </section>
        <p className="vd-note">Prices and incentives subject to change. Confirm with the builder.</p>
      </div>
    </section>
  );
}
