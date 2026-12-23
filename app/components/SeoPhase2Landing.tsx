// SEO/AI Phase 2 landing renderer (Dec 14, 2026, preview).
// Server-rendered, answer-first, real inventory only (lib/seo-phase2).
// JSON-LD FAQPage text = visible FAQ text; ItemList = visible cards.
import type { Metadata } from 'next';
import Link from 'next/link';
import { cache } from 'react';
import { supabase } from '../../lib/supabase';
import { depositStatedTotal } from '../../lib/city-page';
import { formatPrice } from '../../lib/format';
import { projectUrl } from '../../lib/project-url';
import {
  COMPLIANCE_LINE,
  LANDINGS,
  filterLandingRows,
  landingBySlug,
  landingFaq,
  money,
  type LandingCard,
  type Phase2Row,
} from '../../lib/seo-phase2';
import '../cities/[city]/[landing]/local-seo.css';

const snapshot = () =>
  new Date().toLocaleDateString('en-CA', {
    timeZone: 'America/Toronto', month: 'long', day: 'numeric', year: 'numeric',
  });

export const fetchPhase2Rows = cache(async (): Promise<Phase2Row[]> => {
  const rows: Phase2Row[] = [];
  for (let from = 0; from < 3000; from += 1000) {
    const { data, error } = await supabase
      .from('c21_portal_listings')
      .select('id,slug,title,price_text,beds_text,sqft_text,image_url,city,developer,selling_status,neighborhood,deposit_list,highlights,incentives_list,price_basis')
      .range(from, from + 999);
    if (error || !data?.length) break;
    rows.push(...(data as unknown as Phase2Row[]));
    if (data.length < 1000) break;
  }
  return rows;
});

export async function landingCards(slug: string): Promise<LandingCard[]> {
  const def = landingBySlug(slug);
  if (!def) return [];
  return filterLandingRows(def, await fetchPhase2Rows(), depositStatedTotal);
}

export async function landingMetadata(slug: string): Promise<Metadata> {
  const def = landingBySlug(slug);
  if (!def) return { title: 'Page not found | Findle', robots: { index: false, follow: true } };
  const cards = await landingCards(slug);
  const title = `${def.h1} | Findle`;
  const url = `https://www.findle.global/${def.slug}`;
  return {
    title,
    description: def.meta.slice(0, 155),
    alternates: { canonical: url },
    // Index,follow from the root layout at any inventory count
    // (Dec 21, 2026 — thinness gate removed).
    openGraph: { title, description: def.meta.slice(0, 155), url, type: 'website' },
    twitter: { card: 'summary_large_image', title, description: def.meta.slice(0, 155) },
  };
}

export default async function SeoPhase2Landing({ slug }: { slug: string }) {
  const def = landingBySlug(slug);
  if (!def) return null;
  const cards = await landingCards(slug);
  const shown = cards.slice(0, 24);
  const faq = landingFaq(def, cards, snapshot());
  const priced = cards.filter((c) => c.exactPrice !== null);
  const lowest = priced.length ? Math.min(...priced.map((c) => c.exactPrice as number)) : null;
  const answer = cards.length
    ? `${cards.length} active-selling pre-construction project${cards.length === 1 ? '' : 's'} match as of ${snapshot()}${lowest !== null ? `, with published starting prices from ${money(lowest)}` : ''}. ${def.intro}`
    : `No active-selling project currently matches on Findle as of ${snapshot()}. We would rather say so than guess. ${def.intro}`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization', '@id': 'https://www.findle.global/#organization',
        name: 'Findle', url: 'https://www.findle.global/',
        logo: 'https://www.findle.global/findle.png',
        telephone: '+1-437-432-0003', email: 'connect@findle.global',
      },
      {
        '@type': 'FAQPage',
        mainEntity: faq.map((f) => ({
          '@type': 'Question', name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
      {
        '@type': 'ItemList', name: def.h1, numberOfItems: shown.length,
        itemListElement: shown.map((c, i) => ({
          '@type': 'ListItem', position: i + 1, name: c.row.title,
          url: `https://www.findle.global${projectUrl({ slug: c.row.slug, id: `c21-${c.row.id}` })}`,
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Findle', item: 'https://www.findle.global/' },
          { '@type': 'ListItem', position: 2, name: def.h1, item: `https://www.findle.global/${def.slug}` },
        ],
      },
    ],
  };
  return (
    <main className="fw-local-seo"><div className="ls-wrap">
      <p className="ls-crumb"><Link href="/">Findle</Link> / <Link href="/directory">Pre-construction</Link> / {def.h1}</p>
      <p className="ls-kicker">Pre-construction only · Snapshot {snapshot()} · Real inventory, no invented prices</p>
      <h1>{def.h1}</h1>
      <p className="ls-lede">{answer}</p>
      <div className="ls-caveat">
        A published price is not confirmed availability, and a starting price does not confirm a
        specific layout. {COMPLIANCE_LINE} Resale MLS® and rentals are separate Findle sections.
      </div>

      <section className="ls-section">
        <h2>Matching projects ({cards.length})</h2>
        {shown.length === 0 ? (
          <ul className="ls-links">
            {def.cityLinks.map((l) => <li key={l.href}><Link href={l.href}>{l.label}</Link></li>)}
            <li><Link href="/directory">Browse all pre-construction projects</Link></li>
          </ul>
        ) : (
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
                  <Link className="ls-btn ls-btn-ghost" href={`/tools/pre-construction-cash-needed?project=${c.row.id}`}>Cash needed</Link>
                </div>
              </div>
            </article>))}
          </div>
        )}
        {cards.length > shown.length && (
          <p className="ls-note">Showing the first {shown.length} of {cards.length} matches, sorted {def.lowDepositOnly ? 'by published deposit total' : 'by published starting price'}. <Link href="/directory">Browse the full directory</Link>.</p>
        )}
      </section>

      <section className="ls-section">
        <h2>How to choose</h2>
        <p className="ls-lede">{def.howToChoose}</p>
        <ul className="ls-links">
          <li><Link href="/tools/deposit-schedule">Deposit schedule builder</Link></li>
          <li><Link href="/tools/pre-construction-comparison">Compare projects side by side</Link></li>
          <li><Link href="/decision">Pre-construction vs resale vs rent decision tool</Link></li>
          <li><Link href="/hst-rebate-new-homes-ontario">Ontario HST rebate deadline check</Link></li>
        </ul>
      </section>

      <section className="ls-section">
        <h2>Questions buyers ask</h2>
        {faq.map((f) => (
          <div key={f.q}><h3>{f.q}</h3><p className="ls-lede">{f.a}</p></div>
        ))}
      </section>

      <section className="ls-section">
        <h2>More on Findle</h2>
        <ul className="ls-links">
          {def.cityLinks.map((l) => <li key={l.href}><Link href={l.href}>{l.label}</Link></li>)}
          {LANDINGS.filter((l) => l.slug !== def.slug).slice(0, 6).map((l) => (
            <li key={l.slug}><Link href={`/${l.slug}`}>{l.h1}</Link></li>
          ))}
        </ul>
        <p className="ls-note">{COMPLIANCE_LINE} How Findle verifies data: <Link href="/methodology">methodology</Link>.</p>
      </section>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
    </div><p style={{padding:"16px"}}><a href="/blogs/ontario-hst-rebate-deadline-2027">Ontario HST rebate deadline — March 31, 2027</a></p></main>
  );
}
