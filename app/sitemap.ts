import type { MetadataRoute } from "next";
import { createClient } from "@supabase/supabase-js";
import { canonicalCitySlug } from "../lib/city-slugs";
import { C3_CITY_SLUGS } from "../lib/city-content";
import { fetchLocalSeoIndex } from "../lib/local-seo";
import { isProjectIndexable, isSoldOutOrCancelled } from "../lib/project-indexability";
import { ANSWER_PAGES, fetchAnswerCards } from "../lib/answer-pages";
import { LANDINGS, SEO_PHASE2_MIN_PROJECTS, filterLandingRows, type LandingDef, type Phase2Row } from "../lib/seo-phase2";
import { depositStatedTotal } from "../lib/city-page";
import { groupBuilders } from "../lib/builder-pages";
import { BLOG_SLUG_OVERRIDES } from "../lib/blog";

const siteUrl = "https://www.findle.global";

// SEO Phase 1a (2026-11-07): sitemap index. The single dynamic sitemap is
// split into four sub-sitemaps (projects / pages / cities / blog) via
// generateSitemaps — /sitemap/<id>.xml each part. Next 16 does NOT
// auto-generate the index, so it lives as a static file in
// public/sitemap.xml (the URL robots.txt advertises); keep its four entries
// in sync if a sub-sitemap id is ever added or renamed. Static routes keep
// their content-change dates (approximate: last known major revision).
// Never use `new Date()` — every entry sharing one timestamp is
// meaningless to crawlers. Project/city entries use each row's created_at
// — the only per-row timestamp the listings table carries (no updated_at
// column exists); it is the best available lastmod, not a re-verification
// date.
//
// P1 fix 2026-11-22: force-dynamic. A sitemap route is cached by default
// (Next docs: cached unless it uses a request-time API or a dynamic
// config option), so the sub-sitemaps only refreshed when a deploy
// rebuilt them — projects added Nov 20–22 were missing entirely and the
// newest lastmod froze at 2026-11-19 (the last deploy). With
// force-dynamic every request re-reads the live table through the same
// Supabase query below, so tracker inserts appear without a deploy.
export const dynamic = "force-dynamic";
export async function generateSitemaps() {
  return [{ id: "projects" }, { id: "pages" }, { id: "cities" }, { id: "blog" }];
}

