// lib/alerts.ts — Phase B: saved searches + price-drop alerts.
//
// Pure matching logic, shared by the /alerts pages and the
// phase_b_alerts.py checker (which re-implements the same rules in
// Python — see that file's header; keep the two in sync).
//
// Rules (findle_release_checks):
//   - Matching runs against LIVE c21_portal_listings rows only — the one
//     canonical inventory. No second copy of the data anywhere.
//   - "Pricing TBA" (or any unparseable price) is NEVER treated as zero:
//     parsePriceCents returns null for it, and a null live price can
//     never satisfy a price filter or a price-drop threshold.
//   - A price band ("From the $700s") is not an exact price and never
//     satisfies a price filter either (parsePriceCents refuses bands).
//   - Beds are matched from beds_text via parseBedsTextRange; an unknown
//     bedroom count never satisfies a min-beds filter.
//   - Home type has no dedicated column on c21_portal_listings, so it is
//     matched as a case-insensitive substring over title + highlights.
//     An empty home-type filter matches everything.
//   - Nothing here invents a price, count, or availability.

import { parsePriceCents, parsePriceBasis, type PriceBasis } from './finance';
import { parseBedsTextRange } from './normalized-project';
import { fromFinanceBasis, type NormalizedPriceBasis } from './normalized-project';

export type { NormalizedPriceBasis };

/** The stored filter set on a saved_searches row (filters jsonb). */
export interface SavedSearchFilters {
  city?: string | null;
  /** Inclusive lower bound, integer cents. Null/absent = no bound. */
  min_price_cents?: number | null;
  /** Inclusive upper bound, integer cents. Null/absent = no bound. */
  max_price_cents?: number | null;
  /** Minimum bedrooms. Null/absent = no bound. */
  min_beds?: number | null;
  /** Home-type substring (e.g. "townhouse", "condo"). Null/empty = any. */
  home_type?: string | null;
}

/** The live-listing fields the matcher reads — a subset of a c21 row. */
export interface AlertListingRow {
  id?: string;
  slug?: string | null;
  title?: string | null;
  city?: string | null;
  price_text?: string | null;
  price_basis?: string | null;
  beds_text?: string | null;
  highlights?: string[] | null;
}

export interface MatchDetail {
  matches: boolean;
  /** Why it did not match (empty when it matches). */
  reasons: string[];
}

/** Live starting price in integer cents, or null when unpublished/unknown. */
export function livePriceCents(row: AlertListingRow): number | null {
  return parsePriceCents(row.price_text);
}

/** Typed price basis of the live row ('unknown' when unstated). */
export function livePriceBasis(row: AlertListingRow): NormalizedPriceBasis {
  if (row.price_basis && row.price_basis.trim()) {
    const b = row.price_basis.trim();
    if (b === 'net_of_rebate' || b === 'hst_included' || b === 'hst_extra' || b === 'unknown') return b;
  }
  return fromFinanceBasis(parsePriceBasis(row.price_text));
}

/**
 * Validate + normalize a raw filters object (e.g. from a form or a jsonb
 * row). Returns null when the filters are unusable (e.g. min > max price,
 * negative bounds, non-integer values) with the reason.
 */
export function normalizeFilters(
  raw: unknown,
): { filters: SavedSearchFilters; error: string | null } {
  const f = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const pickCents = (v: unknown): number | null => {
    if (v === null || v === undefined || v === '') return null;
    const n = typeof v === 'number' ? v : Number(v);
    if (!Number.isInteger(n) || n < 0) return -1;
    return n;
  };
  const minPrice = pickCents(f.min_price_cents);
  const maxPrice = pickCents(f.max_price_cents);
  if (minPrice === -1 || maxPrice === -1) {
    return { filters: {}, error: 'Price bounds must be whole-dollar amounts of $0 or more.' };
  }
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    return { filters: {}, error: 'Minimum price cannot be above maximum price.' };
  }
  const minBedsRaw = f.min_beds;
  let minBeds: number | null = null;
  if (minBedsRaw !== null && minBedsRaw !== undefined && minBedsRaw !== '') {
    const n = typeof minBedsRaw === 'number' ? minBedsRaw : Number(minBedsRaw);
    if (!Number.isInteger(n) || n < 0 || n > 20) {
      return { filters: {}, error: 'Minimum bedrooms must be a whole number between 0 and 20.' };
    }
    minBeds = n;
  }
  const city = typeof f.city === 'string' && f.city.trim() ? f.city.trim() : null;
  const homeType = typeof f.home_type === 'string' && f.home_type.trim() ? f.home_type.trim() : null;
  return {
    filters: {
      city,
      min_price_cents: minPrice,
      max_price_cents: maxPrice,
      min_beds: minBeds,
      home_type: homeType,
    },
    error: null,
  };
}

