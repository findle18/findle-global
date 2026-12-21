// Findle homepage — the cinematic experience (Sam, Dec 2, 2026:
// "it is a homepage should open from findle.global"). / renders the
// cinematic page that previously lived at /cinematic (continuous-flight
// video hero with the unified guided search panel, Explore Ontario
// rail, deal sections, three steps); /cinematic 308-redirects here.
// The previous Futuristic White homepage code remains in git history;
// shared components (FuturisticHeader/Footer, FindleSearchBar) are
// unchanged. Content/data loaders: app/cinematic/CinematicHome.tsx.
//
// SEO: cinematic title/description, canonical https://www.findle.global/,
// index/follow from the root layout. Organization/WebSite JSON-LD kept
// verbatim from the previous homepage — no schema added or removed.
import type { Metadata } from 'next';
import { getListingCount } from '../lib/counts';
import SimpleHome from './cinematic/SimpleHome';
import SharedNav from './components/SharedNav';
import FuturisticFooter from './components/FuturisticFooter';
import RecoveryRedirect from './components/RecoveryRedirect';
import BookStrip from './components/BookStrip';
import './futuristic-home/futuristic-home.css';

export const revalidate = 3600; // hourly ISR, as before.

export async function generateMetadata(): Promise<Metadata> {
  const title = 'Four doors. One home. Findle — Canada Pre-Con, Ontario Resale MLS®, Rent & Mortgage Finance';
  // E2 + Sam Dec 3: exact live count from the single source
  // (lib/counts.ts); omitted if the query fails — never hardcoded.
  const liveCount = await getListingCount();
  const countText = liveCount !== null ? liveCount.toLocaleString('en-CA') : null;
  const description = countText
    ? `Four doors. One home. Findle. Canada's Pre-Con projects (${countText}+), Ontario Resale MLS® homes, Rent and Mortgage Finance — four separate searches, one intelligent place to begin.`
    : `Four doors. One home. Findle. Canada's Pre-Con projects, Ontario Resale MLS® homes, Rent and Mortgage Finance — four separate searches, one intelligent place to begin.`;
  return {
    title,
    description,
    alternates: { canonical: 'https://www.findle.global/' },
    openGraph: {
      title,
      description,
      url: 'https://www.findle.global/',
      type: 'website',
      siteName: 'Findle',
      images: [
        {
          url: '/og-share.jpg',
          width: 1200,
          height: 630,
          alt: 'Findle — Ask about any pre-con project in Canada',
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: ['/og-share.jpg'],
    },
  };
}

export default function HomePage() {
  return (
    <>
      {/* Recovery landing (Dec 1, 2026): a password-reset link that
          Supabase falls back to the Site URL lands here — see
          app/components/RecoveryRedirect.tsx. Normal visits are a no-op. */}
      <RecoveryRedirect />
      {/* Organization + WebSite schema — visible facts only (name, url,
          logo, social profiles linked in the footer, site search).
          Carried over verbatim from the previous homepage. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@graph': [
              {
                '@type': 'Organization',
                '@id': 'https://www.findle.global/#organization',
                name: 'Findle',
                url: 'https://www.findle.global/',
                logo: 'https://www.findle.global/findle.png',
                address: {
                  '@type': 'PostalAddress',
                  streetAddress: '5 Montpelier Street, Unit 313',
                  addressLocality: 'Brampton',
                  addressRegion: 'ON',
                  postalCode: 'L6Y 6H4',
                  addressCountry: 'CA',
                },
                description:
                  "Four doors. One home. Findle. Canada's Pre-Con projects, Ontario Resale MLS® homes, Rent and Mortgage Finance — four separate searches, one intelligent place to begin.",
                sameAs: [
                  'https://www.facebook.com/profile.php?id=61579885229639',
                  'https://www.instagram.com/findle.global/',
                  'https://www.youtube.com/channel/UCRexlwxb4vhhfAxxMM6ya-Q',
                  'https://www.linkedin.com/company/findle-global/',
                  'https://www.tiktok.com/@findleglobal',
                  'https://x.com/FindleGlobal',
                ],
              },
              {
                '@type': 'WebSite',
                '@id': 'https://www.findle.global/#website',
                url: 'https://www.findle.global/',
                name: 'Findle',
                publisher: { '@id': 'https://www.findle.global/#organization' },
                potentialAction: {
                  '@type': 'SearchAction',
                  target: {
                    '@type': 'EntryPoint',
                    urlTemplate: 'https://www.findle.global/directory?q={search_term_string}',
                  },
                  'query-input': 'required name=search_term_string',
                },
              },
            ],
          }),
        }}
      />
      <div className="fw-home fw-cinematic">
        <SharedNav />
        {/* ONE unified hero: CinematicHome's cinematic media carries
            the guided search/filter panel (GuidedIntake) — no stacked
            questionnaire above a second hero. */}
        <SimpleHome />
        {/* Book at LAST, immediately above footer (Sam, Dec 19). */}
        <BookStrip />
        <FuturisticFooter />
      </div>
    </>
  );
}
