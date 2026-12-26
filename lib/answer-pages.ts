// AI answer pages (Dec 14, 2026) — answer-first pages for buyer
// questions AI search engines are asked. Inventory truth only:
// c21_portal_listings rows whose own recorded fields meet each
// question's criteria. Features/prices/deposits are never inferred:
// Caledon requires BOTH features explicitly in the record text;
// budget pages use exact published STARTING prices (project-level,
// never a specific model's price, never confirmed availability).
import { cache } from 'react';
import { supabase } from './supabase';
import { canonicalCitySlug } from './city-slugs';
import { depositStatedTotal } from './city-page';
import { occupancyLine } from './project-meta';
import { basisLabel, isActiveSelling, localSeoTypeSignal, type LocalSeoListingRow } from './local-seo';
import { parseBedsRange, parseExactLeadingPrice } from './project-matching';
import { parsePriceBasis } from './finance';

export interface AnswerPageDef {
  slug: string; city: string; citySlug: string; question: string;
  heading: string; criteria: string; caveat: string;
  // Generic verified matcher (Phase 4 expansion, Dec 25, 2026):
  // type signal, exact published starting-price cap, bedroom floor,
  // published-deposit requirement. Pages with <3 verified matches
  // are noindex and sitemap-excluded until inventory supports them.
  type?: 'town' | 'condo' | 'detached';
  maxPrice?: number; minBeds?: number; depositRequired?: boolean;
}
export const ANSWER_PAGES: AnswerPageDef[] = [
  { slug: 'brampton-townhome-deposit-schedules', city: 'Brampton', citySlug: 'brampton',
    question: 'Which Brampton townhome projects let me compare deposit schedules before I register?',
    heading: 'Brampton Townhome Deposit Schedules, Compared',
    criteria: 'active-selling Brampton projects whose listing names townhomes and publishes deposit details on Findle',
    caveat: 'Deposit lines below are as published on each Findle project record. A stated total is the smallest total the record states; instalments for a specific model can differ — confirm the schedule for your model with the builder before registering.' },
  { slug: 'caledon-double-garage-finished-basement', city: 'Caledon', citySlug: 'caledon',
    question: 'Which Caledon new builds offer a double garage and a finished basement on the same model?',
    heading: 'Caledon New Builds With Double Garage and Finished Basement',
    criteria: 'active-selling Caledon projects whose Findle record explicitly states both a double garage and a finished basement',
    caveat: 'Findle only lists a project here when its own record states both features. If no project qualifies, that means the feature pair is not published in our records — not that no such home exists. Ask the builder to confirm both features on the same model.' },
  { slug: 'mississauga-condos-under-750k-deposits', city: 'Mississauga', citySlug: 'mississauga',
    question: 'Which Mississauga pre-construction condos under $750,000 have published deposit schedules?',
    heading: 'Mississauga Pre-Construction Condos Under $750,000 With Published Deposits',
    criteria: 'active-selling Mississauga condo projects with an exact published starting price under $750,000 and deposit details published on Findle',
    caveat: 'Prices are published project starting prices, not the price of a specific suite, and a published price is not confirmed availability. Deposit lines are as published on each record.' },
  { slug: 'oakville-3-bedroom-under-1-1m', city: 'Oakville', citySlug: 'oakville',
    question: 'Where can I compare three-bedroom new homes in Oakville under $1.1 million?',
    heading: 'Oakville Three-Bedroom New Homes Under $1.1 Million, Compared',
    criteria: 'active-selling Oakville projects whose published bedroom range includes 3 bedrooms and whose exact published starting price is under $1,100,000',
    caveat: 'This is a project-level comparison: the starting price may be for a smaller layout, so it does not confirm a 3-bedroom model is under $1.1 million. Confirm the 3-bedroom model price, deposit and occupancy on the project page / with the builder.' },
  // Phase 4 expansion (Dec 25, 2026): data-driven questions only.
  // Each renders from verified records; <3 matches = noindex/unlisted.
  ...([
    ['brampton-townhomes-under-900k','Brampton','brampton','town',900000,undefined,false,'Which Brampton townhomes are under $900,000?'],
    ['caledon-detached-under-1-5m','Caledon','caledon','detached',1500000,undefined,false,'Which Caledon detached new homes are under $1.5 million?'],
    ['mississauga-townhomes-under-1m','Mississauga','mississauga','town',1000000,undefined,false,'Which Mississauga townhomes are under $1 million?'],
    ['toronto-condos-under-700k-deposits','Toronto','toronto','condo',700000,undefined,true,'Which Toronto pre-construction condos under $700,000 publish deposit schedules?'],
    ['vaughan-townhomes-under-1-1m','Vaughan','vaughan','town',1100000,undefined,false,'Which Vaughan townhomes are under $1.1 million?'],
    ['milton-freehold-townhomes-under-900k','Milton','milton','town',900000,undefined,false,'Which Milton freehold-style townhomes are under $900,000?'],
    ['oakville-detached-under-1-8m','Oakville','oakville','detached',1800000,undefined,false,'Which Oakville detached new homes are under $1.8 million?'],
    ['hamilton-condos-under-600k','Hamilton','hamilton','condo',600000,undefined,false,'Which Hamilton pre-construction condos are under $600,000?'],
    ['markham-townhomes-under-1-2m','Markham','markham','town',1200000,undefined,false,'Which Markham townhomes are under $1.2 million?'],
    ['richmond-hill-condos-under-800k','Richmond Hill','richmond-hill','condo',800000,undefined,false,'Which Richmond Hill condos are under $800,000?'],
    ['burlington-townhomes-under-1m','Burlington','burlington','town',1000000,undefined,false,'Which Burlington townhomes are under $1 million?'],
    ['kitchener-condos-under-600k-deposits','Kitchener','kitchener','condo',600000,undefined,true,'Which Kitchener condos under $600,000 publish deposit schedules?'],
  ] as const).map(([slug,city,citySlug,type,maxPrice,minBeds,depositRequired,question]) => ({
    slug, city, citySlug, type, maxPrice, minBeds, depositRequired, question,
    heading: question.replace(/\?$/, ''),
    criteria: `active-selling ${city} projects whose Findle record names this home type with an exact published starting price under $${maxPrice.toLocaleString('en-CA')}${depositRequired ? ' and published deposit details' : ''}`,
    caveat: 'Prices are published project starting prices, not the price of a specific model, and a published price is not confirmed availability. Confirm model price, deposit and occupancy with the builder.',
  })),

];
export const answerPageBySlug = (s: string) => ANSWER_PAGES.find((p) => p.slug === s) || null;

