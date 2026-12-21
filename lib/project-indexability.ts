// lib/project-indexability.ts — THE centralized indexing eligibility
// module (SEO indexing system, Dec 21, 2026). One shared server-side
// decision used by project page metadata, XML sitemaps, the SEO admin
// dashboard/API, internal-link reporting and indexability reports.
// Do not re-implement indexing rules anywhere else — extend this file.
//
// Policy (Sam, Dec 21, 2026, merging "index everything" with the
// automated indexing-system prompt): every legitimate, public, unique
// page indexes. Exclusions are only for private / draft / duplicate /
// removed / genuinely-empty / restricted (licensing) pages. A missing
// optional field — price, floor plans, occupancy, image, deposit —
// NEVER individually triggers noindex; it lands the project in the
// content-improvement queue instead (lib/seo-queues.ts). Sold-out and
// cancelled projects stay indexable. MLS/rental surfaces stay
// restricted/noindex until IDX indexing permission is confirmed.
//
// History / root cause of the 1,677 -> 45 project-sitemap collapse:
// the SEO round-2 "Truth-7" gate (live Dec 21, 2026) required 4 of 7
// key facts before a project could index, which excluded 1,972 of
// 2,017 projects. Index-everything removed that gate the same day;
// this module keeps it removed permanently and makes every remaining
// exclusion explicit, reasoned and regression-tested.
//
// /truth/{slug} canonicalises to /projects/{slug} and sets its own
// noindex,follow there — evaluatePathIndexing() reports it DUPLICATE.
import { buildTruthSheet, type TruthRow } from './truth-sheet';

export type IndexingStatus =
  | 'INDEXABLE'
  | 'NEEDS_CONTENT'
  | 'DUPLICATE'
  | 'PRIVATE'
  | 'DRAFT'
  | 'RESTRICTED'
  | 'REMOVED'
  | 'TEMPORARY_ERROR';

export interface IndexabilityRow extends TruthRow {
  slug?: string | null;
  title?: string | null;
  city?: string | null;
  neighborhood?: string | null;
  address_text?: string | null;
  property_type?: string | null;
  price_text?: string | null;
  beds_text?: string | null;
  sqft_text?: string | null;
  image_url?: string | null;
  description?: string | null;
  selling_status?: string | null;
  /** Optional publication controls — absent on today's catalogue rows,
   *  which are all published. Honoured the moment they exist. */
  publication_status?: string | null;
  visibility?: string | null;
  is_private?: boolean | null;
  is_draft?: boolean | null;
  restricted?: boolean | null;
  removed_at?: string | null;
  duplicate_of_slug?: string | null;
  canonical_slug?: string | null;
  source_type?: string | null;
}

export interface ProjectIndexingDecision {
  status: IndexingStatus;
  /** True only for INDEXABLE. Drives robots meta + sitemap inclusion. */
  indexable: boolean;
  inSitemap: boolean;
  robots: { index: boolean; follow: true };
  /** Human-readable explanation of exactly why this status was assigned. */
  reason: string;
  /** Verified-information gaps for the content queue (never invented). */
  missing: string[];
  /** 0–100 share of checked buyer fields present on file. */
  completeness: number;
  /** Truth Sheet key facts on file, 0–7. Reporting only, not a gate. */
  factScore: number;
  canonicalPath: string | null;
}

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const hasList = (v: unknown): boolean =>
  Array.isArray(v) && v.some((x) => typeof x === 'string' && x.trim().length > 0);
const isPlaceholderPrice = (v: string): boolean =>
  !v || /contact for pricing|price tba|tbd|coming soon/i.test(v);

/** Buyer-information fields checked for completeness / content queue. */
export function projectMissingFields(
  row: IndexabilityRow,
  opts: { floorPlanCount?: number | null } = {},
): string[] {
  const sheet = buildTruthSheet(row);
  const occupancy = sheet.fields.find((f) => f.key === 'occupancy');
  const checks: [string, boolean][] = [
    ['project name', text(row.title).length > 0],
    ['builder/developer', text(row.developer).length > 0],
    ['city/location', text(row.city).length > 0],
    ['neighbourhood or address', text(row.neighborhood).length > 0 || text(row.address_text).length > 0],
    ['property type', text(row.property_type).length > 0],
    ['pricing', !isPlaceholderPrice(text(row.price_text))],
    ['deposit structure', sheet.depositPlans.length > 0 || hasList(row.deposit_list)],
    ['occupancy/completion', occupancy?.state === 'on_file'],
    ['beds', text(row.beds_text).length > 0],
    ['square footage', text(row.sqft_text).length > 0],
    ['image', text(row.image_url).length > 0],
    ['description/highlights', text(row.description).length > 0 || hasList(row.highlights) || hasList(row.facts_list)],
  ];
  // Floor plans only count as "missing" when the caller actually
  // checked project_units — unknown is not the same as absent.
  if (opts.floorPlanCount != null) {
    checks.push(['floor plans', opts.floorPlanCount > 0]);
  }
  return checks.filter(([, present]) => !present).map(([name]) => name);
}

