// Cinematic Findle homepage content (Dec 1, 2026 prototype at
// /cinematic; Sam Dec 2, 2026: "it is a homepage" — rendered at /
// by app/page.tsx, /cinematic 308-redirects to /).
//
// REAL CONTENT ONLY. Every figure traces to the live site or the live
// DB — see ~/workspace/findle-qa/cinematic-landing-2026-12-01/
// preview-pack.md for the per-fact sources. Sam's wording rule is
// E2 + Sam Dec 3, 2026: exact live numbers from lib/counts.ts
// (single source) — no hardcoded project count anywhere.
// No broker payout figures anywhere on the page.
//
// Prices: the showcase displays the builder-verified anchor prices as
// shown on the live city pages (Phase C copy, November 2026 field
// check), not the raw DB price_text — the two disagree on one row
// (Meadowvale Brooks: DB $1,174,990 vs city page $1,219,990 net);
// the pack flags it. Images, status and slugs come from the live DB
// at request time; if that query fails, the verified Dec 1 snapshot
// below is used instead of an empty page.
import { supabase } from "../../lib/supabase";
import { displayStatus } from "../../lib/status";
import { storedValuesForSlug } from "../../lib/city-slugs";
import { getListingCount, getPricedListingCount } from "../../lib/counts";
import CinematicLanding, {
  type CinematicSlide,
  type CinematicCity,
  type CinematicCompare,
} from "./CinematicLanding";

// Showcase order: Brampton, Brampton, Oakville, Oakville, Mississauga, Caledon.
const SHOWCASE_SLUGS = [
  "arbor-grove-brampton",
  "navera-at-mayfield-village-brampton",
  "five-oaks-oakville",
  "distrikt-trailside-2-0-condos-oakville",
  "meadowvale-brooks-mississauga",
  "north-hill-bolton",
] as const;

// Builder-verified anchor prices as displayed on the live city pages
// (lib/city-content.ts, Phase C, November 2026 field check).
const VERIFIED_PRICE: Record<string, string> = {
  "arbor-grove-brampton": "From $711,000 net",
  "navera-at-mayfield-village-brampton": "From $999,999",
  "five-oaks-oakville": "From $799,106 net",
  "distrikt-trailside-2-0-condos-oakville": "From $379,900 net",
  "meadowvale-brooks-mississauga": "From $1,219,990 net",
  "north-hill-bolton": "From $789,900",
};

// One verified detail line per slide, from the same city-page anchors.
const VERIFIED_DETAIL: Record<string, string> = {
  "arbor-grove-brampton":
    "Freehold towns · 1,600–2,150 sq ft · Castlemore · Completion 2028 (estimated)",
  "navera-at-mayfield-village-brampton":
    "Detached 4–8 bed · 2,055–3,655 sq ft · Closing fall 2027",
  "five-oaks-oakville":
    "Towns 3–5 bed · 1,388–2,637 sq ft · Closings from Aug 2028",
  "distrikt-trailside-2-0-condos-oakville":
    "Condos 1–3 bed · 484–1,400 sq ft · Move-in ready",
  "meadowvale-brooks-mississauga":
    "28′ semis · 3–4 bed · 2,021–3,549 sq ft · Derry Road West",
  "north-hill-bolton":
    "25′ towns · 3–4 bed · 1,351–2,618 sq ft · Closings Summer 2028",
};

// Same verified photos, served same-origin: the VM's headless Chromium
// cannot fetch Supabase storage through the egress tunnel, so the
// prototype could not be visually verified with remote URLs. The local
// files are byte-identical copies of the Supabase originals (SHA-256
// checked Dec 2, 2026) — the live DB rows still point at Supabase, so
// the normalizer below maps them to the local copies at render time.
const LOCAL_IMAGE: Record<string, string> = {
  "https://dtmgulknjiogxnrcutgl.supabase.co/storage/v1/object/public/images/arbor-grove-brampton.jpg":
    "/images/cinematic/arbor-grove-brampton.jpg",
  "https://dtmgulknjiogxnrcutgl.supabase.co/storage/v1/object/public/images/projects/five-oaks-oakville.jpg":
    "/images/cinematic/five-oaks-oakville.jpg",
  "https://dtmgulknjiogxnrcutgl.supabase.co/storage/v1/object/public/images/projects/distrikt-trailside-2-0-condos-oakville.jpg":
    "/images/cinematic/distrikt-trailside-2-0-condos-oakville.jpg",
  "https://dtmgulknjiogxnrcutgl.supabase.co/storage/v1/object/public/images/north-hill-bolton-aerial.jpeg":
    "/images/cinematic/north-hill-bolton-aerial.jpeg",
};
const localImage = (url: string | null | undefined, fallback: string) =>
  (url ? LOCAL_IMAGE[url] ?? url : fallback);

