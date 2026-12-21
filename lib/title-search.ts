// lib/title-search.ts — ONE shared project-name lookup for /api/ask
// and /api/chat (Phase 1 accuracy fixes, Nov 12, 2026 — baseline F3).
//
// Extracted verbatim from /api/ask, where this logic lived alone, so
// both surfaces resolve a named project the same way. The discipline
// that matters: a row counts as a NAMED-project match only on a
// phrase match or on 2+ distinctive words (or a one-word title) —
// one stray word ("Grand", "Milton") must never hijack the answer,
// which is exactly how the chat used to push does-not-match rows
// (Victoria Grand promoted over the asked-for Westfield Grand Semis).
//
// The SELECT is the wide one: identity + price + the evidence fields
// (deposit_list, incentives_list, highlights, price_basis) the chat's
// grounded project answers are composed from. /api/ask reads only
// the fields it always read; the extra columns are inert there.

import { GTA_CITIES } from "./project-matching";

// A type alias (not an interface) so rows stay assignable to the
// Record<string, any> row shape the routes pass around.
export type TitleRow = {
  id: string;
  slug: string;
  title: string;
  city: string | null;
  developer: string | null;
  price_text: string | null;
  price_basis: string | null;
  beds_text: string | null;
  sqft_text: string | null;
  image_url: string | null;
  selling_status: string | null;
  neighborhood: string | null;
  deposit_list: string[] | null;
  incentives_list: string[] | null;
  highlights: string[] | null;
  matchScore: number;
}

export const TITLE_SELECT =
  "id, slug, title, city, developer, price_text, price_basis, beds_text, sqft_text, image_url, selling_status, neighborhood, deposit_list, incentives_list, highlights";

/** A title row is a genuine named-project match at this score or above. */
export const TITLE_MATCH_THRESHOLD = 2;

/**
 * A STRONG named-project match (search precision, Nov 24, 2026): the
 * question contains the project's name as a phrase, or the project has
 * a one-word name the question uses — the score() below awards >= 60
 * only for those. A strong match means the visitor asked about THIS
 * project, so the answer leads with it alone instead of diluting it
 * with filter matches for a search they did not make. Two stray shared
 * words (score 2+) are a named match, but never a strong one.
 */
export const STRONG_TITLE_SCORE = 60;

export function isStrongTitleMatch(score: number | null | undefined): boolean {
  return (score ?? 0) >= STRONG_TITLE_SCORE;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SupabaseLike = { from: (table: string) => any };

export async function searchByTitle(
  supabase: SupabaseLike,
  query: string,
): Promise<TitleRow[]> {
  // Project-name lookup: pull distinctive words AND consecutive phrases
  // ("Five Oaks") out of the question and match them against listing
  // titles, so "What is the price of Five Oaks?" finds Five Oaks instead
  // of falling through to a generic answer. Ranked: longer phrase first.
  const stop = new Set([
    'what', 'is', 'the', 'price', 'of', 'in', 'tell', 'me', 'deposit',
    'occupancy', 'how', 'much', 'does', 'cost', 'for', 'a', 'an', 'and',
    'or', 'do', 'you', 'have', 'are', 'there', 'any', 'with', 'from',
    'to', 'about', 'can', 'i', 'get', 'details', 'info', 'information',
    'when', 'will', 'be', 'closing', 'status', 'homes', 'towns', 'condos',
    'detached', 'show', 'please', 'looking', 'search', 'find', 'under',
    'below', 'more', 'this', 'that', 'project', 'projects', 'new', 'sale',
    // Generic housing words must never count as a project name — a query
    // like "three-bedroom home in Brampton" used to "match" a random
    // project on the word "bedroom" and answer as if it were named.
    'bedroom', 'bedrooms', 'bed', 'beds', 'bathroom', 'bathrooms', 'bath',
    'baths', 'parking', 'townhome', 'townhomes', 'townhouse', 'townhouses',
    'town', 'condo', 'apartment', 'apartments', 'suite', 'suites', 'house',
    'houses', 'home', 'property', 'properties', 'rental', 'rentals', 'rent',
    'lease', 'basement', 'entrance', 'separate', 'kitchen', 'backyard',
    'garage', 'driveway', 'three', 'two', 'four', 'five', 'one', 'near',
    // Canada-wide catalogue (Dec 17): generic form words + city names
    // in titles ("Freehold Townhomes by … in Edmonton") must never
    // read as a named project — "3-bed freehold townhome in Brampton"
    // was answering with an Edmonton project on that phrase alone.
    'freehold', 'condominium', 'stacked', 'semi', 'semis', 'single',
    'singles', 'residences', 'residence', 'community', 'communities',
    'collection', 'living', 'luxury', 'modern', 'urban', 'village',
    'close', 'station', 'transit', 'accessible', 'wheelchair',
  ]);
  const clean = query.slice(0,500).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean).slice(0,40);
  const cityWords = new Set(GTA_CITIES.flatMap((c) => c.toLowerCase().split(/\s+/)));
  const words = clean.filter((w) => w.length >= 4 && !stop.has(w) && !cityWords.has(w));
  // A phrase only counts as a possible project NAME when it contains
  // a distinctive word — not a stop word and not a city name. Generic
  // phrases like "towns in" (from "towns in Vaughan under $1M") used
  // to match unrelated titles ("New Towns in Whitby Meadows") on the
  // phrase score and hijack the answer's lead line with an
  // out-of-city project (QA 2026-11-11, P3).
  const isDistinctive = (w: string) => !stop.has(w) && !cityWords.has(w);
  // Consecutive 2- and 3-word phrases from the original question
  const phrases: string[] = [];
  for (let n = 3; n >= 2; n--) {
    for (let i = 0; i + n <= clean.length; i++) {
      const slice = clean.slice(i, i + n);
      const p = slice.join(' ');
      const numberWords = new Set(['one','two','three','four','five','six','seven','eight','nine','ten']);
      if (p.length >= 6 && phrases.length < 24 && !phrases.includes(p) && slice.some(isDistinctive) && slice.every((w) => isDistinctive(w) || numberWords.has(w))) phrases.push(p);
    }
  }
  const terms = [...new Set([...phrases, ...words])].slice(0,24);
  if (!terms.length) return [];
  const { data } = await supabase
    .from('c21_portal_listings')
    .select(TITLE_SELECT)
    .or(terms.map((t) => `title.ilike.%${t}%`).join(','))
    .limit(12);
  const rows = (data || []) as Omit<TitleRow, "matchScore">[];
  // Rank: longest matched phrase first, then most words matched.
  // A phrase match scores >= 60; a single distinctive word scores 1.
  // Callers treat a row as a named-project match only on a phrase or on
  // 2+ distinct words — one stray word must never hijack the answer.
  const score = (title: string) => {
    const t = (title || '').toLowerCase();
    let s = 0;
    for (const p of phrases) if (t.includes(p)) s = Math.max(s, p.length * 10);
    for (const w of words) if (t.includes(w)) s += 1;
    // A one-word project name ("Soleil") can never earn a phrase score —
    // if the whole title is one distinctive word from the question, that
    // is a name match, not a stray word.
    const tWords = t.split(/\s+/).filter(Boolean);
    if (tWords.length === 1 && words.includes(tWords[0])) s = Math.max(s, 60);
    return s;
  };
  return rows
    .map((r) => ({ ...r, matchScore: score(r.title) }))
    .sort((a, b) => b.matchScore - a.matchScore);
}
