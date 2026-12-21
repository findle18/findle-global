// Futuristic White — Prompt 2 (New Projects listing).
//
// Server-rendered listing page: the first N*24 matching rows, the live
// counts and the filter options are all in the initial HTML. Filters,
// sort and paging live in the URL (?q&city&status&minPrice&maxPrice&
// beds&type&developer&sort&occ&deposit&view&page) so every view is
// shareable and crawlable. Natural-language q is parsed into intent
// (lib/directory-search, F01) with plan-verified / confirmed /
// possible groups labelled on the cards. The old dark-theme
// interactive shell (DirectoryInteractive, featured strip, VIP
// banner) is intentionally not rendered here.
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { unstable_cache } from 'next/cache';
import { Suspense } from 'react';
import { supabase } from '../../lib/supabase';
import { getListingCount } from '../../lib/counts';
import { formatPrice, formatBeds, formatSqft } from '../../lib/format';
import { parsePriceCents } from '../../lib/finance';
import { parseDepositLines } from '../../lib/deposits';
import { placeholderImageUrl } from '../../lib/placeholder';
import {
  findOccupancyLines,
  verifiedSheetInfoFor,
  isSheetStale,
} from '../../lib/help-me-choose';
import {
  parseDirectoryFilters,
  parseOccupancyWindow,
  clampPage,
  canonicalCityName,
  sortRowsByIntent,
  type MatchableRow,
} from '../../lib/project-matching';
import {
  resolveDirectoryCriteria,
  selectDirectoryMatches,
  fuzzyTextSearch,
  type DirectoryUnitRow,
} from '../../lib/directory-search';
import { canonicalCitySlug } from '../../lib/city-slugs';
import { provinceForCity, isProvinceCode, regionRank } from '../../lib/province';
import { projectUrl } from '../../lib/project-url';
import FuturisticNewProjects from '../futuristic-new-projects/FuturisticNewProjects';
import type {
  NpProject,
  NpPin,
  NpBuilderOption,
} from '../futuristic-new-projects/types';
import '../futuristic-new-projects/futuristic-new-projects.css';

const PAGE_SIZE = 24;

// No-image placeholder: lib/placeholder.ts (Selling -> Now Selling graphic).

const LIST_SELECT =
  'id, slug, title, price_text, price_basis, beds_text, sqft_text, image_url, city, developer, selling_status, created_at, deposit_list, highlights, incentives_list, latitude, longitude, geo_status';

// Curated city list (same as the previous directory): 27 cities + ALL.
// Calgary / Ottawa rows exist in the catalogue but stay out of the list.
const CITY_OPTIONS = [
  'ALL', 'TORONTO', 'MISSISSAUGA', 'OAKVILLE', 'BRAMPTON', 'WHITBY', 'BARRIE', 'VAUGHAN',
  'BURLINGTON', 'OSHAWA', 'PICKERING', 'RICHMOND HILL', 'MARKHAM', 'CALEDON',
  'NEWMARKET', 'GUELPH', 'MILTON', 'CAMBRIDGE', 'KITCHENER', 'WHITCHURCH-STOUFFVILLE',
  'CLARINGTON', 'WOODSTOCK', 'ORANGEVILLE', 'AURORA', 'BRANTFORD', 'HAMILTON',
  'LONDON', 'NIAGARA FALLS', 'OTTAWA',
  'VANCOUVER', 'BURNABY', 'RICHMOND', 'SURREY', 'LANGLEY', 'COQUITLAM',
  'NEW WESTMINSTER', 'NORTH VANCOUVER', 'WEST VANCOUVER', 'VICTORIA', 'KELOWNA',
  'CALGARY', 'EDMONTON', 'AIRDRIE', 'RED DEER', 'LETHBRIDGE',
  'MONTREAL', 'LAVAL', 'GATINEAU', 'QUEBEC CITY', 'WINNIPEG', 'SASKATOON',
  'REGINA', 'HALIFAX', 'MONCTON', 'FREDERICTON', 'CHARLOTTETOWN', "ST. JOHN'S",
];