// Verified Dec 1, 2026 via sbq against the live DB — fallback only.
const FALLBACK_SLIDES: CinematicSlide[] = [
  {
    slug: "arbor-grove-brampton",
    title: "Arbor Grove",
    city: "Brampton",
    developer: "Royal Pine Homes",
    price: "From $711,000 net",
    detail: VERIFIED_DETAIL["arbor-grove-brampton"],
    imageUrl:
      "/images/cinematic/arbor-grove-brampton.jpg",
    imageAlt: "Arbor Grove townhomes, Brampton",
    status: "Selling Now",
  },
  {
    slug: "navera-at-mayfield-village-brampton",
    title: "Navera at Mayfield Village",
    city: "Brampton",
    developer: "DiGreen Homes",
    price: "From $999,999",
    detail: VERIFIED_DETAIL["navera-at-mayfield-village-brampton"],
    imageUrl: "/images/navera.jpg",
    imageAlt: "Navera at Mayfield Village, Brampton",
    status: "Selling Now",
  },
  {
    slug: "five-oaks-oakville",
    title: "Five Oaks",
    city: "Oakville",
    developer: "Caivan",
    price: "From $799,106 net",
    detail: VERIFIED_DETAIL["five-oaks-oakville"],
    imageUrl:
      "/images/cinematic/five-oaks-oakville.jpg",
    imageAlt: "Five Oaks aerial rendering, Oakville",
    status: "Selling Now",
  },
  {
    slug: "distrikt-trailside-2-0-condos-oakville",
    title: "Distrikt Trailside 2.0 Condos",
    city: "Oakville",
    developer: "Distrikt Developments",
    price: "From $379,900 net",
    detail: VERIFIED_DETAIL["distrikt-trailside-2-0-condos-oakville"],
    imageUrl:
      "/images/cinematic/distrikt-trailside-2-0-condos-oakville.jpg",
    imageAlt: "Distrikt Trailside 2.0 Condos, Oakville",
    status: "Selling Now",
  },
  {
    slug: "meadowvale-brooks-mississauga",
    title: "Meadowvale Brooks",
    city: "Mississauga",
    developer: "Camcos Living",
    price: "From $1,219,990 net",
    detail: VERIFIED_DETAIL["meadowvale-brooks-mississauga"],
    imageUrl: "/images/meadowvale-brooks.jpg",
    imageAlt: "Meadowvale Brooks, Mississauga",
    status: "Selling Now",
  },
  {
    slug: "north-hill-bolton",
    title: "North Hill",
    city: "Caledon",
    developer: "Solmar Developments",
    price: "From $789,900",
    detail: VERIFIED_DETAIL["north-hill-bolton"],
    imageUrl:
      "/images/cinematic/north-hill-bolton-aerial.jpeg",
    imageAlt: "North Hill aerial view, Bolton, Caledon",
    status: "Selling Now",
  },
];

