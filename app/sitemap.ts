import type { MetadataRoute } from "next";
import { createClient } from "@supabase/supabase-js";
import { canonicalCitySlug } from "../lib/city-slugs";
import { C3_CITY_SLUGS } from "../lib/city-content";
import { fetchLocalSeoIndex } from "../lib/local-seo";
import { ANSWER_PAGES, fetchAnswerCards } from "../lib/answer-pages";
import { LANDINGS } from "../lib/seo-phase2";
import {
  CURATED_BUILDER_SLUGS,
  builderSlug,
  isJointVentureCredit,
} from "../lib/builder-pages";
import { canonicalDeveloperName, developerKey } from "../lib/developer-aliases";
import { BLOG_SLUG_OVERRIDES } from "../lib/blog";
import {
  canonicalAgentHandle,
  canonicalProjectSlug,
  canonicalSitemapUrl,
} from "../lib/sitemap-canonical";
import { evaluateProjectIndexing } from "../lib/project-indexability";
import { evaluateAgentProfileIndexing } from "../lib/indexing-eligibility";
import {
  resolveSitemapPart,
  type SitemapPart,
  type SitemapSnapshotEntry,
} from "../lib/sitemap-snapshot";

const siteUrl = "https://www.findle.global";

// Sitemap index (public/sitemap.xml, the URL robots.txt advertises) ->
// eight sub-sitemaps via generateSitemaps — /sitemap/<id>.xml each part.
// Next 16 does NOT auto-generate the index, so it lives as a static file
// in public/sitemap.xml; keep its entries in sync if an id is ever added
// or renamed.
//
// Index-everything (Sam, Dec 21, 2026): every public page is listed —
// every published project (incl. sold-out/cancelled), every city hub and
// every city filter combo that renders, every landing/answer/builder/
// guide/blog/tool/page. Deliberately NOT listed: /truth/* (canonicalises
// to the project page), MLS-derived surfaces (/mls, /rentals,
// /foreclosures, /open-houses, /my-listings — noindex under the PropTx
// IDX agreement, indexing permission unclear), private/app routes
// (/admin, /crm, /my-*, /agents/workspace, /portal, auth, token links),
// query/filter states, and redirecting URLs (e.g. /marketInsights,
// /inquire, /cinematic). Each URL appears in exactly one part.
//
// lastmod is always a real date, never `new Date()`: static routes keep
// their content-change dates, project/city/builder entries use row
// created_at (the only per-row timestamp c21_portal_listings carries),
// blog entries published_at, agent profiles created_at. Surfaces that
// first became indexable in the Dec 21, 2026 index-everything change
// carry "2026-12-21" (their robots/content changed that day).
//
// SEO indexing system (Dec 21, 2026): project inclusion is decided by
// the centralized evaluateProjectIndexing() — the same function behind
// project-page robots meta and the admin dashboard, so sitemap and
// metadata can never disagree. Every part is served through the
// last-known-good guard (lib/sitemap-snapshot.ts): a DB failure, an
// empty result, or a >=20% shrink serves the validated snapshot
// instead of a silently reduced sitemap (override for documented
// intentional removals: SEO_ALLOW_SITEMAP_SHRINK=1). Parts are far
// below the 50,000-URL protocol limit today (largest: projects
// ~2,017); lib/seo-regression.ts chunkSitemapEntries + the health
// check's 40,000 warning cover splitting before the limit is reached.
//
// force-dynamic (P1 fix 2026-11-22): a sitemap route is cached by
// default, so sub-sitemaps only refreshed on deploy and new projects
// went missing. With force-dynamic every request re-reads the live
// table, so tracker inserts appear without a deploy.
export const dynamic = "force-dynamic";
export async function generateSitemaps() {
  return [
    { id: "projects" },
    { id: "cities" },
    { id: "landings" },
    { id: "developers" },
    { id: "guides" },
    { id: "blog" },
    { id: "tools" },
    { id: "pages" },
  ];
}

type Route = { path: string; lastModified: string };