export interface AnswerCard {
  id: string; slug: string | null; title: string; builder: string; status: string;
  imageUrl: string | null; priceText: string; startingPrice: number | null;
  priceBasisLabel: string; bedsText: string; depositLines: string[];
  depositSummary: string; occupancy: string; featureEvidence: string[];
}
const money = (n: number) => `$${n.toLocaleString('en-CA')}`;
function basis(row: LocalSeoListingRow): string {
  const col = (row.price_basis || '').trim().toLowerCase();
  if (['net','inclusive','exclusive'].includes(col)) return basisLabel(col);
  const p = parsePriceBasis(row.price_text);
  return p === 'unknown' ? 'Basis not published' : basisLabel(p);
}
export function matchesAnswerPage(def: AnswerPageDef, row: LocalSeoListingRow): boolean {
  if (!isActiveSelling(row)) return false;
  if (canonicalCitySlug(row.city || '') !== def.citySlug) return false;
  const deposits = (row.deposit_list || []).filter((d) => (d || '').trim());
  const start = parseExactLeadingPrice(row.price_text);
  switch (def.slug) {
    case 'brampton-townhome-deposit-schedules':
      return localSeoTypeSignal(row) === 'town' && deposits.length > 0;
    case 'caledon-double-garage-finished-basement': {
      const text = [row.title, row.beds_text, ...(row.highlights || [])].join(' ').toLowerCase();
      return /double[\s-]?car garage|double garage|2[\s-]?car garage/.test(text)
        && /finished basement/.test(text);
    }
    case 'mississauga-condos-under-750k-deposits':
      return localSeoTypeSignal(row) === 'condo' && start !== null && start < 750_000 && deposits.length > 0;
    case 'oakville-3-bedroom-under-1-1m': {
      const beds = parseBedsRange(row.beds_text);
      return !!beds && beds[0] <= 3 && beds[1] >= 3 && start !== null && start < 1_100_000;
    }
    default: {
      if (def.type && localSeoTypeSignal(row) !== def.type) return false;
      if (def.maxPrice && (start === null || start >= def.maxPrice)) return false;
      if (def.depositRequired && deposits.length === 0) return false;
      if (def.minBeds) { const b = parseBedsRange(row.beds_text); if (!b || b[1] < def.minBeds) return false; }
      return true;
    }
  }
}
function toCard(row: LocalSeoListingRow): AnswerCard {
  const deposits = (row.deposit_list || []).map((d) => (d || '').trim()).filter(Boolean);
  const stated = depositStatedTotal(deposits);
  const evidence = (row.highlights || []).filter((h) =>
    /double[\s-]?car garage|double garage|2[\s-]?car garage|finished basement/i.test(h || ''));
  return {
    id: row.id, slug: row.slug, title: row.title || 'Untitled project',
    builder: (row.developer || '').trim() || 'Builder not published',
    status: row.selling_status, imageUrl: row.image_url || null,
    priceText: (row.price_text || '').trim() || 'Pricing TBA',
    startingPrice: parseExactLeadingPrice(row.price_text),
    priceBasisLabel: basis(row),
    bedsText: parseBedsRange(row.beds_text) ? (row.beds_text || '').trim() : 'Not published',
    depositLines: deposits.slice(0, 6),
    depositSummary: stated !== null ? `${money(stated)} total stated`
      : deposits.length ? 'Deposit details published — see lines below' : 'Not published',
    occupancy: occupancyLine(row.highlights) || 'Not published',
    featureEvidence: evidence.slice(0, 4),
  };
}
const SELECT = 'id, slug, title, price_text, beds_text, sqft_text, image_url, city, developer, selling_status, neighborhood, created_at, deposit_list, highlights, price_basis';
export const fetchAnswerCards = cache(async (slug: string): Promise<AnswerCard[]> => {
  const def = answerPageBySlug(slug); if (!def) return [];
  const { data, error } = await supabase.from('c21_portal_listings').select(SELECT).limit(1000);
  if (error || !data) return [];
  return (data as LocalSeoListingRow[]).filter((r) => matchesAnswerPage(def, r))
    .map(toCard)
    .sort((a, b) => (a.startingPrice ?? Infinity) - (b.startingPrice ?? Infinity) || a.title.localeCompare(b.title));
});
