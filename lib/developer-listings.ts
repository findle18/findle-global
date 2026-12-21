// lib/developer-listings.ts — developer profile listings (Phase A, §4).
//
// Developer pages read `c21_portal_listings` ONLY. The legacy `projects`
// table has 0 rows live: the old dual-table merge fetched it on every
// developer page for nothing. One shared fetch keeps the 22 profile
// pages on the same canonical identity as the rest of the site
// (route id `c21-<uuid>`, `is_c21: true`).

import { supabase } from './supabase';

export interface DeveloperListing {
  id: string;
  slug?: string | null;
  /** Always a string: pages pass it to <img alt> directly. */
  title: string;
  price_text?: string | null;
  beds_text?: string | null;
  sqft_text?: string | null;
  image_url?: string | null;
  video_url?: string | null;
  city?: string | null;
  developer?: string | null;
  selling_status?: string | null;
  neighborhood?: string | null;
  property_type?: string | null;
  is_c21: true;
  [key: string]: unknown;
}

/** All live listings, with canonical `c21-<uuid>` route ids. */
export async function fetchDeveloperListings(): Promise<DeveloperListing[]> {
  const { data } = await supabase.from('c21_portal_listings').select('*');
  return ((data || []) as Record<string, unknown>[]).map((item) => ({
    ...item,
    id: `c21-${String(item.id)}`,
    title: typeof item.title === 'string' ? item.title : '',
    is_c21: true as const,
  })) as DeveloperListing[];
}
