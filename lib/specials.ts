// Findle Specials (Sam, Dec 18, 2026): current builder promotions shown
// like Top Projects. Preview seed from the Dec 18 promotions tracker
// (builder emails to realty@, Nov 18–Dec 18). Public buyer terms ONLY —
// broker co-op/commission/broker bonuses never enter this file or any
// public table. Production path: Supabase `project_promotions` table
// (headline, terms, promo_type, expires_at, expiry_verified, source_date,
// public_approved, status) with Sam approval before publish; this typed
// seed mirrors that shape so the UI does not change when the table lands.
//
// Countdown + auto-end rules (Sam, Dec 18):
// - Verified expiry  -> countdown badge ("104 days left" / "Ends in 3 days").
// - Expiry passed    -> special is auto-hidden everywhere (server filter
//   below); the project itself stays live as a normal listing.
// - No verified expiry -> NO fake countdown; card shows
//   "Limited time — confirm with builder", and the special auto-hides
//   30 days after its source date until reconfirmed with the builder.
import { supabase } from "./supabase";
import { formatPrice } from "./format";

export type SpecialType = "hst" | "cash-off" | "upgrades" | "year-end";

export type FindleSpecial = {
  id: string;
  /** Title fragment used to find the live project row (slug/photo/price). */
  matchTitle: string;
  projectName: string;
  builder: string;
  city: string;
  type: SpecialType;
  /** Short badge on the photo, e.g. "Up to $95K OFF". */
  badge: string;
  headline: string;
  terms: string;
  /** INTERNAL ONLY — never rendered publicly (PR1 rule). Ops notes
   *  like "confirm with builder before launch" live here, not terms. */
  internalNote?: string;
  priceText: string | null;
  imageUrl: string;
  /** ISO date (Toronto) or null when the builder gave no exact end date. */
  expiresAt: string | null;
  /** Countdown shows only when true (date stated in writing). */
  expiryVerified: boolean;
  /** Builder-email date the terms came from. */
  sourceDate: string;
  /** Terms still need builder confirmation before public launch. */
  confirmBeforePublish: boolean;
  status: "live" | "draft";
  /** project = resolve one project row; directory = multi-community
   *  offer (Granite) linking to Explore Communities, never one project. */
  matchMode?: "project" | "directory";
  /** Exact directory query for directory mode / direct-link fallback. */
  directoryQuery?: string;
  ctaLabel?: string;
  /** Honeyfield shape: only accept a project row in the stated city. */
  requireCityMatch?: boolean;
};

