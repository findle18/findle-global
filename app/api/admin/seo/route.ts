// GET /api/admin/seo — data for the /admin/seo dashboard (Principal
// SEO Batch 2 + SEO indexing system, Dec 21, 2026). Admin-only
// (requireAdminUser: verified JWT + app_metadata.role === 'admin').
// Everything returned is counted live from the catalogue through the
// centralized evaluateProjectIndexing() decision, fetched live from
// the public site (lib/seo-health), compared against the committed
// regression baseline, or an honest "not connected" status — GSC/GA4
// have no credentials wired, so no rankings/traffic/indexed-by-Google
// numbers are shown or invented. Eligible-for-indexing (Findle's
// decision) is always distinguished from actually-indexed-by-Google
// (unknown until Search Console connects).
//
// Filters: ?city=&builder=&status=&reason= narrow the project list;
// ?export=csv returns the filtered list as a CSV download;
// ?health=0 skips the live health run (the dashboard's rerun button
// simply reloads with health on).
import { NextResponse } from 'next/server';
import { requireAdminUser } from '../../../../lib/supabase';
import { noStore } from '../../../../lib/phase1-server';
import {
  evaluateProjectIndexing,
  isSoldOutOrCancelled,
  type IndexingStatus,
} from '../../../../lib/project-indexability';
import { canonicalCitySlug } from '../../../../lib/city-slugs';
import { LANDINGS, SEO_PHASE2_MIN_PROJECTS, filterLandingRows, type Phase2Row } from '../../../../lib/seo-phase2';
import { depositStatedTotal } from '../../../../lib/city-page';
import { CURATED_BUILDER_SLUGS, groupBuilders } from '../../../../lib/builder-pages';
import { INDEXNOW_KEY_URL, INDEXNOW_PING_ENABLED } from '../../../../lib/indexnow';
import { runSeoHealth } from '../../../../lib/seo-health';
import { buildSeoQueues, buildProjectContentQueue } from '../../../../lib/seo-queues';
import { compareIndexingCounts } from '../../../../lib/seo-regression';
import {
  SEO_BASELINE,
  SEO_BASELINE_CAPTURED_AT,
  SITEMAP_SNAPSHOT_GENERATED_AT,
} from '../../../../lib/sitemap-snapshot';
import { gscStatus, ga4Status } from '../../../../lib/seo-integrations';
import { toCompletenessRow, compareCompleteness, completenessCsv } from '../../../../lib/seo-completeness';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const csvCell = (v: unknown): string => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function GET(req: Request) {
  const check = await requireAdminUser(req);
  if ('error' in check) {
    return NextResponse.json({ error: check.error }, { status: check.status, headers: noStore });
  }
  const sb = check.sb;
  const params = new URL(req.url).searchParams;

  const rows: (Phase2Row & {
    address_text: string | null;
    created_at: string | null;
  })[] = [];
  let dbError: string | null = null;
  // Page the whole catalogue in the same stable order the sitemap
  // uses, so duplicate-slug ownership matches everywhere. A read
  // error is reported as TEMPORARY_ERROR, never as zero projects.
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await sb
      .from('c21_portal_listings')
      .select('id,slug,title,price_text,beds_text,sqft_text,image_url,city,developer,selling_status,neighborhood,deposit_list,highlights,incentives_list,price_basis,address_text,created_at')
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, from + 999);
    if (error) { dbError = error.message; break; }
    if (!data?.length) break;
    rows.push(...(data as typeof rows));
    if (data.length < 1000) break;
  }

  // Centralized decisions for every row (duplicate slugs: first row
  // owns the canonical URL, extras are DUPLICATE).
  const seenSlugs = new Set<string>();
  const decisions = rows.map((row) => {
    const slug = String(row.slug || '').trim();
    const isDuplicateRow = slug ? seenSlugs.has(slug) : false;
    if (slug) seenSlugs.add(slug);
    return evaluateProjectIndexing(row, {
      isDuplicateRow,
      temporaryError: Boolean(dbError) && rows.length === 0,
    });
  });
  const byStatus = {} as Record<IndexingStatus, number>;
  for (const d of decisions) byStatus[d.status] = (byStatus[d.status] ?? 0) + 1;
  const indexableProjects = byStatus.INDEXABLE ?? 0;
  const excludedProjects = rows.length - indexableProjects;
  const soldOutOrCancelled = rows.filter((r) => isSoldOutOrCancelled(r)).length;
  const duplicateSlugs = [...rows.reduce((m, r) => {
    const slug = String(r.slug || '').trim();
    if (slug) m.set(slug, (m.get(slug) ?? 0) + 1);
    return m;
  }, new Map<string, number>()).entries()]
    .filter(([, n]) => n > 1)
    .map(([slug, count]) => ({ slug, count }));
  const missingMetadata = {
    missingTitle: rows.filter((r) => !String(r.title || '').trim()).length,
    missingCity: rows.filter((r) => !String(r.city || '').trim()).length,
    missingDeveloper: rows.filter((r) => !String(r.developer || '').trim()).length,
    missingImage: rows.filter((r) => !String(r.image_url || '').trim()).length,
    missingPrice: rows.filter((r) => !String(r.price_text || '').trim() || /contact for pricing/i.test(r.price_text || '')).length,
  };

  const cityCounts = new Map<string, number>();
  for (const r of rows) {
    const city = String(r.city || '').trim();
    if (!city) continue;
    const slug = canonicalCitySlug(city);
    cityCounts.set(slug, (cityCounts.get(slug) || 0) + 1);
  }
  // Index-everything: every city with >=1 project has a sitemap hub.
  const citiesInSitemap = cityCounts.size;

  const dynamicBuilders = groupBuilders(rows);
  const landings = LANDINGS.map((def) => {
    const count = filterLandingRows(def, rows, depositStatedTotal).length;
    return {
      slug: def.slug,
      h1: def.h1,
      matches: count,
      indexable: count >= SEO_PHASE2_MIN_PROJECTS,
    };
  });

  // Filtered project list (city / builder / status / reason).
  const fCity = (params.get('city') || '').trim().toLowerCase();
  const fBuilder = (params.get('builder') || '').trim().toLowerCase();
  const fStatus = (params.get('status') || '').trim().toUpperCase();
  const fReason = (params.get('reason') || '').trim().toLowerCase();
  const projectList = rows
    .map((row, i) => ({ row, decision: decisions[i] }))
    .filter(({ row, decision }) => {
      if (fCity && canonicalCitySlug(String(row.city || '')) !== fCity && !String(row.city || '').toLowerCase().includes(fCity)) return false;
      if (fBuilder && !String(row.developer || '').toLowerCase().includes(fBuilder)) return false;
      if (fStatus && decision.status !== fStatus) return false;
      if (fReason && !decision.reason.toLowerCase().includes(fReason) && !decision.missing.join(' ').toLowerCase().includes(fReason)) return false;
      return true;
    })
    .map(({ row, decision }) => ({
      slug: row.slug ?? null,
      title: row.title ?? null,
      city: row.city ?? null,
      developer: row.developer ?? null,
      sellingStatus: row.selling_status ?? null,
      status: decision.status,
      indexable: decision.indexable,
      inSitemap: decision.inSitemap,
      reason: decision.reason,
      missing: decision.missing,
      completeness: decision.completeness,
      factScore: decision.factScore,
      href: decision.canonicalPath,
    }));


  // Phase 4 completeness: every published project, priority-sorted
  // (top-10 city, Selling, fewest Truth facts). Floor plans = verified
  // available project_units, same definition as the project page.
  const floorPlanCounts = new Map<string, number>();
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await sb.from('project_units')
      .select('project_id').eq('verification_state', 'verified').eq('status', 'available')
      .range(from, from + 999);
    if (error || !data?.length) break;
    for (const u of data as { project_id: string }[]) {
      const k = String(u.project_id);
      floorPlanCounts.set(k, (floorPlanCounts.get(k) || 0) + 1);
    }
    if (data.length < 1000) break;
  }
  const completeness = rows
    .filter((row, i) => !['DRAFT', 'PRIVATE', 'REMOVED'].includes(decisions[i].status))
    .map((row) => toCompletenessRow(row, floorPlanCounts.get(String(row.id)) || 0))
    .sort(compareCompleteness);

  if (params.get('export') === 'csv' && params.get('view') === 'completeness') {
    const list = params.get('top200') === '1' ? completeness.slice(0, 200) : completeness;
    return new NextResponse(completenessCsv(list), {
      headers: { ...noStore, 'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="findle-project-completeness.csv"' },
    });
  }

  if (params.get('export') === 'csv') {
    const header = 'slug,title,city,developer,selling_status,indexing_status,indexable,in_sitemap,completeness,fact_score,missing,reason,url';
    const lines = projectList.map((p) => [
      p.slug, p.title, p.city, p.developer, p.sellingStatus, p.status,
      p.indexable, p.inSitemap, p.completeness, p.factScore,
      p.missing.join('; '), p.reason,
      p.href ? `https://www.findle.global${p.href}` : '',
    ].map(csvCell).join(','));
    return new NextResponse([header, ...lines].join('\n'), {
      headers: {
        ...noStore,
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="findle-seo-indexing-report.csv"',
      },
    });
  }

  const includeHealth = params.get('health') !== '0';
  const health = includeHealth ? await runSeoHealth().catch(() => null) : null;

  // Regression vs the last verified production baseline (5/10/20%).
  const regression = health
    ? compareIndexingCounts(SEO_BASELINE, health.sitemapCounts)
    : null;

  const contentQueue = buildProjectContentQueue(rows, { limit: 100 });
  const queues = buildSeoQueues({
    totalProjects: rows.length,
    thinProjectsNoindex: excludedProjects,
    soldOutOrCancelled,
    citiesTotal: cityCounts.size,
    citiesAtSitemapGate: citiesInSitemap,
    citiesNearGate: [...cityCounts.entries()]
      .filter(([, n]) => n <= 2)
      .sort((a, b) => a[1] - b[1])
      .map(([slug, projects]) => ({ slug, projects })),
    landings,
    landingGate: SEO_PHASE2_MIN_PROJECTS,
    dynamicBuilderProfiles: dynamicBuilders.length,
    healthOk: health ? health.ok : null,
    healthFailures: health ? health.checks.filter((c) => !c.ok).map((c) => c.name) : [],
  });

  return NextResponse.json(
    {
      generatedAt: new Date().toISOString(),
      dbError,
      catalogue: {
        totalProjects: rows.length,
        publishedProjects: rows.length - (byStatus.DRAFT ?? 0) - (byStatus.PRIVATE ?? 0) - (byStatus.REMOVED ?? 0),
        indexableProjects,
        excludedProjects,
        // Back-compat field names (dashboard history); semantics are
        // index-everything now — see byStatus for the real breakdown.
        thinProjectsNoindex: excludedProjects,
        soldOutOrCancelled,
        citiesTotal: cityCounts.size,
        citiesAtSitemapGate: citiesInSitemap,
        curatedBuilderProfiles: CURATED_BUILDER_SLUGS.size,
        dynamicBuilderProfiles: dynamicBuilders.length,
        dynamicBuilders: dynamicBuilders.map((g) => ({
          slug: g.slug, name: g.name, projects: g.rows.length,
        })),
      },
      indexing: {
        byStatus,
        eligibleForIndexing: indexableProjects,
        // Only Search Console can report this; null = unknown, never 0.
        actuallyIndexedByGoogle: null,
        actuallyIndexedNote:
          'Unknown until Google Search Console is connected. Eligible-for-indexing above is Findle\u2019s decision, not Google\u2019s index count.',
        duplicateSlugs,
        missingMetadata,
        baseline: { capturedAt: SEO_BASELINE_CAPTURED_AT, counts: SEO_BASELINE },
        snapshotGeneratedAt: SITEMAP_SNAPSHOT_GENERATED_AT,
        regression,
        lastAuditAt: health?.checkedAt ?? null,
      },
      contentQueue,
      completeness: { total: completeness.length, rows: completeness },
      projects: projectList.slice(0, 200),
      projectsMatched: projectList.length,
      filters: { city: fCity, builder: fBuilder, status: fStatus, reason: fReason },
      landings,
      landingGate: SEO_PHASE2_MIN_PROJECTS,
      queues,
      health,
      integrations: {
        googleSearchConsole: gscStatus(),
        ga4DataApi: { ...ga4Status(), tagConfigured: Boolean(process.env.NEXT_PUBLIC_GA_ID) },
        pageSpeedInsights: {
          connected: false,
          note: 'Not connected — no PageSpeed Insights integration. Field Core Web Vitals are not shown.',
        },
        indexNow: {
          keyFileHosted: true,
          keyUrl: INDEXNOW_KEY_URL(),
          pingEnabled: INDEXNOW_PING_ENABLED,
          note: 'Key file hosted only. Pinging is disabled; no submissions are sent.',
        },
        seoHealthCron: {
          path: '/api/cron/seo-health',
          schedule: 'Daily 11:15 UTC (vercel.json); extended weekly crawl Mondays UTC',
          note: 'Read-only checks; sends nothing. Daily: sitemap counts vs baseline (5/10/20% regression), noindex/canonical on key + named project routes, MLS stays noindex, admin gated. Weekly: sampled crawl of sitemap URLs (status, self-canonical, duplicate titles, stray noindex).',
        },
      },
    },
    { headers: noStore },
  );
}