// ---------------------------------------------------------------------------
// Static route sets (dynamic sets are built from the catalogue below)
// ---------------------------------------------------------------------------

const pageRoutes: Route[] = [
  { path: "/", lastModified: "2026-12-14" },
  { path: "/directory", lastModified: "2026-11-05" },
  { path: "/cities", lastModified: "2026-12-21" },
  { path: "/about", lastModified: "2026-11-03" },
  { path: "/contact", lastModified: "2026-12-01" },
  { path: "/faq", lastModified: "2026-12-01" },
  { path: "/partner", lastModified: "2026-12-01" },
  { path: "/privacy", lastModified: "2026-12-20" },
  { path: "/terms", lastModified: "2026-11-25" },
  { path: "/book", lastModified: "2026-12-15" },
  { path: "/list-rental", lastModified: "2026-12-21" },
  { path: "/talk-to-sam", lastModified: "2026-12-01" },
  { path: "/wahi-alternative", lastModified: "2026-12-14" },
  { path: "/pricing", lastModified: "2026-12-21" },
  { path: "/providers", lastModified: "2026-12-21" },
  { path: "/methodology", lastModified: "2026-12-21" },
  { path: "/agents", lastModified: "2026-12-21" },
  { path: "/agents/signup", lastModified: "2026-12-21" },
  { path: "/agents/leaderboard", lastModified: "2026-12-21" },
  { path: "/agents/mentoring", lastModified: "2026-12-25" },
  { path: "/agents/sam-sharma", lastModified: "2026-12-21" },
  { path: "/five-oaks", lastModified: "2026-12-21" },
  { path: "/research", lastModified: "2026-12-25" },
  { path: "/research/ontario-deposit-tracker", lastModified: "2026-11-06" },
  { path: "/research/ontario-price-ranges", lastModified: "2026-11-06" },
  { path: "/case-studies", lastModified: "2026-11-06" },
  { path: "/case-studies/same-price-different-cash", lastModified: "2026-11-06" },
  { path: "/case-studies/incentive-vs-total-cost", lastModified: "2026-11-06" },
];

const toolRoutes: Route[] = [
  { path: "/finance", lastModified: "2026-12-12" },
  { path: "/finance/monthly-payment", lastModified: "2026-12-21" },
  { path: "/finance/affordability", lastModified: "2026-12-21" },
  { path: "/finance/land-transfer-tax", lastModified: "2026-12-21" },
  { path: "/finance/minimum-down-payment", lastModified: "2026-12-21" },
  { path: "/finance/cmhc-insurance", lastModified: "2026-12-21" },
  { path: "/finance/mortgages", lastModified: "2026-12-12" },
  { path: "/finance/nidhi", lastModified: "2026-12-12" },
  { path: "/finance/investment-snapshot", lastModified: "2026-12-21" },
  { path: "/finance/readiness", lastModified: "2026-12-21" },
  { path: "/finance/test-my-purchase", lastModified: "2026-12-21" },
  { path: "/tools/price-change-tracker", lastModified: "2026-12-15" },
  { path: "/tools/new-launch-alerts", lastModified: "2026-12-15" },
  { path: "/tools/hst-rebate-calculator", lastModified: "2026-12-15" },
  { path: "/tools/deal-score", lastModified: "2026-12-15" },
  { path: "/tools/deposit-schedule", lastModified: "2026-12-01" },
  { path: "/tools/pre-construction-cash-needed", lastModified: "2026-12-01" },
  { path: "/tools/pre-construction-comparison", lastModified: "2026-12-01" },
  { path: "/tools/deposit-search", lastModified: "2026-12-21" },
  { path: "/ask", lastModified: "2026-12-21" },
  { path: "/compare", lastModified: "2026-12-21" },
  { path: "/decision", lastModified: "2026-12-14" },
  { path: "/check-a-builder-offer", lastModified: "2026-12-21" },
  { path: "/home-evaluation", lastModified: "2026-12-19" },
  { path: "/findle-score", lastModified: "2026-12-21" },
  { path: "/alerts", lastModified: "2026-12-21" },
  { path: "/specials", lastModified: "2026-12-21" },
];