export const SPECIALS: FindleSpecial[] = [
  {
    id: "lakehaven-inventory-sale",
    matchTitle: "Lakehaven",
    projectName: "Lakehaven",
    builder: "Parkbridge",
    city: "Innisfil",
    type: "cash-off",
    badge: "Up to $95K OFF",
    headline: "Inventory Sale — up to $95K off + $0 closing costs",
    terms: "HST savings up to $77K, 5-piece appliance package, 1 year free Rogers Ignite. Final $399K bungalow town on MLS®.",
    priceText: "From $399,900",
    imageUrl: "/images/specials/lakehaven.jpg",
    expiresAt: "2027-03-31",
    expiryVerified: true,
    sourceDate: "2026-12-10",
    confirmBeforePublish: false,
    status: "live",
  },
  {
    id: "arbor-grove-homeownership-event",
    matchTitle: "Arbor Grove",
    projectName: "Arbor Grove",
    builder: "Royal Pine Homes",
    city: "Brampton",
    type: "cash-off",
    badge: "$30K OFF + $30K upgrades",
    headline: "Homeownership Event — $30,000 off + $30,000 in upgrades",
    terms: "$30,000 off the price plus $30,000 in additional upgrades for a limited time.",
    internalNote: "Builder stated 30 days from Dec 12 — end date to confirm with builder before launch.",
    priceText: null,
    imageUrl: "/images/specials/arbor-grove.jpg",
    expiresAt: "2027-01-11",
    expiryVerified: false,
    sourceDate: "2026-12-12",
    confirmBeforePublish: true,
    status: "live",
  },
  {
    id: "ellis-lane-free-basement",
    matchTitle: "Ellis Lane",
    projectName: "Ellis Lane",
    builder: "Poetry Living",
    city: "Caledon",
    type: "upgrades",
    badge: "FREE finished basement",
    headline: "Free finished basement + $10,000 decor dollars",
    terms: "Wet bar, bedroom, 3-pc bath and rec room included; or 5-piece appliance package. Development charges capped at $10,000.",
    priceText: "From $1,071,673 net HST",
    imageUrl: "/images/specials/ellis-lane.jpg",
    expiresAt: null,
    expiryVerified: false,
    sourceDate: "2026-12-01",
    confirmBeforePublish: true,
    status: "live",
  },
  {
    id: "caivan-magnolia-final-week",
    matchTitle: "Magnolia",
    projectName: "Magnolia",
    builder: "Caivan",
    city: "Stittsville (Ottawa)",
    type: "year-end",
    badge: "Up to $30K holiday bonus",
    headline: "Holiday bonuses up to $30,000 + $10,000 Design Studio bonus",
    terms: "6-piece appliance package; freehold towns from $516,805 tax-free price, select lots. Builder said final week — exact end date to confirm.",
    priceText: "Towns from $516,805",
    imageUrl: "/images/specials/magnolia.jpg",
    expiresAt: null,
    expiryVerified: false,
    sourceDate: "2026-12-16",
    confirmBeforePublish: true,
    status: "live",
  },
  {
    id: "caivan-conservancy-final-week",
    matchTitle: "Conservancy",
    projectName: "The Conservancy",
    builder: "Caivan",
    city: "Barrhaven (Ottawa)",
    type: "year-end",
    badge: "$10K design bonus",
    headline: "$10,000 Design Studio bonus + appliances + finished basement",
    terms: "3-piece appliance package + A/C; finished basement bedroom & bathroom; towns from $547,779. Exact end date to confirm.",
    priceText: "Towns from $547,779",
    imageUrl: "/images/specials/conservancy.jpg",
    expiresAt: null,
    expiryVerified: false,
    sourceDate: "2026-12-17",
    confirmBeforePublish: true,
    status: "live",
  },
  {
    id: "caivan-summer-valley-year-end",
    matchTitle: "Summer Valley",
    projectName: "Summer Valley",
    builder: "Caivan",
    city: "Caledon",
    type: "year-end",
    badge: "Up to $120K upgrades",
    headline: "Year-End Sales Event — up to $120K in included upgrades",
    terms: "50-ft singles from $1.2M, move in 2027; HST rebate included for qualified buyers. Exact end date to confirm.",
    priceText: "Singles from $1.2M",
    imageUrl: "/images/specials/summer-valley.jpg",
    expiresAt: null,
    expiryVerified: false,
    sourceDate: "2026-12-10",
    confirmBeforePublish: true,
    status: "live",
  },
  {
    id: "caivan-arbor-west-year-end",
    matchTitle: "Arbor West",
    projectName: "Arbor West",
    builder: "Caivan",
    city: "Brampton",
    type: "year-end",
    badge: "Move-in-ready · 30–60 day closing",
    headline: "Year-End — move-in-ready Advantage Towns",
    terms: "Advantage Towns from the $900s with 30–60 day closings; event pricing by appointment. Exact end date to confirm.",
    priceText: "Towns from the $900s",
    imageUrl: "/images/specials/arbor-west.jpg",
    expiresAt: null,
    expiryVerified: false,
    sourceDate: "2026-12-10",
    confirmBeforePublish: true,
    status: "live",
  },
  {
    id: "granite-hst-savings",
    matchTitle: "Granite",
    projectName: "Granite Homes communities",
    builder: "Granite Homes",
    city: "Guelph / Elora",
    type: "hst",
    badge: "Up to $130K HST savings",
    headline: "Up to $130,000 in HST savings",
    terms: "For eligible buyers under the HST rebate program. Eligibility subject to program rules — confirm with the builder.",
    priceText: null,
    imageUrl: "/images/specials/granite.jpg",
    expiresAt: "2027-03-31",
    expiryVerified: true,
    sourceDate: "2026-12-17",
    confirmBeforePublish: false,
    status: "live",
    matchMode: "directory",
    directoryQuery: "Granite Homes",
    ctaLabel: "Explore communities →",
  },
  {
    id: "natures-edge-hst",
    matchTitle: "Nature's Edge",
    projectName: "Nature's Edge",
    builder: "Pristine Homes",
    city: "Peterborough",
    type: "hst",
    badge: "HST savings up to $130K",
    headline: "New lower prices + HST savings",
    terms: "From $459,990 with HST savings for eligible buyers. Eligibility subject to program rules — confirm with the builder.",
    priceText: "From $459,990",
    imageUrl: "/images/specials/natures-edge.jpg",
    expiresAt: "2027-03-31",
    expiryVerified: true,
    sourceDate: "2026-12-09",
    confirmBeforePublish: false,
    status: "live",
  },
  {
    id: "rosaleen-hst-rebate",
    matchTitle: "Rosaleen",
    projectName: "Rosaleen at Auden Grand",
    builder: "Sunny Communities",
    city: "Richmond Hill",
    type: "hst",
    badge: "Up to $130K HST rebate",
    headline: "13% HST rebate — up to $130,000 off for eligible buyers",
    terms: "Eligibility subject to program rules — confirm with the builder.",
    priceText: null,
    imageUrl: "/images/specials/rosaleen.jpg",
    expiresAt: "2027-03-31",
    expiryVerified: true,
    sourceDate: "2026-12-17",
    confirmBeforePublish: false,
    status: "live",
  },
  {
    id: "honeyfield-townes-hst",
    matchTitle: "Honeyfield",
    projectName: "Honeyfield Townes II",
    builder: "Honeyfield Communities",
    city: "Tottenham",
    type: "hst",
    badge: "Net HST pricing",
    headline: "Grand opening — net HST pricing for eligible buyers",
    terms: "Hybrid townhomes, occupancy Dec 2027–May 2028. Grand-opening incentive details to confirm with builder.",
    priceText: null,
    imageUrl: "/images/specials/honeyfield.jpg",
    expiresAt: "2027-03-31",
    expiryVerified: true,
    sourceDate: "2026-12-18",
    confirmBeforePublish: true,
    // Sam Dec 18: Honeyfield promo held for now — remove placement,
    // work later, do not block deploy. Draft = never renders.
    status: "draft",
    matchMode: "project",
    directoryQuery: "Honeyfield Townes II",
    requireCityMatch: true,
    ctaLabel: "View project →",
  },
  // Auto-end proof row (preview only): expiry already passed, so the
  // server filter must hide it everywhere. Never shown to buyers.
  {
    id: "expired-demo-never-shown",
    matchTitle: "Expired Demo",
    projectName: "Expired Demo (must never render)",
    builder: "Demo",
    city: "Demo",
    type: "cash-off",
    badge: "EXPIRED DEMO",
    headline: "Expired demo — auto-end test row",
    terms: "If you can see this, auto-end is broken.",
    priceText: null,
    imageUrl: "/images/specials/lakehaven.jpg",
    expiresAt: "2026-12-01",
    expiryVerified: true,
    sourceDate: "2026-11-20",
    confirmBeforePublish: true,
    status: "live",
  },
];

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days from today (Toronto) until the expiry date, inclusive of
 *  the end date itself: Dec 18 -> Mar 31 = 104 days left. */
