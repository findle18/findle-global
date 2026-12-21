// lib/seo-queues.ts — admin SEO action + content-opportunity queues
// (Principal SEO Batch 3, Dec 21, 2026).
//
// Deterministic queues derived ONLY from the centralized indexing
// decisions (lib/project-indexability.ts — index-everything since
// Dec 21, 2026: no thinness gates) and live catalogue counts. The
// per-project content-improvement queue below names exactly what
// verified information is missing; it never invents facts and a
// missing field never blocks indexing. No Search Console, GA4 or
// PageSpeed data is available, so nothing here claims rankings,
// traffic or impressions — when GSC is connected, query-level
// opportunities can be merged into the same shape.

import {
  evaluateProjectIndexing,
  type IndexabilityRow,
  type IndexingStatus,
} from './project-indexability';
export interface SeoQueueItem {
  kind: 'action' | 'content';
  priority: 'high' | 'medium' | 'low';
  title: string;
  detail: string;
  href: string | null;
  /** Live count behind the item (matches, projects, cities…). */
  count: number;
  /** How far from its indexation gate, when applicable. */
  gap: number | null;
}

export interface SeoQueuesInput {
  totalProjects: number;
  thinProjectsNoindex: number;
  soldOutOrCancelled: number;
  citiesTotal: number;
  citiesAtSitemapGate: number;
  /** Smallest city hubs (fewest projects) for catalogue-completeness checks. */
  citiesNearGate: { slug: string; projects: number }[];
  landings: { slug: string; h1: string; matches: number; indexable: boolean }[];
  landingGate: number;
  dynamicBuilderProfiles: number;
  healthOk: boolean | null;
  healthFailures: string[];
}

export interface SeoQueues {
  actionQueue: SeoQueueItem[];
  contentOpportunityQueue: SeoQueueItem[];
  note: string;
}

export function buildSeoQueues(input: SeoQueuesInput): SeoQueues {
  const actionQueue: SeoQueueItem[] = [];
  const contentOpportunityQueue: SeoQueueItem[] = [];

  // --- Action queue: fix/verify items, worst first -------------------
  for (const failure of input.healthFailures) {
    actionQueue.push({
      kind: 'action', priority: 'high',
      title: `Health check failing: ${failure}`,
      detail: 'Live assertion in lib/seo-health failed on the last run. Fix the surface, then re-run /api/cron/seo-health.',
      href: '/admin/seo', count: 1, gap: null,
    });
  }
  if (input.thinProjectsNoindex > 0) {
    actionQueue.push({
      kind: 'action',
      priority: input.thinProjectsNoindex > 200 ? 'high' : 'medium',
      title: `${input.thinProjectsNoindex} projects need content (excluded or incomplete)`,
      detail: 'Index-everything since Dec 21, 2026: only genuinely empty/private/draft/duplicate/restricted projects are excluded. Enrich facts from builder sheets — never invent — via the content queue below.',
      href: '/directory', count: input.thinProjectsNoindex, gap: null,
    });
  }
  const belowGateCities = input.citiesTotal - input.citiesAtSitemapGate;
  if (belowGateCities > 0) {
    actionQueue.push({
      kind: 'action', priority: 'low',
      title: `${belowGateCities} cities with no sitemap-listed hub`,
      detail: 'Every city with >=1 project is sitemap-listed since Dec 21, 2026. A gap here means catalogue inventory is missing for that city.',
      href: '/cities', count: belowGateCities, gap: null,
    });
  }
  if (input.healthOk === null) {
    actionQueue.push({
      kind: 'action', priority: 'medium',
      title: 'Live health check unavailable',
      detail: 'The dashboard could not run lib/seo-health. Check /api/cron/seo-health with the cron secret.',
      href: '/admin/seo', count: 1, gap: null,
    });
  }
  actionQueue.push({
    kind: 'action', priority: 'medium',
    title: 'Connect Google Search Console + GA4 Data API + PageSpeed key',
    detail: 'Blocked on account credentials. Until then indexation, queries, traffic, conversions and field CWV are honestly not shown — no numbers are estimated.',
    href: null, count: 3, gap: null,
  });

  // --- Content opportunities: closest to a gate first ----------------
  const nearLandings = input.landings
    .filter((l) => !l.indexable)
    .sort((a, b) => b.matches - a.matches);
  for (const l of nearLandings) {
    const gap = input.landingGate - l.matches;
    contentOpportunityQueue.push({
      kind: 'content',
      priority: gap <= 2 ? 'high' : 'medium',
      title: `"${l.h1}" is ${gap} match${gap === 1 ? '' : 'es'} from indexable`,
      detail: `${l.matches}/${input.landingGate} live matches. It joins the sitemap automatically at the gate; adding real matching inventory (or a guide linking to it) is the lever — do not lower the gate.`,
      href: `/${l.slug}`, count: l.matches, gap,
    });
  }
  for (const c of [...input.citiesNearGate].sort((a, b) => b.projects - a.projects).slice(0, 10)) {
    const gap = 6 - c.projects;
    contentOpportunityQueue.push({
      kind: 'content',
      priority: gap === 1 ? 'high' : 'medium',
      title: `${c.slug} city hub is ${gap} project${gap === 1 ? '' : 's'} from the sitemap gate`,
      detail: `${c.projects}/6 live projects. Verify catalogue completeness for this city before writing new content.`,
      href: `/cities/${c.slug}`, count: c.projects, gap,
    });
  }
  if (input.dynamicBuilderProfiles > 0) {
    contentOpportunityQueue.push({
      kind: 'content', priority: 'low',
      title: `${input.dynamicBuilderProfiles} dynamic builder profiles live`,
      detail: 'Every builder with >=1 project has a profile since Dec 21, 2026. Curate copy for the largest dynamic builders first; profiles link city hubs already.',
      href: '/developers', count: input.dynamicBuilderProfiles, gap: null,
    });
  }
  contentOpportunityQueue.push({
    kind: 'content', priority: 'low',
    title: 'Calculator + guide internal-link refresh (weekly)',
    detail: 'Six finance calculators carry methodology/FAQ schema and sibling links (Batch 2). Re-check assumptions dates monthly; update "Last reviewed" only after a real review.',
    href: '/finance', count: 6, gap: null,
  });

  const rank = { high: 0, medium: 1, low: 2 } as const;
  actionQueue.sort((a, b) => rank[a.priority] - rank[b.priority]);
  contentOpportunityQueue.sort(
    (a, b) => rank[a.priority] - rank[b.priority] || (a.gap ?? 99) - (b.gap ?? 99),
  );
  return {
    actionQueue,
    contentOpportunityQueue,
    note: 'Derived from live catalogue counts and centralized indexing decisions only. No GSC/GA4/PageSpeed data — connect those accounts to add query, traffic and CWV opportunities.',
  };
}

