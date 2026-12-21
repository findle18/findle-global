import type { Metadata } from 'next';
import Link from 'next/link';
import FindleScoreCard from '../components/FindleScoreCard';
import {
  FINDLE_SCORE_DISCLAIMER,
  FINDLE_SCORE_EXAMPLES,
} from '../../lib/findle-score';
import { breadcrumbNode, faqNode, graph, itemListNode, jsonLdScript, organizationNode } from '../../lib/seo-schema';

// Findle Score methodology + worked examples (preview, Dec 12, 2026).
// Answer-first, server-rendered. Examples are labelled samples scored
// by the same deterministic engine as real project pages.

export const metadata: Metadata = {
  title: 'Findle Score — how project documentation is scored | Findle',
  description:
    'Findle Score (0–100) measures how completely a pre-construction project is documented on Findle: published price and HST basis, deposit schedule, home details, selling status, location, builder and dated source. It is not a rating of price value or investment return.',
  alternates: { canonical: 'https://www.findle.global/findle-score' },
};

const FACTORS: [string, string, string][] = [
  ['Price clarity', '25', 'Exact published starting price (15; a descriptive range earns 7) plus HST basis on file — net, included, or extra (10). Conflicting price claims cap this factor until the builder confirms which figure governs.'],
  ['Deposit clarity', '20', 'Explicit instalments with a stated total (20), a stated total alone (14), or a summary only (8). Lot supplements never count as a deposit schedule.'],
  ['Home details', '20', 'Bedroom range on file (10) and size range on file (10).'],
  ['Status & location', '20', 'Selling status (8), city (4), and a verified map pin (8). Pins are never guessed.'],
  ['Builder & source', '15', 'Builder on file (5) plus a dated builder source cited in the record (10; builder documents without a dated source earn 5).'],
];


const FAQS = [
  { q: 'What does the Findle Score measure?', a: 'How completely a pre-construction project is documented on Findle, from 0 to 100: published price and HST basis, deposit schedule, home details, selling status, location, builder and dated source. It is not a rating of price value or investment return.' },
  { q: 'How is the Findle Score calculated?', a: 'Deterministically from verified fields only, across five factors: price clarity (25 points), deposit clarity (20), home details (20), status and location (20), and builder and source (15). The same record always produces the same score.' },
  { q: 'What happens when a field is missing?', a: 'A field that is not on file earns no points and is named as missing. It is never estimated, and confidence reflects how many of the nine core fields are on file.' },
];

export default function FindleScorePage() {
  const jsonLd = graph(
    organizationNode(),
    { '@type': 'WebPage', name: 'Findle Score — how project documentation is scored | Findle', url: 'https://www.findle.global/findle-score', description: 'Findle Score (0–100) measures how completely a pre-construction project is documented on Findle. It is not a rating of price value or investment return.' },
    itemListNode('Findle Score factors', FACTORS.map(([label]) => ({ name: label, path: '/findle-score' }))),
    faqNode(FAQS),
    breadcrumbNode([{ name: 'Findle', path: '/' }, { name: 'Findle Score', path: '/findle-score' }]),
  );
  return (
    <main
      style={{
        maxWidth: 820,
        margin: '0 auto',
        padding: '32px 16px 64px',
        color: '#0b1533',
        fontFamily: '"Inter Tight","Helvetica Neue",Arial,sans-serif',
      }}
    >
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }} />
      <p style={{ color: '#0a8ea3', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', fontSize: 12 }}>
        Findle Score
      </p>
      <h1 style={{ fontSize: 34, lineHeight: 1.15, margin: '8px 0' }}>
        How completely is this project documented?
      </h1>
      <p style={{ fontSize: 17, lineHeight: 1.6, color: '#41546a' }}>
        Every project on Findle gets a Findle Score from 0 to 100. It is calculated
        deterministically from verified fields only — the same record always produces
        the same score, with a full breakdown and a confidence level. A field that is
        not on file earns no points and is named as missing; it is never estimated.
      </p>
      <p style={{ fontSize: 15, lineHeight: 1.6, color: '#41546a' }}>{FINDLE_SCORE_DISCLAIMER}</p>

      <h2 style={{ fontSize: 24, margin: '36px 0 12px' }}>The five factors</h2>
      <div style={{ display: 'grid', gap: 12 }}>
        {FACTORS.map(([label, max, text]) => (
          <section
            key={label}
            style={{ background: '#fff', border: '1px solid #e3eaee', borderRadius: 16, padding: 16 }}
          >
            <h3 style={{ margin: '0 0 6px', fontSize: 17 }}>
              {label} <span style={{ color: '#0a8ea3' }}>· {max} points</span>
            </h3>
            <p style={{ margin: 0, lineHeight: 1.55, color: '#41546a' }}>{text}</p>
          </section>
        ))}
      </div>

      <h2 style={{ fontSize: 24, margin: '36px 0 12px' }}>Confidence</h2>
      <p style={{ lineHeight: 1.6, color: '#41546a' }}>
        Confidence reflects how many of the nine core fields are on file — price, HST
        basis, deposits, bedrooms, size, selling status, city, verified pin, and
        builder. Eight or nine is High, five to seven is Medium, fewer is Low. A price
        conflict on file lowers confidence by one level until the builder confirms
        which figure governs.
      </p>

      <h2 style={{ fontSize: 24, margin: '36px 0 4px' }}>Worked examples</h2>
      <p style={{ lineHeight: 1.6, color: '#41546a' }}>
        Labelled samples, scored by the same engine as real project pages.
      </p>
      {FINDLE_SCORE_EXAMPLES.map((ex) => (
        <div key={ex.name} style={{ marginTop: 20 }}>
          <h3 style={{ margin: '0 0 4px', fontSize: 18 }}>{ex.name}</h3>
          <p style={{ margin: '0 0 8px', color: '#41546a', lineHeight: 1.5 }}>{ex.note}</p>
          <FindleScoreCard result={ex.result} />
        </div>
      ))}

      <h2 style={{ fontSize: 24, margin: '36px 0 12px' }}>Questions buyers ask</h2>
      {FAQS.map((f) => (
        <div key={f.q} style={{ marginBottom: 16 }}>
          <h3 style={{ margin: '0 0 6px', fontSize: 17 }}>{f.q}</h3>
          <p style={{ margin: 0, lineHeight: 1.6, color: '#41546a' }}>{f.a}</p>
        </div>
      ))}

      <p style={{ marginTop: 36, lineHeight: 1.6, color: '#41546a' }}>
        See it on a real project: <Link href="/directory">browse projects</Link> and open
        any project page. Prices, deposits, and availability change — confirm current
        terms with the builder before an offer.
      </p>
      <p style={{ lineHeight: 1.6, color: '#41546a' }}>
        <Link href="/cities">City guides</Link> · <Link href="/developers">Builders and developers</Link>
        {' · '}<Link href="/guides">Buyer guides</Link>
        {' · '}<Link href="/tools/deal-score">Deal Score tool</Link>
        {' · '}<Link href="/finance/affordability">Affordability calculator</Link>
      </p>
    </main>
  );
}