const guideRoutes: Route[] = [
  { path: "/guide", lastModified: "2026-12-01" },
  { path: "/guides", lastModified: "2026-12-15" },
  { path: "/learn", lastModified: "2026-12-21" },
  { path: "/learn/assignment-sales-ontario", lastModified: "2026-12-21" },
  { path: "/learn/builder-due-diligence", lastModified: "2026-12-21" },
  { path: "/learn/freehold-vs-condo-townhouse", lastModified: "2026-12-21" },
  { path: "/learn/interim-occupancy-vs-final-closing", lastModified: "2026-12-21" },
  { path: "/learn/new-home-hst-rebates-ontario", lastModified: "2026-12-21" },
  { path: "/learn/pre-construction-buying-process-ontario", lastModified: "2026-12-21" },
  { path: "/learn/pre-construction-closing-costs-ontario", lastModified: "2026-12-21" },
  { path: "/learn/pre-construction-delays-checklist", lastModified: "2026-12-21" },
  { path: "/learn/pre-construction-deposit-schedules", lastModified: "2026-12-21" },
  { path: "/learn/reading-floor-plans", lastModified: "2026-12-21" },
];

// Root search-intent landings: the 12 lib/seo-phase2 definitions plus
// the Brampton best-of page (its own route, not a LANDINGS entry).
const landingRoutes: Route[] = [
  ...LANDINGS.map((def) => ({ path: `/${def.slug}`, lastModified: "2026-12-21" })),
  { path: "/best-pre-construction-homes-brampton", lastModified: "2026-12-21" },
  { path: "/pre-construction/condos", lastModified: "2026-11-30" },
  { path: "/pre-construction/townhomes", lastModified: "2026-11-30" },
  // All four answer pages, ungated (Dec 21, 2026). The two that were
  // already listed keep their Dec 14 date; the two newly listed carry
  // the Dec 21 index-everything date.
  // Answer pages join dynamically in landingEntries(): only those
  // with >=3 verified matches are listed (thin answers are noindex
  // in their metadata — same threshold, never listed + noindex).
];

const blogRoutes: Route[] = [
  { path: "/blogs", lastModified: "2026-11-03" },
  { path: "/blogs/is-pre-construction-worth-it-2026", lastModified: "2026-10-28" },
  { path: "/blogs/best-cities-in-ontario-for-real-estate-investment-2026", lastModified: "2026-10-28" },
  { path: "/blogs/how-to-qualify-for-a-preconstruction-property-loan-in-canada-2026", lastModified: "2026-10-28" },
];

// Curated static builder profiles (app/developers/<slug>/), listed
// alongside the dynamic profiles enumerated from the catalogue.
const curatedDeveloperRoutes: Route[] = [
  { path: "/developers", lastModified: "2026-12-21" },
  { path: "/builders/featured", lastModified: "2026-12-21" },
  ...[...CURATED_BUILDER_SLUGS]
    .sort()
    .map((slug) => ({ path: `/developers/${slug}`, lastModified: "2026-12-21" })),
];