// ---------------------------------------------------------------------------
// Automated content-improvement queue (SEO indexing system, Dec 21, 2026).
// Every project with missing verified information gets an entry naming
// exactly what is missing and what to improve with verified data only:
// unique title/meta (generated from on-file facts by lib/project-meta +
// lib/seo-phase2), summary, buyer FAQs, neighbourhood/transport/amenity
// copy (only where sourced), deposit explanation, internal links.
// Eligibility is reassessed automatically on every catalogue read —
// metadata, sitemap and admin all call evaluateProjectIndexing(), so a
// project that gains real information leaves NEEDS_CONTENT with no
// manual step, and an INDEXABLE project simply gets stronger.
// ---------------------------------------------------------------------------

export interface ProjectContentQueueItem {
  slug: string | null;
  title: string;
  city: string | null;
  developer: string | null;
  status: IndexingStatus;
  completeness: number;
  missing: string[];
  priority: 'high' | 'medium' | 'low';
  /** Concrete, verified-data-only improvements for this project. */
  improvements: string[];
  href: string | null;
}

export interface ProjectContentQueue {
  items: ProjectContentQueueItem[];
  /** How many projects are missing each field, worst first. */
  missingByField: { field: string; projects: number }[];
  totalNeedingContent: number;
  note: string;
}

function improvementsFor(missing: string[], row: IndexabilityRow): string[] {
  const out: string[] = [];
  const has = (f: string) => missing.includes(f);
  if (has('pricing')) out.push('Add verified starting price from the builder price list (title/meta/FAQ update automatically).');
  if (has('deposit structure')) out.push('Add the published deposit schedule so the deposit explanation and Truth Sheet can quote it.');
  if (has('occupancy/completion')) out.push('Add published occupancy/completion wording from the builder record.');
  if (has('floor plans')) out.push('Add verified floor plans (project_units) so plan FAQs and titles can reference them.');
  if (has('image')) out.push('Add a real project photo or builder logo — never a placeholder.');
  if (has('description/highlights')) out.push('Add sourced highlights/description; do not generate unsupported claims or filler.');
  if (has('neighbourhood or address')) out.push('Add verified address/neighbourhood so neighbourhood, transport and amenity sections can be sourced.');
  if (has('builder/developer')) out.push('Confirm the builder/developer identity for entity consistency and the builder profile link.');
  if (has('city/location')) out.push('Confirm the city so the city hub internal link and location copy resolve.');
  if (has('property type')) out.push('Confirm property type (condo/townhome/detached) for buyer FAQs and filter pages.');
  if (has('beds') || has('square footage')) out.push('Add published beds/square-footage ranges from the builder sheet.');
  if (row.city && row.developer) {
    out.push(`Internal links: city hub + builder profile already resolve from on-file city/builder; verify they render on the project page.`);
  }
  return out;
}

export function buildProjectContentQueue(
  rows: IndexabilityRow[],
  opts: { limit?: number } = {},
): ProjectContentQueue {
  const limit = opts.limit ?? 100;
  const items: ProjectContentQueueItem[] = [];
  const byField = new Map<string, number>();
  for (const row of rows) {
    const decision = evaluateProjectIndexing(row);
    if (decision.missing.length === 0 && decision.status === 'INDEXABLE') continue;
    for (const field of decision.missing) {
      byField.set(field, (byField.get(field) ?? 0) + 1);
    }
    items.push({
      slug: row.slug ?? null,
      title: (row.title || row.slug || 'Untitled project').trim(),
      city: row.city ?? null,
      developer: row.developer ?? null,
      status: decision.status,
      completeness: decision.completeness,
      missing: decision.missing,
      priority:
        decision.status !== 'INDEXABLE' || decision.completeness < 40
          ? 'high'
          : decision.completeness < 70
            ? 'medium'
            : 'low',
      improvements: improvementsFor(decision.missing, row),
      href: decision.canonicalPath,
    });
  }
  const rank = { high: 0, medium: 1, low: 2 } as const;
  items.sort(
    (a, b) => rank[a.priority] - rank[b.priority] || a.completeness - b.completeness,
  );
  return {
    items: items.slice(0, limit),
    missingByField: [...byField.entries()]
      .map(([field, projects]) => ({ field, projects }))
      .sort((a, b) => b.projects - a.projects),
    totalNeedingContent: items.length,
    note: 'Missing optional fields never block indexing (Sam, Dec 21, 2026). Fill from builder sheets/portals only — never invent pricing, deposits, occupancy or amenities. Eligibility reassesses automatically whenever project information updates.',
  };
}