// Explore Ontario city cards. Counts come from the live DB at request
// time (loadCities below) using the same city rules as the linked city
// pages; card photos are real project images already used on Findle
// (local copies under public/images/cinematic/, Dec 2, 2026). No prices
// on cards — counts only.
const CITY_DEFS: {
  slug: string;
  name: string;
  imageUrl: string;
  imageAlt: string;
}[] = [
  { slug: "brampton", name: "Brampton", imageUrl: "/images/cinematic/arbor-grove-brampton.jpg", imageAlt: "Arbor Grove townhomes, Brampton" },
  { slug: "mississauga", name: "Mississauga", imageUrl: "/images/meadowvale-brooks.jpg", imageAlt: "Meadowvale Brooks, Mississauga" },
  { slug: "caledon", name: "Caledon", imageUrl: "/images/cinematic/north-hill-bolton-aerial.jpeg", imageAlt: "North Hill aerial view, Bolton, Caledon" },
  { slug: "oakville", name: "Oakville", imageUrl: "/images/cinematic/five-oaks-oakville.jpg", imageAlt: "Five Oaks aerial rendering, Oakville" },
  { slug: "toronto", name: "Toronto", imageUrl: "/images/cinematic/cities/toronto.jpg", imageAlt: "Akra Living Condos, Toronto" },
  { slug: "vaughan", name: "Vaughan", imageUrl: "/images/cinematic/cities/vaughan.jpg", imageAlt: "Valley Brooke Townhomes, Vaughan" },
  { slug: "markham", name: "Markham", imageUrl: "/images/cinematic/cities/markham.jpg", imageAlt: "Unity Towns, Markham" },
  { slug: "richmond-hill", name: "Richmond Hill", imageUrl: "/images/cinematic/cities/richmond-hill.jpg", imageAlt: "King Oak Estates, Richmond Hill" },
  { slug: "pickering", name: "Pickering", imageUrl: "/images/cinematic/cities/pickering.jpg", imageAlt: "Pickering City Centre, Pickering" },
  { slug: "whitby", name: "Whitby", imageUrl: "/images/cinematic/cities/whitby.jpg", imageAlt: "Station No. 3, Whitby" },
  { slug: "milton", name: "Milton", imageUrl: "/images/cinematic/cities/milton.jpg", imageAlt: "Soleil, Milton" },
  { slug: "hamilton", name: "Hamilton", imageUrl: "/images/cinematic/cities/hamilton.jpg", imageAlt: "Corktown Condos, Hamilton" },
  { slug: "kitchener", name: "Kitchener", imageUrl: "/images/cinematic/cities/kitchener.jpg", imageAlt: "Wildflower Crossing, Kitchener" },
  { slug: "oshawa", name: "Oshawa", imageUrl: "/images/cinematic/cities/oshawa.jpg", imageAlt: "Views, Oshawa" },
  { slug: "burlington", name: "Burlington", imageUrl: "/images/cinematic/cities/burlington.jpg", imageAlt: "Northshore Towns, Burlington" },
  { slug: "halton-hills", name: "Halton Hills", imageUrl: "/images/cinematic/cities/halton-hills.jpg", imageAlt: "Juniper Gate Towns, Halton Hills" },
];

// Verified Dec 2, 2026 against the live DB (public.c21_portal_listings,
// storedValuesForSlug merges + displayStatus selling rule — Toronto
// includes Etobicoke) — fallback only, used if the live query fails.
const FALLBACK_COUNTS: Record<string, { total: number; selling: number }> = {
  brampton: { total: 52, selling: 42 },
  mississauga: { total: 41, selling: 35 },
  caledon: { total: 21, selling: 16 },
  oakville: { total: 41, selling: 34 },
  toronto: { total: 195, selling: 138 },
  vaughan: { total: 47, selling: 35 },
  markham: { total: 33, selling: 26 },
  "richmond-hill": { total: 28, selling: 24 },
  pickering: { total: 28, selling: 27 },
  whitby: { total: 25, selling: 18 },
  milton: { total: 22, selling: 19 },
  hamilton: { total: 22, selling: 19 },
  kitchener: { total: 21, selling: 16 },
  oshawa: { total: 20, selling: 16 },
  burlington: { total: 9, selling: 5 },
  "halton-hills": { total: 3, selling: 3 },
};

const fallbackCities = (): CinematicCity[] =>
  CITY_DEFS.map((def) => ({ ...def, ...FALLBACK_COUNTS[def.slug] }));

async function loadCities(): Promise<CinematicCity[]> {
  try {
    // Same city rules as the linked city pages (lib/city-page.ts):
    // merged stored values per slug (Etobicoke counts under Toronto)
    // and "selling" by the shared displayStatus() (FND-002), which also
    // counts empty/unknown statuses as selling — never a narrower
    // predicate, or the card would disagree with its own guide page.
    const storedBySlug = new Map(
      CITY_DEFS.map((c) => [c.slug, storedValuesForSlug(c.slug)]),
    );
    const allValues = [...new Set([...storedBySlug.values()].flat())];
    const { data, error } = await supabase
      .from("c21_portal_listings")
      .select("city,selling_status")
      .in("city", allValues)
      .limit(1000);
    if (error || !data) {
      if (error) console.error("cinematic cities fallback:", error.message);
      return fallbackCities();
    }
    const counts = new Map<string, { total: number; selling: number }>();
    for (const r of data as { city: string | null; selling_status: string | null }[]) {
      if (!r.city) continue;
      const cur = counts.get(r.city) ?? { total: 0, selling: 0 };
      cur.total += 1;
      if (displayStatus(r.selling_status).status === "SELLING") cur.selling += 1;
      counts.set(r.city, cur);
    }
    return CITY_DEFS.map((def) => {
      const values = storedBySlug.get(def.slug) ?? [def.name];
      const total = values.reduce((n, v) => n + (counts.get(v)?.total ?? 0), 0);
      const selling = values.reduce((n, v) => n + (counts.get(v)?.selling ?? 0), 0);
      if (!total) return { ...def, ...FALLBACK_COUNTS[def.slug] };
      return { ...def, total, selling };
    });
  } catch (e) {
    console.error("cinematic cities fallback:", e);
    return fallbackCities();
  }
}

