'use client';

// Futuristic White homepage — Prompt 1 (2026-11-28). Exact match of
// finder-global-demo.html: copy, sections, graphics and animations, in
// the demo's order. All project data + counts + the finance figure come
// from server props (live feed / live engine) — nothing hard-coded here
// except the approved demo copy and the SAMPLE rental fixture.
import { canonicalCitySlug } from '../../lib/city-slugs';
import { useEffect, useRef } from 'react';
import SafeImage from '../components/SafeImage';
import FuturisticHeader from '../components/FuturisticHeader';
import FuturisticFooter from '../components/FuturisticFooter';
import FindleSearchBar from '../components/FindleSearchBar';
import { GlobeCanvas, SilkCanvas } from './canvases';
import { placeholderImageUrl } from '../../lib/placeholder';
import { projectImageAlt } from '../../lib/project-image';

export type FeaturedProject = {
  title: string;
  city: string | null;
  developer: string | null;
  /** 'From' for a published price, 'Pricing' when TBA. */
  pricePrefix: string;
  priceLabel: string;
  slug: string | null;
  /** Builder photo from the catalogue (c21_portal_listings.image_url). */
  imageUrl: string | null;
  /** Raw selling_status — picks the no-image placeholder (Selling -> Now Selling). */
  sellingStatus: string | null;
};

// No-image placeholder: lib/placeholder.ts (Selling -> Now Selling graphic).

export type CashPlan = {
  price: string;
  downPct: string;
  down: string;
  ltt: string;
  hst: string;
  legal: string;
  closingCosts: string;
  total: string;
};

export type FuturisticHomeProps = {
  liveCount: number;
  pricedCount: number;
  featured: FeaturedProject[];
  cash: CashPlan;
};

const CITIES = ['Toronto', 'Richmond Hill', 'Brampton', 'Mississauga', 'Cambridge'];

