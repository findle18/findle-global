// Ingest / data-quality guards (Days 8–30 audit batch, Dec 3, 2026).
//
// Audit evidence (full-site audit, Dec 3): occupancy fields containing
// prices (13 projects), beds with no digit 276/850, sqft missing or
// no-digit 221/850, price basis unknown 93.4%, Selling Now deposit
// missing 92.7% / occupancy 94.2%, Drive docs 86.8% of document links.
//
// These guards never invent or repair data. They classify a stored row
// so (a) renderers can refuse to present a wrong-field value as a fact
// and (b) the weekly QA report (scripts/data-qa-report.py, same rules)
// can track the counts against the audit baseline.

export type DataIssueCode =
  | 'occupancy_contains_price'
  | 'beds_no_digit'
  | 'sqft_no_digit'
  | 'price_basis_unknown'
  | 'deposit_missing'
  | 'occupancy_missing'
  | 'document_drive_only';

export interface ListingQualityRow {
  price_basis?: string | null;
  beds_text?: string | null;
  sqft_text?: string | null;
  deposit_list?: string[] | null;
  highlights?: string[] | null;
  incentives_list?: string[] | null;
  document_links?: string[] | null;
  selling_status?: string | null;
}

const OCCUPANCY_WORDS = /\bclos|\boccup|\bready\b|completion/i;
// A dollar amount ($711,000 / $711K) — a price, not a date. Bare years
// and percentages are not prices.
const PRICE_AMOUNT = /\$\s?\d[\d,]*(\.\d+)?\s?[kKmM]?\b/;

/** True when a line is about occupancy/closing/completion. */
export function isOccupancyLine(line: string): boolean {
  return OCCUPANCY_WORDS.test(line || '') && !/closing costs|capped/i.test(line || '');
}

/**
 * True when an occupancy line also carries a price amount — the
 * wrong-field pattern the audit found rendered as an occupancy fact
 * (e.g. a full price highlight in the occupancy slot). Such a line
 * must not be presented as an occupancy date.
 */
export function occupancyLineContainsPrice(line: string): boolean {
  return isOccupancyLine(line) && PRICE_AMOUNT.test(line || '');
}

/** Occupancy lines safe to render as occupancy facts (no prices). */
export function cleanOccupancyLines(lines: string[]): string[] {
  return (lines || []).filter((l) => isOccupancyLine(l) && !PRICE_AMOUNT.test(l));
}

function hasDigit(v?: string | null): boolean {
  return /\d/.test(v || '');
}

function nonEmptyList(v?: string[] | null): string[] {
  return (v || []).filter((s) => typeof s === 'string' && s.trim().length > 0);
}

/**
 * Classify one catalogue row. Completeness issues (deposit/occupancy
 * missing) are only raised for Selling Now rows, matching the audit
 * baseline denominator (n=640).
 */
export function validateListingRow(row: ListingQualityRow): DataIssueCode[] {
  const issues: DataIssueCode[] = [];
  const occLines = [...nonEmptyList(row.highlights), ...nonEmptyList(row.incentives_list)].filter(
    isOccupancyLine,
  );
  if (occLines.some((l) => PRICE_AMOUNT.test(l))) issues.push('occupancy_contains_price');
  if (!hasDigit(row.beds_text)) issues.push('beds_no_digit');
  if (!hasDigit(row.sqft_text)) issues.push('sqft_no_digit');
  if (!(row.price_basis || '').trim()) issues.push('price_basis_unknown');

  const sellingNow = (row.selling_status || '').trim().toLowerCase() === 'selling now';
  if (sellingNow) {
    if (nonEmptyList(row.deposit_list).length === 0) issues.push('deposit_missing');
    if (occLines.length === 0) issues.push('occupancy_missing');
  }

  const docs = nonEmptyList(row.document_links);
  if (docs.length > 0 && docs.every((d) => /drive\.google\.com/i.test(d))) {
    issues.push('document_drive_only');
  }
  return issues;
}

/** Audit baseline (Dec 3, 2026) the weekly QA report compares against. */
export const DATA_QA_BASELINE = {
  catalogueRows: 850,
  priceBasisUnknownPct: 93.4,
  bedsNoDigit: 276,
  sqftNoDigit: 221,
  occupancyContainsPriceProjects: 13,
  sellingNowRows: 640,
  sellingNowDepositMissingPct: 92.7,
  sellingNowOccupancyMissingPct: 94.2,
  driveDocumentLinkPct: 86.8,
} as const;