// City centres verified via Nominatim, 2026-11-29 — approximate display
// points only, never a project address. Used ONLY for "coming soon"
// rows with no published address: their pins sit at the city centre
// (with a small deterministic display offset, see toRowData) and are
// labelled approximate in the UI. A verified project pin always uses
// the row's own coordinates; these centres are never a substitute for
// one. [lng, lat] order.
const CITY_CENTRES: Record<string, [lng: number, lat: number]> = {
  TORONTO: [-79.3839347, 43.6534817],
  MISSISSAUGA: [-79.643658, 43.5884727],
  OAKVILLE: [-79.666672, 43.447436],
  BRAMPTON: [-79.7599366, 43.685832],
  WHITBY: [-78.9421751, 43.87982],
  BARRIE: [-79.6901302, 44.3893208],
  VAUGHAN: [-79.5268023, 43.7941544],
  BURLINGTON: [-79.7966835, 43.3248924],
  OSHAWA: [-78.8635324, 43.8975558],
  PICKERING: [-79.090576, 43.835765],
  'RICHMOND HILL': [-79.4392925, 43.8801166],
  MARKHAM: [-79.3376825, 43.8563707],
  CALEDON: [-79.9066871, 43.8320698],
  NEWMARKET: [-79.461708, 44.056258],
  GUELPH: [-80.2493276, 43.5460516],
  MILTON: [-79.882817, 43.513671],
  CAMBRIDGE: [-80.3123023, 43.3600536],
  KITCHENER: [-80.4927815, 43.451291],
  'WHITCHURCH-STOUFFVILLE': [-79.2467398, 43.9715452],
  CLARINGTON: [-78.6513545, 43.9686695],
  WOODSTOCK: [-80.7562977, 43.1301111],
  ORANGEVILLE: [-80.0973754, 43.9193171],
  AURORA: [-79.467545, 43.99973],
  BRANTFORD: [-80.2631733, 43.1408157],
  HAMILTON: [-79.8728583, 43.2560802],
  LONDON: [-81.2496068, 42.9836747],
  'NIAGARA FALLS': [-79.0639039, 43.1065603],
  VANCOUVER: [-123.1207, 49.2827], BURNABY: [-122.9805, 49.2488],
  RICHMOND: [-123.1336, 49.1666], SURREY: [-122.849, 49.1913],
  LANGLEY: [-122.6604, 49.1044], COQUITLAM: [-122.7932, 49.2838],
  'NEW WESTMINSTER': [-122.911, 49.2057], 'NORTH VANCOUVER': [-123.0724, 49.32],
  'WEST VANCOUVER': [-123.1669, 49.3282], VICTORIA: [-123.3656, 48.4284],
  KELOWNA: [-119.496, 49.888], CALGARY: [-114.0719, 51.0447],
  EDMONTON: [-113.4909, 53.5461], AIRDRIE: [-114.0144, 51.2917],
  'RED DEER': [-113.8112, 52.2681], LETHBRIDGE: [-112.8418, 49.6942],
  MONTREAL: [-73.5674, 45.5019], LAVAL: [-73.7124, 45.6066],
  GATINEAU: [-75.7013, 45.4765], 'QUEBEC CITY': [-71.2082, 46.8139],
  WINNIPEG: [-97.1384, 49.8951], SASKATOON: [-106.6702, 52.1332],
  REGINA: [-104.6189, 50.4452], HALIFAX: [-63.5752, 44.6488],
  MONCTON: [-64.7782, 46.0878], FREDERICTON: [-66.6431, 45.9636],
  CHARLOTTETOWN: [-63.1311, 46.2382], "ST. JOHN'S": [-52.7126, 47.5615],
  OTTAWA: [-75.6972, 45.4215],
};

type RawRow = {
  id: string;
  slug: string | null;
  title: string | null;
  price_text: string | null;
  price_basis: string | null;
  beds_text: string | null;
  sqft_text: string | null;
  image_url: string | null;
  city: string | null;
  developer: string | null;
  selling_status: string | null;
  created_at: string | null;
  deposit_list: string[] | null;
  highlights: string[] | null;
  incentives_list: string[] | null;
  latitude: number | null;
  longitude: number | null;
  geo_status: string | null;
};