// Fallback city hubs, served only if the catalogue read fails: the four
// curated collections with their own content sections.
const fallbackCityRoutes: Route[] = [
  { path: "/cities/brampton", lastModified: "2026-11-22" },
  { path: "/cities/mississauga", lastModified: "2026-11-30" },
  { path: "/cities/oakville", lastModified: "2026-11-30" },
  { path: "/cities/toronto", lastModified: "2026-11-30" },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function staticEntries(routes: Route[]): MetadataRoute.Sitemap {
  return routes.map((r) => ({
    // Root entry matches the served homepage canonical (Next strips the
    // trailing slash) — one consistent URL form.
    url: r.path === "/" ? siteUrl : `${siteUrl}${r.path}`,
    lastModified: new Date(r.lastModified),
  }));
}

/** Dedupe by URL, keeping the newest lastmod. */
function dedupe(entries: MetadataRoute.Sitemap): MetadataRoute.Sitemap {
  const byUrl = new Map<string, MetadataRoute.Sitemap[number]>();
  for (const entry of entries) {
    const existing = byUrl.get(entry.url);
    const ts = entry.lastModified ? new Date(entry.lastModified).getTime() : 0;
    const existingTs = existing?.lastModified
      ? new Date(existing.lastModified).getTime()
      : -1;
    if (!existing || ts > existingTs) byUrl.set(entry.url, entry);
  }
  return [...byUrl.values()];
}

/**
 * URL-safe form of a stored slug, or null when it can never be a path
 * segment (empty, or carrying `?`/`#`/whitespace/`/`). Non-ASCII slugs
 * are percent-encoded rather than dropped — the route decodes the
 * param back to the stored slug, so the page still resolves.
 */
function slugPathSegment(slug: string): string | null {
  const trimmed = slug.trim();
  if (!trimmed || /[\s/?#]/.test(trimmed)) return null;
  return encodeURIComponent(trimmed);
}

function supabaseClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "placeholder-anon-key",
  );
}

interface CatalogueRow {
  slug: string | null;
  city: string | null;
  developer: string | null;
  created_at: string | null;
  // Buyer-information fields the centralized eligibility decision
  // reads (same proven column set as /api/admin/seo).
  title: string | null;
  price_text: string | null;
  beds_text: string | null;
  sqft_text: string | null;
  image_url: string | null;
  selling_status: string | null;
  neighborhood: string | null;
  deposit_list: string[] | null;
  highlights: string[] | null;
  incentives_list: string[] | null;
  price_basis: string | null;
  address_text: string | null;
}

/**
 * The one catalogue read every dynamic part shares: the whole
 * c21_portal_listings table, paged 1,000 at a time in a stable order
 * (created_at desc, id tiebreak) so paging can neither skip nor repeat
 * rows. Throws on a read error so callers serve their static fallback
 * instead of a silently truncated sitemap.
 */
async function fetchCatalogue(): Promise<CatalogueRow[]> {
  const supabase = supabaseClient();
  const rows: CatalogueRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("c21_portal_listings")
      .select("slug, city, developer, created_at, title, price_text, beds_text, sqft_text, image_url, selling_status, neighborhood, deposit_list, highlights, incentives_list, price_basis, address_text")
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, from + 999);
    if (error) throw error;
    if (!data?.length) break;
    rows.push(...(data as CatalogueRow[]));
    if (data.length < 1000) break;
  }
  return rows;
}

const dateOnly = (ts: string | null | undefined, fallback: string): string =>
  ts ? String(ts).slice(0, 10) : fallback;

// ---------------------------------------------------------------------------
// Dynamic parts
// ---------------------------------------------------------------------------

/** Every INDEXABLE project per the centralized decision (sold-out and
 *  cancelled included — Sam, Dec 21, 2026). Extra rows sharing a slug
 *  are DUPLICATE; only genuinely empty/private/draft/restricted rows
 *  are excluded, each with a reason in the admin dashboard. Rows arrive
 *  newest-first, so the first row per slug owns the canonical URL. */
function projectEntries(rows: CatalogueRow[]): MetadataRoute.Sitemap {
  const seen = new Set<string>();
  const latest = new Map<string, string>();
  for (const row of rows) {
    if (!row.slug) continue;
    // Dec 22, 2026 audit: retired duplicate slugs (e.g.
    // northgate-trails-ajax) redirect to the canonical project URL;
    // the sitemap lists the canonical URL only, deduped below.
    const segment = slugPathSegment(canonicalProjectSlug(row.slug.trim()));
    if (!segment) continue;
    const isDuplicateRow = seen.has(segment);
    seen.add(segment);
    const decision = evaluateProjectIndexing(row, { isDuplicateRow });
    if (!decision.inSitemap) continue;
    const ts = dateOnly(row.created_at, "2026-11-04");
    if (!latest.has(segment) || ts > (latest.get(segment) as string)) {
      latest.set(segment, ts);
    }
  }
  return [...latest.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([segment, ts]) => ({
      url: `${siteUrl}/projects/${segment}`,
      lastModified: new Date(ts),
    }));
}

