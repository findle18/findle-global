// Phase 3 content engine index (preview). First articles: existing
// guide pages linked, not duplicated; best-of pages carry live inventory.
import type { Metadata } from 'next';
import Link from 'next/link';
import { COMPLIANCE_LINE, GUIDES } from '../../lib/seo-phase3';

export const metadata: Metadata = {
  title: 'Pre-Construction Buyer Guides for Ontario | Findle',
  description: 'Ontario pre-construction guides: best homes in Brampton and Mississauga, HST rebate deadline, deposits, closing costs and assignments. Confirm with builder.',
  alternates: { canonical: 'https://www.findle.global/guides' },
  openGraph: { title: 'Pre-Construction Buyer Guides for Ontario | Findle', url: 'https://www.findle.global/guides', type: 'website' },
};

const FAQ = [
  { q: 'Are Findle guide prices verified?', a: 'Guide pages show published starting prices only where builders have released them, with the price basis labelled. Where a price is not published, Findle says so instead of estimating. ' + COMPLIANCE_LINE },
  { q: 'Do the guides include resale or rental homes?', a: 'No. Guides cover pre-construction only. Resale MLS® homes and rentals stay in their own separate Findle sections.' },
  { q: 'How often are guides updated?', a: 'Best-of lists are built from live project records with a snapshot date on the page. Guide text is reviewed when rules change; the HST guide states its sources and dates.' },
];

export default function GuidesPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'FAQPage', mainEntity: FAQ.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
      { '@type': 'ItemList', name: 'Pre-construction buyer guides', itemListElement: GUIDES.map((g, i) => ({ '@type': 'ListItem', position: i + 1, name: g.title, url: `https://www.findle.global${g.href}` })) },
    ],
  };
  return (
    <main style={{ maxWidth: 820, margin: '0 auto', padding: '32px 16px 64px', color: '#0b1533', fontFamily: '"Inter Tight","Helvetica Neue",Arial,sans-serif' }}>
      <p style={{ color: '#0a8ea3', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', fontSize: 12 }}>Findle guides · Pre-construction only</p>
      <h1 style={{ fontSize: 34, lineHeight: 1.15, margin: '8px 0' }}>Pre-Construction Buyer Guides for Ontario</h1>
      <p style={{ fontSize: 16, lineHeight: 1.6, color: '#41546a' }}>
        Start with the best-of lists for Brampton and Mississauga — built from live project
        records, ranked on verified data — then the money guides: HST rebate deadline,
        deposit structures, closing costs and assignments. Unknowns are labelled, never
        estimated. {COMPLIANCE_LINE}
      </p>
      <div style={{ display: 'grid', gap: 12, marginTop: 24 }}>
        {GUIDES.map((g) => (
          <article key={g.href} style={{ background: '#fff', border: '1px solid #e3eaee', borderRadius: 16, padding: 16 }}>
            <h2 style={{ fontSize: 19, margin: '0 0 6px' }}><Link href={g.href}>{g.title}</Link></h2>
            <p style={{ margin: 0, lineHeight: 1.55, color: '#41546a' }}>{g.blurb}</p>
          </article>
        ))}
      </div>
      <section style={{ marginTop: 36 }}>
        <h2 style={{ fontSize: 24, margin: '0 0 4px' }}>Questions buyers ask</h2>
        {FAQ.map((f) => (
          <div key={f.q}>
            <h3 style={{ fontSize: 17, margin: '18px 0 6px' }}>{f.q}</h3>
            <p style={{ margin: 0, lineHeight: 1.6, color: '#41546a' }}>{f.a}</p>
          </div>
        ))}
      </section>
      <p style={{ marginTop: 32, lineHeight: 1.6, color: '#41546a' }}>
        Tools: <Link href="/tools/price-change-tracker">price-change tracker</Link>,{' '}
        <Link href="/tools/new-launch-alerts">weekly launch alerts</Link>,{' '}
        <Link href="/tools/hst-rebate-calculator">HST rebate calculator</Link>,{' '}
        <Link href="/tools/deal-score">Deal Score</Link>. {COMPLIANCE_LINE}
      </p>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
    </main>
  );
}
