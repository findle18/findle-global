// Futuristic White — City landing page (/cities/[city]).
//
// Brampton Week 1 (Flood Ontario, Tier 1). Server component: all data
// arrives as props from app/cities/[city]/page.tsx, which fetches via
// lib/city-page.ts — nothing here is hardcoded, every number is computed
// from the live rows for the city at render time. The curated copy in
// lib/city-content.ts (2021 Census facts + builder-verified anchors for
// the 5 curated cities; Dec 1, 2026 local-context / deposit / FAQ copy
// for the top 15 — Phase C) renders only for the cities that have it;
// the NEW anchors section finally surfaces those verified figures —
// the old dark page rendered the intro and facts but never the anchors.
//
// Standing rules honoured: exactly one H1; unique title /
// description / canonical per city (page.tsx); JSON-LD (CollectionPage + ItemList +
// BreadcrumbList, plus FAQPage where the FAQ renders) describes only
// what is visible on the page. Grid prices are the DB's as-listed
// starting prices with the E.&O.E. caveat — the builder-verified
// figures live in the anchors section, flagged where confirmation is
// still needed. No broker-payment text anywhere.
import Link from 'next/link';
import AuthHeaderSlot from '../components/AuthHeaderSlot';
import ListingCard from '../components/ListingCard';
import FwFooterSocial from '../components/FwFooterSocial';
import MarketPulseCard from '../components/MarketPulseCard';
import { marketPulse } from '../../lib/market-pulse';
import { C3_CITY_SLUGS, CITY_NEIGHBOURS, getCityContent } from '../../lib/city-content';
import type { CityPageData } from '../../lib/city-page';
import type { LocalSeoLanding } from '../../lib/local-seo';
import { displayStatus } from '../../lib/status';
import { formatPrice } from '../../lib/format';
import { projectUrl } from '../../lib/project-url';
import { cleanCuratedParagraphs, hasStaleCount, liveLocalContext } from '../../lib/city-stats-copy';
import './futuristic-city.css';

const GRID_LIMIT = 12;

// PR2: Dec 1 Ontario deposit typical removed — stale second as-of date.

/** Peel + Halton neighbours + Toronto — the fallback for cities
 *  outside the top 15 (no per-city map yet; a full 87-city map is out
 *  of C3 scope). The top 15 use CITY_NEIGHBOURS (lib/city-content.ts)
 *  and never fall back to this list. */
const NEARBY_CITIES: { slug: string; name: string; region: string }[] = [
  { slug: 'mississauga', name: 'Mississauga', region: 'Peel' },
  { slug: 'caledon', name: 'Caledon', region: 'Peel' },
  { slug: 'oakville', name: 'Oakville', region: 'Halton' },
  { slug: 'milton', name: 'Milton', region: 'Halton' },
  { slug: 'burlington', name: 'Burlington', region: 'Halton' },
  { slug: 'halton-hills', name: 'Halton Hills', region: 'Halton' },
  { slug: 'toronto', name: 'Toronto', region: 'Tier 2' },
];

/** Alberta cities on Findle (lib/city-slugs.ts ALBERTA_CITY_SLUGS) —
 *  the nearby list for Alberta pages. Alberta pages never fall back
 *  to the Ontario NEARBY_CITIES list above. */
const ALBERTA_NEARBY_CITIES: { slug: string; name: string; region: string }[] = [
  { slug: 'calgary', name: 'Calgary', region: 'Alberta' },
  { slug: 'airdrie', name: 'Airdrie', region: 'Alberta' },
  { slug: 'chestermere', name: 'Chestermere', region: 'Alberta' },
  { slug: 'rocky-view-county', name: 'Rocky View County', region: 'Alberta' },
];

function money(n: number): string {
  return `$${n.toLocaleString('en-CA')}`;
}