// One catalogue row, carrying both the shared matching shape
// (MatchableRow) and the display strings the client renders.
type RowData = MatchableRow & {
  np: NpProject;
  occupancyYear: number | null;
  depositPublished: boolean;
  lat: number | null;
  lng: number | null;
  geoStatus: string | null;
  /** Map pin coordinates (exact row coords, approximate row coords,
   *  or city centre for "coming soon" rows with no address).
   *  Null = list-only, no pin. */
  pinLat: number | null;
  pinLng: number | null;
  /** True when the pin is approximate: either at the city centre
   *  (no address published) or at the row's own geo_status
   *  'approximate' coordinates (intersection-level). Never the
   *  exact project address. */
  pinApproximate: boolean;
  /** Which kind of approximate pin ('city' | 'intersection'), or null
   *  for an exact pin. Consumed by NpMap via NpPin.approxKind. */
  pinApproxKind: 'city' | 'intersection' | null;
};

/**
 * Compact map price tag from a parsed price in cents. >= $1M renders
 * as "$X.XXM" with trailing zeros trimmed ("$1.49M", "$2M"); below
 * that as "$NNNK" rounded to the nearest thousand ("$880K").
 * Unpriced -> "TBA".
 */
function compactPrice(priceCents: number | null): string {
  if (priceCents === null) return 'TBA';
  const dollars = priceCents / 100;
  if (dollars >= 1_000_000) {
    return `$${(dollars / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`;
  }
  return `$${Math.round(dollars / 1000)}K`;
}

/** Deterministic 32-bit hash of a string (djb2) — display offsets only. */
function slugHash(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h;
}

/**
 * Parse the `bounds` URL param: "minLat,minLng,maxLat,maxLng".
 * Returns null when malformed — the caller then ignores the param
 * entirely (no filtering, no error).
 */
function parseBounds(raw: string): {
  minLat: number;
  minLng: number;
  maxLat: number;
  maxLng: number;
} | null {
  if (!raw) return null;
  const parts = raw.split(',').map((p) => Number(p.trim()));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  const [minLat, minLng, maxLat, maxLng] = parts;
  if (minLat < -90 || maxLat > 90 || minLng < -180 || maxLng > 180) return null;
  if (!(minLat < maxLat) || !(minLng < maxLng)) return null;
  return { minLat, minLng, maxLat, maxLng };
}

