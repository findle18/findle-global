// B1 (Phase B, 2026-11-30) — city slug map. Sam's decision, Nov 30:
// city pages STAY at /cities/<city> (no move to /pre-construction/*).
//
// One canonical slug per place. Stored city values in
// c21_portal_listings are messy (91 distinct values, Nov 30 sitemap),
// so duplicates that name the SAME place merge onto one canonical slug:
//   bradford + bradford west gwillimbury -> bradford-west-gwillimbury
//   king city -> king (King City is a community in King Township)
//   stouffville -> whitchurch-stouffville (Stouffville is a community
//     in Whitchurch-Stouffville)
//   etobicoke -> toronto (Etobicoke is a district of Toronto)
// Open (not merged — kept as their own slugs, flagged in the Phase B
// report for Sam): bolton vs caledon, georgetown vs halton-hills,
// "niagara" (a region, not a municipality).
//
// Alberta (D1): calgary, airdrie, chestermere, rocky view county.
// They keep /cities/* URLs but live under a separate "Other provinces /
// Alberta" label, never under anything labelled "Ontario"; their titles
// and H1s say "Alberta".
//
// KNOWN_CITY_SLUGS is the Nov 30 sitemap's 91 values collapsed through
// the merges (87 slugs). The middleware uses it to tell a real city
// value (redirect to its /cities/* page) from a nonsense one (redirect
// to /directory). If a NEW city value appears in the listings table,
// add its slug here AND it will be picked up by the data-driven sitemap
// automatically; the city page itself resolves any city with rows.

/** Canonical slug -> stored city values that merge into it. */
export const CITY_MERGES: Record<string, string[]> = {
  'bradford-west-gwillimbury': ['Bradford', 'Bradford West Gwillimbury'],
  king: ['King', 'King City'],
  'whitchurch-stouffville': ['Whitchurch-Stouffville', 'Stouffville'],
  toronto: ['Toronto', 'Etobicoke'],
};

/** Display name for a canonical slug (used for merged cities, where no
 *  single stored value is the right display name). */
export const CITY_DISPLAY_NAMES: Record<string, string> = {
  'bradford-west-gwillimbury': 'Bradford West Gwillimbury',
  king: 'King',
  'whitchurch-stouffville': 'Whitchurch-Stouffville',
  toronto: 'Toronto',
};

/** Canonical slugs in Alberta (D1) — separate "Other provinces" group. */
export const ALBERTA_CITY_SLUGS = new Set([
  'calgary',
  'airdrie',
  'chestermere',
  'rocky-view-county',
  'st-albert',
]);

/** Every canonical city slug live on Nov 30, 2026 (91 stored values
 *  collapsed through CITY_MERGES). */
export const KNOWN_CITY_SLUGS = new Set([
  'adjala-tosorontio', 'airdrie', 'ajax', 'aurora', 'barrie', 'belleville',
  'bolton', 'bowmanville', 'bracebridge', 'bradford-west-gwillimbury',
  'brampton', 'brant', 'brantford', 'burlington', 'caledon', 'caledonia',
  'calgary', 'cambridge', 'centre-wellington', 'chestermere', 'clarington',
  'clearview', 'collingwood', 'dunnville', 'east-gwillimbury', 'erin',
  'etobicoke', 'fort-erie', 'georgetown', 'georgina', 'grand-valley',
  'gravenhurst', 'guelph', 'halton-hills', 'hamilton', 'hanover',
  'huntsville', 'innisfil', 'kawartha-lakes', 'king', 'kingston',
  'kitchener', 'lindsay', 'london', 'markham', 'meaford', 'milton',
  'mississauga', 'mount-elgin', 'mount-forest', 'new-tecumseth',
  'newmarket', 'niagara', 'niagara-falls', 'niagara-on-the-lake',
  'nobleton', 'oakville', 'orangeville', 'oshawa', 'ottawa', 'paris',
  'pembroke', 'peterborough', 'pickering', 'port-colborne',
  'prince-edward-county', 'richmond-hill', 'rocky-view-county', 'severn',
  'shanty-bay', 'springwater', 'st.-catharines', 'stittsville',
  'stouffville', 'stratford', 'the-blue-mountains', 'thorold', 'toronto',
  'uxbridge', 'vaughan', 'wasaga-beach', 'waterloo', 'welland',
  'west-grey', 'whitby', 'whitchurch-stouffville', 'wilmot', 'woodstock',
  'woolwich',
]);

// NOTE: 'etobicoke' and 'stouffville' stay in KNOWN_CITY_SLUGS as
// legacy slugs (old /cities/etobicoke and /cities/stouffville URLs, if
// any were shared, still resolve via the merge map in lib/city-page.ts
// — the city page resolves them to their canonical city). The sitemap
// lists only canonical slugs, so crawlers never see the legacy ones.

/** Aliases for canonical slugs whose spelling keeps a dot: the stored
 *  value 'St. Catharines' slugifies to 'st.-catharines', but a URL may
 *  arrive dot-less ('st-catharines', 'st_catharines', 'st catharines')
 *  — all of those must resolve to the same canonical slug, never to a
 *  404 or a /directory fallback. Keyed by the dot-less slug. */
export const CITY_ALIASES: Record<string, string> = {
  'st-catharines': 'st.-catharines',
  // SEO round 2: dot/accent spellings canonicalise to clean slugs.
  'st.-albert': 'st-albert',
  'lévis': 'levis',
};

/** Normalize a raw city value (URL param, stored value, link text) to
 *  its canonical slug: lowercase, trim, underscores/spaces to hyphens,
 *  merges applied. */
export function canonicalCitySlug(raw: string): string {
  const slug = raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/\.(?=-|$)/g, '');
  if (CITY_ALIASES[slug]) return CITY_ALIASES[slug];
  for (const [canonical, stored] of Object.entries(CITY_MERGES)) {
    if (stored.some((v) => v.toLowerCase().replace(/\s+/g, '-') === slug)) {
      return canonical;
    }
  }
  return slug;
}

/** Stored city values for a canonical slug (merged slugs return all
 *  their values; anything else returns the single value the slug
 *  round-trips to, for the DB lookup). */
const STORED_VALUE_OVERRIDES: Record<string, string[]> = {
  'st-albert': ['St. Albert'],
  levis: ['Lévis', 'Levis'],
};

export function storedValuesForSlug(slug: string): string[] {
  if (STORED_VALUE_OVERRIDES[slug]) return STORED_VALUE_OVERRIDES[slug];
  if (CITY_MERGES[slug]) return CITY_MERGES[slug];
  return [slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')];
}

/** 'Ontario' or 'Alberta' for a canonical slug (D1). */
export function provinceForSlug(slug: string): string {
  if (slug === 'levis') return 'Quebec';
  return ALBERTA_CITY_SLUGS.has(slug) ? 'Alberta' : 'Ontario';
}

/** Display name for a canonical slug. */
export function displayNameForSlug(slug: string): string {
  if (slug === 'st-albert') return 'St. Albert';
  if (slug === 'levis') return 'Lévis';
  if (CITY_DISPLAY_NAMES[slug]) return CITY_DISPLAY_NAMES[slug];
  return slug
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}
