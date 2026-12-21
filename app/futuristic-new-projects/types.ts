// Futuristic White — Prompt 2 (New Projects listing).
// Shared shapes between the server page (app/directory/page.tsx) and
// the client shell. Display strings are computed server-side so the
// client never formats a price, date or deposit itself.
export interface NpProject {
  id: string;
  slug: string | null;
  /** Project page URL: /projects/<slug>, or /directory/<id> when no slug. */
  projectUrl: string;
  title: string;
  /** Formatted starting price (e.g. "$609,900"), or "Pricing TBA". */
  priceLabel: string;
  isPriced: boolean;
  /** HST basis, ONLY when the stored price_basis column names it
   *  ("Net of HST rebate" / "HST included" / "Plus HST"). Null when the
   *  column is empty — an inferred basis is never shown as a fact. */
  priceBasisLabel: string | null;
  /** "Price verified 2026-10-20" (fresh sheet only), or null when no
   *  fresh verification date is on file — the card then shows no
   *  verification label at all. */
  verifiedLabel: string | null;
  /** Cleaned beds text, or null when unpublished. */
  bedsLabel: string | null;
  /** Cleaned sqft text, or null when unpublished. */
  sqftLabel: string | null;
  /** Real image_url, or the status placeholder (Now Selling / Coming
   *  Soon). Null for sold-out rows with no photo — no graphic at all
   *  (Sam's call, Nov 30: "Remove"). */
  imageUrl: string | null;
  /** Title-cased city, e.g. "Brampton". */
  cityLabel: string;
  /** Builder name, or null when unpublished. */
  builderLabel: string | null;
  /** First published occupancy line, verbatim, or "Not published". */
  occupancyLine: string;
  /** First deposit plan total / summary, or "Not published". */
  depositLine: string;
  /** Honest match label for compound/intent searches (F01):
   *  plan-verified (same-unit evidence), confirmed, or possible
   *  (project-level only — never presented as exact). Null on plain
   *  single-filter and literal views. */
  matchLabel?: {
    kind: 'plan-verified' | 'confirmed' | 'possible';
    heading: string;
    detail: string;
  } | null;
}

export interface NpMatchSummary {
  /** Plain-language reading of a natural-language query, or null. */
  intentSummary: string | null;
  planProjects: number;
  planUnits: number;
  /** Minimum bedrooms asked for; plan units meet or exceed it. */
  beds: number | null;
  confirmed: number;
  possible: number;
}

export interface NpPin {
  slug: string;
  name: string;
  city: string;
  builder: string;
  lat: number;
  lng: number;
  /** "From $879,900" or "Pricing TBA". */
  priceLabel: string;
  isTba: boolean;
  /** Compact map tag: "$880K" / "$1.49M" / "TBA". */
  priceTag: string;
  /** Lowercased selling_status. */
  status: 'selling' | 'coming-soon';
  /**
   * True when the pin is approximate — never the exact project address.
   * Covers both city-centre pins (no address published) and
   * intersection pins (geo_status 'approximate' coordinates).
   * No Directions link on any approximate pin (NpMap.tsx rule).
   */
  isApproximate: boolean;
  /**
   * What kind of approximate pin this is, when isApproximate is true.
   * 'city' = placed at the city centre (no address published);
   * 'intersection' = pinned at the row's own geo_status 'approximate'
   * coordinates (intersection-level, not the exact address);
   * null = exact pin (geo_status 'verified').
   */
  approxKind: 'city' | 'intersection' | null;
}

export interface NpBuilderOption {
  name: string;
  count: number;
}

export interface NpFilterOptions {
  cityOptions: string[];
  builders: NpBuilderOption[];
  /** Distinct occupancy years below 2029 found in occupancy lines. */
  occupancyYears: number[];
  /** True when any occupancy line names 2029 or later. */
  has2029Plus: boolean;
}

export interface NpInitialParams {
  q: string;
  city: string;
  province: string;
  minPrice: string;
  maxPrice: string;
  type: string;
  occ: string;
  deposit: string;
  developer: string;
  sort: string;
  status: string;
  view: string;
  page: number;
  /** Raw `bounds` URL param ('' when absent). */
  bounds: string;
}

export interface FuturisticNewProjectsProps {
  listings: NpProject[];
  /** Confirmed matches for the current filters (all pages). */
  totalCount: number;
  /** Canonical live total from lib/counts (null when the count query fails). */
  liveCount: number | null;
  /** Rows with a published starting price (parsePriceCents != null). */
  pricedCount: number;
  pins: NpPin[];
  /** Match-group counts for intent/compound searches, else null. */
  matchSummary: NpMatchSummary | null;
  /** Typo-tolerant search suggestion ("Did you mean Orchard Park?"), else null. */
  didYouMean?: string | null;
  options: NpFilterOptions;
  initial: NpInitialParams;
  hasActiveFilters: boolean;
  hasMore: boolean;
  nextPageHref: string;
  /** Crawlable pagination: one real <a href> per page (?page=N for
   *  N > 1, filters preserved), computed server-side so the links are
   *  in the SSR HTML. The accumulative "Show more" button stays for
   *  scroll-position UX; these links are the crawlable path. */
  pagination?: {
    page: number;
    totalPages: number;
    links: { page: number; href: string }[];
  };
}
