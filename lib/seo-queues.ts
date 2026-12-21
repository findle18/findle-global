// lib/seo-queues.ts — admin SEO action + content-opportunity queues
// (Principal SEO Batch 3, Dec 21, 2026).
//
// Deterministic queues derived ONLY from the site's own indexation
// gates (thin-project 4-of-7 facts, landing/city >=6 matches, builder
// >=3 projects) and live catalogue counts. No Search Console, GA4 or
// PageSpeed data is available, so nothing here claims rankings,
// traffic or impressions — when GSC is connected, query-level
// opportunities can be merged into the same shape.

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
  /** Cities with 4–5 projects: one or two listings from the >=6 gate. */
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
      title: `${input.thinProjectsNoindex} thin projects are noindex`,
      detail: 'Below the 4-of-7 facts gate (price/beds/sqft/image/city/developer/deposit). Enrich facts from builder sheets — never invent — to earn indexation.',
      href: '/directory', count: input.thinProjectsNoindex, gap: null,
    });
  }
  const belowGateCities = input.citiesTotal - input.citiesAtSitemapGate;
  if (belowGateCities > 0) {
    actionQueue.push({
      kind: 'action', priority: 'low',
      title: `${belowGateCities} cities below the >=6 sitemap gate`,
      detail: 'City hubs stay out of the sitemap until 6+ live projects. No action unless inventory is missing from the catalogue.',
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
      detail: 'Builders at >=3 projects earn a profile automatically. Curate copy for the largest dynamic builders first; profiles link city hubs already.',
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
    note: 'Derived from live catalogue counts and indexation gates only. No GSC/GA4/PageSpeed data — connect those accounts to add query, traffic and CWV opportunities.',
  };
}
