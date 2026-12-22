// /builders/featured — builder link program (SEO round 4 Phase 6,
// Dec 21, 2026). Explains the "View on Findle" badge builders listed
// on Findle can place on their own project pages. No outreach is sent
// from here; snippets live on each project page ("For builders").
import type { Metadata } from 'next';
import Link from 'next/link';
import Footer from '../../components/Footer';
import { badgeSnippet } from '../../../lib/builder-badge';

export const metadata: Metadata = {
  title: 'Featured on Findle — Builder Badge & Link Program | Findle',
  description:
    'Builders listed on Findle can add a “View on Findle” badge to their own project pages, linking buyers to the project’s Findle page with prices, deposits and Truth Sheet facts.',
  robots: { index: true, follow: true },
  alternates: { canonical: 'https://www.findle.global/builders/featured' },
};

const EXAMPLE = badgeSnippet('your-project-slug', 'Your Project');

export default function BuildersFeaturedPage() {
  return (
    <>
      <main style={{ maxWidth: 880, margin: '0 auto', padding: '40px 16px 56px', color: '#0B1533' }}>
        <h1 style={{ fontSize: 34, letterSpacing: '-.02em', margin: '0 0 12px' }}>
          Featured on Findle — for builders
        </h1>
        <p style={{ lineHeight: 1.6, color: '#40536B' }}>
          If your community is listed on Findle, you can link to its Findle project page
          from your own website with a “View on Findle” badge. Buyers who click it land on
          the project page with the prices, deposit structure, floor plans and Truth Sheet
          facts on file — the same page buyers find through Findle search.
        </p>
        <h2 style={{ fontSize: 22, margin: '28px 0 8px' }}>How it works</h2>
        <ol style={{ lineHeight: 1.7, color: '#40536B', paddingLeft: 20 }}>
          <li>Open your project’s page on Findle and scroll to the collapsed “For builders” section.</li>
          <li>Copy the HTML snippet shown there — it already contains your project’s badge and link.</li>
          <li>Paste it into your project page wherever you list sales-centre and registration links.</li>
        </ol>
        <p style={{ lineHeight: 1.6, color: '#40536B' }}>
          The snippet is a normal link to your project page with the badge image served by
          Findle, so it always shows the current badge. It looks like this, with your
          project’s own slug in place of <code>your-project-slug</code>:
        </p>
        <pre style={{ background: '#0B1533', color: '#D9E6F5', padding: 16, borderRadius: 12, overflowX: 'auto', fontSize: 13, lineHeight: 1.5 }}>
          {EXAMPLE}
        </pre>
        <h2 style={{ fontSize: 22, margin: '28px 0 8px' }}>Not listed yet?</h2>
        <p style={{ lineHeight: 1.6, color: '#40536B' }}>
          Browse the <Link href="/developers">builder profiles on Findle</Link> or{' '}
          <Link href="/directory">search the project directory</Link> for your community.
          If a fact on your project page is missing or out of date, it shows as
          “Not published” until a dated builder source is on file — send Sales the current
          price list or deposit sheet and the page is updated from that source.
        </p>
      </main>
      <Footer />
    </>
  );
}