type Row = {
  slug: string | null;
  title: string | null;
  city: string | null;
  developer: string | null;
  selling_status: string | null;
  image_url: string | null;
};

async function loadSlides(): Promise<CinematicSlide[]> {
  try {
    const { data, error } = await supabase
      .from("c21_portal_listings")
      .select("slug,title,city,developer,selling_status,image_url")
      .in("slug", [...SHOWCASE_SLUGS]);
    if (error || !data || data.length < SHOWCASE_SLUGS.length) {
      if (error) console.error("cinematic slides fallback:", error.message);
      return FALLBACK_SLIDES;
    }
    const bySlug = new Map(
      (data as Row[]).map((r) => [r.slug ?? "", r]),
    );
    return SHOWCASE_SLUGS.map((slug) => {
      const row = bySlug.get(slug);
      const fb = FALLBACK_SLIDES.find((s) => s.slug === slug)!;
      if (!row) return fb;
      return {
        slug,
        title: row.title ?? fb.title,
        city: row.city ?? fb.city,
        developer: row.developer ?? fb.developer,
        price: VERIFIED_PRICE[slug],
        detail: VERIFIED_DETAIL[slug],
        imageUrl: localImage(row.image_url, fb.imageUrl),
        imageAlt: fb.imageAlt,
        status: row.selling_status ?? fb.status,
      };
    });
  } catch (e) {
    console.error("cinematic slides fallback:", e);
    return FALLBACK_SLIDES;
  }
}

// Sam Dec 3, 2026 mini-compare: Northshore Condos vs Northshore
// Towns (Burlington, National Homes) — both builder-verified against
// the Nov 14, 2026 price list on file: 5% deposit ($10,000 with
// offer, balance to 5% in 30 days), move-in ready. Price text/basis
// refresh from the live DB row; deposit/closing lines are the
// verified price-list facts. Fallback = same verified figures.
const COMPARE_SLUGS = [
  "northshore-condos-burlington",
  "northshore-towns-burlington",
] as const;

const FALLBACK_COMPARE: CinematicCompare[] = [
  {
    slug: "northshore-condos-burlington",
    name: "Northshore Condos",
    city: "Burlington",
    price: "From $330,212 net",
    deposit: "5% total",
    closing: "Move-in ready",
  },
  {
    slug: "northshore-towns-burlington",
    name: "Northshore Towns",
    city: "Burlington",
    price: "From $629,195 net",
    deposit: "5% total",
    closing: "Move-in ready",
  },
];

async function loadCompare(): Promise<CinematicCompare[]> {
  try {
    const { data, error } = await supabase
      .from("c21_portal_listings")
      .select("slug,title,city,price_text,price_basis")
      .in("slug", [...COMPARE_SLUGS]);
    if (error || !data || data.length < COMPARE_SLUGS.length) {
      if (error) console.error("cinematic compare fallback:", error.message);
      return FALLBACK_COMPARE;
    }
    const bySlug = new Map(
      (data as { slug: string | null; title: string | null; city: string | null; price_text: string | null; price_basis: string | null }[]).map(
        (r) => [r.slug ?? "", r],
      ),
    );
    return FALLBACK_COMPARE.map((fb) => {
      const row = bySlug.get(fb.slug);
      if (!row?.price_text) return fb;
      const basis = row.price_basis === "net" ? " net" : "";
      return {
        ...fb,
        name: row.title ?? fb.name,
        city: row.city ?? fb.city,
        price: `${row.price_text}${basis}`,
      };
    });
  } catch (e) {
    console.error("cinematic compare fallback:", e);
    return FALLBACK_COMPARE;
  }
}

export default async function CinematicHome() {
  const slides = await loadSlides();
  const cities = await loadCities();
  const compare = await loadCompare();
  const pricedCount = await getPricedListingCount();
  const liveCount = await getListingCount();
  const countText = liveCount !== null ? liveCount.toLocaleString("en-CA") : null;
  return (
    <CinematicLanding
      countText={countText}
      slides={slides}
      cities={cities}
      compare={compare}
      pricedCount={pricedCount}
      heroPosterUrl="/images/cinematic/continuous-flight-hero-poster.jpg"
    />
  );
}