// Static public pages (not blog posts, not city views).
const pageRoutes: { path: string; lastModified: string }[] = [
  { path: "/", lastModified: "2026-12-14" },
  { path: "/about", lastModified: "2026-11-03" },
  // Dec 2, 2026: the cinematic page became the homepage (/) and
  // /cinematic 308-redirects there — no separate sitemap entry.
  // B5 (Phase B): /ask is noindexed and NOT in the sitemap.
  { path: "/contact", lastModified: "2026-12-01" },
  { path: "/directory", lastModified: "2026-11-05" },
  { path: "/cities", lastModified: "2026-12-21" },
  { path: "/faq", lastModified: "2026-12-01" },
  { path: "/book", lastModified: "2026-12-15" },
  { path: "/finance", lastModified: "2026-12-12" },
  // B5 (Phase B): /finance/test-my-purchase is noindexed (utility/test
  // page) and NOT in the sitemap — fixes the A2 acceptance failure.
  { path: "/finance/monthly-payment", lastModified: "2026-12-21" },
  { path: "/finance/affordability", lastModified: "2026-12-21" },
  { path: "/finance/land-transfer-tax", lastModified: "2026-12-21" },
  { path: "/finance/minimum-down-payment", lastModified: "2026-12-21" },
  { path: "/finance/cmhc-insurance", lastModified: "2026-12-21" },
  { path: "/finance/mortgages", lastModified: "2026-12-12" },
  { path: "/finance/nidhi", lastModified: "2026-12-12" },
  // Batch 2: indexable calculator that was missing from the sitemap.
  { path: "/finance/investment-snapshot", lastModified: "2026-12-21" },
  { path: "/guide", lastModified: "2026-12-01" },
  // B2 (Phase B): crawlable category pages.
  { path: "/pre-construction/condos", lastModified: "2026-11-30" },
  { path: "/pre-construction/townhomes", lastModified: "2026-11-30" },
  { path: "/partner", lastModified: "2026-12-01" },
  { path: "/privacy", lastModified: "2026-12-20" },
  { path: "/terms", lastModified: "2026-11-25" },
  { path: "/talk-to-sam", lastModified: "2026-12-01" },
  { path: "/answers/brampton-townhome-deposit-schedules", lastModified: "2026-12-14" },
  // Caledon + Mississauga answer pages are noindex until verified
  // inventory reaches 3 cards (app/answers/[slug]) — not listed here;
  // a noindex URL in the sitemap is a contradictory signal. Re-add
  // when they flip indexable.
  { path: "/answers/oakville-3-bedroom-under-1-1m", lastModified: "2026-12-14" },
  { path: "/wahi-alternative", lastModified: "2026-12-14" },
  // SEO/AI Phase 2 landings: NOT listed statically. Batch 2 (Dec 21,
  // 2026): the pages part below adds each landing ONLY when its live
  // match count clears the same >=6 gate that makes the page itself
  // indexable (lib/seo-phase2 SEO_PHASE2_MIN_PROJECTS), so a landing
  // that drops thin can never leave a noindex URL in the sitemap.
  { path: "/decision", lastModified: "2026-12-14" },
  { path: "/home-evaluation", lastModified: "2026-12-19" },
  // Batch 1: /specials is index,follow with self-canonical — list it.
  // /foreclosures is MLS-derived and now noindex,follow — NOT listed.
  { path: "/specials", lastModified: "2026-12-21" },
  // Batch 2: Findle Score methodology is indexable — list it.
  { path: "/findle-score", lastModified: "2026-12-21" },
  // /mls and /rentals are deliberately NOT in the sitemap: both carry
  // noindex meta under the PropTx IDX agreement (verified live Dec 14,
  // 2026). They stay crawlable via robots so the directive is readable.
  // SEO/AI Phase 3 (Dec 15, 2026, preview): data-hook tools + guides.
  // Tool capture is consent-only; alert sending gated (parked last).
  { path: "/tools/price-change-tracker", lastModified: "2026-12-15" },
  { path: "/tools/new-launch-alerts", lastModified: "2026-12-15" },
  { path: "/tools/hst-rebate-calculator", lastModified: "2026-12-15" },
  { path: "/tools/deal-score", lastModified: "2026-12-15" },
  { path: "/guides", lastModified: "2026-12-15" },
  { path: "/tools/deposit-schedule", lastModified: "2026-12-01" },
  { path: "/tools/pre-construction-cash-needed", lastModified: "2026-12-01" },
  { path: "/tools/pre-construction-comparison", lastModified: "2026-12-01" },
  { path: "/research/ontario-deposit-tracker", lastModified: "2026-11-06" },
  { path: "/research/ontario-price-ranges", lastModified: "2026-11-06" },
  { path: "/case-studies", lastModified: "2026-11-06" },
  { path: "/case-studies/same-price-different-cash", lastModified: "2026-11-06" },
  { path: "/case-studies/incentive-vs-total-cost", lastModified: "2026-11-06" },
  { path: "/developers", lastModified: "2026-12-21" },
  { path: "/developers/arista-homes", lastModified: "2026-12-21" },
  { path: "/developers/bosseini-living", lastModified: "2026-12-21" },
  { path: "/developers/branthaven", lastModified: "2026-12-21" },
  { path: "/developers/cachet-homes", lastModified: "2026-12-21" },
  { path: "/developers/caivan-communities", lastModified: "2026-12-21" },
  { path: "/developers/castleridge-homes", lastModified: "2026-12-21" },
  { path: "/developers/countrywide-homes", lastModified: "2026-12-21" },
  { path: "/developers/empire-communities", lastModified: "2026-12-21" },
  { path: "/developers/fernbrook-homes", lastModified: "2026-12-21" },
  { path: "/developers/fusion-homes", lastModified: "2026-12-21" },
  { path: "/developers/great-gulf", lastModified: "2026-12-21" },
  { path: "/developers/hallett-homes", lastModified: "2026-12-21" },
  { path: "/developers/losani-homes", lastModified: "2026-12-21" },
  { path: "/developers/mattamy-homes", lastModified: "2026-12-21" },
  { path: "/developers/minto-homes", lastModified: "2026-12-21" },
  { path: "/developers/primont-homes", lastModified: "2026-12-21" },
  { path: "/developers/reids-heritage", lastModified: "2026-12-21" },
  { path: "/developers/remington-homes", lastModified: "2026-12-21" },
  { path: "/developers/solmar-development", lastModified: "2026-12-21" },
  { path: "/developers/tridel", lastModified: "2026-12-21" },
  { path: "/developers/trinity-point", lastModified: "2026-12-21" },
  { path: "/developers/yorkwood-homes", lastModified: "2026-12-21" },
];

