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
  // Dec 22, 2026 broken-link audit: these three sitemap city hubs 404'd
  // because the slug round-trip ("Saint Jerome" / "St Thomas" /
  // "Trois Rivieres") never matches the stored accented/dotted values.
  'saint-jerome': [
    'Saint Jérôme', 'Saint-Jérôme', 'Saint-Jerome', 'Saint Jerome',
    'St-Jérôme', 'St. Jérôme', 'St Jérôme',
  ],
  'st-thomas': ['St. Thomas', 'St Thomas', 'Saint Thomas'],
  'trois-rivieres': ['Trois-Rivières', 'Trois-Rivieres', 'Trois Rivieres'],
};

export function storedValuesForSlug(slug: string): string[] {
  if (STORED_VALUE_OVERRIDES[slug]) return STORED_VALUE_OVERRIDES[slug];
  if (CITY_MERGES[slug]) return CITY_MERGES[slug];
  return [slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')];
}

/** 'Ontario' or 'Alberta' for a canonical slug (D1). */
// Signup Phase 1 (Dec 22, 2026): real province per city slug, from the
// Dec 22 catalogue city list. Unlisted slugs default Ontario (the
// catalogue's Ontario cities); any new non-Ontario city must be added
// here — never guess in page code.
export const CITY_PROVINCES: Record<string, string> = {
  // British Columbia
  abbotsford:'British Columbia',burnaby:'British Columbia','campbell-river':'British Columbia',chilliwack:'British Columbia',colwood:'British Columbia',comox:'British Columbia',coquitlam:'British Columbia',courtenay:'British Columbia',cranbrook:'British Columbia',delta:'British Columbia',duncan:'British Columbia',kamloops:'British Columbia',kelowna:'British Columbia',langford:'British Columbia',langley:'British Columbia','maple-ridge':'British Columbia',mission:'British Columbia',nanaimo:'British Columbia',nelson:'British Columbia','new-westminster':'British Columbia','north-vancouver':'British Columbia',parksville:'British Columbia',penticton:'British Columbia','port-coquitlam':'British Columbia','port-moody':'British Columbia','prince-george':'British Columbia',richmond:'British Columbia',saanich:'British Columbia',squamish:'British Columbia',surrey:'British Columbia',vancouver:'British Columbia',vernon:'British Columbia',victoria:'British Columbia','west-kelowna':'British Columbia','west-vancouver':'British Columbia','white-rock':'British Columbia',
  // Alberta
  airdrie:'Alberta',ardrossan:'Alberta',banff:'Alberta',beaumont:'Alberta',brooks:'Alberta',calgary:'Alberta',canmore:'Alberta',chestermere:'Alberta',cochrane:'Alberta',edmonton:'Alberta','fort-saskatchewan':'Alberta','grande-prairie':'Alberta',leduc:'Alberta',lethbridge:'Alberta','medicine-hat':'Alberta',okotoks:'Alberta','red-deer':'Alberta','rocky-view-county':'Alberta','sherwood-park':'Alberta','spruce-grove':'Alberta','st-albert':'Alberta','sylvan-lake':'Alberta',
  // Saskatchewan / Manitoba
  martensville:'Saskatchewan','moose-jaw':'Saskatchewan','prince-albert':'Saskatchewan',regina:'Saskatchewan',saskatoon:'Saskatchewan',warman:'Saskatchewan',brandon:'Manitoba',steinbach:'Manitoba',winnipeg:'Manitoba',
  // Quebec
  blainville:'Quebec',brossard:'Quebec',drummondville:'Quebec',gatineau:'Quebec',granby:'Quebec',laval:'Quebec',levis:'Quebec',longueuil:'Quebec',mirabel:'Quebec',montreal:'Quebec','quebec-city':'Quebec','saint-hyacinthe':'Quebec','saint-jerome':'Quebec',sherbrooke:'Quebec',terrebonne:'Quebec','trois-rivieres':'Quebec',
  // Atlantic
  bedford:'Nova Scotia',dartmouth:'Nova Scotia',halifax:'Nova Scotia',sydney:'Nova Scotia',truro:'Nova Scotia',dieppe:'New Brunswick',fredericton:'New Brunswick',moncton:'New Brunswick',charlottetown:'Prince Edward Island',summerside:'Prince Edward Island',paradise:'Newfoundland and Labrador',"st-john's":'Newfoundland and Labrador',
};
export function provinceForSlug(slug: string): string {
  return CITY_PROVINCES[canonicalCitySlug(slug)] ?? 'Ontario';
}

/** Display name for a canonical slug. */
export function displayNameForSlug(slug: string): string {
  if (slug === 'st-albert') return 'St. Albert';
  if (slug === 'levis') return 'Lévis';
  if (slug === 'saint-jerome') return 'Saint-Jérôme';
  if (slug === 'st-thomas') return 'St. Thomas';
  if (slug === 'trois-rivieres') return 'Trois-Rivières';
  if (CITY_DISPLAY_NAMES[slug]) return CITY_DISPLAY_NAMES[slug];
  return slug
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}
