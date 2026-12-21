// B2 (Phase B, 2026-11-30) — data for the crawlable category pages
// /pre-construction/condos and /pre-construction/townhomes.
//
// Both pages show REAL filtered inventory: rows from
// c21_portal_listings whose own text names the home type, using the
// shared typeSignal() policy (lib/project-matching) — the same signal
// the directory and the AI matcher use. A row is counted only when its
// own title/beds/property-type/price text names the type; unclassifiable
// rows are excluded, never guessed into a category. Counts, selling
// split and lowest published starting price are computed live per
// request (React cache()), never hardcoded.

import { cache } from 'react';
import { supabase } from './supabase';
import { displayStatus } from './status';
import { parseExactLeadingPrice, typeSignal } from './project-matching';
import type { ListingSummary } from '../app/components/ListingCard';

const LIST_SELECT =
  'id, slug, title, price_text, beds_text, sqft_text, image_url, video_url, city, developer, selling_status, neighborhood, created_at';
// NOTE (preview testing, Nov 30): there is NO property_type column on
// c21_portal_listings — selecting it made PostgREST 400 the whole query
// and both category pages rendered "0" inventory. typeSignal() reads
// title/beds/price text only here (property_type is optional in its
// input and safely absent).

const STATUS_RANK: Record<string, number> = {
  SELLING: 0,
  REGISTRATION: 1,
  COMING_SOON: 2,
  RESALE: 3,
  ON_HOLD: 4,
  SOLD_OUT: 5,
  CANCELLED: 6,
};

export interface CategoryPageData {
  type: 'condo' | 'town';
  total: number;
  selling: number;
  lowestPrice: number | null;
  lowestPriceTitle: string | null;
  topCities: { city: string; count: number }[];
  listings: ListingSummary[];
}

export const fetchCategoryPageData = cache(
  async (type: 'condo' | 'town'): Promise<CategoryPageData> => {
    const { data, error } = await supabase
      .from('c21_portal_listings')
      .select(LIST_SELECT)
      .order('created_at', { ascending: false })
      .limit(1000);
    if (error || !data) {
      return { type, total: 0, selling: 0, lowestPrice: null, lowestPriceTitle: null, topCities: [], listings: [] };
    }
    const rows = (data as Record<string, unknown>[]).filter(
      (r) => typeSignal(r as never) === type,
    );
    const listings: ListingSummary[] = rows
      .map((r) => ({
        id: String(r.id),
        slug: (r.slug as string | null) ?? null,
        title: String(r.title || 'Untitled project'),
        price_text: String(r.price_text || ''),
        beds_text: String(r.beds_text || ''),
        sqft_text: String(r.sqft_text || ''),
        image_url: (r.image_url as string) || undefined,
        video_url: (r.video_url as string | null) || undefined,
        city: String(r.city || ''),
        developer: String(r.developer || ''),
        selling_status: String(r.selling_status || ''),
        neighborhood: (r.neighborhood as string | null) || undefined,
      }))
      .sort(
        (a, b) =>
          (STATUS_RANK[displayStatus(a.selling_status).status] ?? 9) -
            (STATUS_RANK[displayStatus(b.selling_status).status] ?? 9) ||
          a.title.localeCompare(b.title),
      );
    let lowestPrice: number | null = null;
    let lowestPriceTitle: string | null = null;
    for (const l of listings) {
      const p = parseExactLeadingPrice(l.price_text);
      if (p !== null && (lowestPrice === null || p < lowestPrice)) {
        lowestPrice = p;
        lowestPriceTitle = l.title;
      }
    }
    const cityCounts = new Map<string, number>();
    for (const l of listings) {
      if (l.city) cityCounts.set(l.city, (cityCounts.get(l.city) || 0) + 1);
    }
    const topCities = [...cityCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([city, count]) => ({ city, count }));
    return {
      type,
      total: listings.length,
      selling: listings.filter((l) => displayStatus(l.selling_status).status === 'SELLING').length,
      lowestPrice,
      lowestPriceTitle,
      topCities,
      listings,
    };
  },
);
