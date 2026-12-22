// lib/seo-health.ts — SEO monitoring checks (Principal SEO Batch 2 +
// SEO indexing system, Dec 21, 2026). Read-only HTTP assertions
// against the live site: robots, sitemap index + parts, sitemap
// counts vs the committed regression baseline (5% warn / 10% review /
// 20% block per category), canonical/noindex on key routes incl. the
// named verification projects and the Brampton city hub, MLS-derived
// routes staying noindex, and the admin gate. Daily via
// /api/cron/seo-health (11:15 UTC) and the /admin/seo dashboard;
// extended sampled crawl Mondays UTC (weekly). It sends nothing and
// writes nothing; a failed check is reported, never auto-fixed —
// alerting is the cron response + dashboard (configurable external
// notifications stay off until Sam approves a channel).

import { compareIndexingCounts, SITEMAP_SPLIT_WARNING_AT, type SeoRegressionReport } from './seo-regression';
import { SEO_BASELINE, SEO_BASELINE_CAPTURED_AT } from './sitemap-snapshot';
import { evaluatePathIndexing } from './project-indexability';

export interface SeoCheck {
  name: string;
  ok: boolean;
  detail: string;
}

export interface SeoWeeklySummary {
  /** Monday (UTC) of the current monitoring week, YYYY-MM-DD. */
  weekOf: string;
  /** Next Monday (UTC) — when the extended crawl runs again. */
  nextWeeklyReview: string;
  /** True when this run included the extended weekly crawl sample. */
  extendedRun: boolean;
  sitemapTotal: number;
  checksPassed: number;
  checksFailed: number;
  failures: string[];
  summary: string;
}

export interface SeoHealthReport {
  baseUrl: string;
  checkedAt: string;
  ok: boolean;
  checks: SeoCheck[];
  sitemapCounts: Record<string, number | null>;
  regression: SeoRegressionReport;
  weekly: SeoWeeklySummary;
}

/** Pure weekly-monitoring logic (Batch 3): week boundaries + summary. */
export function weeklySeoSummary(
  report: { checks: SeoCheck[]; sitemapCounts: Record<string, number | null> },
  now: Date,
  extendedRun: boolean,
): SeoWeeklySummary {
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dow = monday.getUTCDay(); // 0 Sun .. 6 Sat
  monday.setUTCDate(monday.getUTCDate() - ((dow + 6) % 7));
  const next = new Date(monday);
  next.setUTCDate(next.getUTCDate() + 7);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const failures = report.checks.filter((c) => !c.ok).map((c) => c.name);
  const sitemapTotal = Object.values(report.sitemapCounts).reduce<number>(
    (a, n) => a + (n ?? 0), 0,
  );
  return {
    weekOf: iso(monday),
    nextWeeklyReview: iso(next),
    extendedRun,
    sitemapTotal,
    checksPassed: report.checks.length - failures.length,
    checksFailed: failures.length,
    failures,
    summary: failures.length
      ? `${failures.length} failing check(s) need action this week: ${failures.join('; ')}. Sitemap total ${sitemapTotal}.`
      : `All ${report.checks.length} checks passing. Sitemap total ${sitemapTotal}. Extended crawl (pages-sitemap sample: status/title/noindex) runs Mondays UTC or with ?weekly=1.`,
  };
}

const SITEMAP_PARTS = ['projects', 'cities', 'landings', 'developers', 'guides', 'blog', 'tools', 'pages'] as const;
const INDEXABLE_ROUTES = [
  '/', '/cities', '/cities/brampton', '/developers', '/guides',
  '/finance/monthly-payment', '/finance/investment-snapshot',
  '/specials', '/findle-score',
  // Named verification projects (Sam's indexing prompt, Dec 21, 2026):
  // these were noindex under the Truth-7 gate and must never regress.
  '/projects/cornerstone-brampton',
  '/projects/queensville-east-gwillimbury',
  '/projects/elements-towns-milton',
  '/projects/arbor-grove-brampton',
  '/projects/navera-at-mayfield-village-brampton',
] as const;
const NOINDEX_ROUTES = ['/mls', '/rentals', '/foreclosures'] as const;

async function fetchText(
  url: string,
  init: RequestInit = {},
): Promise<{ status: number; text: string; location: string | null }> {
  const res = await fetch(url, {
    ...init,
    redirect: 'manual',
    signal: AbortSignal.timeout(15_000),
    headers: { 'user-agent': 'Findle-SEO-Health/1.0', ...(init.headers || {}) },
  });
  const text = res.status >= 300 && res.status < 400 ? '' : await res.text();
  return { status: res.status, text, location: res.headers.get('location') };
}

export function countSitemapUrls(xml: string): number {
  return (xml.match(/<url>/g) || []).length;
}