export default function FuturisticHome({ liveCount, pricedCount, featured, cash }: FuturisticHomeProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const newOnFindle = featured[0] ?? null;

  // Scroll reveal (demo: fade in + rise 18px over 0.9s, staggered 80ms).
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const els = Array.from(root.querySelectorAll<HTMLElement>('.fw-rv'));
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      els.forEach((el) => el.classList.add('in'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            (e.target as HTMLElement).classList.add('in');
            io.unobserve(e.target);
          }
        });
      },
      { threshold: 0.12 },
    );
    els.forEach((el, i) => {
      el.style.transitionDelay = `${(i % 3) * 80}ms`;
      if (el instanceof Element) io.observe(el);
    });
    return () => io.disconnect();
  }, []);

  return (
    <div className="fw-home" ref={rootRef}>
      {/* Mesh-circle mark, inspired by the current Findle logo (demo) */}
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
        <symbol id="fw-mark" viewBox="0 0 32 32">
          <defs>
            <linearGradient id="fw-mg" x1="0" y1="0" x2="1" y2="1">
              <stop stopColor="#42E5F7" />
              <stop offset="1" stopColor="#0B1533" />
            </linearGradient>
          </defs>
          <circle cx="16" cy="16" r="14.5" fill="none" stroke="url(#fw-mg)" strokeWidth="1.2" />
          <g fill="none" stroke="url(#fw-mg)" strokeWidth="0.9" opacity="0.9">
            <path d="M3 13 C10 8 22 8 29 13" />
            <path d="M3 19 C10 24 22 24 29 19" />
            <path d="M13 3 C8 10 8 22 13 29" />
            <path d="M19 3 C24 10 24 22 19 29" />
            <path d="M6 6 L26 26" />
            <path d="M26 6 L6 26" />
          </g>
          <circle cx="16" cy="16" r="2.4" fill="#42E5F7" />
        </symbol>
      </svg>

      {/* Pill header — shared component (app/components/FuturisticHeader.tsx);
          the blog pages render the same header with activeHref="/blogs". */}
      <FuturisticHeader />

      {/* HERO */}
      <header className="fw-hero">
        <div className="fw-grid-bg" />
        <SilkCanvas />
        <div className="fw-wrap">
          <div className="fw-hero-grid">
            <div>
              <div className="fw-eyebrow fw-glass fw-mono">
                <span className="fw-dot" />
                Pre-construction marketplace · Ontario
              </div>
              <h1>
                Tomorrow’s homes.
                <br />
                {' '}
                <span className="fw-soft">Discoverable</span>
                <br />
                {' '}
                today<span className="fw-acc">.</span>
              </h1>
              <p className="fw-lead">
                The best projects launch quietly. Findle shows you real projects, real prices and real
                timelines, so you hear about them before the best units are gone.
              </p>

              <FindleSearchBar />
            </div>

            <div className="fw-stage">
              <div className="fw-ring r2">
                <span className="fw-node" />
              </div>
              <div className="fw-ring r1" />
              {/* Official Findle logo (findle-logo-hero.jpg — tightly cropped
                  navy/cyan mark on white) replaces the mesh-sphere globe. */}
              <img decoding="async"
                className="fw-hero-logo"
                src="/images/findle-logo-hero.jpg"
                alt="Findle"
                width={628}
                height={698}
              />

              <div className="fw-chip fw-glass c1">
                <div className="k">Live projects</div>
                <div className="v">
                  {liveCount}+<small>ON</small>
                </div>
                <div className="k" style={{ marginTop: 6, textTransform: 'none', letterSpacing: 0, fontFamily: 'var(--fw-sans)', fontSize: 12 }}>
                  {pricedCount} with published prices
                </div>
              </div>
              {newOnFindle && (
                <div className="fw-chip fw-glass c2">
                  <div className="k">New on Findle</div>
                  <div className="fw-mini">
                    {/* Real builder photo (row image_url); the status
                        placeholder (Now Selling / Coming Soon) when the row has no image. The
                        empty span used to render here, so the chip showed
                        only the grey .fw-thumb gradient. */}
                    <span className="fw-thumb">
                      <SafeImage
                        src={newOnFindle.imageUrl ?? placeholderImageUrl(newOnFindle.sellingStatus)}
                        alt={projectImageAlt({ title: newOnFindle.title, city: newOnFindle.city, developer: newOnFindle.developer })}
                        fallbackSrc={placeholderImageUrl(newOnFindle.sellingStatus)}
                      />
                    </span>
                    <div>
                      <b>{newOnFindle.title}</b>
                      <span>
                        {newOnFindle.city} · from {newOnFindle.priceLabel}
                      </span>
                    </div>
                  </div>
                </div>
              )}
              <div className="fw-chip fw-glass c3">
                <span className="fw-chk">✓</span>Source shown on every listing
              </div>
              <div className="fw-chip fw-glass c4">⌁ Plans · Pricing · Timelines</div>
            </div>
          </div>

          <div className="fw-hero-foot">
            <div className="fw-cities">
              <span className="fw-mono">Projects in</span>
              {CITIES.map((city) => (
                <a key={city} className="fw-city" href={`/cities/${canonicalCitySlug(city)}`}>
                  {city}
                </a>
              ))}
            </div>
            <div className="fw-mono fw-scroll">Scroll to explore ↓</div>
          </div>
        </div>
      </header>

      {/* 01 — ASK FINDLE */}
      <section id="ask" className="fw-section">
        <div className="fw-wrap">
          <div className="fw-sec-head fw-rv">
            <div>
              <span className="fw-mono">
                <span className="fw-dot" />
                01 — Ask Findle
              </span>
              <h2>
                Buy, rent or plan.
                <br />
                {' '}
                <span className="fw-soft">One question away.</span>
              </h2>
            </div>
            <p>
              Ask in plain words, the way you would ask an agent. Findle searches new projects, rentals
              and the numbers behind your purchase.
            </p>
          </div>

          <div className="fw-bento">
            <article className="fw-card fw-glass fw-b1 fw-rv">
              <div className="fw-tex-lines" />
              <div className="fw-lens" />
              <span className="fw-idx">A / Projects</span>
              <h3>{liveCount}+ pre-construction projects, live</h3>
              <p>
                Floor plans, starting prices, deposit structures and occupancy dates in one place. If a
                builder hasn’t confirmed something, we label it.
              </p>
              <a className="fw-more" href="/directory">
                See all projects →
              </a>
              <div className="fw-projects">
                {featured.map((p, i) => (
                  <a
                    key={p.slug ?? p.title}
                    className={`fw-proj fw-glass${i === 0 ? ' hl' : ''}`}
                    href={p.slug ? `/projects/${p.slug}` : '/directory'}
                  >
                    <span className="fw-thumb">
                      <SafeImage src={p.imageUrl ?? placeholderImageUrl(p.sellingStatus)} alt={projectImageAlt({ title: p.title, city: p.city, developer: p.developer })} fallbackSrc={placeholderImageUrl(p.sellingStatus)} />
                    </span>
                    <div>
                      <b>{p.title}</b>
                      <span>
                        {p.city}
                        {p.developer ? ` · ${p.developer}` : ''}
                      </span>
                    </div>
                    <div className="fw-price">
                      <small>{p.pricePrefix}</small>
                      {p.priceLabel}
                    </div>
                  </a>
                ))}
              </div>
            </article>

            <article className="fw-card fw-glass fw-b2 fw-rv">
              <span className="fw-idx">B / Rentals</span>
              <h3>Rent first, or rent out</h3>
              <p>Owners list for free and renters pay no platform fee.</p>
              <div className="fw-rent fw-glass">
                <div>
                  <span className="fw-tag">Sample listing</span>
                  <div style={{ fontSize: 13, marginTop: 8 }}>Mount Pleasant, Brampton · 3 bed townhouse</div>
                </div>
                <div className="fw-amt">
                  $2,600<small>/mo</small>
                </div>
              </div>
            </article>

            <article className="fw-card fw-glass fw-b3 fw-rv">
              <span className="fw-idx">C / Finance</span>
              <h3>Know your cash before closing</h3>
              <div className="fw-calc">
                <div>
                  <div className="k">Home price</div>
                  <div className="v">{cash.price}</div>
                </div>
                <div>
                  <div className="k">Down payment</div>
                  <div className="v">
                    {cash.downPct} · {cash.down}
                  </div>
                </div>
                <div>
                  <div className="k">Ontario land transfer tax</div>
                  <div className="v">{cash.ltt}</div>
                </div>
                <div>
                  <div className="k">HST</div>
                  <div className="v">{cash.hst}</div>
                </div>
                <div>
                  <div className="k">Legal</div>
                  <div className="v">{cash.legal}</div>
                </div>
                <div>
                  <div className="k">Closing costs</div>
                  <div className="v">{cash.closingCosts}</div>
                </div>
                <div className="big">
                  <div className="k">Cash needed upfront</div>
                  <div className="v">{cash.total}</div>
                </div>
              </div>
              <p className="fw-calc-note">HST $0 — price is net of the HST rebate. Planning estimate only.</p>
              <a className="fw-more" href="/finance">
                Open full cash plan →
              </a>
            </article>

            <article className="fw-card fw-glass fw-b4 fw-rv">
              <span className="fw-idx">D / Transparency</span>
              <h3>Every listing shows its source</h3>
              <p>Unconfirmed details are labelled. No bait-and-switch and no guesswork.</p>
            </article>
            <article className="fw-card fw-glass fw-b5 fw-rv">
              <span className="fw-idx">E / VIP access</span>
              <h3>The same first look for everyone</h3>
              <p>Every registered user sees plans, pricing and timelines at the same time.</p>
            </article>
            <article className="fw-card fw-glass fw-b6 fw-rv">
              <span className="fw-idx">F / Compare</span>
              <h3>Save, compare, decide</h3>
              <p>Put projects side by side, or compare renting with buying.</p>
            </article>
          </div>
        </div>
      </section>

      {/* 02 — WHY FINDLE */}
      <section id="about" className="fw-section" style={{ paddingTop: 0 }}>
        <div className="fw-wrap fw-problem">
          <div className="fw-prob-card fw-glass fw-rv">
            <span className="fw-mono">
              <span className="fw-dot" />
              02 — Why Findle
            </span>
            <h2>
              The system was built for insiders.
              <br />
              {' '}
              <span className="fw-soft">Findle is built for everyone else.</span>
            </h2>
            <p>
              Pre-construction is full of opportunity and full of barriers. Projects launch quietly and
              prices aren’t listed publicly. By the time most buyers hear about a development, the best
              units are gone.
            </p>
          </div>
          <div className="fw-timeline fw-glass fw-rv">
            <span className="fw-mono" style={{ marginBottom: 6 }}>
              When buyers find out about a launch
            </span>
            <div className="fw-tl">
              <span className="fw-mono">Insiders</span>
              <div className="fw-bar insider">Plans &amp; pricing · first pick of units</div>
            </div>
            <div className="fw-tl">
              <span className="fw-mono">Public</span>
              <div className="fw-bar public">What’s left</div>
            </div>
            <div className="fw-tl">
              <span className="fw-mono" style={{ color: 'var(--fw-teal)' }}>
                On Findle
              </span>
              <div className="fw-bar findle">Same first look as insiders</div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }} className="fw-mono">
              <span>Launch</span>
              <span>Sold out</span>
            </div>
          </div>
        </div>
      </section>

      {/* 03 — GLOBAL REACH */}
      <section className="fw-section fw-globe-sec">
        <div className="fw-wrap fw-globe-grid">
          <div className="fw-rv">
            <span className="fw-mono">
              <span className="fw-dot" />
              03 — Global reach
            </span>
            <h2 style={{ marginTop: 18 }}>
              Ontario today.
              <br />
              {' '}
              <span className="fw-soft">The world next.</span>
            </h2>
            <p style={{ color: 'var(--fw-ink-2)', marginTop: 20, maxWidth: 440 }}>
              Built for local buyers, NRI investors and seasoned portfolio builders. We’re focused on
              Ontario now, and expanding to more Canadian cities and international markets.
            </p>
            <div className="fw-markets">
              <span className="fw-mk live">
                <span className="fw-dot" />
                Ontario, Canada · Live
              </span>
              <span className="fw-mk">UAE · Coming</span>
              <span className="fw-mk">India · Coming</span>
              <span className="fw-mk">United Kingdom · Coming</span>
            </div>
            <div className="fw-stats">
              <div className="fw-stat">
                <b>{liveCount}+</b>
                <span>Live projects</span>
              </div>
              <div className="fw-stat">
                <b>{pricedCount}</b>
                <span>With published prices</span>
              </div>
              <div className="fw-stat">
                <b>$0</b>
                <span>Platform fee for renters</span>
              </div>
              <div className="fw-stat">
                <b>3</b>
                <span>International markets next</span>
              </div>
            </div>
          </div>
          <div className="fw-globe-wrap fw-rv">
            <GlobeCanvas />
          </div>
        </div>
      </section>

      {/* 04 — WHAT WE DO DIFFERENTLY */}
      <section className="fw-section">
        <div className="fw-wrap">
          <div className="fw-sec-head fw-rv">
            <div>
              <span className="fw-mono">
                <span className="fw-dot" />
                04 — What we do differently
              </span>
              <h2>
                Real projects.
                <br />
                {' '}
                <span className="fw-soft">Real details. Right time.</span>
              </h2>
            </div>
            <p>
              Findle is a technology platform on the buyer’s side, with no aggregated noise and no hidden
              pricing.
            </p>
          </div>
          <div className="fw-steps">
            <div className="fw-step fw-glass fw-rv">
              <div className="fw-num">01</div>
              <div className="fw-glyph fw-lens" aria-hidden="true">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#0A8EA3" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5Z" />
                </svg>
              </div>
              <h3>Discover tomorrow</h3>
              <p>Real projects with real details, at the moment they matter.</p>
            </div>
            <div className="fw-step fw-glass fw-rv">
              <div className="fw-num">02</div>
              <div className="fw-glyph fw-lens" style={{ borderRadius: 16 }} aria-hidden="true">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#0A8EA3" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="7" cy="16" r="4" />
                  <path d="M10 13 20 3" />
                  <path d="M15.5 7.5 18 10" />
                  <path d="M18 5l2.5 2.5" />
                </svg>
              </div>
              <h3>VIP access</h3>
              <p>Every registered user gets the same first look.</p>
            </div>
            <div className="fw-step fw-glass fw-rv">
              <div className="fw-num">03</div>
              <div className="fw-glyph fw-lens" style={{ borderRadius: '50% 50% 16px 50%' }} aria-hidden="true">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#0A8EA3" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="9" />
                  <ellipse cx="12" cy="12" rx="4" ry="9" />
                  <path d="M3 12h18" />
                </svg>
              </div>
              <h3>Global reach</h3>
              <p>For local buyers, NRI investors and portfolio builders.</p>
            </div>
            <div className="fw-step fw-glass fw-rv">
              <div className="fw-num">04</div>
              <div className="fw-glyph fw-lens" style={{ borderRadius: '16px 50% 50% 50%' }} aria-hidden="true">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#0A8EA3" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              </div>
              <h3>Total transparency</h3>
              <p>Sources shown, unconfirmed details labelled.</p>
            </div>
          </div>
        </div>
      </section>

      {/* VISION */}
      <section className="fw-section" style={{ paddingTop: 0 }}>
        <div className="fw-wrap">
          <div className="fw-quote fw-glass fw-rv">
            <span className="fw-mono">
              Our
              <br />
              vision
            </span>
            <div>
              <blockquote>
                “The next great property <em>shouldn’t be a secret.</em>”
              </blockquote>
              <p>Our mission is simple: make tomorrow’s properties discoverable today.</p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="fw-section" style={{ paddingTop: 0 }}>
        <div className="fw-wrap">
          <div className="fw-cta fw-rv">
            <div className="fw-grid-bg" />
            <div className="fw-lens" style={{ left: -60, top: -60, width: 220, height: 220 }} />
            <div className="fw-lens" style={{ right: -40, bottom: -80, width: 280, height: 280 }} />
            <div style={{ position: 'relative' }}>
              <span className="fw-mono">
                <span className="fw-dot" />
                Free to register
              </span>
              <h2 style={{ marginTop: 20 }}>
                Tomorrow’s best properties
                <br />
                {' '}
                <span className="fw-soft">are available today.</span>
              </h2>
              <p>Most people just don’t know where to look. Start with a question.</p>
              <div className="fw-cta-actions">
                <a className="fw-btn fw-btn-dark" href="/directory">
                  Explore projects <span className="fw-arr">↗</span>
                </a>
                <a className="fw-btn fw-btn-cyan" href="/partner">
                  Partner with us
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer — shared component (app/components/FuturisticFooter.tsx);
          the blog pages render the same footer. */}
      <FuturisticFooter />
    </div>
  );
}
