// SEO Phase 2 (Dec 21, 2026): thin-project noindex, threshold B 4+
// locked by Sam Dec 21, 2026 (see THRESHOLD-DECISION.md).
// Facts counted (available-data variant): valid price, beds, sqft,
// developer, image, address, deposit-or-incentives. Below 4 of 7 the
// project page is noindex,follow and excluded from the sitemap.
// Phase 0 impact: 292 of 1,994 dropped; live re-count Dec 21: 283.
export interface IndexabilityRow {
  price_text?: string | null;
  beds_text?: string | null;
  sqft_text?: string | null;
  developer?: string | null;
  image_url?: string | null;
  address_text?: string | null;
  deposit_list?: string[] | null;
  incentives_list?: string[] | null;
  selling_status?: string | null;
}

const has = (v?: string | null) => Boolean(v && v.trim());

export function projectFactScore(row: IndexabilityRow): number {
  let score = 0;
  if (row.price_text && /\$\d/.test(row.price_text)) score++;
  if (row.beds_text && /\d/.test(row.beds_text)) score++;
  if (row.sqft_text && /\d/.test(row.sqft_text)) score++;
  if (has(row.developer)) score++;
  if (has(row.image_url)) score++;
  if (has(row.address_text)) score++;
  if ((row.deposit_list?.length ?? 0) > 0 || (row.incentives_list?.length ?? 0) > 0) score++;
  return score;
}

export const PROJECT_INDEX_MIN_FACTS = 4;

export function isProjectIndexable(row: IndexabilityRow): boolean {
  return projectFactScore(row) >= PROJECT_INDEX_MIN_FACTS;
}

// Sold-out / cancelled projects stay reachable but leave the sitemap.
export function isSoldOutOrCancelled(row: IndexabilityRow): boolean {
  return /sold out|cancelled/i.test(row.selling_status || '');
}
