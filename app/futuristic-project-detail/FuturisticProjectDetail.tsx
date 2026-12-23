// Futuristic White — Prompt 3 (Project detail page).
//
// Client shell: nav, hero, gallery, sticky VIP panel, the six numbered
// sections, and the preserved extras (answers tracker, Sam's read,
// documents, about-developer, agents, similar projects). All data arrives
// as props from the server page (app/projects/[slug]/page.tsx) — the
// component never fetches, never formats a price/date/deposit itself,
// and never invents a figure. Interactive islands (EnquiryPanel,
// calculators, ExploreSection, DepositStructure, FinancePreview) are
// imported untouched; only their containers are restyled via .fw-pd CSS.
'use client';

import { useState } from 'react';
import AuthHeaderSlot from '../components/AuthHeaderSlot';
import Link from 'next/link';
import Image from 'next/image';
import ShareButton from '../components/ShareButton';
import SafeImage from '../components/SafeImage';
import FavoriteButton from '../components/FavoriteButton';
import FwFooterSocial from '../components/FwFooterSocial';
import ListingCard from '../components/ListingCard';
import DepositStructure from '../components/DepositStructure';
import { placeholderImageUrl, NOW_SELLING_URL } from '../../lib/placeholder';
import { projectImageAlt, resolveListingImageUrl } from '../../lib/project-image';
import DetailCostButton from '../components/DetailCostButton';
import FinancePreview from '../components/finance/FinancePreview';
import ProjectFinanceCta from '../components/finance/ProjectFinanceCta';
import {
  Accordion,
  MortgageCalculator,
  HstCalculator,
  EnquiryPanel,
  SoldOutPanel,
  ExploreSection,
} from '../projects/[slug]/DetailClient';
import { compareUrl } from '../../lib/project-resolver';
import { canonicalCitySlug } from '../../lib/city-slugs';
import {
  queueCompareNotice,
  compareAddedNoticeText,
  COMPARE_FULL_NOTICE,
  DUPLICATE_COMPARE_NOTICE,
} from '../../lib/compare-notice';
import {
  addCompareEntryFront,
  loadCompareEntries,
  writeCompareEntries,
} from '../../lib/compare-store';
import type { FuturisticProjectDetailProps } from './types';
import SharedNav from '../components/SharedNav';
import AlertSubscribeBox from '../components/AlertSubscribeBox';
import { sectionHasContent } from '../../lib/signup-phase3';
import './futuristic-project-detail.css';

// No-image placeholder: lib/placeholder.ts (Selling -> Now Selling graphic).

function SectionHead({
  num,
  label,
  title,
  soft,
  intro,
}: {
  num?: string;
  label: string;
  title: string;
  soft: string;
  intro?: string;
}) {
  return (
    <div className="pd-section-head">
      <div>
        <p className="pd-mono">
          <span className="pd-dot" aria-hidden="true" />
          {num ? `${num} — ` : ''}
          {label}
        </p>
        <h2>
          {title}{' '}
          <span className="pd-h2-soft">{soft}</span>
        </h2>
      </div>
      {intro ? <p className="pd-section-intro">{intro}</p> : null}
    </div>
  );
}

