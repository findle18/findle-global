// GET /api/admin/seo — data for the /admin/seo dashboard (Principal
// SEO Batch 2, Dec 21, 2026). Admin-only (requireAdminUser: verified
// JWT + app_metadata.role === 'admin'). Everything returned is either
// counted live from the catalogue, fetched live from the public site
// (lib/seo-health), or an honest "not connected" status — GSC, GA4
// Data API and PageSpeed Insights have no credentials wired, so no
// rankings/traffic/CWV numbers are shown or invented.
import { NextResponse } from 'next/server';
import { requireAdminUser } from '../../../../lib/supabase';
import { noStore } from '../../../../lib/phase1-server';
import { isProjectIndexable, isSoldOutOrCancelled } from '../../../../lib/project-indexability';
import { canonicalCitySlug } from '../../../../lib/city-slugs';
import { LANDINGS, SEO_PHASE2_MIN_PROJECTS, filterLandingRows, type Phase2Row } from '../../../../lib/seo-phase2';
import { depositStatedTotal } from '../../../../lib/city-page';
import { CURATED_BUILDER_SLUGS, groupBuilders } from '../../../../lib/builder-pages';
import { INDEXNOW_KEY_URL, INDEXNOW_PING_ENABLED } from '../../../../lib/indexnow';
import { runSeoHealth } from '../../../../lib/seo-health';
import { buildSeoQueues } from '../../../../lib/seo-queues';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request) {
  const check = await requireAdminUser(req);
  if ('error' in check) {
    return NextResponse.json({ error: check.error }, { status: check.status, headers: noStore });
  }
  const sb = check.sb;

  const rows: (Phase2Row & {
    address_text: string | null;
    created_at: string | null;
  })[] = [];
  let dbError: string | null = null;
  for (let from = 0; from < 3000; from += 1000) {
    const { data, error } = await sb
      .from('c21_portal_listings')
      .select('id,slug,title,price_text,beds_text,sqft_text,image_url,city,developer,selling_status,neighborhood,deposit_list,highlights,incentives_list,price_basis,address_text,created_at')
      .range(from, from + 999);
    if (error) { dbError = error.message; break; }
    if (!data?.length) break;
    rows.push(...(data as typeof rows));
    if (data.length < 1000) break;
  }

  const indexableProjects = rows.filter((r) => isProjectIndexable(r) && !isSoldOutOrCancelled(r)).length;
  const thinProjects = rows.filter((r) => !isProjectIndexable(r)).length;
  const soldOutOrCancelled = rows.filter((r) => isSoldOutOrCancelled(r)).length;

  const cityCounts = new Map<string, number>();
  for (const r of rows) {
    const city = String(r.city || '').trim();
    if (!city) continue;
    const slug = canonicalCitySlug(city);
    cityCounts.set(slug, (cityCounts.get(slug) || 0) + 1);
  }
  const citiesAtGate = [...cityCounts.values()].filter((n) => n >= 6).length;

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

  const includeHealth = new URL(req.url).searchParams.get('health') !== '0';
  const health = includeHealth ? await runSeoHealth().catch(() => null) : null;

  // Batch 3: action + content-opportunity queues from the gates only
  // (no GSC/GA4/PSI data exists to derive them from).
  const queues = buildSeoQueues({
    totalProjects: rows.length,
    thinProjectsNoindex: thinProjects,
    soldOutOrCancelled,
    citiesTotal: cityCounts.size,
    citiesAtSitemapGate: citiesAtGate,
    citiesNearGate: [...cityCounts.entries()]
      .filter(([, n]) => n >= 4 && n < 6)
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
        indexableProjects,
        thinProjectsNoindex: thinProjects,
        soldOutOrCancelled,
        citiesTotal: cityCounts.size,
        citiesAtSitemapGate: citiesAtGate,
        curatedBuilderProfiles: CURATED_BUILDER_SLUGS.size,
        dynamicBuilderProfiles: dynamicBuilders.length,
        dynamicBuilders: dynamicBuilders.map((g) => ({
          slug: g.slug, name: g.name, projects: g.rows.length,
        })),
      },
      landings,
      landingGate: SEO_PHASE2_MIN_PROJECTS,
      queues,
      health,
      integrations: {
        googleSearchConsole: {
          connected: false,
          note: 'Not connected — no Search Console API credentials. Indexation, queries and rankings are not shown.',
        },
        ga4DataApi: {
          connected: false,
          tagConfigured: Boolean(process.env.NEXT_PUBLIC_GA_ID),
          note: 'GA4 tag is consent-gated on the site; the GA4 Data API is not connected, so traffic/conversion reporting is not shown.',
        },
        pageSpeedInsights: {
          connected: false,
          note: 'Not connected — no PageSpeed Insights integration. Field Core Web Vitals are not shown.',
        },
        indexNow: {
          keyFileHosted: true,
          keyUrl: INDEXNOW_KEY_URL,
          pingEnabled: INDEXNOW_PING_ENABLED,
          note: 'Key file hosted only. Pinging is disabled; no submissions are sent.',
        },
        seoHealthCron: {
          path: '/api/cron/seo-health',
          schedule: 'Daily 11:15 UTC (vercel.json)',
          note: 'Read-only checks; sends nothing.',
        },
      },
    },
    { headers: noStore },
  );
}