const blogRoutes: { path: string; lastModified: string }[] = [
  { path: "/blogs", lastModified: "2026-11-03" },
  { path: "/blogs/is-pre-construction-worth-it-2026", lastModified: "2026-10-28" },
  { path: "/blogs/best-cities-in-ontario-for-real-estate-investment-2026", lastModified: "2026-10-28" },
  { path: "/blogs/how-to-qualify-for-a-preconstruction-property-loan-in-canada-2026", lastModified: "2026-10-28" },
];

// Fallback city pages, served only if the DB read fails: the four
// curated collections (Brampton, Oakville, Toronto, Mississauga — the
// ones with their own content sections in lib/city-content). B1 (Phase
// B): city pages live at /cities/<slug> only — no /directory?city=
// entries anywhere in the sitemap.
const cityRoutes: { path: string; lastModified: string }[] = [
  { path: "/cities/brampton", lastModified: "2026-11-22" },
  { path: "/cities/mississauga", lastModified: "2026-11-30" },
  { path: "/cities/oakville", lastModified: "2026-11-30" },
  { path: "/cities/toronto", lastModified: "2026-11-30" },
];

function staticEntries(routes: { path: string; lastModified: string }[]): MetadataRoute.Sitemap {
  return routes.map((r) => ({
    // Batch 1: root entry matches the served homepage canonical
    // (Next strips the trailing slash) — one consistent URL form.
    url: r.path === "/" ? siteUrl : `${siteUrl}${r.path}`,
    lastModified: new Date(r.lastModified),
  }));
}

