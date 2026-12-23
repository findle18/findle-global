// Phase 3 tool page renderer (preview). Answer-first, one H1, unique
// meta/canonical, FAQ schema = visible FAQ, Futuristic White.
import type { Metadata } from 'next';
import Link from 'next/link';
import { COMPLIANCE_LINE, toolBySlug, TOOLS } from '../../lib/seo-phase3';
import ToolCaptureForm from './ToolCaptureForm';
import HstCalculator from './HstCalculator';

export function toolMetadata(slug: string): Metadata {
  const t = toolBySlug(slug);
  if (!t) return { title: 'Page not found | Findle', robots: { index: false, follow: true } };
  const url = `https://www.findle.global/tools/${t.slug}`;
  return {
    title: `${t.h1} | Findle`,
    description: t.meta.slice(0, 155),
    alternates: { canonical: url },
    openGraph: { images: [{ url: '/og-share.jpg', width: 1200, height: 630, alt: 'Findle tool' }], title: `${t.h1} | Findle`, description: t.meta.slice(0, 155), url, type: 'website' },
    twitter: { card: 'summary_large_image', title: `${t.h1} | Findle`, description: t.meta.slice(0, 155) },
  };
}

export default function Phase3ToolPage({ slug }: { slug: string }) {
  const t = toolBySlug(slug);
  if (!t) return null;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'FAQPage',
        mainEntity: t.faq.map((f) => ({
          '@type': 'Question', name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Findle', item: 'https://www.findle.global/' },
          { '@type': 'ListItem', position: 2, name: t.h1, item: `https://www.findle.global/tools/${t.slug}` },
        ],
      },
    ],
  };
  return (
    <main style={{ maxWidth: 820, margin: '0 auto', padding: '32px 16px 64px', color: '#0b1533', fontFamily: '"Inter Tight","Helvetica Neue",Arial,sans-serif' }}>
      <p style={{ color: '#0a8ea3', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', fontSize: 12 }}>
        Findle tool · Pre-construction only
      </p>
      <h1 style={{ fontSize: 34, lineHeight: 1.15, margin: '8px 0' }}>{t.h1}</h1>
      <p style={{ fontSize: 19, lineHeight: 1.5, fontWeight: 600 }}>{t.promise}</p>
      <p style={{ fontSize: 16, lineHeight: 1.6, color: '#41546a' }}>{t.sub}</p>
      <p style={{ fontSize: 14, lineHeight: 1.6, color: '#41546a' }}>
        {COMPLIANCE_LINE} Resale MLS® homes and rentals are separate Findle sections and are never mixed into pre-construction tools.
      </p>

      {t.slug === 'hst-rebate-calculator' && (
        <section style={{ marginTop: 28 }}>
          <h2 style={{ fontSize: 24, margin: '0 0 12px' }}>Estimate your HST</h2>
          <HstCalculator />
          <p><Link href="/blogs/ontario-hst-rebate-deadline-2027">Ontario HST rebate deadline guide — March 31, 2027</Link></p>
        </section>
      )}
      {t.slug === 'deal-score' && (
        <section style={{ marginTop: 28, background: '#fff', border: '1px solid #e3eaee', borderRadius: 16, padding: 16 }}>
          <h2 style={{ fontSize: 20, margin: '0 0 8px' }}>Methodology</h2>
          <p style={{ margin: 0, lineHeight: 1.6, color: '#41546a' }}>
            Five factors: price clarity (25), deposit clarity (20), home details (20),
            status &amp; location (20), builder &amp; source (15), with a confidence level
            beside every score. Full weights, worked examples and limits:{' '}
            <Link href="/findle-score">Findle Score methodology</Link>. See it on a real
            project in the <Link href="/directory">directory</Link>.
          </p>
        </section>
      )}
      {t.slug === 'price-change-tracker' && (
        <p style={{ marginTop: 20, lineHeight: 1.6, color: '#41546a' }}>
          Already have a Findle account? Saved searches and price-drop alerts live in{' '}
          <Link href="/alerts">My alerts</Link>. This tracker adds consent-based tracking
          for named projects.
        </p>
      )}

      <section style={{ marginTop: 32, background: '#fff', border: '1px solid #e3eaee', borderRadius: 16, padding: 20 }}>
        <h2 style={{ fontSize: 22, margin: '0 0 12px' }}>{t.cta}</h2>
        <ToolCaptureForm tool={t} />
      </section>

      <section style={{ marginTop: 36 }}>
        <h2 style={{ fontSize: 24, margin: '0 0 4px' }}>Questions buyers ask</h2>
        {t.faq.map((f) => (
          <div key={f.q}>
            <h3 style={{ fontSize: 17, margin: '18px 0 6px' }}>{f.q}</h3>
            <p style={{ margin: 0, lineHeight: 1.6, color: '#41546a' }}>{f.a}</p>
          </div>
        ))}
      </section>

      <section style={{ marginTop: 36 }}>
        <h2 style={{ fontSize: 20, margin: '0 0 8px' }}>More Findle tools and guides</h2>
        <ul style={{ lineHeight: 1.9, color: '#41546a', paddingLeft: 18 }}>
          {TOOLS.filter((x) => x.slug !== t.slug).map((x) => (
            <li key={x.slug}><Link href={`/tools/${x.slug}`}>{x.h1}</Link></li>
          ))}
          <li><Link href="/guides">Pre-construction buyer guides</Link></li>
          <li><Link href="/findle-score">Findle Score methodology</Link></li>
        </ul>
        <p style={{ fontSize: 14, color: '#41546a' }}>{COMPLIANCE_LINE}</p>
      </section>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
    </main>
  );
}
