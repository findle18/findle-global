// Canonical live inventory count (FND-001).
//
// Every displayed project count on the site must come from this one
// function: an exact count of `c21_portal_listings`. No hardcoded totals
// anywhere — the homepage hero, directory title/metadata, city pages and
// sitemap all derive from the same live number.
//
// Cached per request with React `cache()` so generateMetadata + the page
// component share a single query.
import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { supabase } from './supabase';
import { parsePriceCents } from './finance';

// Speed (Dec 16, 2026): root-layout metadata calls this on EVERY page
// (incl. CRM), so a per-request DB hit taxed every render + Supabase
// Disk IO. Project count changes a few times a day — cache 1h across
// requests; still the exact DB count, refreshed hourly, never hardcoded.
const cachedListingCount = unstable_cache(
  async (): Promise<number> => {
  // Build phase (2026-12-17): root metadata calls this for every one of
  // ~297 static pages; when Supabase throttles, each build worker hangs
  // on the count and the deploy fails. Skip the query at build time —
  // count phrases are omitted from static metadata and ISR pages
  // (homepage/cities/answers, hourly) pick the exact count back up at
  // runtime. Never a hardcoded fallback.
  // Dec 19 fix: THROW instead of returning null here. unstable_cache
  // stores returned values, so a build-phase (or transient-error) null
  // was cached and the homepage hero pill / ticker / count card hid
  // the pre-con count while /directory showed the real total. A throw
  // is never cached, so the next runtime request retries the query.
  if (process.env.NEXT_PHASE === 'phase-production-build') {
    throw new Error('listing-count skipped at build time');
  }
  const { count, error } = await supabase
    .from('c21_portal_listings')
    .select('id', { count: 'exact', head: true });
  if (error) throw new Error(`getListingCount failed: ${error.message}`);
  if (typeof count !== 'number') throw new Error('getListingCount: no count returned');
  return count;
  },
  // v2 key busts any poisoned null cached under the old key.
  ['listing-count-v2'],
  { revalidate: 3600 },
);

// Callers keep the number|null contract: null = count unavailable,
// omit the number (never invent one).
export const getListingCount = cache(async (): Promise<number | null> => {
  try {
    return await cachedListingCount();
  } catch (e) {
    if (process.env.NEXT_PHASE !== 'phase-production-build') {
      console.error('getListingCount failed:', e instanceof Error ? e.message : e);
    }
    return null;
  }
});

// E2 (Phase E) + Sam Dec 3, 2026: the homepage shows the EXACT live
// project count from getListingCount() above ("live numbers"), and
// the priced-projects stat from this companion query — listings whose
// price_text parses to a real price via parsePriceCents, the same
// predicate the directory uses. No hardcoded totals or fallbacks:
// null means the stat is omitted, never a stale number.
export const getPricedListingCount = cache(async (): Promise<number | null> => {
  try {
    const { data, error } = await supabase
      .from('c21_portal_listings')
      .select('price_text')
      .limit(1000);
    if (error || !data || data.length === 0) {
      if (error) console.error('getPricedListingCount failed:', error.message);
      return null;
    }
    return (data as { price_text: string | null }[]).filter(
      (r) => parsePriceCents(r.price_text) != null,
    ).length;
  } catch (e) {
    console.error('getPricedListingCount failed:', e);
    return null;
  }
});

// Live per-city snapshot (Nov 25, 2026 — Brampton SEO).
//
// The directory's city metadata (title/description) is built from these
// live numbers, never hardcoded: total projects, selling now, coming
// soon, and the published starting-price range. Same predicates and
// price parsing as the directory page's own cityStats so metadata and
// the visible page can never disagree.
export type CityStats = {
  total: number;
  selling: number;
  comingSoon: number;
  pricedCount: number;
  minPrice: number | null;
  maxPrice: number | null;
};

function cityPriceNumber(priceText?: string | null): number {
  const m = String(priceText || '')
    .replace(/,/g, '')
    .match(/\$?\s*(\d{5,7})/);
  return m ? parseInt(m[1], 10) : 0;
}

export const getCityStats = cache(
  async (city: string): Promise<CityStats | null> => {
    try {
      const { data, error } = await supabase
        .from('c21_portal_listings')
        .select('price_text, selling_status')
        .ilike('city', city)
        .limit(1000);
      if (error) {
        console.error('getCityStats failed:', error.message);
        return null;
      }
      const rows = (data || []) as {
        price_text: string | null;
        selling_status: string | null;
      }[];
      const selling = rows.filter(
        (r) =>
          /^selling/i.test(r.selling_status || '') ||
          (r.selling_status || '').toUpperCase() === 'ACTIVE',
      ).length;
      const comingSoon = rows.filter((r) =>
        /^(coming soon|launching soon)/i.test(r.selling_status || ''),
      ).length;
      const nums = rows
        .map((r) => cityPriceNumber(r.price_text))
        .filter((n) => n > 0);
      // Loop min/max: spread overflows the stack on large row sets.
      let minPrice: number | null = null, maxPrice: number | null = null;
      for (const n of nums) { if (minPrice === null || n < minPrice) minPrice = n; if (maxPrice === null || n > maxPrice) maxPrice = n; }
      return { total: rows.length, selling, comingSoon, pricedCount: nums.length, minPrice, maxPrice };
    } catch (e) {
      console.error('getCityStats failed:', e);
      return null;
    }
  },
);