/**
 * Every city hub (any canonical city with >= 1 project, all provinces)
 * plus every city filter page with >= 1 matching project. The filter
 * set is lib/local-seo's `eligible` list (existence-only since the
 * Dec 21, 2026 index-everything change removed the >=6 gate).
 * 0-match combos still render index,follow if visited, but are not
 * sitemap-listed: all 120 known combos x every indexed city would be
 * ~15,000 mostly-empty doorway URLs, far beyond the ~361 city/filter
 * URLs Sam scoped. Unknown combos and cities outside the index
 * (incl. Alberta) 404 there, so they are never emitted. Hubs come from the full catalogue because the hub
 * route resolves any city with rows, even one the local-SEO index
 * (first-1,000-rows read) does not contain.
 */
async function cityEntries(rows: CatalogueRow[]): Promise<MetadataRoute.Sitemap> {
  const latest = new Map<string, string>();
  for (const row of rows) {
    const city = String(row.city || "").trim();
    if (!city) continue;
    const slug = canonicalCitySlug(city);
    if (!slugPathSegment(slug)) continue;
    const ts = dateOnly(row.created_at, "2026-11-04");
    if (!latest.has(slug) || ts > (latest.get(slug) as string)) {
      latest.set(slug, ts);
    }
  }
  // C3 (Phase C, 2026-12-01): the top-15 cities got new copy + template
  // on Dec 1. Market Pulse (Dec 13, 2026): every city page gained the
  // dated snapshot section. Both floor the hub lastmod.
  for (const [slug, ts] of latest) {
    let floored = ts;
    if (C3_CITY_SLUGS.has(slug) && floored < "2026-12-01") floored = "2026-12-01";
    if (floored < "2026-12-13") floored = "2026-12-13";
    latest.set(slug, floored);
  }
  const entries: MetadataRoute.Sitemap = [...latest.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([slug, ts]) => ({
      url: `${siteUrl}/cities/${slugPathSegment(slug)}`,
      lastModified: new Date(ts),
    }));

  try {
    const index = await fetchLocalSeoIndex();
    const landings = [...index.eligible].sort((a, b) =>
      a.href.localeCompare(b.href),
    );
    for (const landing of landings) {
      // Newest matching project's created_at (active + pipeline cards),
      // floored at the Dec 21, 2026 index-everything change that made
      // below-threshold combos indexable.
      let ts = "2026-12-21";
      for (const card of [...landing.cards, ...landing.pipelineCards]) {
        const cardDate = dateOnly(card.createdAt, "");
        if (cardDate > ts) ts = cardDate;
      }
      entries.push({ url: `${siteUrl}${landing.href}`, lastModified: new Date(ts) });
    }
  } catch {
    // Hub entries still serve if the landing index read fails.
  }
  return dedupe(entries);
}

// Placeholder / non-identity developer strings never get a profile.
// Mirrors lib/builder-pages.ts (not exported there); keep in sync.
const PLACEHOLDER_BUILDER_KEYS = new Set([
  "multiple builders", "not specified", "unknown", "tbd", "various",
  "various builders", "builder", "developer", "n a", "na", "none",
]);
// Curated-profile identities under variant names must not spawn a
// duplicate dynamic profile. Mirrors lib/builder-pages.ts; keep in sync.
const CURATED_BUILDER_NAME_PREFIXES = [
  "arista", "bosseini", "branthaven", "cachet", "caivan", "castleridge",
  "countrywide", "country wide", "empire", "fernbrook", "fernbook",
  "fusion", "great gulf", "hallett", "losani", "mattamy", "minto",
  "primont", "reid s heritage", "reids heritage", "remington", "solmar",
  "tridel", "trinity point", "yorkwood",
];

