// Phase 3 Article 1 (preview): Best pre-construction homes in Brampton.
// Real live inventory inserts via the Phase 2 filter; unknowns labelled.
import type { Metadata } from 'next';
import Link from 'next/link';
import { fetchPhase2Rows } from '../components/SeoPhase2Landing';
import { depositStatedTotal } from '../../lib/city-page';
import { formatPrice } from '../../lib/format';
import { projectUrl } from '../../lib/project-url';
import { COMPLIANCE_LINE, filterLandingRows, money, SEO_PHASE2_MIN_PROJECTS, type LandingDef } from '../../lib/seo-phase2';
import '../cities/[city]/[landing]/local-seo.css';

export const revalidate = 3600;

const DEF: LandingDef = {
  slug: 'best-pre-construction-homes-brampton',
  h1: 'Best Pre-Construction Homes in Brampton',
  meta: 'Best pre-construction homes in Brampton: condos, townhomes and detached projects on Findle, published prices where released. Confirm with builder.',
  cities: ['Brampton'], type: null, maxPrice: null,
  intro: '',
  howToChoose: '',
  cityLinks: [{ label: 'Brampton pre-construction homes', href: '/cities/brampton' }],
};

const snapshot = () =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto', month: 'long', day: 'numeric', year: 'numeric' });

async function cards() {
  return filterLandingRows(DEF, await fetchPhase2Rows(), depositStatedTotal);
}

export async function generateMetadata(): Promise<Metadata> {
  const c = await cards();
  return {
    title: `${DEF.h1} | Findle`,
    description: DEF.meta.slice(0, 155),
    alternates: { canonical: `https://www.findle.global/${DEF.slug}` },
    robots: c.length >= SEO_PHASE2_MIN_PROJECTS ? undefined : { index: false, follow: true },
    openGraph: { title: `${DEF.h1} | Findle`, description: DEF.meta.slice(0, 155), url: `https://www.findle.global/${DEF.slug}`, type: 'website' },
  };
}

