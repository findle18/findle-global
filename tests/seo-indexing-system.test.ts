import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  evaluateProjectIndexing,
  evaluatePathIndexing,
} from '../lib/project-indexability';
import {
  compareIndexingCounts,
  shouldServeLastKnownGood,
  chunkSitemapEntries,
  SITEMAP_URL_LIMIT,
} from '../lib/seo-regression';
import {
  committedSnapshot,
  resolveSitemapPart,
  validateSnapshotEntries,
  SEO_BASELINE,
} from '../lib/sitemap-snapshot';
import { buildProjectContentQueue } from '../lib/seo-queues';
import { gscStatus, ga4Status, fetchGscPerformanceComparison } from '../lib/seo-integrations';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

const baseProject = {
  slug: 'cornerstone-brampton',
  title: 'Cornerstone',
  city: 'Brampton',
  developer: 'Mattamy Homes',
  selling_status: 'Selling Now',
};

describe('centralized eligibility (Dec 21, 2026)', () => {
  it('legitimate public project indexes with reason + canonical', () => {
    const d = evaluateProjectIndexing(baseProject);
    expect(d.status).toBe('INDEXABLE');
    expect(d.indexable).toBe(true);
    expect(d.inSitemap).toBe(true);
    expect(d.robots).toEqual({ index: true, follow: true });
    expect(d.canonicalPath).toBe('/projects/cornerstone-brampton');
    expect(d.reason).toContain('indexes now');
  });

  it('missing price/floor plans/occupancy/image/deposit never noindexes', () => {
    const d = evaluateProjectIndexing(baseProject, { floorPlanCount: 0 });
    expect(d.status).toBe('INDEXABLE');
    expect(d.missing).toContain('pricing');
    expect(d.missing).toContain('floor plans');
    expect(d.missing).toContain('image');
    expect(d.missing).toContain('deposit structure');
  });

  it('sold-out and cancelled stay indexable', () => {
    for (const selling_status of ['Sold Out', 'Cancelled', 'Sold Out - Completed']) {
      expect(evaluateProjectIndexing({ ...baseProject, selling_status }).status).toBe('INDEXABLE');
    }
  });

  it('exclusions only: empty/private/draft/duplicate/removed/restricted', () => {
    expect(evaluateProjectIndexing({}).status).toBe('NEEDS_CONTENT');
    expect(evaluateProjectIndexing({ ...baseProject, is_private: true }).status).toBe('PRIVATE');
    expect(evaluateProjectIndexing({ ...baseProject, publication_status: 'draft' }).status).toBe('DRAFT');
    expect(evaluateProjectIndexing({ ...baseProject, removed_at: '2026-12-21' }).status).toBe('REMOVED');
    expect(evaluateProjectIndexing({ ...baseProject, source_type: 'mls' }).status).toBe('RESTRICTED');
    expect(evaluateProjectIndexing(baseProject, { isDuplicateRow: true }).status).toBe('DUPLICATE');
    expect(
      evaluateProjectIndexing({ ...baseProject, duplicate_of_slug: 'other-project' }).status,
    ).toBe('DUPLICATE');
    for (const d of [
      evaluateProjectIndexing({}),
      evaluateProjectIndexing({ ...baseProject, is_private: true }),
    ]) {
      expect(d.indexable).toBe(false);
      expect(d.inSitemap).toBe(false);
      expect(d.robots.index).toBe(false);
      expect(d.reason.length).toBeGreaterThan(10);
    }
  });

  it('DB failure is TEMPORARY_ERROR, never deletion', () => {
    const d = evaluateProjectIndexing(baseProject, { temporaryError: true });
    expect(d.status).toBe('TEMPORARY_ERROR');
    expect(d.reason).toContain('not proof of deletion');
  });

  it('path policy: private/restricted/duplicate vs public', () => {
    expect(evaluatePathIndexing('/crm').status).toBe('PRIVATE');
    expect(evaluatePathIndexing('/admin/seo').status).toBe('PRIVATE');
    expect(evaluatePathIndexing('/mls').status).toBe('RESTRICTED');
    expect(evaluatePathIndexing('/rentals').status).toBe('RESTRICTED');
    expect(evaluatePathIndexing('/foreclosures').status).toBe('RESTRICTED');
    expect(evaluatePathIndexing('/my-listings').status).toBe('RESTRICTED');
    expect(evaluatePathIndexing('/truth/cornerstone-brampton').status).toBe('DUPLICATE');
    expect(evaluatePathIndexing('/cities/brampton').status).toBe('INDEXABLE');
    expect(evaluatePathIndexing('/projects/cornerstone-brampton').status).toBe('INDEXABLE');
    expect(evaluatePathIndexing('/').status).toBe('INDEXABLE');
  });

  it('one function drives metadata, sitemap and admin (no duplicate rules)', () => {
    expect(read('app/projects/[slug]/page.tsx')).toContain('projectRobots(project)');
    expect(read('app/sitemap.ts')).toContain('evaluateProjectIndexing');
    expect(read('app/api/admin/seo/route.ts')).toContain('evaluateProjectIndexing');
  });
});

