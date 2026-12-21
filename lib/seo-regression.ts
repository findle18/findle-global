// lib/seo-regression.ts — permanent indexing regression protection
// (SEO indexing system, Dec 21, 2026). Pure count comparison used by
// scripts/seo-regression-check.mjs (pre-deploy gate), the sitemap
// last-known-good guard (app/sitemap.ts) and the /admin/seo dashboard.
//
// Thresholds (Sam's prompt, configurable): an unexpected decline of
// 5% warns, 10% requires review, 20% blocks deployment — applied
// independently to each sitemap category, so a collapse in one part
// (e.g. projects 1,677 -> 45, a 97% drop) can never hide inside a
// healthy total. Documented intentional removals (privacy/licensing
// exclusions, deliberate catalogue clean-ups) are subtracted before
// the thresholds apply; undocumented shrinkage is never waved through.

export interface SeoRegressionThresholds {
  warnPct: number;
  reviewPct: number;
  blockPct: number;
}

export const DEFAULT_THRESHOLDS: SeoRegressionThresholds = {
  warnPct: 5,
  reviewPct: 10,
  blockPct: 20,
};

export type RegressionLevel = 'ok' | 'warn' | 'review' | 'block';

export interface IntentionalRemoval {
  category: string;
  count: number;
  reason: string;
  /** Who approved it and when — required for the removal to count. */
  approvedBy: string;
  date: string;
}

export interface CategoryRegression {
  category: string;
  baseline: number;
  proposed: number;
  /** Documented intentional removals credited to this category. */
  intentionalRemovals: number;
  /** Decline not explained by intentional removals (never negative). */
  unexpectedDecline: number;
  unexpectedDeclinePct: number;
  level: RegressionLevel;
  detail: string;
}

export interface SeoRegressionReport {
  level: RegressionLevel;
  /** True when deployment must not proceed without explicit override. */
  blocked: boolean;
  categories: CategoryRegression[];
  summary: string;
}

const RANK: Record<RegressionLevel, number> = { ok: 0, warn: 1, review: 2, block: 3 };

export function compareIndexingCounts(
  baseline: Record<string, number>,
  proposed: Record<string, number | null | undefined>,
  opts: {
    thresholds?: SeoRegressionThresholds;
    intentionalRemovals?: IntentionalRemoval[];
  } = {},
): SeoRegressionReport {
  const t = opts.thresholds ?? DEFAULT_THRESHOLDS;
  const removals = new Map<string, number>();
  for (const r of opts.intentionalRemovals ?? []) {
    // Undocumented removals do not count — reason + approver + date
    // are what separate a decision from an accident.
    if (!r.reason?.trim() || !r.approvedBy?.trim() || !r.date?.trim()) continue;
    if (!Number.isFinite(r.count) || r.count <= 0) continue;
    removals.set(r.category, (removals.get(r.category) ?? 0) + r.count);
  }

  const categories: CategoryRegression[] = [];
  for (const category of Object.keys(baseline).sort()) {
    const base = baseline[category] ?? 0;
    const raw = proposed[category];
    // A missing/unreadable proposed count is a technical failure, not
    // evidence of deletion: block rather than assume zero is real.
    const prop = raw == null || !Number.isFinite(raw) ? null : raw;
    const credited = removals.get(category) ?? 0;
    if (prop === null) {
      categories.push({
        category, baseline: base, proposed: 0, intentionalRemovals: credited,
        unexpectedDecline: base, unexpectedDeclinePct: base > 0 ? 100 : 0,
        level: base > 0 ? 'block' : 'ok',
        detail: `${category}: proposed count unavailable (fetch/DB failure) against baseline ${base} — treat as failure, never as deletion.`,
      });
      continue;
    }
    const decline = Math.max(0, base - prop);
    const unexpected = Math.max(0, decline - credited);
    const pct = base > 0 ? (unexpected / base) * 100 : 0;
    const level: RegressionLevel =
      pct >= t.blockPct ? 'block'
      : pct >= t.reviewPct ? 'review'
      : pct >= t.warnPct ? 'warn'
      : 'ok';
    categories.push({
      category, baseline: base, proposed: prop, intentionalRemovals: credited,
      unexpectedDecline: unexpected,
      unexpectedDeclinePct: Math.round(pct * 10) / 10,
      level,
      detail:
        level === 'ok'
          ? `${category}: ${base} -> ${prop}${credited ? ` (${credited} documented removals)` : ''} — within thresholds.`
          : `${category}: ${base} -> ${prop}, unexpected decline ${unexpected} (${pct.toFixed(1)}%) — ${level.toUpperCase()} at ${t.warnPct}/${t.reviewPct}/${t.blockPct}% thresholds.`,
    });
  }

  const level = categories.reduce<RegressionLevel>(
    (worst, c) => (RANK[c.level] > RANK[worst] ? c.level : worst),
    'ok',
  );
  const bad = categories.filter((c) => c.level !== 'ok');
  return {
    level,
    blocked: level === 'block',
    categories,
    summary: bad.length
      ? bad.map((c) => c.detail).join(' ')
      : `All ${categories.length} categories within ${t.warnPct}% of baseline.`,
  };
}

/**
 * Sitemap last-known-good decision for one part: serve the validated
 * snapshot instead of a fresh result that is empty or has shrunk past
 * the block threshold, unless an operator explicitly overrides
 * (documented intentional removal / urgent privacy exclusion).
 */
export function shouldServeLastKnownGood(input: {
  freshCount: number | null;
  snapshotCount: number;
  thresholds?: SeoRegressionThresholds;
  override?: boolean;
}): { serveSnapshot: boolean; reason: string } {
  const t = input.thresholds ?? DEFAULT_THRESHOLDS;
  if (input.override) {
    return { serveSnapshot: false, reason: 'Operator override (documented intentional removal); serving fresh sitemap.' };
  }
  if (input.snapshotCount <= 0) {
    return { serveSnapshot: false, reason: 'No validated snapshot exists yet; serving fresh sitemap.' };
  }
  if (input.freshCount === null) {
    return { serveSnapshot: true, reason: 'Fresh sitemap generation failed; serving last-known-good snapshot.' };
  }
  if (input.freshCount === 0) {
    return { serveSnapshot: true, reason: 'Fresh sitemap is empty; never replace a valid sitemap with an empty one.' };
  }
  const declinePct = ((input.snapshotCount - input.freshCount) / input.snapshotCount) * 100;
  if (declinePct >= t.blockPct) {
    return {
      serveSnapshot: true,
      reason: `Fresh sitemap shrank ${declinePct.toFixed(1)}% (${input.snapshotCount} -> ${input.freshCount}), past the ${t.blockPct}% block threshold; serving last-known-good snapshot.`,
    };
  }
  return { serveSnapshot: false, reason: `Fresh sitemap within thresholds (${input.snapshotCount} -> ${input.freshCount}).` };
}

/** Sitemap protocol limit: 50,000 URLs (and 50MB) per file. */
export const SITEMAP_URL_LIMIT = 50_000;
/** Warn well before the protocol limit so splitting is planned, not rushed. */
export const SITEMAP_SPLIT_WARNING_AT = 40_000;

export function chunkSitemapEntries<T>(entries: T[], limit = SITEMAP_URL_LIMIT): T[][] {
  if (limit <= 0) throw new Error('sitemap chunk limit must be positive');
  const chunks: T[][] = [];
  for (let i = 0; i < entries.length; i += limit) {
    chunks.push(entries.slice(i, i + limit));
  }
  return chunks.length ? chunks : [[]];
}