export default async function sitemap(props: {
  id: Promise<string>;
}): Promise<MetadataRoute.Sitemap> {
  const id = await props.id;

  if (id === "pages") {
    const entries = staticEntries(pageRoutes);
    // Batch 1: answer pages are indexable only with >=3 verified cards
    // (same gate as app/answers/[slug] metadata). Add any qualifying
    // answer not already listed statically; never list a noindex one.
    try {
      const listed = new Set(entries.map((e) => e.url));
      for (const def of ANSWER_PAGES) {
        const url = `${siteUrl}/answers/${def.slug}`;
        if (listed.has(url)) continue;
        const cards = await fetchAnswerCards(def.slug);
        if (cards.length >= 3) entries.push({ url, lastModified: new Date("2026-12-21") });
      }
    } catch { /* static pages still serve */ }
    // Batch 2: conditional search-intent landings (>=6 live matches,
    // the page's own indexability gate) + programmatic builder
    // profiles (>=3 projects, lib/builder-pages.ts), from ONE
    // catalogue read. A failed read omits both — never guesses.
    try {
      const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key'
      );
      const rows: Phase2Row[] = [];
      for (let from = 0; from < 3000; from += 1000) {
        const { data } = await supabase
          .from("c21_portal_listings")
          .select("id,slug,title,price_text,beds_text,sqft_text,image_url,city,developer,selling_status,neighborhood,deposit_list,highlights,incentives_list,price_basis,created_at")
          .range(from, from + 999);
        if (!data?.length) break;
        rows.push(...(data as unknown as Phase2Row[]));
        if (data.length < 1000) break;
      }
      if (rows.length > 0) {
        const listed = new Set(entries.map((e) => e.url));
        const bramptonBest: LandingDef = {
          slug: "best-pre-construction-homes-brampton",
          h1: "Best Pre-Construction Homes in Brampton",
          meta: "", cities: ["Brampton"], type: null, maxPrice: null,
          intro: "", howToChoose: "", cityLinks: [],
        };
        for (const def of [...LANDINGS, bramptonBest]) {
          const cards = filterLandingRows(def, rows, depositStatedTotal);
          const url = `${siteUrl}/${def.slug}`;
          if (cards.length >= SEO_PHASE2_MIN_PROJECTS && !listed.has(url)) {
            entries.push({ url, lastModified: new Date("2026-12-21") });
          }
        }
        for (const group of groupBuilders(rows)) {
          const url = `${siteUrl}/developers/${group.slug}`;
          if (!listed.has(url)) {
            entries.push({ url, lastModified: new Date("2026-12-21") });
          }
        }
      }
    } catch { /* static + answer entries still serve */ }
    return entries;
  }
  if (id === "blog") {
    // Data-driven Journal posts (2026-11-24): published rows from
    // public.blog_posts join the static blog routes. lastmod is each
    // post's published_at — a real per-post timestamp, never `new Date()`.
    const entries = staticEntries(blogRoutes);
    try {
      const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key'
      );
      const { data } = await supabase
        .from("blog_posts")
        .select("slug, published_at")
        .eq("status", "published")
        .order("published_at", { ascending: false })
        .limit(500);
      for (const row of data || []) {
        if (!row.slug) continue;
        entries.push({
          url: `${siteUrl}/blogs/${BLOG_SLUG_OVERRIDES[row.slug]?.slug ?? row.slug}`,
          lastModified: row.published_at ? new Date(row.published_at) : new Date("2026-11-24"),
        });
      }
    } catch {
      // Static blog routes still serve if the DB read fails.
    }
    return entries;
  }
  if (id === "cities") {
    // B1 (Phase B): city landing pages live at /cities/<slug> ONLY —
    // the old /directory?city= views 301 there (proxy.ts) and are never
    // listed. Generated from the table: a city appears when its first
    // project is added and drops out when its last one goes; never a
    // hardcoded list. Stored values collapse through the slug map
    // (lib/city-slugs.ts), so bradford + bradford west gwillimbury emit
    // ONE entry (/cities/bradford-west-gwillimbury) with the newest
    // lastmod of the merged rows. Alberta cities (calgary, airdrie,
    // chestermere, rocky view county) are listed here with the rest —
    // this sitemap is a flat URL list with no province labelling — and
    // their separation from "Ontario" is enforced on-site (titles, H1s,
    // filters, lists; D1).
    try {
      const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key'
      );
      const data: { city: string | null; created_at: string | null }[] = [];
      for (let from = 0; ; from += 1000) {
        const { data: page } = await supabase
          .from("c21_portal_listings")
          .select("city, created_at")
          .range(from, from + 999);
        if (!page?.length) break;
        data.push(...page);
        if (page.length < 1000) break;
      }
      const latest = new Map<string, string>();
      const counts = new Map<string, number>();
      for (const row of data || []) {
        const city = String(row.city || "").trim();
        if (!city) continue;
        const slug = canonicalCitySlug(city);
        counts.set(slug, (counts.get(slug) || 0) + 1);
        const ts = row.created_at ? String(row.created_at) : "2026-11-04";
        if (!latest.has(slug) || ts > (latest.get(slug) as string)) latest.set(slug, ts);
      }
      // SEO/AI Phase 1 (Dec 14, 2026): reconcile 193 vs 16 guides.
      // 193 = 89 city hubs (every city with >=1 project, incl. thin
      // 1-2 project and Alberta hubs) + 104 local-SEO landings already
      // gated at >=6 matching projects (lib/local-seo.ts). The 16
      // public "city guides" are the curated homepage guides. Quality
      // gate for hubs in the sitemap: >=3 projects, or a curated guide
      // city (the 16 homepage guides + C3 set). Thin hubs stay live and
      // indexable via internal links — they are only omitted from the
      // sitemap until inventory grows past the gate.
      const CURATED_GUIDE_SLUGS = new Set([
        "brampton", "mississauga", "caledon", "oakville", "toronto",
        "vaughan", "markham", "richmond-hill", "pickering", "whitby",
        "milton", "hamilton", "kitchener", "oshawa", "burlington",
        "halton-hills",
      ]);
      for (const slug of [...latest.keys()]) {
        const quality =
          (counts.get(slug) || 0) >= 6 ||
          CURATED_GUIDE_SLUGS.has(slug) ||
          C3_CITY_SLUGS.has(slug);
        if (!quality) latest.delete(slug);
      }
      // C3 (Phase C, 2026-12-01): the top-15 cities got new copy + a new
      // template on Dec 1, so their lastmod is Dec 1 (or their newest
      // row date, whichever is later). The other cities keep row
      // created_at — their change is template-only, figures live-computed.
      for (const slug of C3_CITY_SLUGS) {
        if (!latest.has(slug)) continue;
        const ts = latest.get(slug) as string;
        if (ts < "2026-12-01") latest.set(slug, "2026-12-01");
      }
      // Market Pulse (preview, Dec 13, 2026): every city page gained
      // the dated Market Pulse snapshot section, so all city entries
      // floor at Dec 13, 2026 (or their newest row date, if later).
      for (const [slug, ts] of latest) {
        if (ts < "2026-12-13") latest.set(slug, "2026-12-13");
      }
      if (latest.size > 0) {
        const entries: MetadataRoute.Sitemap = [...latest.entries()]
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([slug, ts]) => ({
            url: `${siteUrl}/cities/${slug}`,
            lastModified: new Date(String(ts).slice(0, 10)),
          }));
        // Dec 3, 2026 (Ontario local SEO): eligible landing pages join
        // the cities part — same inventory threshold as the pages
        // themselves (lib/local-seo.ts), so below-threshold noindex
        // combos are never listed. lastmod is the newest matching
        // project's created_at, floored at the Dec 3 launch of the
        // landing family.
        let eligibleLandings: Awaited<ReturnType<typeof fetchLocalSeoIndex>>["eligible"] = [];
        try {
          eligibleLandings = (await fetchLocalSeoIndex()).eligible;
        } catch {
          // City entries still serve if the landing index read fails.
        }
        for (const landing of eligibleLandings) {
          let ts = "2026-12-03";
          for (const card of landing.cards) {
            if (card.createdAt && card.createdAt > ts) ts = card.createdAt;
          }
          entries.push({ url: `${siteUrl}${landing.href}`, lastModified: new Date(ts) });
        }
        return entries;
      }
    } catch {
      // Fall through to the curated four below.
    }
    return staticEntries(cityRoutes);
  }

  // projects (default): every eligible public project, one entry each, with
  // its real added date. Excludes private pages (my-move, compare, admin,
  // CRM) and filter states.
  const entries: MetadataRoute.Sitemap = [];
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key'
    );
    const data: {
      id: string | null; slug: string | null; created_at: string | null;
      price_text: string | null; price_basis: string | null;
      developer: string | null;
      deposit_list: string[] | null; incentives_list: string[] | null;
      highlights: string[] | null;
      selling_status: string | null;
    }[] = [];
    for (let from = 0; ; from += 1000) {
      const { data: page } = await supabase
        .from("c21_portal_listings")
        .select("id, slug, created_at, price_text, price_basis, developer, deposit_list, incentives_list, highlights, selling_status")
        .order("created_at", { ascending: false })
        .range(from, from + 999);
      if (!page?.length) break;
      data.push(...page);
      if (page.length < 1000) break;
    }
    const seen = new Set<string>();
    for (const row of data || []) {
      if (!row.slug || seen.has(row.slug)) continue;
      seen.add(row.slug);
      // SEO round 2: exclude noindexed (Truth-facts rule, same
      // function as project/truth pages) and sold-out/cancelled.
      // lastmod is the DATE the record was added (created_at date
      // only): no content-change timestamp exists, and second-level
      // sync-burst times claimed changes that never happened.
      if (!isProjectIndexable(row) || isSoldOutOrCancelled(row)) continue;
      // SEO Phase 1b (2026-11-07): project URLs are /projects/{slug}; the
      // old /directory/c21-<uuid> form 301s to them. The slug column is
      // NOT NULL (backfilled 1b); a row without one is skipped rather than
      // emitted under a dead URL.
      if (!row.slug) continue;
      entries.push({
        url: `${siteUrl}/projects/${row.slug}`,
        lastModified: new Date(row.created_at ? String(row.created_at).slice(0, 10) : "2026-11-04"),
      });
    }
  } catch {
    // Sitemap must still serve (empty projects part) if the DB read fails.
  }

  return entries;
}
