// lib/signup-phase3.ts — Signup Phase 3 pure logic (Dec 22, 2026).
// Project pages that answer the buyer: first-screen fact order,
// missing facts listed once, empty sections hidden, admin priority.
// Nothing here invents a fact: every value arrives from the DB record
// (formatted server-side); absent values become "missing", never a guess.

export interface BuyerFactInput {
  title: string;
  builder: string | null;
  city: string | null;
  homeTypes: string | null;
  /** Formatted price label, or null when no price is published. */
  priceLabel: string | null;
  /** Honest price qualifier (HST basis / unverified / conflict), kept visible. */
  priceNote: string | null;
  deposit: string | null;
  moveIn: string | null;
  /** "Last checked" date label from the record, or null when not recorded. */
  lastChecked: string | null;
}

export interface BuyerFactRow {
  key: 'title' | 'builder' | 'city' | 'homeTypes' | 'price' | 'deposit' | 'moveIn' | 'lastChecked';
  label: string;
  value: string;
  note?: string;
}

export interface BuyerSummary {
  /** Rows in exact first-screen order (spec 3.1). Title/builder/city are
   *  rendered as the heading block; the rest as the fact list. */
  rows: BuyerFactRow[];
  /** Missing fact labels for the single "Not released yet" box (3.2).
   *  Price is excluded here because the first screen already states
   *  "Price not released" (3.1) — a missing fact is listed once. */
  missing: string[];
  hasMissing: boolean;
}

const clean = (v: string | null | undefined): string | null => {
  const s = (v || '').trim();
  return s && !/^not published$/i.test(s) && s !== '—' ? s : null;
};

export function buildBuyerSummary(input: BuyerFactInput): BuyerSummary {
  const builder = clean(input.builder);
  const city = clean(input.city);
  const homeTypes = clean(input.homeTypes);
  const price = clean(input.priceLabel);
  const deposit = clean(input.deposit);
  const moveIn = clean(input.moveIn);
  const lastChecked = clean(input.lastChecked);

  const rows: BuyerFactRow[] = [{ key: 'title', label: 'Project', value: input.title }];
  if (builder) rows.push({ key: 'builder', label: 'Builder', value: builder });
  if (city) rows.push({ key: 'city', label: 'City', value: city });
  if (homeTypes) rows.push({ key: 'homeTypes', label: 'Home types', value: homeTypes });
  // 3.1: price always appears on the first screen — the published
  // figure (with its honest note, 3.3) or "Price not released".
  rows.push({
    key: 'price',
    label: 'Price',
    value: price ?? 'Price not released',
    ...(price && clean(input.priceNote) ? { note: clean(input.priceNote)! } : {}),
  });
  if (deposit) rows.push({ key: 'deposit', label: 'Deposit', value: deposit });
  if (moveIn) rows.push({ key: 'moveIn', label: 'Move-in date', value: moveIn });
  if (lastChecked) rows.push({ key: 'lastChecked', label: 'Last checked', value: lastChecked });

  const missing: string[] = [];
  if (!builder) missing.push('Builder');
  if (!city) missing.push('City');
  if (!homeTypes) missing.push('Home types');
  if (!deposit) missing.push('Deposit');
  if (!moveIn) missing.push('Move-in date');
  if (!lastChecked) missing.push('Last checked date');

  return { rows, missing, hasMissing: missing.length > 0 || !price };
}

/** 3.2: a section renders only when it has real content. */
export function sectionHasContent(...parts: Array<unknown>): boolean {
  return parts.some((p) =>
    Array.isArray(p) ? p.length > 0 : typeof p === 'string' ? p.trim().length > 0 : Boolean(p),
  );
}

/** 3.5: Sam's named priority projects, in his order. Sam has not
 *  uploaded Google impressions yet, so these come first, then the
 *  projects with the fewest of the 7 facts on file. */
export const PRIORITY_PROJECTS = [
  'Westfield The Grand Semis',
  'Vales of the Humber',
  'South Bank',
  'Minto Anthem',
  'Vista Hills',
  'Klein Estates',
  'Sunstone Towns',
  'Whitby Meadows',
] as const;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Rank in Sam's priority list, or Infinity. Matches titles like
 *  "Westfield - The Grand Semis" / "Westfield — The Grand Semis". */
export function priorityRank(title: string | null | undefined): number {
  const t = norm(title || '');
  if (!t) return Number.POSITIVE_INFINITY;
  for (let i = 0; i < PRIORITY_PROJECTS.length; i++) {
    const p = norm(PRIORITY_PROJECTS[i]);
    if (t === p || t.includes(p) || p.includes(t)) return i;
  }
  return Number.POSITIVE_INFINITY;
}

export interface MissingFactsRow {
  title: string | null;
  factsOnFile: number;
  missingFacts: string[];
}

/** 3.5 ordering: named priority projects first (Sam's order), then
 *  fewest facts on file, then title. Google-impressions ordering
 *  replaces the second key only after Sam uploads impressions. */
export function compareMissingFacts(a: MissingFactsRow, b: MissingFactsRow): number {
  const ra = priorityRank(a.title);
  const rb = priorityRank(b.title);
  if (ra !== rb) return ra - rb;
  if (a.factsOnFile !== b.factsOnFile) return a.factsOnFile - b.factsOnFile;
  return String(a.title || '').localeCompare(String(b.title || ''));
}

/** Only projects missing at least one of the 7 facts belong on the
 *  admin fix-first list. */
export function missingFactsList<T extends MissingFactsRow>(rows: T[]): T[] {
  return rows.filter((r) => r.missingFacts.length > 0).sort(compareMissingFacts);
}