export function daysLeft(expiresAt: string, now = new Date()): number {
  const torontoToday = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const start = Date.parse(`${torontoToday}T00:00:00Z`);
  const end = Date.parse(`${expiresAt}T00:00:00Z`);
  return Math.round((end - start) / DAY_MS) + 1;
}

export function countdownLabel(s: FindleSpecial, now = new Date()): string | null {
  if (!s.expiresAt || !s.expiryVerified) return null;
  const d = daysLeft(s.expiresAt, now);
  if (d <= 0) return null;
  if (d === 1) return "Ends today";
  if (d <= 7) return `Ends in ${d} days`;
  return `${d} days left`;
}

/** Auto-end: live + not expired + (verified expiry OR source < 30 days). */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
function promoAmounts(text: string): number[] {
  return [...text.matchAll(/\$\s*([\d,]+(?:\.\d+)?)\s*([kKmM])?/g)].map((m) => {
    const n = parseFloat(m[1].replace(/,/g, ""));
    return m[2] ? n * (/k/i.test(m[2]) ? 1000 : 1000000) : n;
  }).filter((n) => n > 0);
}
/** Promo validation (repair preview): a special that fails validation
 *  never renders. Checks dates, verified-expiry honesty, image, and
 *  badge-vs-headline amount agreement (no invented/mismatched offer). */
export function validateSpecial(s: FindleSpecial, now = new Date()): string[] {
  const issues: string[] = [];
  if (!s.id || !s.projectName || !s.builder || !s.headline || !s.badge) issues.push("missing required copy");
  if (!s.imageUrl || !/^(\/|https:\/\/)/.test(s.imageUrl)) issues.push("missing image");
  if (!ISO_DATE.test(s.sourceDate) || Number.isNaN(Date.parse(s.sourceDate))) issues.push("bad source date");
  if (Date.parse(s.sourceDate) > now.getTime() + DAY_MS) issues.push("source date in future");
  if (s.expiryVerified && !s.expiresAt) issues.push("verified expiry without a date");
  if (s.expiresAt && !ISO_DATE.test(s.expiresAt)) issues.push("bad expiry date");
  if (s.expiresAt && s.sourceDate && s.expiresAt < s.sourceDate) issues.push("expiry before source");
  const badgeAmounts = promoAmounts(s.badge);
  const headlineAmounts = promoAmounts(s.headline);
  if (badgeAmounts.length && headlineAmounts.length &&
      !badgeAmounts.some((a) => headlineAmounts.some((b) => Math.abs(a - b) < 1))) {
    issues.push("badge amount does not match headline");
  }
  if (/co-op|commission|broker bonus/i.test(`${s.badge} ${s.headline} ${s.terms}`)) issues.push("broker terms must never publish");
  // PR1: internal-note fields never render publicly, and internal
  // phrasing must never leak into public copy.
  if (/before launch|internal|do not publish|confirm with builder before/i.test(`${s.badge} ${s.headline} ${s.terms}`)) issues.push("internal note leaked into public copy");
  return issues;
}
export function isSpecialActive(s: FindleSpecial, now = new Date()): boolean {
  if (s.status !== "live") return false;
  if (validateSpecial(s, now).length) return false;
  if (s.expiresAt && daysLeft(s.expiresAt, now) <= 0) return false;
  if (!s.expiryVerified) {
    const ageDays = (now.getTime() - Date.parse(`${s.sourceDate}T12:00:00Z`)) / DAY_MS;
    if (ageDays > 30) return false; // stale: hide until reconfirmed
  }
  return true;
}