/**
 * Hub + every builder profile, ungated (Sam, Dec 21, 2026): the
 * lib/builder-pages groupBuilders identity rules (reviewed aliases,
 * no joint-venture credits, no placeholders, no curated duplicates,
 * slug collisions drop both) without its >= 3-project gate, replicated
 * here so the sitemap enumerates every profile the ungated route
 * serves. Curated static profiles join from curatedDeveloperRoutes.
 */
function developerEntries(rows: CatalogueRow[]): MetadataRoute.Sitemap {
  const byName = new Map<string, CatalogueRow[]>();
  for (const row of rows) {
    const raw = (row.developer ?? "").trim();
    if (!raw || isJointVentureCredit(raw)) continue;
    const name = canonicalDeveloperName(raw);
    if (!name || name.length < 3 || isJointVentureCredit(name)) continue;
    const key = developerKey(name);
    if (PLACEHOLDER_BUILDER_KEYS.has(key)) continue;
    if (
      CURATED_BUILDER_NAME_PREFIXES.some(
        (pre) => key === pre || key.startsWith(`${pre} `),
      )
    ) {
      continue;
    }
    const list = byName.get(name) ?? [];
    list.push(row);
    byName.set(name, list);
  }
  const slugOwners = new Map<string, string[]>();
  for (const name of byName.keys()) {
    const slug = builderSlug(name);
    slugOwners.set(slug, [...(slugOwners.get(slug) ?? []), name]);
  }
  const entries = staticEntries(curatedDeveloperRoutes);
  for (const [name, list] of [...byName.entries()].sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    const slug = builderSlug(name);
    if (!slug || CURATED_BUILDER_SLUGS.has(slug)) continue;
    if ((slugOwners.get(slug) ?? []).length > 1) continue;
    let ts = "2026-12-21";
    for (const row of list) {
      const rowDate = dateOnly(row.created_at, "");
      if (rowDate > ts) ts = rowDate;
    }
    entries.push({ url: `${siteUrl}/developers/${slug}`, lastModified: new Date(ts) });
  }
  return dedupe(entries);
}

/** Blog hub + static posts + every published DB post (slug overrides
 *  applied, so the listed URL is the canonical one). */
async function blogEntries(): Promise<MetadataRoute.Sitemap> {
  const entries = staticEntries(blogRoutes);
  try {
    const { data, error } = await supabaseClient()
      .from("blog_posts")
      .select("slug, published_at")
      .eq("status", "published")
      .order("published_at", { ascending: false })
      .limit(500);
    if (error) throw error;
    for (const row of data || []) {
      if (!row.slug) continue;
      const segment = slugPathSegment(
        BLOG_SLUG_OVERRIDES[row.slug]?.slug ?? row.slug,
      );
      if (!segment) continue;
      entries.push({
        url: `${siteUrl}/blogs/${segment}`,
        lastModified: row.published_at
          ? new Date(row.published_at)
          : new Date("2026-11-24"),
      });
    }
  } catch {
    // Static blog routes still serve if the DB read fails.
  }
  return dedupe(entries);
}

// Handles that are static /agents/* segments, never profile URLs.
const RESERVED_AGENT_HANDLES = new Set([
  "signup", "leaderboard", "login", "mentions", "messages", "studio",
  "workspace", "unsubscribe", "sam-sharma",
]);

/** Static pages + every public (status = 'active') agent profile from
 *  agent_profiles. Pending/suspended profiles are not public. */
async function pageEntries(): Promise<MetadataRoute.Sitemap> {
  const entries = staticEntries(pageRoutes);
  try {
    const { data, error } = await supabaseClient()
      .from("agent_profiles")
      .select("handle, created_at, display_name, brokerage, bio, tagline, avatar_url, status")
      .eq("status", "active")
      .order("handle", { ascending: true })
      .limit(1000);
    if (error) throw error;
    for (const row of data || []) {
      // Dec 22, 2026 audit: the samsharma handle 301s to sam-sharma
      // (already a static page route); canonicalise so the sitemap
      // lists only /agents/sam-sharma, deduped below.
      const handle = canonicalAgentHandle(
        String(row.handle || "").trim().toLowerCase(),
      );
      if (!handle || RESERVED_AGENT_HANDLES.has(handle)) continue;
      // Centralized eligibility (Dec 25, 2026): the same decision
      // behind profile-page robots meta. Empty/incomplete profiles
      // are noindex AND unlisted — never one without the other
      // (Dec 24, 2026 GSC noindex warning root cause).
      if (!evaluateAgentProfileIndexing({ ...row, handle }).inSitemap) continue;
      const segment = slugPathSegment(handle);
      if (!segment) continue;
      entries.push({
        url: `${siteUrl}/agents/${segment}`,
        lastModified: new Date(dateOnly(row.created_at, "2026-12-21")),
      });
    }
  } catch {
    // Static pages still serve if the DB read fails.
  }
  return dedupe(entries);
}

