// lib/seo-completeness.ts — Phase 4 project completeness dashboard
// (SEO round 4, Dec 21, 2026). Pure helpers: priority ordering and
// CSV. Facts are the 7 Truth Sheet key facts (lib/truth-sheet.ts);
// missing = "Not published", never invented.
import { buildTruthSheet, type TruthRow } from './truth-sheet';
import { canonicalCitySlug } from './city-slugs';
import { compareMissingFacts } from './signup-phase3';

export const TOP_CITIES = [
  'Toronto', 'Vaughan', 'Brampton', 'Mississauga', 'Oakville',
  'Milton', 'Markham', 'Caledon', 'Hamilton', 'Ottawa',
] as const;
const TOP_SLUGS = new Set(TOP_CITIES.map((c) => canonicalCitySlug(c)));

export interface CompletenessRowInput extends TruthRow {
  id?: string | number | null;
  slug?: string | null;
  title?: string | null;
  city?: string | null;
  selling_status?: string | null;
  created_at?: string | null;
}

export interface CompletenessRow {
  id: string | null;
  slug: string | null;
  title: string | null;
  city: string | null;
  builder: string | null;
  sellingStatus: string | null;
  factsOnFile: number; // X of 7
  missingFacts: string[];
  hasPrice: boolean;
  floorPlans: number;
  // c21_portal_listings has no updated_at column; created_at is the
  // only record date on file and is labelled as such in the UI.
  recordDate: string | null;
  href: string | null;
  topCity: boolean;
}

/** Signup Phase 3 (3.5): Sam's named priority projects first, then
 *  fewest of the 7 facts. Google impressions have not been uploaded
 *  yet; when they are, impressions become the sort after priority.
 *  Top-10 city / Selling remain tie-breakers only. */
export function compareCompleteness(a: CompletenessRow, b: CompletenessRow): number {
  const byMissing = compareMissingFacts(a, b);
  if (byMissing !== 0) return byMissing;
  if (a.topCity !== b.topCity) return a.topCity ? -1 : 1;
  const selling = (r: CompletenessRow) => /selling/i.test(r.sellingStatus || '') && !/sold/i.test(r.sellingStatus || '');
  if (selling(a) !== selling(b)) return selling(a) ? -1 : 1;
  if (a.factsOnFile !== b.factsOnFile) return a.factsOnFile - b.factsOnFile;
  return String(a.title || '').localeCompare(String(b.title || ''));
}

export function toCompletenessRow(
  row: CompletenessRowInput,
  floorPlans: number,
): CompletenessRow {
  const sheet = buildTruthSheet(row);
  const slug = String(row.slug || '').trim() || null;
  return {
    id: row.id == null ? null : String(row.id),
    slug,
    title: row.title ?? null,
    city: row.city ?? null,
    builder: row.developer ?? null,
    sellingStatus: row.selling_status ?? null,
    factsOnFile: sheet.knownCount,
    missingFacts: sheet.unknownLabels,
    hasPrice: sheet.exactPriceDollars !== null,
    floorPlans,
    recordDate: row.created_at ?? null,
    href: slug ? `/projects/${slug}` : null,
    topCity: TOP_SLUGS.has(canonicalCitySlug(String(row.city || ''))),
  };
}

export function completenessCsv(rows: CompletenessRow[]): string {
  const cell = (v: unknown): string => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = 'priority,project,city,builder,selling_status,facts_on_file,missing_facts,has_price,floor_plans,record_date,url';
  const lines = rows.map((r, i) => [
    i + 1, r.title, r.city, r.builder, r.sellingStatus,
    `${r.factsOnFile}/7`, r.missingFacts.join('; ') || 'none',
    r.hasPrice ? 'yes' : 'no', r.floorPlans, r.recordDate,
    r.href ? `https://www.findle.global${r.href}` : '',
  ].map(cell).join(','));
  return [header, ...lines].join('\n');
}

/** Fact keys an admin may fill, with the column/line each writes. */
export const EDITABLE_FACTS = [
  'builder', 'deposit', 'levyCap', 'assignment', 'hst', 'occupancy', 'source',
] as const;
export type EditableFact = (typeof EDITABLE_FACTS)[number];

export interface FactEdit { key: EditableFact; value: string; source: string; sourceDate: string }

/** Validate edits: every fact needs value + source + source date. */
export function validateFactEdits(input: unknown): { edits: FactEdit[] } | { error: string } {
  if (!Array.isArray(input) || input.length === 0) return { error: 'No facts supplied.' };
  const edits: FactEdit[] = [];
  for (const raw of input) {
    const e = (raw ?? {}) as Record<string, unknown>;
    const key = String(e.key || '') as EditableFact;
    const value = String(e.value || '').trim();
    const source = String(e.source || '').trim();
    const sourceDate = String(e.sourceDate || '').trim();
    if (!EDITABLE_FACTS.includes(key)) return { error: `Unknown fact "${key}".` };
    if (!value) return { error: `Fact "${key}" needs a value.` };
    if (!source) return { error: `Fact "${key}" needs a source.` };
    if (!sourceDate || Number.isNaN(Date.parse(sourceDate))) {
      return { error: `Fact "${key}" needs a valid source date.` };
    }
    if (key === 'hst' && !['net', 'inclusive', 'exclusive'].includes(value)) {
      return { error: 'HST value must be net, inclusive or exclusive.' };
    }
    edits.push({ key, value: value.slice(0, 500), source: source.slice(0, 300), sourceDate });
  }
  return { edits };
}
