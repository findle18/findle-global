'use client';

// Cinematic Findle landing — /cinematic (preview only).
// Samana spirit, Findle's own design: Sam's uploaded Toronto 2050
// video as the full-bleed hero, a scrolling city marquee,
// an Explore Ontario city rail, an auto-advancing project showcase, and
// a numbers band. No new dependencies — native video + CSS keyframes
// + IntersectionObserver + intervals. Reduced-motion and data-saver
// visitors keep the static poster hero.
import { useEffect, useRef, useState } from "react";
import ThreeDoorHero, { ThreeDoorCards } from "./ThreeDoors";
import BookStrip from "../components/BookStrip";
import dynamic from "next/dynamic";
const FindleGPTWidget = dynamic(() => import("../components/FindleGPTWidget"), { ssr: false });
const HomeMap = dynamic(() => import("./HomeMap"), { ssr: false });
const PersistentCompareTray = dynamic(() => import("../components/CompareTray").then(m => m.PersistentCompareTray), { ssr: false });

export type CinematicSlide = {
  slug: string;
  title: string;
  city: string;
  developer: string;
  price: string;
  detail: string;
  imageUrl: string;
  imageAlt: string;
  status: string;
};

export type CinematicCity = {
  slug: string;
  name: string;
  total: number;
  selling: number;
  imageUrl: string;
  imageAlt: string;
};

export type CinematicCompare = {
  slug: string;
  name: string;
  city: string;
  price: string;
  deposit: string;
  closing: string;
};


// Broken-image safety (house pattern — see SafeImage): a photo that
// fails to load falls back to the branded placeholder instead of a
// broken-image icon. The sources here are verified live assets, so
// this should never fire for a real visitor.
const FALLBACK_SRC = "/fallback-navy.jpg";
const onImgError = (e: React.SyntheticEvent<HTMLImageElement>) => {
  const img = e.currentTarget;
  if (img.src.endsWith(FALLBACK_SRC)) return;
  img.src = FALLBACK_SRC;
};

const HERO_VIDEO_SRC = "/videos/cinematic/continuous-flight-hero.mp4";