export type ResolvedSpecial = FindleSpecial & {
  href: string;
  countdown: string | null;
  ctaLabel: string;
};

/** Active specials, soonest verified expiry first, enriched with the live
 *  project row (slug/photo/price) when the DB answers; seed photo/price
 *  otherwise — a card never renders without a real photo. */
export async function loadActiveSpecials(now = new Date()): Promise<ResolvedSpecial[]> {
  const active = SPECIALS.filter((s) => isSpecialActive(s, now)).sort((a, b) => {
    const ax = a.expiryVerified && a.expiresAt ? a.expiresAt : "9999-12-31";
    const bx = b.expiryVerified && b.expiresAt ? b.expiresAt : "9999-12-31";
    return ax.localeCompare(bx);
  });
  // Perf repair: ONE batched query for all project-mode specials
  // (was one query per offer, competing with the foreclosures scan).
  type Row = Record<string, string | null>;
  let rows: Row[] = [];
  const projectSpecials = active.filter((s) => s.matchMode !== "directory");
  if (projectSpecials.length) {
    try {
      const orClause = projectSpecials
        .map((s) => `title.ilike.%${s.matchTitle.replace(/[%_,()]/g, "")}%`)
        .join(",");
      const { data } = await supabase
        .from("c21_portal_listings")
        .select("slug,title,city,price_text,image_url")
        .or(orClause)
        .limit(60);
      rows = (data ?? []) as Row[];
    } catch { rows = []; }
  }
  return active.map((s): ResolvedSpecial => {
    // PR3 SEO: never link homepage specials to robots-disallowed
    // /directory?q=… — builder/city landing instead.
    const fallbackHref = s.city ? `/cities/${s.city.split('/')[0].trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : '/specials';
    let href = fallbackHref;
    let imageUrl = s.imageUrl;
    let priceText = s.priceText;
    if (s.matchMode !== "directory") {
      const titleNeedle = s.matchTitle.toLowerCase();
      const cityNeedle = s.city.split("/")[0].trim().split(" ")[0].toLowerCase();
      const candidates = rows.filter((r) => (r.title ?? "").toLowerCase().includes(titleNeedle));
      const cityRows = candidates.filter((r) => (r.city ?? "").toLowerCase().includes(cityNeedle));
      // Direct-link repair (Honeyfield): exact projectName first, then
      // city-matched row; requireCityMatch never falls back to a
      // same-name project in another city or an arbitrary first row.
      const row =
        candidates.find((r) => (r.title ?? "").toLowerCase() === s.projectName.toLowerCase()) ??
        cityRows[0] ??
        (s.requireCityMatch ? undefined : candidates[0]);
      if (row?.slug) href = `/projects/${row.slug}`;
      else if (s.requireCityMatch) {
        // R2 Honeyfield: no verified project row in the stated city ->
        // never link a same-name project elsewhere or a dead directory
        // search. Direct inquiry to Sales instead, labelled as such.
        href = `/talk-to-sam?project=${encodeURIComponent(s.projectName)}&city=${encodeURIComponent(s.city)}`;
      }
      if (row?.image_url) imageUrl = row.image_url;
      if (!priceText && row?.price_text) priceText = formatPrice(row.price_text);
    }
    const inquiryOnly = s.requireCityMatch && href.startsWith("/talk-to-sam");
    return { ...s, href, imageUrl, priceText, countdown: countdownLabel(s, now),
      ctaLabel: inquiryOnly ? "Ask Sales about this project →" : (s.ctaLabel ?? "View project →") };
  });
}

/** Special for one project page, matched by title fragment. */
export function specialForProjectTitle(title: string, now = new Date()): FindleSpecial | null {
  const t = title.toLowerCase();
  return (
    SPECIALS.find(
      (s) => isSpecialActive(s, now) && t.includes(s.matchTitle.toLowerCase()),
    ) ?? null
  );
}

export const SPECIAL_TYPE_LABELS: Record<SpecialType, string> = {
  hst: "HST savings",
  "cash-off": "Cash off",
  upgrades: "Free upgrades",
  "year-end": "Year-end events",
};