function titleCaseCity(city: string): string {
  return city
    .toLowerCase()
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * HST basis for display, ONLY when the stored price_basis column names
 * it. Anything else (including a basis inferred from the price text)
 * is never shown as a stored fact.
 */
function basisLabel(raw: string | null): string | null {
  const v = (raw || '').toLowerCase();
  if (v === 'net' || v === 'net_of_rebate') return 'Net of HST rebate';
  if (v === 'inclusive' || v === 'hst_included') return 'HST included';
  if (v === 'exclusive' || v === 'hst_extra') return 'Plus HST';
  return null;
}

function toRowData(r: RawRow): RowData {
  const priceCents = parsePriceCents(r.price_text);
  const isPriced = priceCents !== null;
  const occupancyLines = findOccupancyLines(r.highlights ?? [], r.incentives_list ?? []);
  const parsedDeposits = parseDepositLines(r.deposit_list ?? []);
  const firstPlan = parsedDeposits.plans[0];
  const depositLine = firstPlan
    ? (firstPlan.totalText ??
      (firstPlan.total !== null ? `$${firstPlan.total.toLocaleString('en-CA')}` : null) ??
      firstPlan.summary ??
      firstPlan.label ??
      'Not published')
    : 'Not published';
  // Verification label: a fresh builder sheet only. A stale sheet
  // (>180 days) reads exactly like no sheet at all.
  const sheet = verifiedSheetInfoFor(r.id);
  // No fresh sheet date -> no label at all (never a null-state label
  // on the card); a real fresh date still shows.
  const verifiedLabel =
    sheet && !isSheetStale(sheet.sheetDate) ? `Price verified ${sheet.sheetDate}` : null;
  const cityLabel = titleCaseCity((r.city || '').trim() || 'Ontario');
  // Map pin coordinates.
  // Exact pin (unchanged rule): geo_status verified + finite coords
  // inside Ontario -> the row's own coordinates.
  // Approximate pin: geo_status 'approximate' + finite coords inside
  // Ontario -> the row's own (intersection-level) coordinates, marked
  // approximate. These rows carry real coordinates; pinning them at
  // their coords (never at a city centre, never list-only) is the
  // expected model. No Directions link on approximate pins — that
  // rule lives in NpMap.tsx and is unchanged here.
  // City-centre pin: otherwise, a "coming soon" row whose city is in
  // CITY_CENTRES gets the city centre. Same-city pins share one centre,
  // so a small DETERMINISTIC display offset derived from the slug hash
  // (<= ~0.004 deg lat/lng, ~450 m) spreads them so they do not sit
  // exactly on top of each other. Display-only: the pin is labelled
  // approximate in the UI and is never the project address.
  // Anything else stays list-only (pinLat/pinLng null).
  let pinLat: number | null = null;
  let pinLng: number | null = null;
  let pinApproximate = false;
  let pinApproxKind: 'city' | 'intersection' | null = null;
  const lat = typeof r.latitude === 'number' ? r.latitude : null;
  const lng = typeof r.longitude === 'number' ? r.longitude : null;
  const geoStatus = r.geo_status ?? null;
  const geoStatusNorm = (geoStatus ?? '').trim().toLowerCase();
  const hasOwnCoords =
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= 41 && lat <= 84 && lng >= -142 && lng <= -52; // Canada bbox (Sam Dec 17: show results on map where they are)
  if (geoStatusNorm === 'verified' && hasOwnCoords) {
    pinLat = lat;
    pinLng = lng;
  } else if (geoStatusNorm === 'approximate' && hasOwnCoords) {
    pinLat = lat;
    pinLng = lng;
    pinApproximate = true;
    pinApproxKind = 'intersection';
  } else if ((r.selling_status ?? '').trim().toLowerCase().startsWith('coming soon')) {
    const centre = CITY_CENTRES[(r.city || '').trim().toUpperCase()];
    if (centre) {
      const h = slugHash(r.slug ?? r.id);
      const h2 = slugHash(`${r.slug ?? r.id}:lng`);
      pinLng = centre[0] + ((h % 1000) / 1000 - 0.5) * 0.008;
      pinLat = centre[1] + ((h2 % 1000) / 1000 - 0.5) * 0.008;
      pinApproximate = true;
      pinApproxKind = 'city';
    }
  }
  const np: NpProject = {
    id: r.id,
    slug: r.slug ?? null,
    projectUrl: projectUrl({ slug: r.slug ?? null, id: r.id }),
    title: (r.title || '').trim() || 'Untitled project',
    priceLabel: isPriced ? formatPrice(r.price_text) : 'Pricing TBA',
    isPriced,
    priceBasisLabel: basisLabel(r.price_basis),
    verifiedLabel,
    bedsLabel: formatBeds(r.beds_text),
    sqftLabel: formatSqft(r.sqft_text),
    imageUrl: (r.image_url || '').trim() || placeholderImageUrl(r.selling_status),
    cityLabel,
    builderLabel: (r.developer || '').trim() || null,
    occupancyLine: occupancyLines[0] ?? 'Not published',
    depositLine,
  };
  return {
    id: r.id,
    slug: r.slug ?? null,
    title: r.title ?? null,
    city: r.city ?? null,
    developer: r.developer ?? null,
    price_text: r.price_text ?? null,
    beds_text: r.beds_text ?? null,
    sqft_text: r.sqft_text ?? null,
    selling_status: r.selling_status ?? null,
    property_type: null,
    price_basis: r.price_basis ?? null,
    highlights: r.highlights ?? null,
    occupancyLines,
    np,
    occupancyYear: parseOccupancyWindow(occupancyLines)?.earliest.year ?? null,
    depositPublished: parsedDeposits.plans.length > 0,
    lat,
    lng,
    geoStatus,
    pinLat,
    pinLng,
    pinApproximate,
    pinApproxKind,
  };
}

interface PageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const sp = await searchParams;
  const page = Number(sp.page) || 1;
  const city = typeof sp.city === 'string' ? canonicalCityName(sp.city) : null;
  const status = typeof sp.status === 'string' ? sp.status : null;
  const params = new URLSearchParams();
  if (city) params.set('city', city.toLowerCase());
  if (status) params.set('status', status);
  if (page > 1) params.set('page', String(page));
  const qs = params.toString();
  const count = await getListingCount();
  const cityName = city ? titleCaseCity(city) : null;
  const isFilteredView = Boolean(
    sp.q || sp.minPrice || sp.maxPrice || sp.beds || sp.type || sp.developer || sp.sort || sp.occ || sp.deposit || sp.bounds || sp.view || sp.province || sp.status || sp.city,
  );
  const title = cityName
    ? `Pre-Con Homes in ${cityName} | Findle`
    : 'New Projects in Canada | Findle';
  const description = cityName
    ? `Pre-construction homes in ${cityName} — new condos, towns and detached homes with published prices, deposits and occupancy dates.`
    : count !== null
      ? `Browse ${count}+ pre-construction projects across Canada — condos, towns and detached homes with prices, deposits and occupancy dates.`
      : 'Browse pre-construction projects across Canada — condos, towns and detached homes with prices, deposits and occupancy dates.';
  return {
    title,
    description,
    // B1 (Phase B): a /directory view filtered by city canonicalises to
    // the city page — the /directory?city= URL itself 301s there when it
    // carries no other filters (see proxy.ts), and combined views keep
    // working here with the city page as their canonical.
    alternates: {
      canonical: city
        ? `https://www.findle.global/cities/${canonicalCitySlug(city)}`
        : `https://www.findle.global/directory${!isFilteredView && qs ? `?${qs}` : ''}`,
    },
    // Filtered views canonicalise to the bare directory (or the city
    // page) above; no noindex (Dec 21, 2026). ?q= views are kept out
    // of crawl by robots.txt instead.
  };
}