export default function FuturisticProjectDetail(props: FuturisticProjectDetailProps) {
  const {
    id,
    slug,
    title,
    city,
    neighborhood,
    developer,
    developerPageRoute,
    storeysFact,
    locationConflict,
    priceLabel,
    priceText,
    priceBasisLabel,
    sourceDateLabel,
    bedsDisplay,
    sqftDisplay,
    statusText,
    sellingStatus,
    isSoldOut,
    imageUrl,
    videoUrl,
    description,
    canonicalUrl,
    shareText,
    waLink,
    nidhiWhatsappUrl,
    detailPrice,
    priceBasisFinance,
    occupancyLine,
    depositFact,
    hasDeposit,
    depositLines,
    highlights,
    incentives,
    verifiedUnits,
    documents,
    answers,
    answeredCount,
    samsRead,
    freshnessRows,
    related,
    explore,
    constructionUpdates,
    agentsOnProject,
    topCards,
    bottomCards,
    buyerSummary,
  } = props;

  const [menuOpen, setMenuOpen] = useState(false);
  // Signup Phase 3: one alert form, opened by the one main button
  // ("Get price updates") or the Not-released box button.
  const [alertOpen, setAlertOpen] = useState<null | 'price' | 'missing'>(null);
  // Gallery: one media item per published asset (image, then video).
  // B6: the hero image / video poster go through the Findle-host allowlist
  // (lib/project-image.ts) — a hotlinked builder/portal URL resolves to the
  // branded placeholder for this row's status instead of being requested.
  const resolvedImageUrl = resolveListingImageUrl(imageUrl, sellingStatus, placeholderImageUrl(sellingStatus));
  const media: Array<{ kind: 'image' | 'video'; src: string }> = [
    ...(resolvedImageUrl ? [{ kind: 'image' as const, src: resolvedImageUrl }] : []),
    ...(videoUrl ? [{ kind: 'video' as const, src: videoUrl }] : []),
  ];
  const [activeMedia, setActiveMedia] = useState(0);
  const active = media[activeMedia] ?? null;

  // No-image fallback: Selling projects show the Now Selling graphic,
  // everything else the Coming Soon graphic (lib/placeholder.ts).
  // Sold-out projects show NO graphic at all (Sam's call, Nov 30:
  // "Remove") — placeholderImageUrl returns null, and the gallery
  // renders without an image.
  const noImageSrc = placeholderImageUrl(sellingStatus);
  const noImageAlt =
    noImageSrc === NOW_SELLING_URL ? `${title} — now selling` : `${title} — images coming soon`;

  // Floor plans filter: distinct bed counts from the verified units.
  const bedOptions = Array.from(
    new Set(verifiedUnits.map((u) => u.beds).filter((b): b is number => b !== null)),
  ).sort((a, b) => a - b);
  const [bedFilter, setBedFilter] = useState<number | 'all'>('all');
  const shownUnits =
    bedFilter === 'all' ? verifiedUnits : verifiedUnits.filter((u) => u.beds === bedFilter);

  // Compare: the project is queued in the ONE shared compare store
  // (lib/compare-store, F02) and /compare opens with it pre-selected.
  const handleCompare = () => {
    try {
      const { entries, duplicate, full } = addCompareEntryFront(loadCompareEntries(), {
        id,
        title,
      });
      writeCompareEntries(entries);
      queueCompareNotice(
        full
          ? COMPARE_FULL_NOTICE
          : duplicate
            ? DUPLICATE_COMPARE_NOTICE
            : compareAddedNoticeText('project', entries.length),
      );
      // Whole merged selection — a single-id URL never replaces the tray,
      // and a full tray keeps its three homes (explicit replace only).
      window.location.href = compareUrl(entries.map((e) => e.id));
      return;
    } catch {}
    window.location.href = compareUrl([id]);
  };

  // Brampton Week 1 (Flood Ontario): the city name in the breadcrumb
  // and the "More in {city}" link point at the city landing page
  // (/cities/[city]), not the directory filter view — the city page is
  // the SEO landing page for that city's name.
  const cityHref = city ? `/cities/${canonicalCitySlug(city)}` : '/directory';
  const locationLine = `${neighborhood ? `${neighborhood} · ` : ''}${city || 'Ontario'}`;

  return (
    <div className="fw-pd">
      <SharedNav active="precon" />

      <main>
        <div className="pd-wrap">
          {/* Breadcrumb + share */}
          <div className="pd-crumb-row">
            <nav className="pd-mono pd-crumb" aria-label="Breadcrumb">
              <Link href="/directory">Projects</Link>
              <span aria-hidden="true"> / </span>
              {city ? (
                <>
                  <Link href={cityHref}>{city}</Link>
                  <span aria-hidden="true"> / </span>
                </>
              ) : null}
              <span aria-current="page">{title}</span>
            </nav>
            <ShareButton
              title={`${title} — Findle`}
              text={shareText}
              url={canonicalUrl}
              label="↗ Share project"
            />
          </div>

          {/* Hero: two columns — facts left, gallery right */}
          <section className="pd-hero" aria-label="Project summary">
            <div className="pd-grid-bg" aria-hidden="true" />
            <div className="pd-hero-grid">
              <div className="pd-hero-copy">
                {/* Signup Phase 3 (3.1): first screen, in order — project
                    name, builder, city, home types, price (or "Price not
                    released"), deposit, move-in date, Last checked, then
                    two buttons: "Get price updates" and "Save". Missing
                    facts are not repeated here; they are listed once in
                    the "Not released yet" box below (3.2). */}
                <h1>{title}</h1>
                {developer ? (
                  <p className="pd-mono pd-developer">
                    {developerPageRoute ? (
                      <Link href={developerPageRoute}>{developer}</Link>
                    ) : (
                      developer
                    )}
                  </p>
                ) : null}
                {city ? (
                  <p className="pd-city-line">
                    {locationLine}
                    {locationConflict ? ' · exact location to confirm (see Sources)' : ''}
                  </p>
                ) : null}
                <dl className="pd-buyer-facts">
                  {buyerSummary.rows
                    .filter((r) => !['title', 'builder', 'city'].includes(r.key))
                    .map((r) => (
                      <div key={r.key} className={r.key === 'price' ? 'pd-buyer-price' : undefined}>
                        <dt>{r.label}</dt>
                        <dd>
                          {r.value}
                          {r.note ? <span className="pd-buyer-note"> — {r.note}</span> : null}
                        </dd>
                      </div>
                    ))}
                </dl>
                <p className="pd-provenance">
                  <span>Status:</span> {statusText}
                  {bedsDisplay ? ` · ${bedsDisplay}` : ''}
                  {sqftDisplay ? ` · ${sqftDisplay}` : ''}
                  {storeysFact ? ` · ${storeysFact}` : ''}
                  {sourceDateLabel ? ` · Source: ${sourceDateLabel}` : ''}
                  {documents.length > 0
                    ? ` · builder documents on file (${documents.length})`
                    : ''}
                  . Re-verified against the builder before any offer.
                </p>
                <div className="pd-hero-actions" id="pd-hero-actions">
                  <button
                    type="button"
                    className="pd-btn pd-btn-dark pd-main-btn"
                    aria-expanded={alertOpen !== null}
                    onClick={() => setAlertOpen(alertOpen === 'price' ? null : 'price')}
                  >
                    Get price updates
                  </button>
                  <span className="pd-save pd-save-btn">
                    <FavoriteButton listingId={id} title={title} />
                    <span>Save</span>
                  </span>
                </div>
                {buyerSummary.missing.length > 0 ? (
                  <div className="pd-not-released" aria-label="Not released yet">
                    <strong>Not released yet:</strong> {buyerSummary.missing.join(' · ')}
                    <button
                      type="button"
                      className="pd-text-link pd-not-released-btn"
                      aria-expanded={alertOpen === 'missing'}
                      onClick={() => setAlertOpen(alertOpen === 'missing' ? null : 'missing')}
                    >
                      Tell me when this is published
                    </button>
                  </div>
                ) : null}
                {alertOpen ? (
                  <div className="pd-hero-alert">
                    <AlertSubscribeBox
                      kind="project"
                      projectSlug={slug}
                      projectTitle={title}
                      city={city || undefined}
                      heading={
                        alertOpen === 'missing'
                          ? `Tell me when ${title} publishes the missing facts`
                          : `Get price, deposit and launch updates for ${title}`
                      }
                      cta="Email me updates"
                    />
                  </div>
                ) : null}
                {detailPrice != null || hasDeposit ? (
                <ProjectFinanceCta
                  projectId={id}
                  slug={slug}
                  title={title}
                  priceLabel={priceLabel}
                  priceBasisLabel={priceBasisLabel}
                  depositFact={depositFact}
                  hasDeposit={hasDeposit}
                />
                ) : null}
              </div>

              <div className="pd-gallery">
                <div className="pd-gallery-frame">
                  {active?.kind === 'video' ? (
                    <video
                      src={active.src}
                      poster={resolvedImageUrl || undefined}
                      controls
                      playsInline
                      preload="metadata"
                      className="pd-media"
                    />
                  ) : active?.kind === 'image' ? (
                    <SafeImage
                      src={active.src}
                      alt={projectImageAlt({ title, city, developer })}
                      loading="eager"
                      sizes="(max-width: 768px) 100vw, 720px"
                      className="pd-media"
                    />
                  ) : noImageSrc ? (
                    <img decoding="async"
                      src={noImageSrc}
                      alt={noImageAlt}
                      className="pd-media"
                    />
                  ) : null}
                  <div className="pd-status-badge">
                    <span>{statusText}</span>
                  </div>
                </div>
                {media.length > 0 ? (
                  <div className="pd-thumbs" role="group" aria-label="Project media">
                    {media.map((m, i) => (
                      <button
                        key={`${m.kind}-${i}`}
                        type="button"
                        onClick={() => setActiveMedia(i)}
                        aria-pressed={activeMedia === i}
                        aria-label={m.kind === 'video' ? 'Play project video' : `View image ${i + 1}`}
                        className="pd-thumb"
                        data-active={activeMedia === i}
                      >
                        {m.kind === 'video' ? (
                          <span className="pd-thumb-video">Video</span>
                        ) : (
                          <img decoding="async" src={m.src} alt={projectImageAlt({ title, city, developer })} loading="lazy" />
                        )}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          </section>

          {topCards}
          {/* Sticky section nav */}
          <nav className="pd-section-nav" aria-label="Project sections">
            {sectionHasContent(description, highlights, incentives) ? <a href="#overview">Overview</a> : null}
            {verifiedUnits.length > 0 ? <a href="#floor-plans">Floor Plans</a> : null}
            {hasDeposit ? <a href="#costs">Costs</a> : null}
            <a href="#location">Location</a>
            {documents.length > 0 ? <a href="#documents">Documents</a> : null}
          </nav>

          {/* Body: main sections + sticky side panel */}
          <div className="pd-body">
            <div className="pd-main">
              {/* 01 Overview — hidden when wholly empty (no description,
                  highlights or incentives); labelled missing fields
                  inside populated grids elsewhere still render. */}
              {sectionHasContent(description, highlights, incentives) ? (
              <section className="pd-section" id="overview" aria-label="Overview">
                <SectionHead
                  num="01"
                  label="Overview"
                  title="Overview."
                  soft="What is published so far."
                />
                {description ? (
                  <div className="pd-overview-text"><p>{description}</p></div>
                ) : null}
                {highlights.length > 0 ? (
                  <div className="pd-highlights">
                    {highlights.map((h, i) => (
                      <div key={i} className="pd-highlight pd-glass">
                        <span className="pd-check" aria-hidden="true">
                          ✓
                        </span>
                        <span>{h}</span>
                      </div>
                    ))}
                  </div>
                ) : null}
                {incentives.length > 0 ? (
                  <div className="pd-incentives pd-glass">
                    <p className="pd-mono">
                      <span className="pd-dot" aria-hidden="true" />
                      Limited time
                    </p>
                    <h3>Builder incentives</h3>
                    <ul>
                      {incentives.map((x, i) => (
                        <li key={i}>
                          <span aria-hidden="true">-</span>
                          <span>{x}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </section>
              ) : null}

              {constructionUpdates}

              {/* 02 Floor plans — hidden when no verified units are
                  published (no empty-state block). */}
              {verifiedUnits.length > 0 ? (
              <section className="pd-section" id="floor-plans" aria-label="Verified floor plans">
                <SectionHead
                  num="02"
                  label="Floor plans"
                  title="Floor plans."
                  soft="Verified units only."
                  intro="Specific units verified against a builder document — the price shown is that unit's price, not the project's starting price. Confirm availability with the builder before any offer."
                />
                {(
                  <>
                    <div className="pd-filter-row" role="group" aria-label="Filter floor plans by bedrooms">
                      <button
                        type="button"
                        onClick={() => setBedFilter('all')}
                        aria-pressed={bedFilter === 'all'}
                        className="pd-pill"
                        data-active={bedFilter === 'all'}
                      >
                        All beds
                      </button>
                      {bedOptions.map((b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => setBedFilter(b)}
                          aria-pressed={bedFilter === b}
                          className="pd-pill"
                          data-active={bedFilter === b}
                        >
                          {b} bed
                        </button>
                      ))}
                    </div>
                    {shownUnits.length > 0 ? (
                      <div className="pd-plans-wrap pd-glass">
                        <table className="pd-plans">
                          <thead>
                            <tr>
                              <th scope="col">Plan</th>
                              <th scope="col">Beds</th>
                              <th scope="col">Baths</th>
                              <th scope="col">Sq ft</th>
                              <th scope="col" className="pd-num">
                                Price
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {shownUnits.map((u) => (
                              <tr key={u.id}>
                                <td data-label="Plan">
                                  <div className="pd-plan-name">{u.label}</div>
                                  {u.planLine ? (
                                    <div className="pd-plan-line">{u.planLine}</div>
                                  ) : null}
                                  {u.sourceLine ? (
                                    <div className="pd-plan-source">{u.sourceLine}</div>
                                  ) : null}
                                  <div className="pd-plan-links">
                                    <Link href={u.testMyPurchaseHref}>
                                      Run the numbers for this unit →
                                    </Link>
                                    <Link href={u.compareHref}>Compare this floor plan →</Link>
                                  </div>
                                </td>
                                <td data-label="Beds">{u.beds != null ? u.beds : '—'}</td>
                                <td data-label="Baths">{u.baths != null ? u.baths : '—'}</td>
                                <td data-label="Sq ft">{u.sqftDisplay || '—'}</td>
                                <td data-label="Price" className="pd-num">
                                  {u.priceDisplay ? (
                                    <>
                                      <div className="pd-plan-price">{u.priceDisplay}</div>
                                      <div className="pd-plan-basis">{u.basisDisplay}</div>
                                    </>
                                  ) : (
                                    <span className="pd-not-published">Not published</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="pd-empty pd-glass">
                        <p>No verified units match this filter.</p>
                      </div>
                    )}
                  </>
                )}
              </section>
              ) : null}

              {/* 03 Deposit schedule */}
              {hasDeposit ? (
              <section className="pd-section" id="costs" aria-label="Costs and deposit schedule">
                <SectionHead
                  num="03"
                  label="Deposit schedule"
                  title="Deposit schedule."
                  soft="As published by the builder."
                />
                <div className="pd-deposit-timeline">
                  <DepositStructure lines={depositLines} />
                </div>
                <div className="pd-deposit-links">
                  <Link
                    href={`/finance/test-my-purchase?project=${encodeURIComponent(id)}`}
                    className="pd-btn pd-btn-cyan"
                  >
                    Test My Purchase →
                  </Link>
                  <Link href="/tools/deposit-schedule" className="pd-text-link">
                    Build your own dated payment calendar →
                  </Link>
                  <a
                    href={nidhiWhatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="pd-text-link pd-text-link-teal"
                  >
                    Talk to Nidhi about mortgage, rates &amp; pre-approval →
                  </a>
                </div>
              </section>
              ) : null}

              {/* 04 Location — ExploreSection preserved as-is, container restyled */}
              <section className="pd-section pd-location" id="location" aria-label="Location">
                <p className="pd-mono pd-location-label">
                  <span className="pd-dot" aria-hidden="true" />
                  04 — Location
                </p>
                <ExploreSection project={explore} />
              </section>

              {/* 05 Documents — after Location, matching the sticky nav order
                  Overview | Floor Plans | Costs | Location | Documents */}
              {documents.length > 0 ? (
              <section className="pd-section" id="documents" aria-label="Documents">
                  <SectionHead
                    num="05"
                    label="Builder documents"
                    title="Documents."
                    soft="From the builder, on file."
                  />
                  {(
                    <div className="pd-docs">
                      {documents.map((d, i) => (
                        <a
                          key={i}
                          href={d.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="pd-doc pd-glass"
                        >
                          <span>{d.label}</span>
                          <span aria-hidden="true">→</span>
                        </a>
                      ))}
                    </div>
                  )}
                  <p className="pd-offer-check">
                    Have a builder offer sheet for {title}?{' '}
                    <Link href={`/check-a-builder-offer?project=${id}`}>Check it here</Link>{' '}
                    — see what is included, what you owe first, and what to get confirmed in
                    writing.
                  </p>
              </section>
              ) : null}

              {/* 06 Plan your purchase — hidden when no exact price is
                  published: calculators with no real price answer nothing. */}
              {detailPrice != null ? (
              <section className="pd-section" aria-label="Plan your purchase">
                <SectionHead
                  num="06"
                  label="Plan your purchase"
                  title="Plan your purchase."
                  soft="Your numbers, before you sign."
                />
                <div className="pd-finance">
                  <FinancePreview
                    projectId={id}
                    projectSlug={slug}
                    title={title}
                    priceText={priceText}
                    depositLines={depositLines}
                    city={city || ''}
                    priceBasis={priceBasisFinance}
                    exactPriceDollars={detailPrice ?? null}
                  />
                </div>
                {!isSoldOut ? (
                  <>
                    <div className="pd-cost-btn">
                      <DetailCostButton defaultPrice={detailPrice} />
                    </div>
                    <div className="pd-calculators">
                      <MortgageCalculator priceText={priceText} exactPriceDollars={detailPrice ?? null} />
                      <HstCalculator priceText={priceText} priceBasis={priceBasisFinance} exactPriceDollars={detailPrice ?? null} />
                    </div>
                  </>
                ) : null}
              </section>
              ) : null}

              {/* 07 Sources */}
              <section className="pd-section" aria-label="Source and freshness">
                <SectionHead
                  num="07"
                  label="Sources"
                  title="Sources."
                  soft="Where every figure came from."
                  intro="Where each key fact came from and when it was last updated. Per-field source dates are not on file yet — “last updated” is when Findle's record last changed, not a builder re-verification date. Confirm the exact unit, price and terms with the sales centre before making decisions."
                />
                <div className="pd-sources pd-glass">
                  {freshnessRows.map((row) => (
                    <div key={row.field} className="pd-source-row">
                      <div className="pd-mono">{row.field}</div>
                      <div>
                        <div className="pd-source-value">{row.value}</div>
                        {[row.sourceLabel, row.dateLabel].filter(Boolean).join(' · ') ? (
                          <div className="pd-source-meta">
                            {[row.sourceLabel, row.dateLabel].filter(Boolean).join(' · ')}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* What's answered, and what's not */}
              {answeredCount > 0 ? (
              <section className="pd-section" aria-label="What is answered">
                <div className="pd-section-head">
                  <div>
                    <p className="pd-mono">
                      <span className="pd-dot" aria-hidden="true" />
                      Six questions
                    </p>
                    <h2>
                      What&apos;s answered,{' '}
                      <span className="pd-h2-soft">and what&apos;s not.</span>
                    </h2>
                  </div>
                  <p className="pd-answered-count">{answeredCount} of 6 answered</p>
                </div>
                <div className="pd-answers">
                  {answers.filter((x) => x.a).map((x) => (
                    <div key={x.q} className="pd-answer pd-glass">
                      <div className="pd-answer-head">
                        <span className="pd-answer-mark" data-answered={Boolean(x.a)} aria-hidden="true">
                          {x.a ? '✓' : '?'}
                        </span>
                        <span className="pd-answer-q">{x.q}</span>
                      </div>
                      {x.a ? (
                        <p>{x.a}</p>
                      ) : (
                        <p className="pd-answer-empty">
                          Not answered yet.{' '}
                          <a href={waLink} target="_blank" rel="noopener noreferrer">
                            Ask Findle
                          </a>{' '}
                          and we&apos;ll get you the reply.
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
              ) : null}

              {/* Findle's read */}
              {samsRead ? (
                <section className="pd-section" aria-label="Findle's read">
                  <div className="pd-read pd-glass">
                    <p className="pd-mono">
                      <span className="pd-dot" aria-hidden="true" />
                      Findle&apos;s Read
                    </p>
                    <div className="pd-read-body">
                      <Image
                        src="/sam-sharma.jpg"
                        alt="Sam Sharma"
                        width={80}
                        height={80}
                        className="pd-read-photo"
                      />
                      <div>
                        <p className="pd-read-quote">&ldquo;{samsRead}&rdquo;</p>
                        <p className="pd-read-byline">— Findle</p>
                      </div>
                    </div>
                  </div>
                </section>
              ) : null}

              {/* About developer */}
              <section className="pd-section" aria-label="About the builder">
                <Accordion title={`About ${developer || 'the builder'}`} defaultOpen={false}>
                  <p>
                    {developer || 'This builder'} is bringing {title} to {city || 'Ontario'}.
                    Register for VIP access to receive the full builder package, floor plans
                    and launch-day pricing.
                  </p>
                  {developerPageRoute ? (
                    <Link href={developerPageRoute} className="pd-text-link">
                      More from this builder →
                    </Link>
                  ) : null}
                </Accordion>
              </section>

              {agentsOnProject}
            </div>

            {/* Sticky glass side panel (desktop) */}
            <aside className="pd-aside" id="pd-vip" aria-label="VIP access and actions">
              <div className="pd-aside-in pd-glass">
                <div className="pd-aside-actions">
                  <span className="pd-save">
                    <FavoriteButton listingId={id} title={title} />
                    <span>Save</span>
                  </span>
                  <button type="button" onClick={handleCompare} className="pd-btn pd-btn-ghost pd-compare-btn">
                    Compare
                  </button>
                  <Link
                    href={`/finance/test-my-purchase?project=${encodeURIComponent(id)}`}
                    className="pd-btn pd-btn-ghost pd-compare-btn"
                  >
                    Run my numbers
                  </Link>
                  <ShareButton
                    title={`${title} — Findle`}
                    text={shareText}
                    url={canonicalUrl}
                    label="Live project page ↗"
                  />
                </div>
                {isSoldOut ? (
                  <SoldOutPanel projectTitle={title} waLink={waLink} city={city} />
                ) : (
                  <EnquiryPanel id={id} projectTitle={title} waLink={waLink} />
                )}
              </div>
            </aside>
          </div>

          {/* Signup Phase 3 (3.3): Truth Sheet + Findle Score, further down. */}
          {bottomCards}

          {/* Similar projects */}
          {related.length > 0 ? (
            <section className="pd-section" aria-label="Similar projects">
              <div className="pd-section-head">
                <div>
                  <p className="pd-mono">
                    <span className="pd-dot" aria-hidden="true" />
                    Keep exploring
                  </p>
                  <h2>
                    Similar projects{' '}
                    <span className="pd-h2-soft">More in {city}.</span>
                  </h2>
                </div>
                <Link href={cityHref} className="pd-text-link pd-section-link">
                  View all →
                </Link>
              </div>
              <div className="pd-related">
                {related.map((r) => (
                  <ListingCard key={r.id} listing={r} />
                ))}
              </div>
            </section>
          ) : null}

          <p className="pd-eoe">
            All details — pricing, availability, floor plans, incentives — are builder-published
            and subject to change without notice. E.&amp;O.E. Confirm with the sales centre
            before making decisions.
          </p>
        </div>
      </main>

      <footer className="pd-footer">
        <div className="pd-wrap">
          <div className="pd-foot">
            <div>
              <a href="/" className="pd-logo" aria-label="Findle Global home">
                <img decoding="async" className="pd-logo-full" src="/assets/findle-logo.webp" alt="Findle" />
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
                  <a href="mailto:connect@findle.global">connect@findle.global</a>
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
          <p className="pd-disclaimer">
            Findle is owned and operated by Sam Sharma Realty. Sam Sharma, REALTOR&reg;, Century 21
            Property Zone Realty Inc., Brokerage, 5 Montpelier Street Unit 313, Brampton ON
            L6Y 6H4, RECO licence 9628895, 905-805-4955, connect@findle.global.
          </p>
          <p className="pd-disclaimer">
            Planning estimates only — never an offer, never financial advice.
          </p>
          <p className="pd-disclaimer">
            Findle Global is a real estate technology platform and is not a licensed real estate
            brokerage. All pre-construction project details — pricing, availability, floor plans,
            incentives — are sourced from developer and builder partners and subject to change
            without notice. Always conduct independent due diligence and consult a licensed real
            estate professional registered with RECO before making purchase decisions.
          </p>
          <div className="pd-wordmark">Findle</div>
          <div className="pd-foot-base pd-mono">
            <span>© 2026 Findle Global</span>
            <FwFooterSocial />
            <span>Pre-construction · Resale · Rentals · Finance</span>
          </div>
        </div>
      </footer>

      {/* Mobile bottom bar (3.4): one main button on phones. */}
      <div className="pd-bottombar pd-glass">
        <a href="#pd-hero-actions" className="pd-btn pd-btn-dark">
          Get price updates
        </a>
      </div>
    </div>
  );
}