/**
 * The one eligibility decision for a project row. Pure and
 * deterministic: same row in, same decision out, so metadata,
 * sitemap and admin can never disagree.
 */
export function evaluateProjectIndexing(
  row: IndexabilityRow,
  opts: {
    /** Set when another row already owns this slug/canonical URL. */
    duplicateOfSlug?: string | null;
    /** This row is an extra copy of a slug another row already owns. */
    isDuplicateRow?: boolean;
    floorPlanCount?: number | null;
    /** The catalogue read failed — never treat that as deletion. */
    temporaryError?: boolean;
  } = {},
): ProjectIndexingDecision {
  const slug = text(row.slug);
  const canonicalPath = slug ? `/projects/${slug}` : null;
  const missing = projectMissingFields(row, opts);
  const totalChecked = 12 + (opts.floorPlanCount != null ? 1 : 0);
  const base = {
    missing,
    completeness: Math.round(((totalChecked - missing.length) / totalChecked) * 100),
    factScore: buildTruthSheet(row).knownCount,
    canonicalPath,
  };
  const decide = (
    status: IndexingStatus,
    reason: string,
  ): ProjectIndexingDecision => {
    const indexable = status === 'INDEXABLE';
    return {
      ...base,
      status,
      indexable,
      inSitemap: indexable && canonicalPath !== null,
      robots: { index: indexable, follow: true },
      reason,
    };
  };

  if (opts.temporaryError) {
    return decide(
      'TEMPORARY_ERROR',
      'Catalogue read failed; eligibility unknown. Keep last-known-good sitemap — a timeout is not proof of deletion.',
    );
  }
  const pub = text(row.publication_status).toLowerCase();
  const selling = text(row.selling_status).toLowerCase();
  if (row.removed_at || pub === 'removed' || pub === 'deleted' || selling === 'removed') {
    return decide('REMOVED', 'Project record is removed/deleted; page must not index.');
  }
  if (row.is_private || text(row.visibility).toLowerCase() === 'private' || pub === 'private') {
    return decide('PRIVATE', 'Project is marked private; never index or list in sitemaps.');
  }
  if (row.is_draft || ['draft', 'unpublished', 'pending_review', 'pending'].includes(pub)) {
    return decide('DRAFT', `Publication status "${pub || 'draft'}" is not published yet.`);
  }
  if (
    row.restricted ||
    pub === 'restricted' ||
    /^(mls|idx|vow|proptx)/i.test(text(row.source_type))
  ) {
    return decide(
      'RESTRICTED',
      'Licensing-restricted source (MLS/IDX/VOW); indexing permission not confirmed — keep noindex.',
    );
  }
  if (opts.isDuplicateRow) {
    return decide('DUPLICATE', `Extra catalogue row for slug "${slug}"; the canonical row owns /projects/${slug}.`);
  }
  const duplicateOf = text(opts.duplicateOfSlug) || text(row.duplicate_of_slug);
  const canonicalSlug = text(row.canonical_slug);
  if (duplicateOf && duplicateOf !== slug) {
    return decide('DUPLICATE', `Duplicate of /projects/${duplicateOf}; canonical points there.`);
  }
  if (canonicalSlug && slug && canonicalSlug !== slug) {
    return decide('DUPLICATE', `Canonical slug is ${canonicalSlug}; this URL is a duplicate.`);
  }
  // Genuinely empty shell only: no name AND no buyer information at
  // all. Anything with a name or any real fact indexes (Sam, Dec 21).
  const hasAnyFact =
    text(row.title).length > 0 ||
    text(row.city).length > 0 ||
    text(row.developer).length > 0 ||
    !isPlaceholderPrice(text(row.price_text)) ||
    text(row.address_text).length > 0 ||
    text(row.image_url).length > 0 ||
    hasList(row.highlights) ||
    hasList(row.facts_list);
  if (!hasAnyFact) {
    return decide(
      'NEEDS_CONTENT',
      'Genuinely empty record: no name, builder, city, price, address, image or highlights on file. Excluded until real information exists — never invent it.',
    );
  }
  // No slug: the rendered page still indexes (the route owns the URL),
  // but it cannot be sitemap-listed until the slug is set (inSitemap
  // is false above because canonicalPath is null).
  return decide(
    'INDEXABLE',
    (missing.length
      ? `Legitimate public project; indexes now. Content queue: missing ${missing.join(', ')} (missing optional fields never block indexing).`
      : 'Legitimate public project with complete buyer information on file.') +
      (slug ? '' : ' No slug on file, so it is not sitemap-listed yet.'),
  );
}

