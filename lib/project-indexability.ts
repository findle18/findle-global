// Index-everything (Sam, Dec 21, 2026): EVERY published project page
// is index,follow — no facts/thinness gate. This supersedes the SEO
// round-2 Truth-7 rule (4-of-7 key facts) from earlier the same day:
// sold-out and cancelled projects are indexable too, and the projects
// sitemap includes every published project. projectFactScore stays
// for the Truth Sheet "X of 7 key facts on file" box and admin
// reporting; it no longer decides indexability.
//
// /truth/{slug} is the one exception: it canonicalises to
// /projects/{slug} and sets its own noindex,follow there — it must
// NOT use projectRobots() below.
import { buildTruthSheet, type TruthRow } from './truth-sheet';

export interface IndexabilityRow extends TruthRow {
  selling_status?: string | null;
}

/** No minimum facts gate any more (kept for reporting compatibility). */
export const PROJECT_INDEX_MIN_FACTS = 0;

/** Truth Sheet key facts on file, 0–7. Reporting only, not a gate. */
export function projectFactScore(row: IndexabilityRow): number {
  return buildTruthSheet(row).knownCount;
}

/** Every published project is indexable (Dec 21, 2026). */
export function isProjectIndexable(_row: IndexabilityRow): boolean {
  return true;
}

/** Robots value for project pages: explicit index,follow, always. */
export function projectRobots(_row: IndexabilityRow): { index: true; follow: true } {
  return { index: true, follow: true };
}

// Status helper for reporting/labelling only — sold-out/cancelled
// projects stay indexable and in the sitemap like every other project.
export function isSoldOutOrCancelled(row: IndexabilityRow): boolean {
  return /sold out|cancelled/i.test(row.selling_status || '');
}
