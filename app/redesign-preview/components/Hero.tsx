// Preview hero + demo panel + entry bar (brief §6.2) — Appendix D.
// The Ask hero leads the page, with a quick-action row under the entry
// nav (Paige parity). The Phase A Living Earth globe greeter that used
// to sit above it was removed 2026-11-14 on Sam's instruction; the
// Living Earth components remain in the tree for the /dev harness.
import Image from 'next/image';
import Link from 'next/link';
import { type Project } from '../lib/data';
import { Chip, PriceBlock, ProjectImg } from './helpers';
import { L } from './icons';

import { SUGGESTED_QUESTIONS, suggestedWindow } from '../../../lib/suggested-questions';

// Suggested questions (Nov 24, 2026): a pool of 20+ questions, shown
// one window of three at a time. RedesignClient rotates the window
// through the pool (data-suggested-questions) so the ideas keep
// changing; the server renders the first window so the hero is
// complete before any client script runs.
const CHIPS = suggestedWindow(0);

export interface DemoScene {
  q: string;
  a: string;
  projects: Project[];
}

export function Hero({ total, scenes }: { total: number; scenes: DemoScene[] }) {
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero-bg" aria-hidden="true">
        <div className="aurora aurora--1" />
        <div className="aurora aurora--2" />
        <div className="aurora aurora--3" />
        <div className="grid-floor">
          <div className="grid-plane" />
        </div>
        <div className="grain" />
      </div>
      <div className="wrap hero-grid">
        <div className="hero-copy">
          <p className="hero-count">
            <span className="pulse" aria-hidden="true" />
            <span>
              Tracking <span className="count" data-count={total}>{total}</span>+ new-build projects across Ontario.
            </span>
          </p>
          <h1 id="hero-title" className="display">
            Ask about any <span className="electric">pre-con project.</span>
          </h1>
          <p className="hero-sub">Plain questions. Straight answers.</p>
          <form className="ask" role="search" action="/ask" method="get">
            <label className="sr-only" htmlFor="ask-q">
              Ask Findle about any pre-construction project
            </label>
            <div className="beam ask-beam">
              <div className="ask-field">
                <L.Sparkles className="i ask-icon" strokeWidth={1.5} />
                <input
                  id="ask-q"
                  name="q"
                  type="text"
                  autoComplete="off"
                  enterKeyHint="search"
                  placeholder="Ask anything, e.g. Vaughan towns under $1M?"
                  data-short-placeholder="e.g. Vaughan towns under $1M?"
                />
                <button className="btn btn--primary ask-btn" type="submit" aria-label="Ask Findle">
                  <span className="ask-btn-full">Ask Findle</span>
                  <span className="ask-btn-short" aria-hidden="true">
                    Ask
                  </span>
                </button>
              </div>
            </div>
            <div className="ask-chips">
              <p className="sr-only" id="chips-label">
                Suggested questions
              </p>
              <ul
                className="chips"
                aria-labelledby="chips-label"
                data-suggested-questions={JSON.stringify(SUGGESTED_QUESTIONS)}
              >
                {CHIPS.map((q) => (
                  <li key={q}>
                    <button className="qchip" type="button" data-q={q}>
                      {q}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </form>
        </div>
        <div
          className="demo"
          role="img"
          aria-label="Example of Ask Findle answering: which Vaughan towns are launching soon, what is selling in Oakville, and Markham condos under $650K, with matching projects and prices."
          data-demo
        >
          <div className="demo-panel" aria-hidden="true">
            <div className="demo-head">
              {/* GAP: dark logo mark (brand/findle-mark.png) missing — no logo rendered. */}
              <span className="demo-title">Ask Findle</span>
              <span className="demo-tag">Example</span>
            </div>
            <div className="demo-body">
              <p className="demo-q">
                <span className="demo-q-text" data-demo-q>
                  {scenes[0].q}
                </span>
                <span className="caret" />
              </p>
              <div className="demo-stage">
                <div className="demo-scan" data-demo-scan>
                  <span className="scan-bar" />
                  <span className="scan-text">Searching {total}+ projects</span>
                </div>
                {scenes.map((s, i) => (
                  <div key={s.q} className={`demo-scene${i === 0 ? ' is-on' : ''}`} data-scene data-q={s.q}>
                    <p className="demo-a">{s.a}</p>
                    <ul className="demo-list">
                      {s.projects.map((p) => (
                        <li key={p.slug} className="demo-row">
                          {p.image ? (
                            // Perf-fix step 8: the first (visible) demo scene's
                            // images are eager/high-priority; later scenes lazy.
                            <ProjectImg p={p} sizes="64px" alt="" eager={i === 0} />
                          ) : null}
                          <div className="demo-row-text">
                            <span className="demo-name">{p.name}</span>
                            <span className="demo-meta">
                              {p.city} · {p.builder}
                            </span>
                          </div>
                          <div className="demo-row-end">
                            <PriceBlock p={p} cls="price--demo" />
                            <Chip p={p} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
            <div className="demo-foot">
              <span>
                <L.BadgeCheck className="i" strokeWidth={1.5} />
                Prices as published by builders
              </span>
              <span className="demo-dots">
                {scenes.map((_, i) => (
                  <i key={i} className={i === 0 ? 'is-on' : undefined} />
                ))}
              </span>
            </div>
          </div>
        </div>
      </div>
      <div className="wrap">
        <nav className="entry" aria-label="Ways to start">
          <Link className="entry-item" href="/ask">
            <span className="entry-icon">
              <L.MessageCircle className="i" strokeWidth={1.5} />
            </span>
            <span className="entry-text">
              <span className="entry-title">Ask Findle</span>
              <span className="entry-desc">Type it like you&rsquo;d say it.</span>
            </span>
            <L.ArrowRight className="i entry-arrow" strokeWidth={1.5} />
          </Link>
          <Link className="entry-item" href="/directory">
            <span className="entry-icon">
              <L.Building2 className="i" strokeWidth={1.5} />
            </span>
            <span className="entry-text">
              <span className="entry-title">Browse {total}+ projects</span>
              <span className="entry-desc">Real prices, floor plans and builder incentives.</span>
            </span>
            <L.ArrowRight className="i entry-arrow" strokeWidth={1.5} />
          </Link>
          <Link className="entry-item entry-item--person" href="/talk-to-sam">
            <Image className="entry-avatar" src="/sam-sharma.jpg" width={240} height={240} alt="" fetchPriority="high" />
            <span className="entry-text">
              <span className="entry-title">Talk to a real person</span>
              <span className="entry-desc">Sam Sharma, REALTOR®</span>
            </span>
            <L.ArrowRight className="i entry-arrow" strokeWidth={1.5} />
          </Link>
          <Link className="entry-item" href="/check-a-builder-offer">
            <span className="entry-icon">
              <L.FileText className="i" strokeWidth={1.5} />
            </span>
            <span className="entry-text">
              <span className="entry-title">Check a builder offer</span>
              <span className="entry-desc">Upload your sheet — see what it really says.</span>
            </span>
            <L.ArrowRight className="i entry-arrow" strokeWidth={1.5} />
          </Link>
        </nav>
        <nav className="quickrow" aria-label="Quick actions">
          <Link className="quickrow-item" href="/finance/test-my-purchase">
            Test My Purchase
          </Link>
          <a className="quickrow-item" href="#explore">
            Explore the map
          </a>
          <Link className="quickrow-item" href="/talk-to-sam?type=valuation">
            Home valuation — request
          </Link>
          <Link className="quickrow-item" href="/talk-to-sam">
            Talk to a Findle Expert
          </Link>
        </nav>
      </div>
    </section>
  );
}