/** No minimum facts gate (kept for reporting compatibility). */
export const PROJECT_INDEX_MIN_FACTS = 0;

/** Truth Sheet key facts on file, 0–7. Reporting only, not a gate. */
export function projectFactScore(row: IndexabilityRow): number {
  return buildTruthSheet(row).knownCount;
}

/** Delegates to the centralized decision — no separate rule. */
export function isProjectIndexable(row: IndexabilityRow): boolean {
  return evaluateProjectIndexing(row).indexable;
}

/** Robots value for project pages, from the centralized decision. */
export function projectRobots(row: IndexabilityRow): { index: boolean; follow: true } {
  return evaluateProjectIndexing(row).robots;
}

// Status helper for reporting/labelling only — sold-out/cancelled
// projects stay indexable and in the sitemap like every other project.
export function isSoldOutOrCancelled(row: IndexabilityRow): boolean {
  return /sold out|cancelled/i.test(row.selling_status || '');
}

// ---------------------------------------------------------------------------
// Path-level eligibility for non-project surfaces (same status vocabulary).
// Used by SEO health checks, admin reporting and regression tests so the
// private/restricted map lives in exactly one place. app/robots.ts keeps
// its own crawl-disallow list (crawl blocking != indexing decision: public
// noindex pages must stay crawlable so crawlers can read the directive).
// ---------------------------------------------------------------------------

const PRIVATE_PREFIXES = [
  '/api/', '/admin', '/crm', '/my/', '/my-findle', '/my-portal', '/my-move',
  '/messages', '/agents/workspace', '/futuristic-admin-crm', '/intake',
  '/auth', '/shared', '/portal', '/sign-in', '/shortlist', '/mls/sold',
] as const;

// MLS-derived surfaces: noindex until PropTx IDX indexing permission is
// confirmed in writing (Dec 21, 2026 — unclear, so unchanged).
const RESTRICTED_PREFIXES = [
  '/mls', '/rentals', '/foreclosures', '/open-houses', '/my-listings',
] as const;

export interface PathIndexingDecision {
  status: IndexingStatus;
  indexable: boolean;
  inSitemap: boolean;
  reason: string;
}

export function evaluatePathIndexing(pathname: string): PathIndexingDecision {
  const path = (pathname.split('?')[0] || '/').replace(/\/$/, '') || '/';
  const decide = (status: IndexingStatus, reason: string): PathIndexingDecision => ({
    status,
    indexable: status === 'INDEXABLE',
    inSitemap: status === 'INDEXABLE',
    reason,
  });
  if (path.startsWith('/truth/')) {
    return decide('DUPLICATE', 'Truth Sheet canonicalises to the project page; noindex,follow by design.');
  }
  if (path.startsWith('/m/')) {
    return decide('DRAFT', 'Draft marketing page; noindex until published as a real page.');
  }
  for (const prefix of PRIVATE_PREFIXES) {
    const bare = prefix.replace(/\/$/, '');
    if (path === bare || path.startsWith(`${bare}/`)) {
      return decide('PRIVATE', `Private/account surface (${prefix}); gated and never indexed.`);
    }
  }
  for (const prefix of RESTRICTED_PREFIXES) {
    if (path === prefix || path.startsWith(`${prefix}/`)) {
      return decide('RESTRICTED', 'MLS-derived surface; IDX indexing permission unconfirmed — keep noindex, out of sitemaps.');
    }
  }
  return decide('INDEXABLE', 'Legitimate public page; index,follow and sitemap-listed.');
}
