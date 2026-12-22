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
  const title = 'Findle Global: Pre-Construction Homes in Canada';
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
      {/* Company JSON-LD lives in root layout <head> (lib/company-schema.ts). */}
      <div className="fw-home fw-cinematic">
        <SharedNav />
        {/* ONE unified hero: CinematicHome's cinematic media carries
            the guided search/filter panel (GuidedIntake) — no stacked
            questionnaire above a second hero. */}
        <SimpleHome />
        {/* Book at LAST, immediately above footer (Sam, Dec 19). */}
        <p style={{textAlign:"center",padding:"16px"}}><a href="/blogs/ontario-hst-rebate-deadline-2027">Ontario HST rebate deadline — March 31, 2027</a></p>
      <BookStrip />
        <FuturisticFooter />
      </div>
    </>
  );
}