export async function runSeoHealth(
  baseUrl = process.env.SEO_HEALTH_BASE_URL || 'https://www.findle.global',
  opts: { weekly?: boolean; now?: Date } = {},
): Promise<SeoHealthReport> {
  const now = opts.now ?? new Date();
  // Weekly extended crawl: Mondays (UTC) by default, or forced.
  const extendedRun = opts.weekly ?? now.getUTCDay() === 1;
  const base = baseUrl.replace(/\/$/, '');
  const checks: SeoCheck[] = [];
  const sitemapCounts: Record<string, number | null> = {};
  const add = (name: string, ok: boolean, detail: string) =>
    checks.push({ name, ok, detail });

  // robots.txt
  try {
    const r = await fetchText(`${base}/robots.txt`);
    add('robots.txt serves', r.status === 200, `HTTP ${r.status}`);
    add(
      'robots advertises sitemap index',
      r.text.includes('https://www.findle.global/sitemap.xml'),
      r.text.includes('Sitemap:') ? 'Sitemap line present' : 'Sitemap line missing',
    );
    add('robots disallows /admin/', /Disallow:\s*\/admin\//.test(r.text), 'admin crawl block');
    add('robots disallows /crm/', /Disallow:\s*\/crm\//.test(r.text), 'crm crawl block');
  } catch (e) {
    add('robots.txt serves', false, e instanceof Error ? e.message : 'fetch failed');
  }

  // Sitemap index + parts
  try {
    const idx = await fetchText(`${base}/sitemap.xml`);
    add('sitemap index serves', idx.status === 200, `HTTP ${idx.status}`);
    for (const part of SITEMAP_PARTS) {
      add(
        `sitemap index lists ${part}`,
        idx.text.includes(`/sitemap/${part}.xml`),
        `/sitemap/${part}.xml`,
      );
    }
  } catch (e) {
    add('sitemap index serves', false, e instanceof Error ? e.message : 'fetch failed');
  }
  for (const part of SITEMAP_PARTS) {
    try {
      const r = await fetchText(`${base}/sitemap/${part}.xml`);
      const count = r.status === 200 ? countSitemapUrls(r.text) : null;
      sitemapCounts[part] = count;
      add(`sitemap/${part} has URLs`, count !== null && count > 0, `${count ?? 'no'} URLs, HTTP ${r.status}`);
      if (part === 'tools') {
        for (const path of ['/specials', '/findle-score', '/finance/investment-snapshot', '/ask']) {
          add(`tools sitemap lists ${path}`, r.text.includes(`<loc>https://www.findle.global${path}</loc>`), path);
        }
      }
      if (part === 'developers') {
        add('developers sitemap lists /developers', r.text.includes('<loc>https://www.findle.global/developers</loc>'), '/developers');
      }
      if (part === 'pages') {
        for (const path of ['/cities', '/list-rental', '/book']) {
          add(
            `pages sitemap lists ${path}`,
            r.text.includes(`<loc>https://www.findle.global${path}</loc>`),
            path,
          );
        }
        for (const path of ['/foreclosures', '/mls', '/rentals', '/admin/seo']) {
          add(
            `pages sitemap excludes ${path}`,
            !r.text.includes(`<loc>https://www.findle.global${path}</loc>`),
            `${path} must stay out (noindex/private)`,
          );
        }
      }
    } catch (e) {
      sitemapCounts[part] = null;
      add(`sitemap/${part} has URLs`, false, e instanceof Error ? e.message : 'fetch failed');
    }
  }

  // Regression vs last verified production baseline (5/10/20% per
  // category). A block-level shrink fails the health run loudly.
  const regression = compareIndexingCounts(SEO_BASELINE, sitemapCounts);
  add(
    'sitemap counts within regression thresholds',
    !regression.blocked,
    `baseline ${SEO_BASELINE_CAPTURED_AT}; level ${regression.level}; ${regression.summary}`,
  );
  for (const [part, count] of Object.entries(sitemapCounts)) {
    if (count !== null && count >= SITEMAP_SPLIT_WARNING_AT) {
      add(
        `sitemap/${part} approaching 50,000-URL protocol limit`,
        false,
        `${count} URLs — split this part before it reaches 50,000 (lib/seo-regression chunkSitemapEntries).`,
      );
    }
  }
  // Centralized path policy sanity: private/restricted/duplicate map.
  add(
    'path policy: /crm private, /mls restricted, /truth duplicate',
    evaluatePathIndexing('/crm').status === 'PRIVATE' &&
      evaluatePathIndexing('/mls').status === 'RESTRICTED' &&
      evaluatePathIndexing('/truth/x').status === 'DUPLICATE' &&
      evaluatePathIndexing('/cities/brampton').status === 'INDEXABLE',
    'lib/project-indexability evaluatePathIndexing',
  );

  // Key indexable routes: 200 + canonical
  for (const path of INDEXABLE_ROUTES) {
    try {
      const r = await fetchText(`${base}${path}`);
      const canonical = /rel="canonical"/.test(r.text);
      const noindex = /name="robots"[^>]*noindex/.test(r.text);
      add(
        `${path} indexable with canonical`,
        r.status === 200 && canonical && !noindex,
        `HTTP ${r.status}, canonical ${canonical ? 'present' : 'MISSING'}, noindex ${noindex ? 'PRESENT (bad)' : 'absent'}`,
      );
    } catch (e) {
      add(`${path} indexable with canonical`, false, e instanceof Error ? e.message : 'fetch failed');
    }
  }

  // MLS-derived routes stay noindex
  for (const path of NOINDEX_ROUTES) {
    try {
      const r = await fetchText(`${base}${path}`);
      const noindex = /name="robots"[^>]*noindex/.test(r.text);
      add(`${path} stays noindex`, r.status === 200 && noindex, `HTTP ${r.status}, noindex ${noindex ? 'present' : 'MISSING (bad)'}`);
    } catch (e) {
      add(`${path} stays noindex`, false, e instanceof Error ? e.message : 'fetch failed');
    }
  }

  // Admin dashboard is gated when signed out
  try {
    const r = await fetchText(`${base}/admin/seo`);
    const gated = r.status >= 300 && r.status < 400 && /login|sign-in/.test(r.location || '');
    add('/admin/seo gated signed-out', gated, `HTTP ${r.status} -> ${r.location || 'no redirect'}`);
  } catch (e) {
    add('/admin/seo gated signed-out', false, e instanceof Error ? e.message : 'fetch failed');
  }

  // IndexNow key file hosted (pinging stays disabled)
  try {
    const { indexNowKey } = await import('./indexnow'); const INDEXNOW_KEY = indexNowKey();
    const r = await fetchText(`${base}/${INDEXNOW_KEY}.txt`);
    add('IndexNow key file hosted', Boolean(INDEXNOW_KEY) && r.status === 200 && r.text.trim() === INDEXNOW_KEY, INDEXNOW_KEY ? `HTTP ${r.status}` : 'INDEXNOW_KEY env not set');
  } catch (e) {
    add('IndexNow key file hosted', false, e instanceof Error ? e.message : 'fetch failed');
  }

  // Weekly extended crawl (Batch 3 + indexing system): evenly sample
  // pages/projects/cities sitemap URLs for status, self-canonical,
  // duplicate titles and stray noindex (sitemap/metadata agreement).
  // Read-only, bounded concurrency; failures become named checks.
  if (extendedRun) {
    try {
      const urls: string[] = [];
      for (const part of ['pages', 'projects', 'cities'] as const) {
        const xml = await fetchText(`${base}/sitemap/${part}.xml`);
        const partUrls = [...xml.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
        const step = Math.max(1, Math.floor(partUrls.length / 20));
        urls.push(...partUrls.filter((_, i) => i % step === 0).slice(0, 20));
      }
      const sample = urls;
      const titles = new Map<string, string[]>();
      let bad = 0;
      for (let i = 0; i < sample.length; i += 8) {
        const batch = await Promise.all(sample.slice(i, i + 8).map(async (u) => {
          try { return { u, ...(await fetchText(u)) }; }
          catch { return { u, status: 0, text: '', location: null }; }
        }));
        for (const r of batch) {
          const title = /<title[^>]*>([^<]*)<\/title>/i.exec(r.text)?.[1]?.trim() || '';
          if (title) titles.set(title, [...(titles.get(title) || []), r.u]);
          const canonical = /<link rel="canonical" href="([^"]+)"/.exec(r.text)?.[1] || '';
          const selfCanonical = canonical === r.u || canonical === `${r.u}/` || `${canonical}/` === r.u;
          if (r.status !== 200 || /name="robots"[^>]*noindex/.test(r.text) || !selfCanonical) bad += 1;
        }
      }
      const dupes = [...titles.entries()].filter(([, us]) => us.length > 1);
      add('weekly crawl sample all 200 + indexable + self-canonical', bad === 0,
        `${sample.length} sampled from pages/projects/cities sitemaps, ${bad} bad`);
      add('weekly crawl sample no duplicate titles', dupes.length === 0,
        dupes.length ? dupes.map(([t]) => t).join('; ') : `${titles.size} unique titles`);
    } catch (e) {
      add('weekly crawl sample', false, e instanceof Error ? e.message : 'fetch failed');
    }
  }

  const report = {
    baseUrl: base,
    checkedAt: now.toISOString(),
    ok: checks.every((c) => c.ok),
    checks,
    sitemapCounts,
    regression,
  };
  return { ...report, weekly: weeklySeoSummary(report, now, extendedRun) };
}