export default function CinematicLanding({
  slides,
  cities,
  compare,
  heroPosterUrl,
  pricedCount,
  countText,
}: {
  slides: CinematicSlide[];
  cities: CinematicCity[];
  compare: CinematicCompare[];
  heroPosterUrl: string;
  pricedCount: number | null;
  // E2 + Sam Dec 3: exact live project count from lib/counts.ts;
  // null omits the number phrase rather than a hardcoded total.
  countText: string | null;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [allowHeroVideo, setAllowHeroVideo] = useState(false);
  const [heroVideoFailed, setHeroVideoFailed] = useState(false);

  // The poster is the server-rendered hero. Only attach the video
  // source after mount when motion is welcome and data saver is off;
  // this keeps reduced-motion/data-saver visits truly static and
  // avoids downloading the clip for them.
  useEffect(() => {
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const connection = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection;
    const desktop = window.matchMedia("(min-width: 1024px)").matches;
    const fast = !(connection as { effectiveType?: string } | undefined)?.effectiveType || ["4g"].includes((connection as { effectiveType?: string }).effectiveType!);
    const t = window.setTimeout(() => setAllowHeroVideo(desktop && fast && !reducedMotion && !connection?.saveData), 4000);
    return () => window.clearTimeout(t);
  }, []);
  const total = slides.length;
  const active = slides[index] ?? slides[0];

  // Scroll reveal — same pattern as the homepage (.fw-rv → .in).
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const els = Array.from(root.querySelectorAll<HTMLElement>(".cin-rv"));
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      els.forEach((el) => el.classList.add("in"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            (e.target as HTMLElement).classList.add("in");
            io.unobserve(e.target);
          }
        });
      },
      { threshold: 0.12 },
    );
    els.forEach((el) => { if (el instanceof Element) io.observe(el); });
    return () => io.disconnect();
  }, []);

  // Showcase auto-advance (6s), paused on hover/focus or reduced motion.
  useEffect(() => {
    if (paused || total <= 1) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setInterval(
      () => setIndex((i) => (i + 1) % total),
      6000,
    );
    return () => window.clearInterval(t);
  }, [paused, total]);

  return (
    <div ref={rootRef} className="cin">
      {/* ---------- HERO ---------- */}
      <section className="cin-hero" aria-label="Findle — Discover Tomorrow Today.">
        <div className="cin-hero-media" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="cin-hero-poster"
            src={heroPosterUrl}
            alt="Toronto street at dusk leading to high-rise towers under construction with cranes"
            fetchPriority="high"
            onError={onImgError}
          />
          {allowHeroVideo && !heroVideoFailed ? (
            <video
              className="cin-hero-video"
              autoPlay
              muted
              loop
              playsInline
              preload="none"
              poster={heroPosterUrl}
              disablePictureInPicture
              tabIndex={-1}
              onError={() => setHeroVideoFailed(true)}
            >
              <source
                src={HERO_VIDEO_SRC}
                type="video/mp4"
                onError={() => setHeroVideoFailed(true)}
              />
            </video>
          ) : null}
          <div className="cin-hero-scrim" />
        </div>
        <div className="cin-hero-copy">
          {/* Three doors. One Findle. (Sam, Dec 14): Buy / Rent /
              Finance toggle over the cinematic media; Buy keeps the
              guided pre-construction search and a separate Resale
              MLS® search — never mixed. */}
          <ThreeDoorHero countText={countText} />
          {/* Ask pill below the intake, in flow — never fixed over it. */}
          <FindleGPTWidget placement="inline" />
          <PersistentCompareTray />
        </div>
      </section>

      {/* ---------- THREE DOOR CARDS (Sam, Dec 14) ---------- */}
      <ThreeDoorCards countText={countText} />
      {/* Slim book strip (Sam, Dec 15) — one line below the doors. */}
      <BookStrip />
      <HomeMap />

      {/* ---------- TRUST STRIP + QUICK ENTRY (conversion, Dec 12) ----------
          Verified live counts only (props from lib/counts.ts); city
          chips link the live city guides; entry points use real
          directory filters (newest sort, coming-soon status). */}
      <section className="cin-trust" aria-label="Findle at a glance">
        <div className="cin-wrap">
          <ul className="cin-trust-stats">
            <li><strong>{countText ?? "Ontario"}</strong><span>projects tracked</span></li>
            <li><strong>{pricedCount !== null ? pricedCount.toLocaleString("en-CA") : "—"}</strong><span>with published prices</span></li>
            <li><strong>{cities.length}</strong><span>Ontario city guides</span></li>
          </ul>
          <nav className="cin-quick-chips" aria-label="Popular cities">
            {["brampton","mississauga","caledon","oakville","toronto","whitby"].map((slug) => {
              const c = cities.find((x) => x.slug === slug);
              return c ? (
                <a key={slug} className="cin-quick-chip" href={`/cities/${slug}`}>
                  {c.name} <small>{c.total}</small>
                </a>
              ) : null;
            })}
          </nav>
          <div className="cin-quick-chips cin-quick-entry" aria-label="Quick entry points">
            <a className="cin-quick-chip cin-quick-chip-accent" href="/directory?sort=newest">Newest projects →</a>
            <a className="cin-quick-chip" href="/directory?status=coming-soon">Coming soon →</a>
            <a className="cin-quick-chip" href="/finance/readiness">Can I afford it? →</a>
          </div>
          <p className="cin-signup-line">
            Free account: save homes and compare projects side by side.{" "}
            <a href="/sign-in">Create free account →</a>
          </p>
        </div>
      </section>

      {/* ---------- EXPLORE ONTARIO ---------- */}
      <section className="cin-section cin-cities" id="cities" aria-label="Explore Ontario">
        <div className="cin-wrap">
          <p className="cin-eyebrow cin-rv">Explore Ontario</p>
          <h2 className="cin-rv">Pick a city. See what&rsquo;s launching.</h2>
          <ul className="cin-city-rail cin-rv">
            {cities.map((city) => (
              <li key={city.slug} className="cin-city-card">
                <a
                  href={`/cities/${city.slug}`}
                  aria-label={`Explore ${city.name} — ${city.total} projects, ${city.selling} selling`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={city.imageUrl} alt={city.imageAlt} loading="lazy" decoding="async" onError={onImgError} />
                  <span className="cin-city-scrim" aria-hidden="true" />
                  <span className="cin-city-content">
                    <span className="cin-city-name">{city.name}</span>
                    <span className="cin-city-count">
                      {city.total} projects · {city.selling} selling
                    </span>
                    <span className="cin-city-explore">
                      Explore {city.name} <span aria-hidden="true">→</span>
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ---------- SHOWCASE ---------- */}
      <section
        className="cin-section cin-showcase"
        id="showcase"
        aria-label="Featured projects"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={() => setPaused(false)}
      >
        <div className="cin-wrap">
          <p className="cin-eyebrow cin-rv">Featured projects</p>
          <h2 className="cin-rv">The projects buyers ask about.</h2>
          <div className="cin-stage cin-rv">
            {slides.map((slide, i) => (
              <figure
                key={slide.slug}
                className={`cin-slide ${i === index ? "on" : ""}`}
                aria-hidden={i === index ? undefined : true}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {i === index ? <img
                  src={slide.imageUrl}
                  alt={slide.imageAlt}
                  loading="lazy" decoding="async"
                  onError={onImgError}
                /> : null}
                <span className="cin-badge">{slide.status}</span>
              </figure>
            ))}
            <figcaption className="cin-caption" aria-live="polite">
              <span className="cin-caption-place">
                {active.city} · {active.developer}
              </span>
              <span className="cin-caption-title">{active.title}</span>
              <span className="cin-caption-price">{active.price}</span>
              <span className="cin-caption-detail">{active.detail}</span>
              <a className="cin-btn cin-btn-dark" href={`/projects/${active.slug}`}>
                View project <span aria-hidden="true">↗</span>
              </a>
            </figcaption>
          </div>
          <div className="cin-controls">
            <button
              type="button"
              className="cin-arrow"
              aria-label="Previous project"
              onClick={() => setIndex((index - 1 + total) % total)}
            >
              ←
            </button>
            <div className="cin-dots" role="tablist" aria-label="Choose a project">
              {slides.map((slide, i) => (
                <button
                  key={slide.slug}
                  type="button"
                  role="tab"
                  aria-selected={i === index}
                  aria-label={`${slide.title}, ${slide.city}`}
                  className={i === index ? "on" : undefined}
                  onClick={() => setIndex(i)}
                />
              ))}
            </div>
            <button
              type="button"
              className="cin-arrow"
              aria-label="Next project"
              onClick={() => setIndex((index + 1) % total)}
            >
              →
            </button>
          </div>
        </div>
      </section>

      {/* ---------- NUMBERS ---------- */}
      <section className="cin-section cin-numbers" aria-label="Findle in numbers">
        <div className="cin-wrap cin-numbers-grid">
          <div className="cin-number cin-rv">
            <span className="cin-number-value">{countText ?? 'Ontario'}</span>
            <span className="cin-number-label">
              Ontario projects tracked in one place
            </span>
          </div>
          <div className="cin-number cin-rv">
            <span className="cin-number-value">{pricedCount !== null ? pricedCount.toLocaleString('en-CA') : '—'}</span>
            <span className="cin-number-label">
              with published prices you can compare now
            </span>
          </div>
          <a
            className="cin-number cin-number-link cin-rv"
            href="/projects/northshore-condos-burlington"
            aria-label="Northshore Condos, Burlington — from $330,212 net"
          >
            <span className="cin-number-value cin-number-value-price">
              From $330,212 net
            </span>
            <span className="cin-number-label">
              verified Burlington condo pricing on Findle
            </span>
            <span className="cin-number-cta">
              View Northshore Condos <span aria-hidden="true">→</span>
            </span>
          </a>
        </div>
      </section>

      {/* ---------- HOW IT WORKS ----------
          Sam Dec 3, 2026: the three tall step cards were mostly empty
          space. Replaced with a compact, actionable trio — quick-start
          directory chips, a real verified mini-compare, and finance
          tools. Search lives in the hero, so no duplicate search card. */}
      <section className="cin-section cin-how" aria-label="How Findle works">
        <div className="cin-wrap">
          <p className="cin-eyebrow cin-rv">How it works</p>
          <h2 className="cin-rv">Find your deal, fast</h2>
          <div className="cin-steps">
            <div className="cin-step cin-rv">
              <span className="cin-step-no">01 · Find fast</span>
              <h3>Start with a budget or a city</h3>
              <p>Use the search and filters up top, or browse everything.</p>
              <a className="cin-step-link" href="/directory">
                Browse {countText ? `all ${countText} projects` : 'all projects'}{' '}
                <span aria-hidden="true">→</span>
              </a>
            </div>
            <div className="cin-step cin-rv">
              <span className="cin-step-no">02 · Compare</span>
              <h3>Real numbers, side by side</h3>
              <div className="cin-compare-visual">
                {compare.map((c) => (
                  <a
                    key={c.slug}
                    className="cin-compare-head"
                    href={`/projects/${c.slug}`}
                  >
                    {c.name}
                    <small>{c.city}</small>
                  </a>
                ))}
                {compare.map((c) => (
                  <span key={`${c.slug}-price`}>
                    <small>Price</small>
                    {c.price}
                  </span>
                ))}
                {compare.map((c) => (
                  <span key={`${c.slug}-deposit`}>
                    <small>Deposit</small>
                    {c.deposit}
                  </span>
                ))}
                {compare.map((c) => (
                  <span key={`${c.slug}-closing`}>
                    <small>Closing</small>
                    {c.closing}
                  </span>
                ))}
              </div>
              <a className="cin-step-link" href="/compare">
                Compare any projects <span aria-hidden="true">→</span>
              </a>
            </div>
            <div className="cin-step cin-rv">
              <span className="cin-step-no">03 · Check your numbers</span>
              <h3>Plan the deposit &amp; closing</h3>
              <p>
                See how deposits are scheduled and what the monthly
                picture looks like — before you talk to anyone.
              </p>
              <div className="cin-chips">
                <a className="cin-chip" href="/tools/deposit-schedule">
                  Deposit schedule
                </a>
                <a className="cin-chip" href="/finance/monthly-payment">
                  Monthly payment
                </a>
                <a className="cin-chip" href="/finance/affordability">
                  Affordability
                </a>
              </div>
              <a className="cin-step-link" href="/finance">
                Explore finance tools <span aria-hidden="true">→</span>
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- RENTALS ---------- */}
      <section className="cin-section cin-rentals" aria-label="Rentals">
        <div className="cin-wrap cin-rentals-in cin-rv">
          <div>
            <p className="cin-eyebrow">Rentals</p>
            <h2>Rentals are live.</h2>
            <p className="cin-lede">
              Live MLS® rentals are here — plus pre-construction homes.
            </p>
          </div>
          <a className="cin-btn cin-btn-ghost" href="/rentals">
            Browse rentals
          </a>
        </div>
      </section>

      {/* ---------- CTA ---------- */}
      <section className="cin-cta" aria-label="Get started">
        <div className="cin-wrap cin-cta-in">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img decoding="async"
            className="cin-brandmark"
            src="/findle2.webp"
            alt="Findle"
            width={120}
            height={120}
            loading="lazy"
          />
          <h2 className="cin-rv">Get in before the market does.</h2>
          <p className="cin-rv">{countText ? `${countText} projects. ` : ''}One place to find them.</p>
          <div className="cin-hero-ctas cin-rv">
            <a className="cin-btn cin-btn-dark" href="/directory">
              Browse projects <span aria-hidden="true">↗</span>
            </a>
          </div>
        </div>
      </section>

      {/* ---------- STICKY MOBILE ACTIONS (conversion, Dec 12) ----------
          Customer-tapped only: Call / WhatsApp open the visitor's own
          apps; FindleGPT goes to /ask. Mobile only, safe-area aware,
          body padding in CSS keeps footer/content clear of it. */}
      <nav className="cin-sticky-actions" aria-label="Quick actions">
        <a href="tel:+14374320003">Call</a>
        <a
          href="https://wa.me/14374320003?text=Hi%20Findle%2C%20I%27m%20looking%20for%20a%20new-build%20home."
          target="_blank"
          rel="noopener noreferrer"
        >
          WhatsApp
        </a>
        <a className="cin-sticky-primary" href="/ask">FindleGPT</a>
      </nav>

      {/* ---------- SOURCES ---------- */}
      <p className="cin-sources">
        Project prices as displayed on Findle&rsquo;s city pages, verified
        against builder sources in Findle&rsquo;s November 2026 field check.
        Census figures: Statistics Canada, 2021 Census. City project counts
        are live from Findle&rsquo;s listings database. Confirm the current
        price list with the builder before an offer.
      </p>
    </div>
  );
}