export default async function DirectoryPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const dirFilters = parseDirectoryFilters(sp);
  const page = dirFilters.page ?? 1;
  const statusParam = typeof sp.status === 'string' ? sp.status : null;
  const stage = statusParam
    ? (statusParam.toLowerCase().replace(/-/g, ' ') === 'coming soon' ? 'COMING SOON' : statusParam.toUpperCase())
    : 'ALL';
  const effCity = dirFilters.city ? canonicalCityName(dirFilters.city).toUpperCase() : null;
  const occParam = typeof sp.occ === 'string' ? sp.occ.trim() : null;
  const depositParam = typeof sp.deposit === 'string' ? sp.deposit.trim() : null;
  const viewParam = typeof sp.view === 'string' ? sp.view.trim().toLowerCase() : 'list';
  const boundsParam = typeof sp.bounds === 'string' ? sp.bounds.trim() : '';
  const q = dirFilters.q ?? '';
  const provinceParam = typeof sp.province === 'string' && isProvinceCode(sp.province) ? sp.province.toUpperCase() : null;

  // Days 8–30 directory caching: the catalogue + verified-units read
  // is anonymous public data (no account/session fields), identical
  // for every visitor, so it is cached for 5 minutes instead of
  // re-querying Supabase on every request (audit: private/no-store,
  // X-Vercel-Cache MISS, ~1.4–2.2s per hit). Filtering/sorting still
  // runs per-request on the cached rows; the HTML response itself
  // stays uncached. A units read failure degrades to project-level
  // matching — it never takes the directory down.
  const fetchCatalogue = unstable_cache(
    async () => {
      const fetchPage = (from: number) =>
        supabase
          .from('c21_portal_listings')
          .select(LIST_SELECT)
          .order('created_at', { ascending: false })
          .range(from, from + 999);
      const [page1, page2, page3, unitsRes] = await Promise.all([
        fetchPage(0),
        fetchPage(1000),
        fetchPage(2000),
        supabase
          .from('project_units')
          .select(
            'project_id, unit_label, floor_plan_name, beds, price_cents, price_basis, last_verified_at, verification_state, status',
          )
          .eq('verification_state', 'verified')
          .eq('status', 'available')
          .limit(1000),
      ]);
      const listingsRes = page1.error || page2.error || page3.error
        ? { error: page1.error || page2.error || page3.error, data: [] }
        : { error: null, data: [...(page1.data || []), ...(page2.data || []), ...(page3.data || [])] };
      if (listingsRes.error) throw listingsRes.error;
      return {
        listings: listingsRes.data as RawRow[],
        units: (unitsRes.error ? [] : unitsRes.data || []) as DirectoryUnitRow[],
      };
    },
    ['directory-catalogue-canada-v3-paged'],
    { revalidate: 1800, tags: ['directory-catalogue'] },
  );
  // R3 perf: count (1h-cached) in parallel with the catalogue
  // (5-min-cached) instead of after it — the first visitor after a
  // cache expiry was paying both round trips sequentially.
  const [{ listings: catalogueRows, units: unitRows }, liveCount] =
    await Promise.all([fetchCatalogue(), getListingCount()]);
  const rows = catalogueRows.map(toRowData);
  const pricedCount = rows.filter((r) => r.np.isPriced).length;

  // Shared matching policy (lib/project-matching) via
  // lib/directory-search (F01): a natural-language q ("3-bedroom
  // townhomes in Brampton under $900K") is parsed into city / type /
  // beds / budget intent; a project/builder name stays a literal
  // substring search. Compound briefs surface plan-verified (same-unit
  // evidence), confirmed, and clearly labelled possible matches —
  // possible is never presented as exact, and a published price is
  // never presented as confirmed availability.
  const resolution = resolveDirectoryCriteria({
    q,
    city: effCity,
    maxPrice: dirFilters.maxPrice,
    minPrice: dirFilters.minPrice,
    beds: dirFilters.beds,
    type: dirFilters.type,
    statusStage: stage,
  });
  // Fuzzy fallback (Sam, Dec 17): exact substring wins; a typo like
  // "Orchid park" still finds Orchard Park, labelled Did-you-mean.
  const fuzzy =
    q && !resolution.intentMode
      ? fuzzyTextSearch(
          rows,
          q,
          (r) => `${r.title ?? ''} ${r.developer ?? ''} ${r.city ?? ''}`,
          (r) => r.title ?? '',
          (r) => regionRank(r.city),
        )
      : { rows, didYouMean: null };
  const textFiltered = fuzzy.rows;
  const didYouMean = fuzzy.didYouMean;
  let pool = selectDirectoryMatches(
    textFiltered,
    unitRows,
    resolution.criteria,
    resolution.surfacePossible,
  );

  // Occupancy year: only years cleanly extractable from occupancy
  // lines. Rows with no determinable year are excluded from a year
  // filter and shown under "Any".
  if (occParam === '2029+') {
    pool = pool.filter((m) => m.row.occupancyYear !== null && m.row.occupancyYear >= 2029);
  } else if (occParam && /^\d{4}$/.test(occParam)) {
    const y = Number(occParam);
    pool = pool.filter((m) => m.row.occupancyYear === y);
  }
  // Deposit: only "published" exists as a facet — no invented thresholds.
  if (depositParam === 'published') {
    pool = pool.filter((m) => m.row.depositPublished);
  }

  // "Search this area": restrict the pool to rows whose pin sits inside
  // the visible map bounds (inclusive). Applied after the other pool
  // filters and before slicing, so the list AND the pins follow the
  // visible map area; totalCount follows automatically. A malformed
  // bounds param is ignored entirely.
  const bounds = parseBounds(boundsParam);
  if (bounds) {
    pool = pool.filter(
      (m) =>
        m.row.pinLat !== null &&
        m.row.pinLng !== null &&
        m.row.pinLat >= bounds.minLat &&
        m.row.pinLat <= bounds.maxLat &&
        m.row.pinLng >= bounds.minLng &&
        m.row.pinLng <= bounds.maxLng,
    );
  }

  if (provinceParam) {
    pool = pool.filter((m) => provinceForCity(m.row.city) === provinceParam);
  }

  // Ranking (Sam, Dec 17): GTA + surrounding first, then rest of
  // Ontario, then other provinces — within each match group, stable.
  if (dirFilters.sort === 'complete') {
    // PR3 default: most complete / selling now first — priced +
    // deposit-published + selling, then priced, within match groups.
    const score = (m: (typeof pool)[number]) =>
      (m.row.np.isPriced ? 4 : 0) + (m.row.depositPublished ? 2 : 0) +
      (((m.row.selling_status ?? '').trim().toLowerCase().includes('selling')) ? 1 : 0);
    const groups = new Map<string, typeof pool>();
    for (const m of pool) { const k=m.label?.kind??'none'; const l=groups.get(k); if(l)l.push(m); else groups.set(k,[m]); }
    pool=[...groups.values()].flatMap(g=>[...g].sort((a,b)=>score(b)-score(a)||regionRank(a.row.city)-regionRank(b.row.city)));
  }
  if (dirFilters.sort === 'newest') {
    const groups = new Map<string, typeof pool>();
    for (const m of pool) {
      const key = m.label?.kind ?? 'none';
      const list = groups.get(key);
      if (list) list.push(m);
      else groups.set(key, [m]);
    }
    pool = [...groups.values()].flatMap((group) =>
      [...group].sort((a, b) => regionRank(a.row.city) - regionRank(b.row.city)),
    );
  }

  // Sort: price sorts rank by published starting price with Pricing-TBA
  // last in BOTH directions (never treated as $0), applied WITHIN each
  // match group so plan-verified / confirmed / possible never interleave.
  // Newest keeps the group order from selectDirectoryMatches.
  if (dirFilters.sort === 'price-asc' || dirFilters.sort === 'price-desc') {
    const intent = dirFilters.sort === 'price-asc' ? 'cheapest' : 'priciest';
    const groups = new Map<string, typeof pool>();
    for (const m of pool) {
      const key = m.label?.kind ?? 'none';
      const list = groups.get(key);
      if (list) list.push(m);
      else groups.set(key, [m]);
    }
    pool = [...groups.values()].flatMap((group) => {
      const sortedRows = sortRowsByIntent(group.map((m) => m.row), intent);
      const byRow = new Map(group.map((m) => [m.row, m]));
      return sortedRows.map((r) => byRow.get(r)!);
    });
  }

  const matchSummary =
    resolution.intentMode || pool.some((m) => m.label)
      ? {
          intentSummary: resolution.intentSummary,
          planProjects: pool.filter((m) => m.label?.kind === 'plan-verified').length,
          planUnits: pool
            .filter((m) => m.label?.kind === 'plan-verified')
            .reduce((sum, m) => sum + m.planUnitCount, 0),
          beds: resolution.criteria.minBeds ?? null,
          confirmed: pool.filter((m) => m.label?.kind === 'confirmed').length,
          possible: pool.filter((m) => m.label?.kind === 'possible').length,
        }
      : null;

  const totalCount = pool.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const safePage = clampPage(page, totalPages);

  // Filter options, computed from the full catalogue (not the filtered
  // pool) so a selection never makes its own chip disappear.
  const builderCounts = new Map<string, number>();
  for (const r of rows) {
    const name = (r.developer || '').trim();
    if (!name) continue;
    builderCounts.set(name, (builderCounts.get(name) ?? 0) + 1);
  }
  const builders: NpBuilderOption[] = [...builderCounts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 15);
  // Occupancy-year options: only current-and-future years are offered
  // as chips (past years such as 2021/2024/2025 do occur in old
  // occupancy lines, but a buyer filters for when a home will be ready).
  // Rows with a past or undeterminable year still show under "Any".
  const occYears = [
    ...new Set(
      rows.map((r) => r.occupancyYear).filter((y): y is number => y !== null && y >= 2026 && y < 2029),
    ),
  ].sort((a, b) => a - b);
  const has2029Plus = rows.some((r) => r.occupancyYear !== null && r.occupancyYear >= 2029);

  // Map pins: exact pins use the canonical rule — geo_status verified,
  // finite coordinates inside Ontario, non-empty slug. geo_status
  // 'approximate' rows with finite in-Ontario coordinates get a pin at
  // their own coords, marked approximate (approxKind 'intersection').
  // "Coming soon" rows with no published address get an approximate
  // city-centre pin (approxKind 'city', see toRowData). Locations are
  // never invented beyond that labelled approximation; rows without a
  // pin stay list-only.
  const pins: NpPin[] = pool
    .map((m) => m.row)
    .filter(
      (r) =>
        r.slug &&
        r.slug.trim() !== '' &&
        r.pinLat !== null &&
        r.pinLng !== null &&
        Number.isFinite(r.pinLat) &&
        Number.isFinite(r.pinLng),
    )
    .map((r) => ({
      slug: r.slug as string,
      name: r.np.title,
      city: r.np.cityLabel,
      builder: r.np.builderLabel ?? '',
      lat: r.pinLat as number,
      lng: r.pinLng as number,
      priceLabel: r.np.isPriced
        ? r.np.priceLabel.startsWith('$')
          ? `From ${r.np.priceLabel}`
          : r.np.priceLabel
        : 'Pricing TBA',
      isTba: !r.np.isPriced,
      priceTag: compactPrice(parsePriceCents(r.price_text)),
      status:
        (r.selling_status ?? '').trim().toLowerCase() === 'coming soon'
          ? ('coming-soon' as const)
          : ('selling' as const),
      isApproximate: r.pinApproximate,
      approxKind: r.pinApproxKind,
    }));

  const keepParams = new URLSearchParams();
  if (q) keepParams.set('q', q);
  if (effCity) keepParams.set('city', effCity.toLowerCase());
  if (provinceParam) keepParams.set('province', provinceParam);
  if (statusParam) keepParams.set('status', statusParam);
  if (dirFilters.minPrice) keepParams.set('minPrice', String(dirFilters.minPrice));
  if (dirFilters.maxPrice) keepParams.set('maxPrice', String(dirFilters.maxPrice));
  if (dirFilters.beds) keepParams.set('beds', String(dirFilters.beds));
  if (dirFilters.type) keepParams.set('type', dirFilters.type);
  if (dirFilters.developer) keepParams.set('developer', dirFilters.developer);
  if (dirFilters.sort !== 'complete') keepParams.set('sort', dirFilters.sort);
  if (occParam) keepParams.set('occ', occParam);
  if (depositParam) keepParams.set('deposit', depositParam);
  if (viewParam === 'map') keepParams.set('view', 'map');
  if (boundsParam) keepParams.set('bounds', boundsParam);
  const pageHref = (p: number) => {
    const ps = new URLSearchParams(keepParams);
    if (p > 1) ps.set('page', String(p));
    const qs = ps.toString();
    return `/directory${qs ? `?${qs}` : ''}`;
  };

  if (page > totalPages) redirect(pageHref(totalPages));

  // Accumulative server rendering: page N shows the first N*24 rows;
  // "Show more projects" links to ?page=N+1. No infinite scroll.
  const listings = pool
    .slice(0, safePage * PAGE_SIZE)
    .map((m) => ({ ...m.row.np, matchLabel: m.label }));
  const hasMore = listings.length < totalCount;
  const hasActiveFilters = Boolean(
    q ||
      resolution.intentMode ||
      effCity ||
      provinceParam ||
      dirFilters.minPrice ||
      dirFilters.maxPrice ||
      dirFilters.beds ||
      dirFilters.type ||
      dirFilters.developer ||
      stage !== 'ALL' ||
      occParam ||
      depositParam ||
      dirFilters.sort !== 'complete' ||
      bounds,
  );

  return (
    <main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            '@id': 'https://www.findle.global/directory#webpage',
            url: 'https://www.findle.global/directory',
            name: 'New Projects in Canada | Findle',
            description:
              'Browse pre-construction projects across Canada — condos, towns and detached homes with prices, deposits and occupancy dates.',
            isPartOf: {
              '@type': 'WebSite',
              name: 'Findle',
              url: 'https://www.findle.global',
            },
          }),
        }}
      />
      <Suspense
        fallback={
          <div className="min-h-[60vh] flex items-center justify-center">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-[rgba(11,21,51,0.14)] border-t-[#0A8EA3]" />
          </div>
        }
      >
        <FuturisticNewProjects
          listings={listings}
          totalCount={totalCount}
          liveCount={liveCount}
          pricedCount={pricedCount}
          pins={pins}
          options={{ cityOptions: CITY_OPTIONS, builders, occupancyYears: occYears, has2029Plus }}
          initial={{
            q,
            province: provinceParam ?? '',
            city: resolution.criteria.city
              ? canonicalCityName(resolution.criteria.city).toUpperCase()
              : 'ALL',
            minPrice: dirFilters.minPrice ? String(dirFilters.minPrice) : '',
            maxPrice: resolution.criteria.maxPrice ? String(resolution.criteria.maxPrice) : '',
            type: resolution.criteria.propertyType ?? '',
            occ: occParam ?? '',
            deposit: depositParam ?? '',
            developer: dirFilters.developer ?? '',
            sort: dirFilters.sort,
            status: statusParam ?? '',
            view: viewParam,
            page: safePage,
            bounds: boundsParam,
          }}
          matchSummary={matchSummary}
          didYouMean={didYouMean}
          hasActiveFilters={hasActiveFilters}
          hasMore={hasMore}
          nextPageHref={pageHref(safePage + 1)}
          pagination={{
            page: safePage,
            totalPages,
            links: Array.from({ length: totalPages }, (_, i) => ({
              page: i + 1,
              href: pageHref(i + 1),
            })),
          }}
        />
      </Suspense>
    </main>
  );
}