// B1 (Phase B): statusFilter honours ?status= on the city URL (the
// /directory?city=x&status=y combined view, redirected here); showAll
// expands the grid past the 12-card cap (?show=all). Both keep the
// canonical at the bare city URL.
export default function FuturisticCity({
  data,
  statusFilter = null,
  showAll = false,
  localSeoLandings = [],
}: {
  data: CityPageData;
  statusFilter?: string | null;
  showAll?: boolean;
  /** Dec 3, 2026 (Ontario local SEO): this city's eligible landing
   *  pages (lib/local-seo threshold), linked with city-leading
   *  anchors. Empty for Alberta / sparse cities. */
  localSeoLandings?: LocalSeoLanding[];
}) {
  const cityName = data.cityName.trim().replace(/\s+/g, ' ');
  const isAlberta = data.province === 'Alberta';
  // D1: Alberta pages never sit under an "Ontario" label.
  const selling = data.statusCounts.SELLING;
  const comingSoon = data.statusCounts.COMING_SOON;
  const registration = data.statusCounts.REGISTRATION;
  const soldOut = data.statusCounts.SOLD_OUT;
  const onHold = data.statusCounts.ON_HOLD;
  const cancelled = data.statusCounts.CANCELLED;
  const today = new Date().toLocaleDateString('en-CA', {
    // Figures are dated in the user's timezone: the server runs on UTC,
    // which rendered "November 30" while it was still Nov 29 in Toronto.
    timeZone: 'America/Toronto',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  // Market Pulse (preview, Dec 13, 2026): dated snapshot computed
  // from the same live rows — no trend/forecast claims.
  const pulse = marketPulse(data, new Date(), today);
  const statusLabel =
    statusFilter === 'coming-soon'
      ? 'Coming soon'
      : statusFilter === 'sold-out'
        ? 'Sold out'
        : statusFilter === 'on-hold'
          ? 'On hold'
          : statusFilter === 'registration'
            ? 'Registration'
            : statusFilter === 'cancelled'
              ? 'Cancelled'
              : statusFilter === 'selling'
                ? 'Selling'
                : null;
  const filteredListings = statusFilter
    ? data.listings.filter((r) => displayStatus(r.selling_status).status === statusFilter.toUpperCase().replace(/-/g, '_'))
    : data.listings;
  const grid = showAll ? filteredListings : filteredListings.slice(0, GRID_LIMIT);
  const showAllHref = statusFilter ? `?status=${statusFilter}&show=all` : '?show=all';
  const bareCityHref = `/cities/${data.slug}`;
  const curated = getCityContent(data.storedCity);
  const topBuilders = data.builders.slice(0, 5);
  const isTop15 = C3_CITY_SLUGS.has(data.slug);
  const nearby = (
    isAlberta ? ALBERTA_NEARBY_CITIES : (CITY_NEIGHBOURS[data.slug] ?? NEARBY_CITIES)
  ).filter((c) => c.slug !== data.slug);

  // C3 (Phase C, 2026-12-01) — status split as a phrase. The FAQ joins
  // non-zero statuses with ", " and "and" before the last ("35 selling
  // now, 10 coming soon and 2 sold out"); the data table joins with
  // commas only ("35 selling, 10 coming soon, 2 sold out") — both forms
  // follow the Dec 1 draft. Order follows the draft: selling, coming
  // soon, sold out, on hold, cancelled, registration, resale. Coming
  // soon is ALWAYS stated, even at 0 ("0 coming soon" in the table,
  // "none coming soon" in the FAQ) — the draft states it for every city,
  // including Calgary's explicit zero; other zero statuses are omitted.
  const statusParts = (sellingWord: string, comingSoonZero: string): string[] => [
    `${selling} ${sellingWord}`,
    comingSoon > 0 ? `${comingSoon} coming soon` : comingSoonZero,
    ...(soldOut > 0 ? [`${soldOut} sold out`] : []),
    ...(onHold > 0 ? [`${onHold} on hold`] : []),
    ...(data.statusCounts.CANCELLED > 0 ? [`${data.statusCounts.CANCELLED} cancelled`] : []),
    ...(registration > 0 ? [`${registration} in registration`] : []),
    ...(data.statusCounts.RESALE > 0 ? [`${data.statusCounts.RESALE} resale`] : []),
  ];
  const joinAnd = (parts: string[]): string =>
    parts.length <= 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  const statusSplitAnd = joinAnd(statusParts('selling now', 'none coming soon'));
  const statusSplitCommas = statusParts('selling', '0 coming soon').join(', ');

  // C3 — home-type counts for the data table (draft format: detached
  // always last; condos and towns by count descending, ties condos
  // first — "12 towns, 4 condos, 1 detached; 35 name no type"). This
  // matches 14 of the 15 draft rows; Pickering's draft row lists
  // "3 condos, 4 towns" (a drafter slip — no consistent rule produces
  // it), so Pickering renders "4 towns, 3 condos" instead. Figures are
  // identical; only the order differs there.
  const typeCount = (t: string): number => data.homeTypes.find((h) => h.type === t)?.count ?? 0;
  const typeEntries: { label: string; singular: string; count: number }[] = [
    { label: 'condos', singular: 'condo', count: typeCount('condo') },
    { label: 'towns', singular: 'town', count: typeCount('town') },
  ];
  const detachedCount = typeCount('detached');
  const commercialCount = typeCount('commercial');
  const noTypeCount =
    data.total - (typeEntries[0].count + typeEntries[1].count + detachedCount + commercialCount);
  const typeRow =
    [...typeEntries]
      .sort((a, b) => b.count - a.count)
      .map((t) => `${t.count} ${t.count === 1 ? t.singular : t.label}`)
      .join(', ') +
    `, ${detachedCount} detached` +
    (commercialCount > 0 ? `, ${commercialCount} commercial` : '') +
    `; ${noTypeCount} name no type`;

  // C3 — deposit row for the data table. Top-15 cities carry their own
  // published examples in the draft copy; other cities get the
  // Ontario-wide typical plus their own coverage count, and Alberta
  // cities get the explicit Ontario-does-not-apply flag.
  const depositRow: string =
    data.depositInfoCount > 0
      ? `${data.depositInfoCount} of ${data.total} ${cityName} projects publish deposit information — confirm the schedule with the builder.`
      : `No ${cityName} project publishes deposit information — confirm deposit terms with the builder.`;

  // FAQ — C3 (Phase C, 2026-12-01). Every answer is computed from the
  // live rows above or restates the Dec 1 draft copy; nothing generic,
  // nothing invented. Top-15 cities get exactly 3 (selling-count,
  // deposit, rotating third); other cities get the selling-count and a
  // templated deposit question, then the existing lowest-price /
  // home-types / builders questions.
  const sellingFaq: { q: string; a: string } = {
    q: `How many pre-construction projects are selling in ${cityName}?`,
    a:
      `Findle lists ${data.total} pre-construction projects in ${cityName} as of ${today}: ${statusSplitAnd}.` +
      (curated?.sellingNote && !hasStaleCount(curated.sellingNote) ? ` ${curated.sellingNote}` : ''),
  };
  const depositFaq: { q: string; a: string } = {
    q: `How much deposit do ${cityName} pre-construction projects require?`,
    a:
      data.depositInfoCount > 0
        ? `${data.depositInfoCount} of ${data.total} ${cityName} projects publish deposit information as of ${today}. Confirm every deposit schedule with the builder.`
        : `No ${cityName} project on Findle publishes deposit information as of ${today}. Confirm the deposit schedule for any ${cityName} project with its builder.`,
  };
  const faqs: { q: string; a: string }[] = isTop15
    ? [sellingFaq, depositFaq, ...(curated?.thirdFaq && !hasStaleCount(curated.thirdFaq.a) ? [curated.thirdFaq] : [])]
    : [
        sellingFaq,
        depositFaq,
        ...(data.lowestPrice !== null
          ? [
              {
                q: `What is the lowest starting price for a new home in ${cityName}?`,
                a:
                  `The lowest published starting price among ${cityName} projects on Findle is ` +
                  `${money(data.lowestPrice)} (${data.lowestPriceTitle}). ` +
                  `${data.pricedCount} of the ${data.total} projects publish a starting price; ` +
                  `${data.tbaCount} are listed as Pricing TBA` +
                  (data.rangeCount > 0
                    ? ` and ${data.rangeCount} publish${data.rangeCount === 1 ? 'es' : ''} a price range. `
                    : '. ') +
                  (isAlberta
                    ? `Confirm the current price list with the builder before an offer.`
                    : `Price basis (net, inclusive or exclusive of HST) varies by builder — confirm the current price list before an offer.`),
              },
            ]
          : []),
        ...(data.homeTypes.length > 0
          ? [
              {
                q: `What types of new homes are available in ${cityName}?`,
                a:
                  `Based on what each project's own listing names: ` +
                  data.homeTypes.map((t) => `${t.count} ${(t.count === 1 ? t.labelSingular : t.label).toLowerCase()}`).join(', ') +
                  `. Projects whose listings do not name a home type are not counted here.`,
              },
            ]
          : []),
        ...(topBuilders.length > 0
          ? [
              {
                q: `Which builders have projects in ${cityName}?`,
                a:
                  `${data.builders.length} builders list projects in ${cityName} on Findle. ` +
                  `The most active are ${topBuilders.map((b) => `${b.name} (${b.count})`).join(', ')}.`,
              },
            ]
          : []),
      ];

  const pageUrl = `https://www.findle.global/cities/${data.slug}`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': pageUrl,
        url: pageUrl,
        // C3 (Phase C): name follows the new H1 (with province suffix).
        name: `Pre-Construction Homes in ${cityName}, ${data.province}`,
        description: `${data.total} pre-construction projects in ${cityName} listed on Findle — ${selling} selling now.`,
        isPartOf: { '@id': 'https://www.findle.global/#website' },
      },
      {
        '@type': 'ItemList',
        name: `Pre-construction projects in ${cityName}`,
        numberOfItems: grid.length,
        itemListElement: grid.map((r, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: r.title,
          url: `https://www.findle.global${projectUrl({ slug: r.slug, id: `c21-${r.id}` })}`,
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.findle.global/' },
          { '@type': 'ListItem', position: 2, name: 'Listings', item: 'https://www.findle.global/directory' },
          { '@type': 'ListItem', position: 3, name: cityName, item: pageUrl },
        ],
      },
      ...(faqs.length > 0
        ? [
            {
              '@type': 'FAQPage',
              mainEntity: faqs.map((f) => ({
                '@type': 'Question',
                name: f.q,
                acceptedAnswer: { '@type': 'Answer', text: f.a },
              })),
            },
          ]
        : []),
    ],
  };

  return (
    <div className="fw-city">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
        }}
      />

      <nav className="city-nav">
        <div className="city-wrap">
          <div className="city-nav-in city-glass">
            <a href="/" className="city-logo" aria-label="Findle Global home">
              <img decoding="async" className="city-logo-full" src="/assets/findle-logo.webp" alt="Findle" />
            </a>
            <div className="city-links">
              <a href="/directory">Projects</a>
              <a href="/ask">FindleGPT</a>
              <a href="/finance">Finance</a>
              <a href="/cities">Cities</a>
              <a href="/my">Saved homes</a>
            </div>
            <div className="city-nav-cta">
              <AuthHeaderSlot signInClassName="city-btn city-btn-ghost" />
              <a className="city-btn city-btn-dark" href="/directory">
                Browse projects <span className="city-arr">↗</span>
              </a>
              <details className="city-menu">
                <summary className="city-menu-btn" aria-label="Open menu">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M4 7h16M4 12h16M4 17h16" />
                  </svg>
                </summary>
                <div className="city-menu-sheet">
                  <a href="/directory">Projects</a>
                  <a href="/ask">FindleGPT</a>
                  <a href="/finance">Finance</a>
                  <a href="/about">About</a>
                  <a href="/blogs">Blog</a>
                  <AuthHeaderSlot />
                </div>
              </details>
            </div>
          </div>
        </div>
      </nav>

      <main className="city-main">
        <div className="city-wrap">
          <div className="city-crumb-row">
            <nav className="city-mono city-crumb" aria-label="Breadcrumb">
              <Link href="/">Home</Link>
              <span aria-hidden="true"> / </span>
              <Link href="/directory">Listings</Link>
              <span aria-hidden="true"> / </span>
              <span aria-current="page">{cityName}</span>
            </nav>
          </div>

          {/* Hero — answer-first: every number computed from the live
              rows for this city at render time. */}
          <header className="city-hero">
            <div className="city-grid-bg" aria-hidden="true" />
            <div className="city-mono"><span className="city-dot" />{isAlberta ? 'Other provinces — Alberta' : 'Ontario pre-construction marketplace'}</div>
            {/* C3 (Phase C): H1 always says "Homes" with the province
                ("Pre-Construction Homes in <City>, Ontario/Alberta") on
                all 87 city pages, not just the top 15. */}
            <h1>Pre-Construction Homes in {cityName}, {data.province.trim()}</h1>
            <p className="city-lede">
              {isAlberta ? 'Findle' : "Findle Global, Ontario's pre-construction marketplace,"} lists {data.total} pre-construction projects in {cityName} — {selling} selling
              now
              {comingSoon > 0 ? <>, {comingSoon} coming soon</> : null}
              {registration > 0 ? <>, {registration} in registration</> : null}
              {soldOut > 0 ? <>, {soldOut} sold out</> : null}
              {onHold > 0 ? <>, {onHold} on hold</> : null}
              {cancelled > 0 ? <>, {cancelled} cancelled</> : null}
              {data.lowestPrice !== null ? (
                <>
                  {' '}— with published starting prices from {money(data.lowestPrice)}
                  {data.lowestPriceTitle ? <> ({data.lowestPriceTitle})</> : null}.{' '}
                  {data.tbaCount > 0
                    ? `${data.tbaCount} projects are listed as Pricing TBA${data.rangeCount > 0 ? ` and ${data.rangeCount} publish${data.rangeCount === 1 ? 'es' : ''} a price range` : ''}. `
                    : data.rangeCount > 0
                      ? `${data.rangeCount} project${data.rangeCount === 1 ? '' : 's'} publish${data.rangeCount === 1 ? 'es' : ''} a price range. `
                      : ''}
                </>
              ) : (
                <>.</>
              )}
              {data.homeTypes.length > 0 ? (
                <>
                  The mix, by what each listing names, is{' '}
                  {data.homeTypes.map((t) => `${t.count} ${(t.count === 1 ? t.labelSingular : t.label).toLowerCase()}`).join(', ')}.
                </>
              ) : null}{' '}
              Inventory snapshot: {today}.
            </p>
            {/* C3 — answer block: "What's the starting price…?" answered
                directly under the lede, from the live tracker figures
                (median / priced count / range). The computation date is
                fixed copy (December 1, 2026 — the date the figure-set was
                computed; update when the figures are recomputed), not
                `today`: the figures are live, the copy date is not.
                "Only" vs "The other" follows the Dec 1 draft (TBA ≤ 3). */}
            {data.medianPrice !== null && data.minPrice !== null && data.maxPrice !== null && (
              <div className="city-answer">
                <h2>What&apos;s the starting price of pre-construction in {cityName}?</h2>
                <p>
                  The median starting price for pre-construction in {cityName}
                  {isAlberta ? ', Alberta' : ''} is {money(data.medianPrice)}
                  {data.trackerPricedCount === data.total ? (
                    <>
                      , across all {data.total} Findle listings — every {cityName} listing publishes a
                      starting price, as of {today}.
                    </>
                  ) : (
                    <>
                      , across the {data.trackerPricedCount} of {data.total} Findle listings that publish a
                      starting price, as of {today}.
                    </>
                  )}{' '}
                  Published starting prices range from {money(data.minPrice)} to {money(data.maxPrice)}.
                  {data.tbaCount > 0 ? (
                    <>
                      {' '}
                      {data.tbaCount <= 3 ? 'Only' : 'The other'} {data.tbaCount}{' '}
                      {data.tbaCount === 1 ? 'listing is' : 'listings are'} priced TBA
                      {data.rangeCount > 0
                        ? `, and ${data.rangeCount} publish${data.rangeCount === 1 ? 'es' : ''} a price range`
                        : ''}
                      .
                    </>
                  ) : data.rangeCount > 0 ? (
                    <>
                      {' '}
                      {data.rangeCount} listing{data.rangeCount === 1 ? '' : 's'} publish
                      {data.rangeCount === 1 ? 'es' : ''} a price range.
                    </>
                  ) : null}{' '}
                  The median is the conventional median (the average of the two middle values for an even count) across Findle's priced listings in {cityName}.
                </p>
              </div>
            )}
            <dl className="city-stats">
              <div className="city-stat">
                <dt>Listed on Findle</dt>
                <dd>
                  <span className="city-num">{data.total}</span> projects · <span className="city-num">{selling}</span> now selling
                  {comingSoon > 0 ? <> · <span className="city-num">{comingSoon}</span> coming soon</> : null}
                  {registration > 0 ? <> · <span className="city-num">{registration}</span> in registration</> : null}
                  {soldOut > 0 ? <> · <span className="city-num">{soldOut}</span> sold out</> : null}
                  {onHold > 0 ? <> · <span className="city-num">{onHold}</span> on hold</> : null}
                  {cancelled > 0 ? <> · <span className="city-num">{cancelled}</span> cancelled</> : null}
                </dd>
              </div>
              {data.lowestPrice !== null && (
                <div className="city-stat">
                  <dt>Lowest published starting price</dt>
                  <dd>
                    <span className="city-num">{money(data.lowestPrice)}</span>
                    <small>
                      {data.pricedCount} of {data.total} projects publish a starting price
                      {isAlberta
                        ? '.'
                        : '; price basis (net, incl. or excl. HST) varies by builder.'}
                    </small>
                  </dd>
                </div>
              )}
              {topBuilders.length > 0 && (
                <div className="city-stat">
                  <dt>Builders listing here</dt>
                  <dd>
                    <span className="city-num">{data.builders.length}</span> builders
                    <small>Most active: {topBuilders.map((b) => b.name).join(', ')}.</small>
                  </dd>
                </div>
              )}
            </dl>
          </header>

          {/* Dec 3, 2026 (Ontario local SEO): internal links to this
              city's eligible landing pages only (inventory threshold
              in lib/local-seo.ts), city-leading anchors with the live
              active-selling count. Sparse/Alberta cities render none. */}
          {localSeoLandings.length > 0 && (
            <section aria-label={`${cityName} home searches`} className="city-section">
              <div className="city-section-head">
                <div>
                  <div className="city-kicker">Browse by type and budget</div>
                  <h2>{cityName} home searches</h2>
                </div>
              </div>
              <p className="city-links-row">
                {localSeoLandings.map((l, i) => (
                  <span key={l.href}>
                    {i > 0 ? ' · ' : ''}
                    <Link href={l.href}>
                      {l.anchor} (
                      {l.combo.kind === 'plan'
                        ? `${l.unitCount} units / ${l.activeCount} projects`
                        : l.activeCount}
                      )
                    </Link>
                  </span>
                ))}
              </p>
              <p className="city-note">
                Counts are active-selling projects matching each search in the inventory snapshot
                above. Budget searches use published starting prices; a published price is not
                confirmed availability.
              </p>
            </section>
          )}

          <MarketPulseCard pulse={pulse} cityName={cityName} slug={data.slug} asOfLabel={today} />

          {/* C3 — data table: the city's numbers in one place (live
              figures; the deposit row states the Dec 1, 2026
              Ontario-wide tracker typical plus the city's own published
              schedules — never the Ontario figure as a city figure).
              No launches row: launches in the next 90 days are not
              determinable from Findle data (findle-data.md §2.5). */}
          <section aria-label={`${cityName} pre-construction at a glance`} className="city-section">
            <div className="city-section-head">
              <div>
                <div className="city-kicker">The numbers, as listed</div>
                <h2>{cityName} pre-construction at a glance</h2>
              </div>
            </div>
            <table className="city-data-table">
              <tbody>
                <tr>
                  <th scope="row">Projects listed</th>
                  <td>
                    {data.total} ({statusSplitCommas})
                  </td>
                </tr>
                <tr>
                  <th scope="row">Projects by type</th>
                  <td>{typeRow}</td>
                </tr>
                {data.medianPrice !== null && (
                  <>
                    <tr>
                      <th scope="row">Median starting price</th>
                      <td>
                        {money(data.medianPrice)} ({data.trackerPricedCount} priced; {data.tbaCount}{' '}
                        TBA{data.rangeCount > 0 ? `; ${data.rangeCount} price range` : ''})
                      </td>
                    </tr>
                    <tr>
                      <th scope="row">Starting-price range</th>
                      <td>
                        {data.minPrice !== null && data.maxPrice !== null
                          ? `${money(data.minPrice)}–${money(data.maxPrice)}`
                          : '—'}
                      </td>
                    </tr>
                  </>
                )}
                <tr>
                  <th scope="row">Typical deposit structure</th>
                  <td>{depositRow}</td>
                </tr>
              </tbody>
            </table>
            <p className="city-note">
              Method: starting price is the smallest $ figure of $50,000 or more in a listing's
              price text; median is the conventional median (average of the two middle values for an even count) over priced rows only. Figures as of {today} from Findle's own listings; prices are as listed on Findle, not
              builder-verified — confirm the current price list with the builder before an offer.
            </p>
          </section>

          {/* C3 — curated / local-context copy (the 15 top cities —
              lib/city-content.ts). The 5 curated cities keep their
              Census/anchor intro; the 10 new cities carry the Dec 1
              draft's local-context paragraphs as `intro`. Counts in
              the curated copy are never hardcoded; the live snapshot
              above carries them. */}
          {curated && (
            <section aria-label={`About pre-construction in ${cityName}`} className="city-section">
              <div className="city-about city-glass">
                <div className="city-kicker">About pre-con in {cityName}</div>
                <p>{liveLocalContext(data, today)}</p>
                {cleanCuratedParagraphs(curated.intro).map((para) => (
                  <p key={para.slice(0, 24)}>{para.replaceAll('{count}', String(data.total))}</p>
                ))}
                {curated.facts.length > 0 && (
                  <dl className="city-facts">
                    {curated.facts.map((f) => (
                      <div key={f.label}>
                        <dt>{f.label}</dt>
                        <dd>
                          {f.value}
                          <small>Source: {f.source}</small>
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            </section>
          )}

          {/* C3 — local context for the 5 curated cities: the Dec 1
              draft's context paragraphs. Their Census figures repeat
              the intro above (known minor overlap — the two sections
              must not contradict; the builder-verified anchor copy
              wins where they overlap). The 10 new cities render their
              context paragraphs in the intro section above, so this
              section is skipped for them. */}
          {curated && cleanCuratedParagraphs(curated.localContext).length > 0 && (
            <section aria-label={`Pre-construction in ${cityName} — local context`} className="city-section">
              <div className="city-about city-glass">
                <div className="city-kicker">Local context</div>
                {cleanCuratedParagraphs(curated.localContext).map((para) => (
                  <p key={para.slice(0, 24)}>{para}</p>
                ))}
              </div>
            </section>
          )}

          {/* C3 — links row under the local-context section. */}
          {curated && (
            <p className="city-links-row">
              Browse:{' '}
              <Link href="/pre-construction/condos">Condos</Link>
              {' · '}
              <Link href="/pre-construction/townhomes">Townhomes</Link>
              {' · '}
              <Link href="/guide">Pre-construction guide</Link>
            </p>
          )}

          {/* Builder-verified anchors — the only figures on this page
              checked against builder sources (November 2026 field
              check). The old dark page never rendered these. */}
          {curated && curated.anchors.length > 0 && (
            <section aria-label={`Builder-verified projects in ${cityName}`} className="city-section">
              <div className="city-section-head">
                <div>
                  <div className="city-kicker">Verified against builder sources</div>
                  <h2>Anchors in {cityName}</h2>
                </div>
              </div>
              <div className="city-anchors">
                {curated.anchors.map((a, i) => (
                  <article key={a.slug} className={`city-anchor${i === 0 ? ' city-anchor-wide' : ''}`}>
                    <div className="city-anchor-top">
                      <h3>
                        <Link href={projectUrl({ slug: a.slug, id: a.id })}>{a.title}</Link>
                      </h3>
                      <span className="city-anchor-dev">{a.developer}</span>
                    </div>
                    <p className="city-anchor-line">{a.line}</p>
                    {a.flag ? (
                      <p className="city-anchor-flag">
                        <strong>Still to confirm:</strong> {a.flag}
                      </p>
                    ) : null}
                    <Link href={projectUrl({ slug: a.slug, id: a.id })} className="city-anchor-link">
                      View {a.title} →
                    </Link>
                  </article>
                ))}
              </div>
              <p className="city-note">{curated.anchorNote}</p>
            </section>
          )}

          {/* Neighbourhoods — grounded only in the curated copy and
              the anchors above (no invented prose). Brampton only for
              now; other cities render this section once their curated
              copy names neighbourhoods. */}
          {data.storedCity === 'Brampton' && (
            <section aria-label={`Neighbourhoods to watch in ${cityName}`} className="city-section">
              <div className="city-section-head">
                <div>
                  <div className="city-kicker">Where the projects are</div>
                  <h2>Neighbourhoods to watch</h2>
                </div>
              </div>
              <div className="city-hoods">
                <article className="city-hood">
                  <h3>Mayfield Village</h3>
                  <p>
                    In the northeast — Navera at Mayfield Village lists detached homes from $999,999
                    (builder-verified), and Country Wide Homes has a Mayfield Village release coming soon.
                  </p>
                </article>
                <article className="city-hood">
                  <h3>Castlemore</h3>
                  <p>
                    Arbor Grove lists freehold towns from $711,000 (net of HST rebate) here (per Royal
                    Pine’s Nov 24, 2026 price list; the builder site still says $700,000 — confirm
                    at launch), with estimated completion in 2028.
                  </p>
                </article>
                <article className="city-hood">
                  <h3>Heartlake</h3>
                  <p>
                    North Brampton — Heartlake Collection is a master-planned townhome community of
                    traditional, rear-lane, back-to-back and stacked towns; pricing not yet published.
                  </p>
                </article>
                <article className="city-hood">
                  <h3>Mississauga Road corridor</h3>
                  <p>
                    In the northwest — Westfield, the Grand Semis, sits at Mississauga Rd and Steeles Ave W;
                    pricing, floor plans and deposits not yet published.
                  </p>
                </article>
              </div>
            </section>
          )}

          {/* Neighbourhoods — data-driven from the curated copy
              (lib/city-content.ts). Brampton keeps its hardcoded block
              above, untouched; cities with a `neighbourhoods` field
              render this section instead. */}
          {curated && (curated.neighbourhoods?.length ?? 0) > 0 && (
            <section aria-label={`Neighbourhoods to watch in ${cityName}`} className="city-section">
              <div className="city-section-head">
                <div>
                  <div className="city-kicker">Where the projects are</div>
                  <h2>Neighbourhoods to watch</h2>
                </div>
              </div>
              <div className="city-hoods">
                {curated.neighbourhoods!.map((n) => (
                  <article key={n.name} className="city-hood">
                    <h3>{n.name}</h3>
                    <p>{n.text}</p>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* Project grid — Selling first (lib/city-page sort), capped;
              the directory carries the full list. */}
          <section aria-label={`Pre-construction projects in ${cityName}`} className="city-section">
            <div className="city-section-head">
              <h2>{statusLabel ? `${statusLabel} projects in ${cityName}` : `${cityName} projects — selling first`}</h2>
              {statusFilter ? (
                <Link href={bareCityHref} className="city-text-link shrink-0">
                  Show all {data.total} {cityName} projects →
                </Link>
              ) : !showAll && filteredListings.length > GRID_LIMIT ? (
                <Link href={showAllHref} className="city-text-link shrink-0">
                  View all {filteredListings.length} {cityName} projects →
                </Link>
              ) : null}
            </div>
            <div className="city-grid">
              {grid.map((r) => (
                <ListingCard
                  key={r.id}
                  listing={{
                    id: `c21-${r.id}`,
                    slug: r.slug,
                    title: r.title,
                    price_text: r.price_text ? formatPrice(r.price_text) : undefined,
                    beds_text: r.beds_text,
                    sqft_text: r.sqft_text,
                    image_url: r.image_url || undefined,
                    video_url: r.video_url || undefined,
                    city: r.city,
                    developer: r.developer,
                    selling_status: r.selling_status,
                    neighborhood: r.neighborhood || undefined,
                  }}
                />
              ))}
            </div>
            <p className="city-grid-more">
              {statusFilter ? (
                <Link href={bareCityHref} className="city-btn city-btn-dark">
                  Show all {data.total} {cityName} projects <span className="city-arr">↗</span>
                </Link>
              ) : !showAll && filteredListings.length > GRID_LIMIT ? (
                <Link href={showAllHref} className="city-btn city-btn-dark">
                  Browse all {filteredListings.length} {cityName} projects <span className="city-arr">↗</span>
                </Link>
              ) : showAll ? (
                <Link href={bareCityHref} className="city-btn city-btn-dark">
                  Show fewer {cityName} projects <span className="city-arr">↗</span>
                </Link>
              ) : null}
            </p>
          </section>

          {/* Nearby cities — C3: per-city map (lib/city-content.ts
              CITY_NEIGHBOURS) for the top 15; other cities fall back
              to the Peel/Halton/Toronto list. The current city is
              always excluded. */}
          {nearby.length > 0 && (
          <section aria-label={`More pre-construction near ${cityName}`} className="city-section">
            <div className="city-section-head">
              <div>
                <div className="city-kicker">Nearby cities</div>
                <h2>More pre-construction nearby</h2>
              </div>
            </div>
            <div className="city-nearby">
              {nearby.map((c) => (
                <Link key={c.slug} href={`/cities/${c.slug}`}>
                  Pre-construction in {c.name} <span>{c.region}</span> →
                </Link>
              ))}
            </div>
          </section>
          )}

          {/* FAQ — answers computed from the same live rows. */}
          {faqs.length > 0 && (
            <section aria-label={`Buying pre-construction in ${cityName} — questions`} className="city-section">
              <div className="city-section-head">
                <div>
                  <div className="city-kicker">The numbers, as listed</div>
                  <h2>Buying pre-con in {cityName}: the numbers</h2>
                </div>
              </div>
              <div className="city-faq">
                {faqs.map((f) => (
                  <div key={f.q} className="city-faq-item">
                    <h3>{f.q}</h3>
                    <p>{f.a}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* CTA — C3: primary is the email-alert signup (new launches
              by email); Talk to Sales stays secondary, with the phone
              number. /alerts sends signed-out visitors to /sign-in. */}
          <section className="city-cta" aria-label={`Get ${cityName} launches by email or talk to Sales`}>
            <h2>Buying pre-con in {cityName}?</h2>
            <p>
              Get new {cityName} launches by email, and talk to Sales about early access, floor plans,
              deposit structures and builder incentives — checked against the builder before you decide.
              One call covers every project on this page.
            </p>
            <div className="city-cta-actions">
              <Link href="/alerts" className="city-btn city-btn-cyan">
                Get new {cityName} launches by email <span className="city-arr">↗</span>
              </Link>
              <Link href="/talk-to-sam" className="city-btn city-btn-outline">
                Talk to Sales <span className="city-arr">↗</span>
              </Link>
              <a href="tel:+19058054955" className="city-btn city-btn-outline">
                905-805-4955
              </a>
            </div>
          </section>

          <p className="city-eoe">
            All details — pricing, availability, floor plans, incentives — are builder-published and
            subject to change without notice. E.&amp;O.E. Confirm the current price list with the
            builder before making decisions.
          </p>
        </div>
      </main>

      <footer className="city-footer">
        <div className="city-wrap">
          <div className="city-foot">
            <div>
              <a href="/" className="city-logo" aria-label="Findle Global home">
                <img decoding="async" className="city-logo-full" src="/assets/findle-logo.webp" alt="Findle" />
              </a>
              <p style={{ marginTop: 14, maxWidth: 280 }}>
                {isAlberta ? 'Pre-construction, resale MLS®, rentals and finance tools.' : 'Pre-construction, resale MLS®, rentals and finance tools.'}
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
          <p className="city-disclaimer">
            Planning
            estimates only — never an offer, never financial advice. Century 21 Property Zone Realty
            Inc., Brokerage.
          </p>
          <p className="city-disclaimer">
            Findle Global is a real estate technology platform and is not a licensed real estate
            brokerage. All pre-construction project details — pricing, availability, floor plans,
            incentives — are sourced from developer and builder partners and subject to change
            without notice. Always conduct independent due diligence and consult a licensed real
            estate professional{isAlberta ? '' : ' registered with RECO'} before making purchase
            decisions.
          </p>
          <div className="city-wordmark">Findle</div>
          <div className="city-foot-base city-mono">
            <span>© 2026 Findle Global</span>
            <FwFooterSocial />
            <span>Pre-construction · Resale · Rentals · Finance</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