// ---------------------------------------------------------------------------

function toSnapshotEntries(
  entries: MetadataRoute.Sitemap,
): SitemapSnapshotEntry[] {
  return entries.map((e) => ({
    url: e.url,
    lastModified: e.lastModified
      ? new Date(e.lastModified).toISOString().slice(0, 10)
      : "2026-12-21",
  }));
}

function fromSnapshotEntries(
  entries: SitemapSnapshotEntry[],
): MetadataRoute.Sitemap {
  return entries.map((e) => ({
    url: e.url,
    lastModified: new Date(e.lastModified),
  }));
}

async function freshPart(id: SitemapPart): Promise<MetadataRoute.Sitemap> {
  switch (id) {
    case "landings": {
      const entries = staticEntries(landingRoutes);
      for (const def of ANSWER_PAGES) {
        try {
          const cards = await fetchAnswerCards(def.slug);
          if (cards.length >= 3) {
            entries.push({
              url: `${siteUrl}/answers/${def.slug}`,
              lastModified: new Date(
                def.slug === "brampton-townhome-deposit-schedules" ||
                def.slug === "oakville-3-bedroom-under-1-1m"
                  ? "2026-12-14" : "2026-12-25"),
            });
          }
        } catch { /* unlisted until verified */ }
      }
      return dedupe(entries);
    }
    case "guides":
      return dedupe(staticEntries(guideRoutes));
    case "tools":
      return dedupe(staticEntries(toolRoutes));
    case "blog":
      return blogEntries();
    case "pages":
      return pageEntries();
    case "projects":
    case "cities":
    case "developers": {
      // Throws on catalogue failure so the last-known-good guard
      // serves the snapshot — never an empty/reduced sitemap.
      const rows = await fetchCatalogue();
      if (id === "projects") return projectEntries(rows);
      if (id === "developers") return developerEntries(rows);
      if (rows.length === 0) return staticEntries(fallbackCityRoutes);
      return cityEntries(rows);
    }
  }
}

export default async function sitemap(props: {
  id: Promise<string>;
}): Promise<MetadataRoute.Sitemap> {
  const id = await props.id;
  const parts: SitemapPart[] = [
    "projects", "cities", "landings", "developers",
    "guides", "blog", "tools", "pages",
  ];
  if (!parts.includes(id as SitemapPart)) return [];
  const part = id as SitemapPart;
  let fresh: SitemapSnapshotEntry[] | null = null;
  try {
    // Bounded generation: a hung catalogue read must fall back to the
    // last-known-good snapshot, never hang the sitemap (or CI's
    // regression gate) indefinitely.
    const entries = await Promise.race([
      freshPart(part),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('sitemap generation timeout')), 25_000),
      ),
    ]);
    fresh = toSnapshotEntries(entries);
  } catch {
    fresh = null;
  }
  const resolved = resolveSitemapPart(part, fresh);
  // Canonical-only safety net: whichever source served (fresh or the
  // committed last-known-good snapshot, which still carries retired
  // slugs), redirecting URLs are rewritten to their canonical form
  // and deduped (Dec 22, 2026 broken-link audit).
  return dedupe(
    fromSnapshotEntries(resolved.entries).map((entry) => ({
      ...entry,
      url: canonicalSitemapUrl(entry.url),
    })),
  );
}