describe('regression thresholds 5/10/20 per category', () => {
  const baseline = { projects: 2017, cities: 1037, pages: 29 };
  it('healthy counts pass', () => {
    const r = compareIndexingCounts(baseline, { projects: 2020, cities: 1037, pages: 29 });
    expect(r.level).toBe('ok');
    expect(r.blocked).toBe(false);
  });
  it('Truth-7 collapse (2017 -> 45) blocks', () => {
    const r = compareIndexingCounts(baseline, { projects: 45, cities: 1037, pages: 29 });
    expect(r.level).toBe('block');
    expect(r.blocked).toBe(true);
  });
  it('5% warns, 10% reviews, per category not just total', () => {
    expect(compareIndexingCounts(baseline, { projects: 1900, cities: 1037, pages: 29 }).level).toBe('warn');
    expect(compareIndexingCounts(baseline, { projects: 1800, cities: 1037, pages: 29 }).level).toBe('review');
    // Small category collapsing blocks even when total looks fine.
    expect(compareIndexingCounts(baseline, { projects: 2017, cities: 1037, pages: 10 }).level).toBe('block');
  });
  it('unavailable count blocks (failure != deletion)', () => {
    const r = compareIndexingCounts(baseline, { projects: null, cities: 1037, pages: 29 });
    expect(r.blocked).toBe(true);
  });
  it('documented intentional removals are credited; undocumented are not', () => {
    const proposed = { projects: 1500, cities: 1037, pages: 29 };
    const documented = compareIndexingCounts(baseline, proposed, {
      intentionalRemovals: [
        { category: 'projects', count: 517, reason: 'privacy exclusion', approvedBy: 'Sam', date: '2026-12-21' },
      ],
    });
    expect(documented.level).toBe('ok');
    const undocumented = compareIndexingCounts(baseline, proposed, {
      intentionalRemovals: [
        { category: 'projects', count: 517, reason: '', approvedBy: '', date: '' },
      ],
    });
    expect(undocumented.blocked).toBe(true);
  });
});

describe('sitemap last-known-good', () => {
  it('committed snapshot matches the baseline counts (4,016 total)', () => {
    let total = 0;
    for (const [part, count] of Object.entries(SEO_BASELINE)) {
      const entries = committedSnapshot(part as never);
      expect(entries.length).toBe(count);
      total += entries.length;
    }
    expect(total).toBe(4016);
  });
  it('snapshot URLs are canonical, unique, query-free', () => {
    for (const part of ['projects', 'cities', 'developers'] as const) {
      const entries = committedSnapshot(part);
      const urls = entries.map((e) => e.url);
      expect(new Set(urls).size).toBe(urls.length);
      for (const u of urls) {
        expect(u.startsWith('https://www.findle.global')).toBe(true);
        expect(u).not.toContain('?');
      }
    }
    expect(validateSnapshotEntries([{ url: 'https://evil.example/x', lastModified: '2026-01-01' }])).toEqual([]);
  });
  it('failure/empty/>20% shrink serves snapshot; override serves fresh', () => {
    expect(shouldServeLastKnownGood({ freshCount: null, snapshotCount: 2017 }).serveSnapshot).toBe(true);
    expect(shouldServeLastKnownGood({ freshCount: 0, snapshotCount: 2017 }).serveSnapshot).toBe(true);
    expect(shouldServeLastKnownGood({ freshCount: 45, snapshotCount: 2017 }).serveSnapshot).toBe(true);
    expect(shouldServeLastKnownGood({ freshCount: 2000, snapshotCount: 2017 }).serveSnapshot).toBe(false);
    expect(
      shouldServeLastKnownGood({ freshCount: 45, snapshotCount: 2017, override: true }).serveSnapshot,
    ).toBe(false);
    const resolved = resolveSitemapPart('projects', null);
    expect(resolved.servedSnapshot).toBe(true);
    expect(resolved.entries.length).toBe(2017);
  });
  it('chunking splits at the 50,000 protocol limit', () => {
    const entries = Array.from({ length: SITEMAP_URL_LIMIT + 1 }, (_, i) => i);
    const chunks = chunkSitemapEntries(entries);
    expect(chunks).toHaveLength(2);
    expect(chunks[0]).toHaveLength(SITEMAP_URL_LIMIT);
    expect(chunks[1]).toHaveLength(1);
  });
});

