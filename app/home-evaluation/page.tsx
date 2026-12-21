import type { Metadata } from 'next';
import Link from 'next/link';
import HomeReportForm from './form';
import SharedNav from '../components/SharedNav';
import Footer from '../components/Footer';
import BookStrip from '../components/BookStrip';

// Canonical Home Report (Dec 19, 2026, Sam audit). /home-valuation
// 301-redirects here (next.config.ts). Standard SharedNav header
// (Four Doors, one-row scroll on phone) + standard Footer with
// Century 21 disclosure. Book strip is the final section,
// immediately above the footer — never mid-page (Sam correction).
export const metadata: Metadata = {
  title: 'Home Report — What Could Your Home Sell For? | Findle',
  description:
    'Free Ontario Home Report: see an asking-price range from comparable active listings before any contact — only with 8+ comparables, otherwise no number. Not an appraisal or market value; sold prices are sign-in only.',
  alternates: { canonical: 'https://www.findle.global/home-evaluation' },
  openGraph: {
    title: 'Home Report — What Could Your Home Sell For? | Findle',
    description:
      'Result before contact: an honest asking-price range when 8+ comparable active listings exist, otherwise not enough verified data and no number.',
    url: 'https://www.findle.global/home-evaluation',
    type: 'website',
    siteName: 'Findle',
  },
};

const FAQS = [
  {
    q: 'Is the Home Report range my home’s market value?',
    a: 'No. The range comes from the asking prices of comparable active listings, adjusted for beds, baths and size. Asking prices are what sellers are asking today — not closed sale prices, not market value, and not an appraisal.',
  },
  {
    q: 'Why might I see no number?',
    a: 'Findle shows a range only when at least 8 comparable active listings of the same home type exist in your city. With fewer, or with unverified facts, the report says “not enough verified data” and shows no number rather than inventing one.',
  },
  {
    q: 'Where are closed sale prices, equity and proceeds?',
    a: 'Closed sale prices are registered-client (VOW) data, available after free sign-in and VOW terms acceptance — never shown publicly or emailed. Equity and sale proceeds are not included because your mortgage balance, selling costs and taxes are unknown to Findle.',
  },
  {
    q: 'Do I have to give contact details to see my result?',
    a: 'No. Enter your address, confirm your home facts, and see the result first. Contact details are only asked if you choose the optional free REALTOR® review afterwards.',
  },
  {
    q: 'What is the sale-readiness score?',
    a: 'After your result, three quick answers (condition, presentation, timeline) plus asking-price evidence strength score your home out of 100 — Pricing evidence 30, Condition 25, Presentation 25, Timing 20 — with ranked pre-listing improvements. Under 8 comparable listings the score is partial and capped at 70. It is an estimate, not an inspection, appraisal or market value, and Findle does not claim any step adds a specific dollar amount.',
  },
];

export default function HomeReportPage() {
  return (
    <>
      <SharedNav active="resale" />
      <main style={{ background: '#F6F8F9', fontFamily: 'system-ui, sans-serif' }}>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@graph': [
                {
                  '@type': 'WebPage',
                  '@id': 'https://www.findle.global/home-evaluation',
                  url: 'https://www.findle.global/home-evaluation',
                  name: 'Home Report — What Could Your Home Sell For? | Findle',
                  description:
                    'Free Ontario Home Report: asking-price range from comparable active listings before any contact, only with 8+ comparables. Not an appraisal or market value.',
                  inLanguage: 'en-CA',
                },
                {
                  '@type': 'FAQPage',
                  mainEntity: FAQS.map((f) => ({
                    '@type': 'Question',
                    name: f.q,
                    acceptedAnswer: { '@type': 'Answer', text: f.a },
                  })),
                },
              ],
            }),
          }}
        />
        <div style={{ maxWidth: 820, margin: '0 auto', padding: '40px 16px 8px' }}>
          <p style={{ color: '#076B7A', fontWeight: 900, letterSpacing: '.08em', margin: '0 0 8px' }}>
            HOME REPORT · SELL
          </p>
          <h1 style={{ color: '#0B1533', fontSize: 'clamp(32px,6vw,52px)', lineHeight: 1.05, margin: '0 0 14px' }}>
            What could your home sell for?
          </h1>
          <p style={{ color: '#40536B', lineHeight: 1.7, fontSize: 17, margin: '0 0 8px' }}>
            Answer first, contact optional: enter your address, confirm your home facts,
            and see your result before anyone asks for your name or email. You get an{' '}
            <strong>asking-price range</strong> only when at least 8 comparable active
            listings exist in your city — otherwise Findle says “not enough verified
            data” and shows no number. Asking prices are never presented as market value
            or closed sale prices; sold history is{' '}
            <Link href="/mls/sold">sign-in only (VOW)</Link>. This is not an appraisal.
          </p>
          <p style={{ color: '#40536B', lineHeight: 1.7, margin: '0 0 24px' }}>
            Your result also includes a <strong>sale-readiness score</strong> out of 100
            (pricing evidence, condition, presentation, timing) with ranked pre-listing
            improvements — no invented value uplift, costs, or market claims.
            Thinking of selling in Ontario? Start with the report, then — only if you
            want — ask Sales for a free REALTOR® review and branded CMA. Talk to Sales
            Team at <a href="tel:+19058054955" style={{ fontWeight: 900 }}>905-805-4955</a>.
          </p>
          <HomeReportForm />
          <section aria-label="Home Report questions" style={{ marginTop: 36 }}>
            <h2 style={{ color: '#0B1533', fontSize: 24 }}>Home Report, plainly</h2>
            {FAQS.map((f) => (
              <div key={f.q} style={{ borderTop: '1px solid #DCE8EE', padding: '16px 0' }}>
                <h3 style={{ margin: '0 0 6px', color: '#0B1533', fontSize: 17 }}>{f.q}</h3>
                <p style={{ margin: 0, color: '#40536B', lineHeight: 1.65 }}>{f.a}</p>
              </div>
            ))}
          </section>
        </div>
        {/* Final section immediately above the footer (Sam correction):
            book last, never under the doors or mid-report. */}
        <BookStrip />
      </main>
      <Footer />
    </>
  );
}
