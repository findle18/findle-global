// lib/sitemap-snapshot.ts — validated last-known-good sitemap snapshot
// (SEO indexing system, Dec 21, 2026).
//
// app/sitemap.ts generates every part live from the catalogue. If that
// read fails, returns empty, or shrinks past the 20% block threshold
// (lib/seo-regression.ts), the part serves this snapshot instead of a
// silently reduced sitemap — a database timeout is never interpreted
// as proof that projects were deleted.
//
// The committed snapshot (data/seo-sitemap-snapshot.json) is the cold
// fallback captured from verified production. A warm server instance
// also remembers the last healthy fresh result per part and prefers
// it when it is newer/larger than the committed snapshot. Refresh the
// committed file after verified production changes with
// scripts/seo-snapshot-refresh.mjs. Operator override for documented
// intentional removals / urgent privacy exclusions:
// SEO_ALLOW_SITEMAP_SHRINK=1 (fresh sitemap always served).
import snapshotJson from '../data/seo-sitemap-snapshot.json';
import baselineJson from '../data/seo-baseline.json';
import { shouldServeLastKnownGood } from './seo-regression';

export interface SitemapSnapshotEntry {
  url: string;
  lastModified: string;
}

export type SitemapPart =
  | 'projects' | 'cities' | 'landings' | 'developers'
  | 'guides' | 'blog' | 'tools' | 'pages';

export const SITEMAP_PARTS: SitemapPart[] = [
  'projects', 'cities', 'landings', 'developers',
  'guides', 'blog', 'tools', 'pages',
];

interface SnapshotFile {
  generatedAt: string;
  source: string;
  parts: Partial<Record<SitemapPart, SitemapSnapshotEntry[]>>;
}

const committed = snapshotJson as SnapshotFile;

export const SEO_BASELINE: Record<string, number> = baselineJson.counts;
export const SEO_BASELINE_CAPTURED_AT: string = baselineJson.capturedAt;
export const SITEMAP_SNAPSHOT_GENERATED_AT: string = committed.generatedAt;

/** Validate snapshot entries: canonical findle.global URLs only, deduped. */
export function validateSnapshotEntries(
  entries: SitemapSnapshotEntry[] | undefined,
): SitemapSnapshotEntry[] {
  if (!Array.isArray(entries)) return [];
  const seen = new Set<string>();
  const out: SitemapSnapshotEntry[] = [];
  for (const e of entries) {
    if (!e || typeof e.url !== 'string') continue;
    if (!e.url.startsWith('https://www.findle.global')) continue;
    if (e.url.includes('?') || e.url.includes('#')) continue;
    if (seen.has(e.url)) continue;
    seen.add(e.url);
    const lastModified =
      typeof e.lastModified === 'string' && /^\d{4}-\d{2}-\d{2}/.test(e.lastModified)
        ? e.lastModified.slice(0, 10)
        : committed.generatedAt;
    out.push({ url: e.url, lastModified });
  }
  return out;
}

export function committedSnapshot(part: SitemapPart): SitemapSnapshotEntry[] {
  return validateSnapshotEntries(committed.parts[part]);
}

// Warm-instance memory of the last healthy fresh result per part.
const warmCache = new Map<SitemapPart, SitemapSnapshotEntry[]>();

export function lastKnownGood(part: SitemapPart): SitemapSnapshotEntry[] {
  const warm = warmCache.get(part) ?? [];
  const cold = committedSnapshot(part);
  return warm.length >= cold.length ? warm : cold;
}

/**
 * Decide fresh vs last-known-good for one part and remember healthy
 * fresh results. `fresh === null` means generation failed outright.
 */
export function resolveSitemapPart(
  part: SitemapPart,
  fresh: SitemapSnapshotEntry[] | null,
  opts: { override?: boolean } = {},
): { entries: SitemapSnapshotEntry[]; servedSnapshot: boolean; reason: string } {
  const snapshot = lastKnownGood(part);
  const override =
    opts.override ?? process.env.SEO_ALLOW_SITEMAP_SHRINK === '1';
  const decision = shouldServeLastKnownGood({
    freshCount: fresh === null ? null : fresh.length,
    snapshotCount: snapshot.length,
    override,
  });
  if (decision.serveSnapshot) {
    return { entries: snapshot, servedSnapshot: true, reason: decision.reason };
  }
  const entries = fresh ?? [];
  if (entries.length > 0) warmCache.set(part, entries);
  return { entries, servedSnapshot: false, reason: decision.reason };
}
