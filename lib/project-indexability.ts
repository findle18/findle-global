// SEO round 2 (Dec 21, 2026): ONE index rule for every project,
// based only on the 7 Truth Sheet key facts shown in each page's
// "X of 7 key facts on file" box (lib/truth-sheet.ts): builder,
// deposit structure, levy cap, assignment, HST treatment, occupancy,
// source + date. Price, Findle Score and status never count.
//   fewer than 4 of 7 -> noindex, follow
//   4 or more of 7    -> index, follow (rendered explicitly)
// The same function drives /projects/{slug}, /truth/{slug} and the
// projects sitemap, so the three can never disagree.
import { buildTruthSheet, type TruthRow } from './truth-sheet';

export interface IndexabilityRow extends TruthRow {
  selling_status?: string | null;
}

export const PROJECT_INDEX_MIN_FACTS = 4;

/** Truth Sheet key facts on file, 0–7. */
export function projectFactScore(row: IndexabilityRow): number {
  return buildTruthSheet(row).knownCount;
}

export function isProjectIndexable(row: IndexabilityRow): boolean {
  return projectFactScore(row) >= PROJECT_INDEX_MIN_FACTS;
}

/** Robots value for project + truth pages, explicit both ways. */
export function projectRobots(row: IndexabilityRow): { index: boolean; follow: true } {
  return { index: isProjectIndexable(row), follow: true };
}

// Sold-out / cancelled projects stay reachable but leave the sitemap.
export function isSoldOutOrCancelled(row: IndexabilityRow): boolean {
  return /sold out|cancelled/i.test(row.selling_status || '');
}