/** True when the saved search has no active filter at all. */
export function filtersAreEmpty(f: SavedSearchFilters): boolean {
  return !f.city && f.min_price_cents == null && f.max_price_cents == null
    && f.min_beds == null && !f.home_type;
}

/**
 * Does one live listing match one saved search? Every active filter must
 * pass. An unknown value never satisfies an active filter — it fails
 * with a named reason instead of being treated as zero or as a match.
 */
export function matchesSavedSearch(
  row: AlertListingRow,
  filters: SavedSearchFilters,
): MatchDetail {
  const reasons: string[] = [];

  if (filters.city) {
    if (!row.city || row.city.trim().toLowerCase() !== filters.city.trim().toLowerCase()) {
      reasons.push(`city is ${row.city ? JSON.stringify(row.city) : 'unknown'}, not ${filters.city}`);
    }
  }

  if (filters.min_price_cents != null || filters.max_price_cents != null) {
    const price = livePriceCents(row);
    if (price === null) {
      reasons.push('starting price is unpublished (Pricing TBA), so no price filter can be confirmed');
    } else {
      if (filters.min_price_cents != null && price < filters.min_price_cents) {
        reasons.push(`starting price ${formatCents(price)} is below the minimum ${formatCents(filters.min_price_cents)}`);
      }
      if (filters.max_price_cents != null && price > filters.max_price_cents) {
        reasons.push(`starting price ${formatCents(price)} is above the maximum ${formatCents(filters.max_price_cents)}`);
      }
    }
  }

  if (filters.min_beds != null) {
    const range = parseBedsTextRange(row.beds_text);
    if (!range || range.max == null) {
      reasons.push('bedroom count is unpublished, so the minimum-bedrooms filter cannot be confirmed');
    } else if (range.max < filters.min_beds) {
      reasons.push(`at most ${range.max} bedrooms, below the minimum ${filters.min_beds}`);
    }
  }

  if (filters.home_type) {
    const haystack = [row.title || '', ...((row.highlights || []) as string[])]
      .join(' ')
      .toLowerCase();
    if (!haystack.includes(filters.home_type.trim().toLowerCase())) {
      reasons.push(`no mention of ${JSON.stringify(filters.home_type)} in the project title or highlights`);
    }
  }

  return { matches: reasons.length === 0, reasons };
}

/**
 * Price-drop check: does the live price fall BELOW the stored threshold?
 * Returns false whenever the live price is unknown (Pricing TBA is never
 * treated as zero, so it can never be "below" a threshold), and when the
 * live price equals the threshold (a drop must be strictly below).
 * The basis is recorded on the alert for display; the numeric comparison
 * is basis-agnostic because both sides are starting prices as published.
 */
export function priceDropTriggered(
  livePriceCentsValue: number | null,
  thresholdPriceCents: number,
): boolean {
  if (livePriceCentsValue === null) return false;
  if (!Number.isInteger(thresholdPriceCents) || thresholdPriceCents <= 0) return false;
  return livePriceCentsValue < thresholdPriceCents;
}

/** Whole dollars from cents (thresholds are stored in cents). */
export function dollarsToCents(dollars: number): number | null {
  if (!Number.isFinite(dollars) || dollars <= 0) return null;
  return Math.round(dollars * 100);
}

/** "$1,150,000" from integer cents. */
export function formatCents(cents: number): string {
  return `$${Math.round(cents / 100).toLocaleString('en-CA')}`;
}

/** "Net of HST rebate" etc. — the human label for a typed basis value. */
export function priceBasisLabel(basis: NormalizedPriceBasis): string {
  switch (basis) {
    case 'net_of_rebate': return 'Net of HST rebate';
    case 'hst_included': return 'HST included';
    case 'hst_extra': return 'HST extra';
    case 'unknown': return 'Basis not stated';
  }
}

export type { PriceBasis };