describe('content improvement queue', () => {
  it('names exactly what is missing, verified-data improvements only', () => {
    const q = buildProjectContentQueue([
      baseProject,
      { slug: 'full-project', title: 'Full', city: 'Milton', developer: 'Builder',
        neighborhood: 'Downtown', property_type: 'Condo', price_text: '$599,900',
        deposit_list: ['$5,000 on signing'], beds_text: '2', sqft_text: '800',
        image_url: 'https://example.com/x.jpg', highlights: ['Occupancy: Fall 2028'] },
    ]);
    expect(q.totalNeedingContent).toBe(1);
    expect(q.items[0].slug).toBe('cornerstone-brampton');
    expect(q.items[0].missing).toContain('pricing');
    expect(q.items[0].improvements.join(' ')).toContain('never a placeholder');
    expect(q.missingByField[0].projects).toBeGreaterThan(0);
    expect(q.note).toContain('never block indexing');
  });
});

describe('GSC/GA4 honest disconnected prep', () => {
  it('reports not connected and never fabricates numbers', async () => {
    expect(gscStatus().connected).toBe(false);
    expect(ga4Status().connected).toBe(false);
    expect(gscStatus().note).toContain('never estimated');
    const perf = await fetchGscPerformanceComparison();
    expect(perf.connected).toBe(false);
    expect(perf.current28Days).toBeNull();
    expect(perf.previous28Days).toBeNull();
  });
  it('admin distinguishes eligible from actually indexed by Google', () => {
    const api = read('app/api/admin/seo/route.ts');
    expect(api).toContain('actuallyIndexedByGoogle: null');
    expect(api).toContain('eligibleForIndexing');
    expect(api).toContain("params.get('export') === 'csv'");
    const page = read('app/admin/seo/page.tsx');
    expect(page).toContain('Rerun validation');
    expect(page).toContain('Export indexing report (CSV)');
    expect(page).toContain('Content improvement queue');
  });
});

describe('monitoring wiring', () => {
  it('daily cron + weekly extended crawl + named projects in health checks', () => {
    const vercel = JSON.parse(read('vercel.json'));
    expect(vercel.crons).toContainEqual({ path: '/api/cron/seo-health', schedule: '15 11 * * *' });
    const health = read('lib/seo-health.ts');
    expect(health).toContain('/projects/cornerstone-brampton');
    expect(health).toContain('/projects/navera-at-mayfield-village-brampton');
    expect(health).toContain('compareIndexingCounts');
    expect(health).toContain('weekly crawl sample');
  });
  it('CI validates Supabase secrets before live tests (invalid key skips, never fails)', () => {
    const ci = read('.github/workflows/ci.yml');
    expect(ci).toContain('Validate Supabase secrets');
    expect(ci).toContain('seo-regression-check.mjs');
    expect(ci).toContain('workflow_dispatch');
    const pkg = JSON.parse(read('package.json'));
    expect(pkg.scripts.test).toContain('run-with-valid-supabase');
    expect(pkg.scripts['test:e2e']).toContain('run-with-valid-supabase');
  });
  it('AI crawler permissions + llms.txt current', () => {
    const robots = read('app/robots.ts');
    for (const bot of ['GPTBot', 'OAI-SearchBot', 'PerplexityBot', 'ClaudeBot', 'Bingbot']) {
      expect(robots).toContain(bot);
    }
    const llms = read('public/llms.txt');
    expect(llms).toContain('2,017 projects');
    expect(llms).toContain('sitemap.xml');
    expect(llms).not.toContain('1,994 projects');
  });
});