export default async function Page() {
  const all = await cards();
  const shown = all.slice(0, 24);
  const priced = all.filter((c) => c.exactPrice !== null);
  const lowest = priced.length ? Math.min(...priced.map((c) => c.exactPrice as number)) : null;
  const faq = [
    { q: 'What is the cheapest pre-construction home in Brampton?', a: lowest !== null ? `Published starting prices on this list begin at ${money(lowest)} as of ${snapshot()}. Prices change by release and a starting price does not confirm a specific layout — confirm current pricing with the builder. ${COMPLIANCE_LINE}` : `Published starting prices are not available for the matching Brampton projects yet — confirm current pricing with the builder. ${COMPLIANCE_LINE}` },
    { q: 'How much deposit do Brampton builders ask for?', a: 'It varies by builder and home type. Each project card shows the published deposit total where confirmed; where it is not published, ask before registering. Builder deposits are separate from the mortgage down payment.' },
    { q: 'When do Brampton pre-construction homes close?', a: 'Occupancy dates are builder estimates and can move. Confirm the outside occupancy date in the agreement with your lawyer.' },
    { q: 'How does Findle rank Brampton projects?', a: 'By published starting price where released, with price basis, deposit total and status shown on every card. Projects without a published price are listed after priced projects, not ranked on guesses. Documentation completeness is scored separately by Findle Score.' },
  ];
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Article', headline: DEF.h1, dateModified: new Date().toISOString().slice(0, 10), author: { '@type': 'Organization', name: 'Findle' } },
      { '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
      { '@type': 'ItemList', name: DEF.h1, numberOfItems: shown.length, itemListElement: shown.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.row.title, url: `https://www.findle.global${projectUrl({ slug: c.row.slug, id: `c21-${c.row.id}` })}` })) },
    ],
  };
  return (
    <main className="fw-local-seo"><div className="ls-wrap">
      <p className="ls-crumb"><Link href="/">Findle</Link> / <Link href="/guides">Guides</Link> / {DEF.h1}</p>
      <p className="ls-kicker">Pre-construction only · Snapshot {snapshot()} · Real inventory, no invented prices</p>
      <h1>{DEF.h1}</h1>
      <p className="ls-lede">
        {all.length} active-selling pre-construction projects in Brampton match on Findle as
        of {snapshot()}{lowest !== null ? `, with published starting prices from ${money(lowest)}` : ''}.
        Brampton is one of Ontario’s most active pre-construction markets — condos near
        transit, freehold townhomes, and detached homes in new communities. Where a price is
        not published, we say so — confirm with the builder before you budget around any number.
      </p>
      <div className="ls-caveat">
        How we rank: published starting price first, with price basis, deposit total and
        status on every card; unpriced projects are listed separately, never ranked on
        guesses. A published price is not confirmed availability. {COMPLIANCE_LINE} Resale
        MLS® and rentals are separate Findle sections.
      </div>

      <section className="ls-section">
        <h2>Brampton projects ({all.length})</h2>
        <div className="ls-grid">{shown.map((c) => (
          <article className="ls-card" key={c.row.id}>
            {c.row.image_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img decoding="async" src={c.row.image_url} alt={c.row.title} loading="lazy" /> : null}
            <div className="ls-card-body">
              <h3><Link href={projectUrl({ slug: c.row.slug, id: `c21-${c.row.id}` })}>{c.row.title}</Link></h3>
              <p className="ls-builder">{[c.row.developer, c.row.city, c.statusLabel].filter(Boolean).join(' · ')}</p>
              <dl className="ls-facts">
                <div><dt>Published starting price</dt><dd>{c.exactPrice !== null ? money(c.exactPrice) : formatPrice(c.row.price_text)}</dd></div>
                <div><dt>Price basis</dt><dd>{c.basisLabel}</dd></div>
                <div><dt>Bedrooms</dt><dd>{c.row.beds_text || 'Not published'}</dd></div>
                <div><dt>Published deposit total</dt><dd>{c.depositTotal !== null ? money(c.depositTotal) : 'Not published — confirm with the builder'}</dd></div>
              </dl>
              <div className="ls-ctas">
                <Link className="ls-btn ls-btn-primary" href={projectUrl({ slug: c.row.slug, id: `c21-${c.row.id}` })}>View project</Link>
                <Link className="ls-btn ls-btn-ghost" href="/tools/price-change-tracker">Track price changes</Link>
              </div>
            </div>
          </article>))}
        </div>
        {all.length > shown.length && <p className="ls-note">Showing the first {shown.length} of {all.length} Brampton matches, sorted by published starting price. <Link href="/cities/brampton">Browse the Brampton city guide</Link>.</p>}
      </section>

      <section className="ls-section">
        <h2>What to check before you register</h2>
        <p className="ls-lede">
          Deposit schedule and total, occupancy date and delay terms, development levy cap,
          assignment clause, HST treatment and rebate eligibility, and what is included in
          the price. Condos usually mean a lower entry price and occupancy fees; townhomes
          balance price and space; detached carries the highest price and longest build.
          Compare total closing cost, not just purchase price.
        </p>
        <ul className="ls-links">
          <li><Link href="/tools/hst-rebate-calculator">HST rebate calculator</Link></li>
          <li><Link href="/learn/pre-construction-deposit-schedules">Deposit structures explained</Link></li>
          <li><Link href="/learn/pre-construction-closing-costs-ontario">Closing costs in Ontario</Link></li>
          <li><Link href="/pre-construction-condos-mississauga">Best pre-construction condos in Mississauga</Link></li>
        </ul>
      </section>

      <section className="ls-section">
        <h2>Questions buyers ask</h2>
        {faq.map((f) => (
          <div key={f.q}><h3>{f.q}</h3><p className="ls-lede">{f.a}</p></div>
        ))}
        <p className="ls-note">{COMPLIANCE_LINE} Last updated {snapshot()}.</p>
      </section>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
    </div></main>
  );
}
