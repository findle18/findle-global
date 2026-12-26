// AI answer pages — /answers/[slug] (Dec 14, 2026, preview first).
// Answer-first, inventory-driven (lib/answer-pages.ts). JSON-LD
// FAQPage + ItemList mirror visible content only.
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ANSWER_PAGES, answerPageBySlug, fetchAnswerCards } from '../../../lib/answer-pages';
import { projectUrl } from '../../../lib/project-url';
import '../../cities/[city]/[landing]/local-seo.css';

export const revalidate = 3600;
interface Props { params: Promise<{ slug: string }> }
const snapshot = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto', month: 'long', day: 'numeric', year: 'numeric' });
export function generateStaticParams() { return ANSWER_PAGES.map((p) => ({ slug: p.slug })); }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params; const def = answerPageBySlug(slug);
  if (!def) return { title: 'Page not found | Findle', robots: { index: false, follow: true } };
  const cards = await fetchAnswerCards(slug);
  const title = `${def.heading} | Findle`;
  const description = `${def.question} ${cards.length} matching active-selling projects on Findle as of ${snapshot()}. Prices are published starting prices; availability is not confirmed.`.slice(0, 155);
  const url = `https://www.findle.global/answers/${def.slug}`;
  return { title, description, alternates: { canonical: url },
    // Thin-answer gate: fewer than 3 verified matches = noindex and
    // out of the sitemap (same threshold both places).
    ...(cards.length < 3 ? { robots: { index: false, follow: true } } : {}),
    openGraph: { title, description, url, type: 'website' },
    twitter: { card: 'summary_large_image', title, description } };
}

export default async function AnswerPage({ params }: Props) {
  const { slug } = await params; const def = answerPageBySlug(slug);
  if (!def) notFound();
  const cards = await fetchAnswerCards(slug);
  const answer = cards.length
    ? `${cards.length} active-selling project${cards.length === 1 ? '' : 's'} in ${def.city} match: ${def.criteria}. ${cards.slice(0, 3).map((c) => c.title).join(', ')}${cards.length > 3 ? ' and more' : ''} — compare price basis, deposit and occupancy below.`
    : `No active-selling project in ${def.city} currently matches on Findle: ${def.criteria}. We would rather say so than guess — browse all ${def.city} projects or ask FindleGPT and we will confirm with builders.`;
  const jsonLd = {
    '@context': 'https://schema.org', '@graph': [
      { '@type': 'FAQPage', mainEntity: [{ '@type': 'Question', name: def.question,
        acceptedAnswer: { '@type': 'Answer', text: `${answer} ${def.caveat}` } }] },
      { '@type': 'ItemList', name: def.heading, numberOfItems: cards.length,
        itemListElement: cards.slice(0, 20).map((c, i) => ({ '@type': 'ListItem', position: i + 1,
          name: c.title, url: `https://www.findle.global${projectUrl({ slug: c.slug, id: `c21-${c.id}` })}` })) },
    ] };
  return (
    <main className="fw-local-seo"><div className="ls-wrap">
      <p className="ls-crumb"><Link href="/">Findle</Link> / <Link href={`/cities/${def.citySlug}`}>{def.city}</Link> / Answers</p>
      <p className="ls-kicker">{def.city} · Buyer question · Snapshot {snapshot()}</p>
      <h1>{def.heading}</h1>
      <p className="ls-lede"><strong>{def.question}</strong></p>
      <p className="ls-lede">{answer}</p>
      <div className="ls-caveat">{def.caveat} Source date: project records do not publish a source date; this page is a {snapshot()} snapshot of Findle records — verify price, deposit, availability and occupancy with the builder before an offer.</div>
      <section className="ls-section"><h2>Matching projects ({cards.length})</h2>
        {cards.length === 0 ? (
          <ul className="ls-links">
            <li><Link href={`/cities/${def.citySlug}`}>Browse all {def.city} pre-construction projects</Link></li>
            <li><Link href="/ask">Ask FindleGPT about {def.city}</Link></li>
            <li><Link href="/directory">Compare Ontario projects</Link></li>
          </ul>) : (
          <div className="ls-grid">{cards.map((c) => (
            <article className="ls-card" key={c.id}>
              {c.imageUrl ? /* eslint-disable-next-line @next/next/no-img-element */ <img decoding="async" src={c.imageUrl} alt={c.title} loading="lazy" /> : null}
              <div className="ls-card-body">
                <h3><Link href={projectUrl({ slug: c.slug, id: `c21-${c.id}` })}>{c.title}</Link></h3>
                <p className="ls-builder">{c.builder} · {def.city} · {c.status}</p>
                {c.featureEvidence.length ? <div className="ls-plan"><strong>Record states:</strong> {c.featureEvidence.join(' · ')}</div> : null}
                <dl className="ls-facts">
                  <div><dt>Published starting price</dt><dd>{c.priceText}</dd></div>
                  <div><dt>Price basis</dt><dd>{c.priceBasisLabel}</dd></div>
                  <div><dt>Bedrooms</dt><dd>{c.bedsText}</dd></div>
                  <div><dt>Deposit</dt><dd>{c.depositSummary}</dd></div>
                  <div><dt>Occupancy</dt><dd>{c.occupancy}</dd></div>
                  <div><dt>Source date</dt><dd>Not published on record</dd></div>
                </dl>
                {c.depositLines.length ? <ul className="ls-note">{c.depositLines.map((d, i) => <li key={i}>{d}</li>)}</ul> : null}
                <div className="ls-ctas">
                  <Link className="ls-btn ls-btn-primary" href={projectUrl({ slug: c.slug, id: `c21-${c.id}` })}>View project</Link>
                  <Link className="ls-btn ls-btn-ghost" href={`/tools/pre-construction-cash-needed?project=${c.id}`}>Cash needed</Link>
                </div>
              </div>
            </article>))}</div>)}
      </section>
      <section className="ls-section"><h2>More buyer answers</h2>
        <ul className="ls-links">{ANSWER_PAGES.filter((p) => p.slug !== def.slug).map((p) => (
          <li key={p.slug}><Link href={`/answers/${p.slug}`}>{p.question}</Link></li>))}</ul>
        <p className="ls-note">Pre-construction only on this page — resale MLS® listings are separate at <Link href="/mls">/mls</Link>. How Findle verifies data: <Link href="/methodology">methodology</Link>.</p>
      </section>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
    </div></main>
  );
}
