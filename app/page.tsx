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
import { supabase } from '../lib/supabase';
import SimpleHome from './cinematic/SimpleHome';
import SharedNav from './components/SharedNav';
import FuturisticFooter from './components/FuturisticFooter';
import RecoveryRedirect from './components/RecoveryRedirect';
import BookStrip from './components/BookStrip';
import './futuristic-home/futuristic-home.css';

export const revalidate = 3600; // hourly ISR, as before.

export async function generateMetadata(): Promise<Metadata> {
  // SEO round 2 (Dec 21, 2026): exact title; description carries the
  // live published project count (lib/counts.ts, never hardcoded).
  const title = 'Pre-Construction Homes in Canada & Ontario MLS® | Findle';
  let liveCount = await getListingCount();
  if (liveCount === null) {
    // Build phase: lib/counts skips its query (root layout calls it
    // for every static page). Homepage metadata needs the exact
    // count in the first HTML, so one direct count query here.
    const { count } = await supabase
      .from('c21_portal_listings')
      .select('id', { count: 'exact', head: true });
    liveCount = typeof count === 'number' ? count : null;
  }
  const description =
    liveCount !== null
      ? `Compare ${liveCount.toLocaleString('en-CA')} pre-construction projects across Canada with prices, deposits and incentives. Plus Ontario resale MLS®, rentals and mortgage tools.`
      : 'Compare pre-construction projects across Canada with prices, deposits and incentives. Plus Ontario resale MLS®, rentals and mortgage tools.';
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
      {/* SEO round 2: RealEstateAgent company schema (values as shown
          in the site footer) + WebSite. async hoists to <head>. */}
      <script
        async
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@graph': [
              {
                '@type': 'RealEstateAgent',
                '@id': 'https://www.findle.global/#organization',
                name: 'Findle',
                alternateName: 'Findle Global',
                url: 'https://www.findle.global',
                logo: 'https://www.findle.global/assets/findle-logo.webp',
                telephone: '+1-905-805-4955',
                email: 'connect@findle.global',
                address: {
                  '@type': 'PostalAddress',
                  streetAddress: '5 Montpelier Street, Unit 313',
                  addressLocality: 'Brampton',
                  addressRegion: 'ON',
                  postalCode: 'L6Y 6H4',
                  addressCountry: 'CA',
                },
                employee: { '@type': 'Person', name: 'Sam Sharma', jobTitle: 'REALTOR®' },
                parentOrganization: {
                  '@type': 'RealEstateAgent',
                  name: 'Century 21 Property Zone Realty Inc., Brokerage',
                },
                areaServed: 'CA',
                sameAs: [
                  'https://www.instagram.com/findle.global/',
                  'https://www.linkedin.com/company/findle-global/',
                  'https://www.youtube.com/channel/UCRexlwxb4vhhfAxxMM6ya-Q',
                  'https://x.com/FindleGlobal',
                  'https://www.tiktok.com/@findleglobal',
                  'https://www.facebook.com/profile.php?id=61579885229639',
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
