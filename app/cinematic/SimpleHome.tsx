// Simplified homepage preview (Sam, Dec 15-16, 2026): feedback was
// "too crowded, so many features we don't understand where to begin,"
// then "simplified page needs to have more info" + "all sections there."
// One clear start (search + Buy / Rent / Finance), then the four sections and
// useful information below in plain sections — no feature removed, no
// first-screen clutter. Pre-construction and resale stay separate.
// Preview only until Sam says deploy.
import { getListingCount } from "../../lib/counts";
import { fetchListings } from "../../lib/proptx";
import { supabase } from "../../lib/supabase";
import { displayStatus } from "../../lib/status";
import { storedValuesForSlug } from "../../lib/city-slugs";
import { formatPrice, formatBeds } from "../../lib/format";
import { placeholderImageUrl } from "../../lib/placeholder";
import VisualDoorsHero from "./VisualDoorsHero";
import LiveStats from "./LiveStats";
import dynamic from "next/dynamic";
const AutoCarousel = dynamic(() => import("./AutoCarousel"));
import { loadActiveSpecials } from "../../lib/specials";
import { SpecialCard } from "../components/FindleSpecials";
import { loadDistressListings } from "../../lib/foreclosures";
const PowerCarousel = dynamic(() => import("./PowerCarousel"));
import "./simple-home.css";
import "./visual-doors.css";

const TABS = [
  { href: "/directory", label: "Homes", sub: "Pre-construction projects" },
  { href: "/mls?view=map", label: "Map", sub: "Resale + rentals on a map" },
  { href: "/my-portal", label: "Saved", sub: "Sign in for saved + alerts" },
  { href: "/tools/hst-rebate-calculator", label: "Tools", sub: "HST, cash, deal score" },
];

// City cards (Sam, Dec 16, 2026): real project photos already used on
// Findle city cards; counts + starting prices load live below — never
// hardcoded, and a failed query omits the numbers, not the card.
const CITIES = [
  { slug: "brampton", name: "Brampton", imageUrl: "/images/cinematic/arbor-grove-brampton.jpg", imageAlt: "Arbor Grove townhomes, Brampton" },
  { slug: "mississauga", name: "Mississauga", imageUrl: "/images/meadowvale-brooks.jpg", imageAlt: "Meadowvale Brooks, Mississauga" },
  { slug: "toronto", name: "Toronto", imageUrl: "/images/cinematic/cities/toronto.jpg", imageAlt: "Akra Living Condos, Toronto" },
  { slug: "caledon", name: "Caledon", imageUrl: "/images/cinematic/north-hill-bolton-aerial.jpeg", imageAlt: "North Hill aerial view, Bolton, Caledon" },
  { slug: "oakville", name: "Oakville", imageUrl: "/images/cinematic/five-oaks-oakville.jpg", imageAlt: "Five Oaks aerial rendering, Oakville" },
  { slug: "milton", name: "Milton", imageUrl: "/images/cinematic/cities/milton.jpg", imageAlt: "Soleil, Milton" },
  { slug: "vaughan", name: "Vaughan", imageUrl: "/images/cinematic/cities/vaughan.jpg", imageAlt: "Valley Brooke Townhomes, Vaughan" },
  { slug: "whitby", name: "Whitby", imageUrl: "/images/cinematic/cities/whitby.jpg", imageAlt: "Station No. 3, Whitby" },
];

// Hot selling projects (Sam, Dec 16, 2026): the same curated selling-now
// showcase as the current homepage. Title, city, builder, price, beds,
// status and photo refresh from the live DB row; a row that is no longer
// selling drops off the strip instead of being shown stale.
const HOT_SLUGS = [
  "arbor-grove-brampton",
  "navera-at-mayfield-village-brampton",
  "five-oaks-oakville",
  "distrikt-trailside-2-0-condos-oakville",
  "meadowvale-brooks-mississauga",
  "north-hill-bolton",
] as const;

type CityCard = (typeof CITIES)[number] & {
  total: number | null;
  selling: number | null;
  fromPrice: number | null;
};

type HotProject = {
  slug: string;
  title: string;
  city: string;
  developer: string | null;
  price: string;
  basis: string | null;
  beds: string | null;
  imageUrl: string;
  imageAlt: string;
};

const priceNumber = (priceText?: string | null): number => {
  const m = String(priceText || "").replace(/,/g, "").match(/\$\s*(\d{5,7})/);
  return m ? parseInt(m[1], 10) : 0;
};

async function loadCityCards(): Promise<CityCard[]> {
  const blank = CITIES.map((c) => ({ ...c, total: null, selling: null, fromPrice: null }));
  try {
    const storedBySlug = new Map(CITIES.map((c) => [c.slug, storedValuesForSlug(c.slug)]));
    const allValues = [...new Set([...storedBySlug.values()].flat())];
    const { data, error } = await supabase
      .from("c21_portal_listings")
      .select("city,selling_status,price_text")
      .in("city", allValues)
      .limit(1000);
    if (error || !data) {
      if (error) console.error("simple-home city cards:", error.message);
      return blank;
    }
    const byCity = new Map<string, { total: number; selling: number; min: number }>();
    for (const r of data as { city: string | null; selling_status: string | null; price_text: string | null }[]) {
      if (!r.city) continue;
      const cur = byCity.get(r.city) ?? { total: 0, selling: 0, min: 0 };
      cur.total += 1;
      if (displayStatus(r.selling_status).status === "SELLING") cur.selling += 1;
      const n = priceNumber(r.price_text);
      if (n > 0 && (cur.min === 0 || n < cur.min)) cur.min = n;
      byCity.set(r.city, cur);
    }
    return CITIES.map((c) => {
      const values = storedBySlug.get(c.slug) ?? [c.name];
      const total = values.reduce((n, v) => n + (byCity.get(v)?.total ?? 0), 0);
      if (!total) return { ...c, total: null, selling: null, fromPrice: null };
      const selling = values.reduce((n, v) => n + (byCity.get(v)?.selling ?? 0), 0);
      let fromPrice: number | null = null;
      for (const v of values) { const m = byCity.get(v)?.min ?? 0; if (m > 0 && (fromPrice === null || m < fromPrice)) fromPrice = m; }
      return { ...c, total, selling, fromPrice };
    });
  } catch (e) {
    console.error("simple-home city cards:", e);
    return blank;
  }
}

async function loadHotProjects(): Promise<HotProject[]> {
  try {
    const { data, error } = await supabase
      .from("c21_portal_listings")
      .select("slug,title,city,developer,selling_status,price_text,price_basis,beds_text,image_url")
      .in("slug", [...HOT_SLUGS]);
    if (error || !data) {
      if (error) console.error("simple-home hot projects:", error.message);
      return [];
    }
    const bySlug = new Map(
      (data as Record<string, string | null>[]).map((r) => [r.slug ?? "", r]),
    );
    const basisLabel = (basis: string | null, priceText: string | null) => {
      const b = (basis || "").trim().toLowerCase();
      const t = (priceText || "").toLowerCase();
      if (b === "net" && !t.includes("net")) return "net of HST rebate";
      if (b === "exclusive" && !t.includes("hst")) return "+ HST";
      if (b === "inclusive" && !t.includes("hst")) return "incl. HST rebate";
      return null;
    };
    return HOT_SLUGS.flatMap((slug) => {
      const r = bySlug.get(slug);
      if (!r?.title || !r.city) return [];
      if (displayStatus(r.selling_status).status !== "SELLING") return [];
      const imageUrl = r.image_url || placeholderImageUrl(r.selling_status);
      if (!imageUrl) return [];
      return [{
        slug,
        title: r.title,
        city: r.city,
        developer: r.developer,
        price: formatPrice(r.price_text),
        basis: basisLabel(r.price_basis, r.price_text),
        beds: formatBeds(r.beds_text),
        imageUrl,
        imageAlt: `${r.title}, ${r.city}`,
      }];
    });
  } catch (e) {
    console.error("simple-home hot projects:", e);
    return [];
  }
}

// My Listings carousel (Sam, Dec 16, 2026): Sam Sharma's own active
// listings first, then Century 21 Property Zone Realty Inc. brokerage
// listings — same synced PropTx IDX data as /my-listings. Display-off,
// sold and expired never appear; nothing labelled "exclusive".
const BROKERAGE = "Century 21 Property Zone Realty Inc.";
type HomeListing = {
  key: string; price: string; perMonth: boolean; address: string;
  city: string | null; beds: number | null; baths: number | null;
  imageUrl: string | null; office: string; mls: string;
};
async function loadMyListings(): Promise<HomeListing[]> {
  try {
    const [mine, sale, lease] = await Promise.all([
      fetchListings("idx", { agent: "Sam Sharma", anyKind: true, top: 12 }).catch(() => null),
      fetchListings("idx", { office: BROKERAGE, top: 12 }).catch(() => null),
      fetchListings("idx", { office: BROKERAGE, rental: true, top: 6 }).catch(() => null),
    ]);
    const seen = new Set<string>();
    const rows = [...(mine?.listings ?? []), ...(sale?.listings ?? []), ...(lease?.listings ?? [])]
      .filter((l) => (seen.has(l.ListingKey) ? false : (seen.add(l.ListingKey), true)))
      .slice(0, 12);
    return rows.map((l) => ({
      key: l.ListingKey,
      price: l.ListPrice ? `$${l.ListPrice.toLocaleString("en-CA")}` : "Price on request",
      perMonth: l.ListingKind === "rental",
      address: l.UnparsedAddress ?? "Address on request",
      city: l.City ?? null,
      beds: l.BedroomsTotal ?? null,
      baths: l.BathroomsTotalInteger ?? null,
      imageUrl: l.Media?.[0]?.MediaURL ?? null,
      office: l.ListOfficeName ?? BROKERAGE,
      mls: l.ListingId ?? l.ListingKey,
    }));
  } catch (e) {
    console.error("simple-home my listings:", e);
    return [];
  }
}

const MORE = [
  { href: "/cities", label: "City guides" },
  { href: "/guides", label: "Guides" },
  { href: "/decision?example=1", label: "Compare buy vs rent" },
  { href: "/home-evaluation", label: "Home Report" },
  { href: "/tools/price-change-tracker", label: "Price-change tracker" },
  { href: "/tools/new-launch-alerts", label: "New-launch alerts" },
  { href: "/pricing", label: "For agents" },
  { href: "/sign-in", label: "Sign in / free account" },
];

const fmt = (n: number | null | undefined) =>
  n && n > 0 ? n.toLocaleString("en-CA") : null;

export default async function SimpleHome() {
  // Distress first, alone (Dec 18, 2026): its remarks seq scan times
  // out when it competes with the parallel loaders below (specials
  // alone fires a query per offer), and hourly ISR then caches the
  // empty Power of Sale section. PowerCarousel also client-fetches
  // /api/foreclosures if this still comes back empty.
  const distress = await loadDistressListings(12).catch(() => ({ listings: [], total: 0, configured: false }));
  const [liveCount, resale, rentals, cityCards, hotProjects, myListings, specials] = await Promise.all([
    getListingCount(),
    fetchListings("idx", { top: 1 }).catch(() => null),
    fetchListings("idx", { top: 1, rental: true }).catch(() => null),
    loadCityCards(),
    loadHotProjects(),
    loadMyListings(),
    loadActiveSpecials().catch(() => []),
  ]);
  const countText = fmt(liveCount);
  const resaleText = fmt(resale?.count);
  const rentalText = fmt(rentals?.count);

  const ways = [
    {
      tag: "Buy — Pre-construction · Canada",
      title: "New builds, before they sell out",
      body: "Builder projects across Canada with prices, deposits, floor plans and incentives in one place. Unknowns are labelled — never invented.",
      points: ["Prices + deposit schedules", "Rebate check", "New-launch alerts"],
      href: "/directory",
      cta: countText ? `Browse ${countText}+ pre-construction projects` : "Browse pre-construction projects",
    },
    {
      tag: "Buy — Resale MLS® · Ontario",
      title: "Homes for sale, on a map",
      body: "Ontario live resale listings kept fully separate from pre-construction. Listing brokerage and MLS® number on every home; sold history with free sign-in.",
      points: ["Map + price pins", "Price-reduced filter", "Book a showing"],
      href: "/mls",
      cta: resaleText ? `Search ${resaleText} Ontario resale homes` : "Search Ontario resale homes",
    },
    {
      tag: "Rent · Ontario",
      title: "Rental homes, real monthly rent",
      body: "Ontario live MLS® rentals with photos, monthly rent and listing brokerage on every card. Save areas and get new-listing alerts.",
      points: ["Monthly rent up front", "Basement + condo filters", "Saved-area alerts"],
      href: "/rentals",
      cta: rentalText ? `Explore ${rentalText} Ontario rentals` : "Explore Ontario rentals",
    },
    {
      tag: "Finance",
      title: "Know your cash before you commit",
      body: "Deposits, down payment, closing costs and monthly payment — checked before you sign, with a licensed mortgage introduction if you want one.",
      points: ["Cash-to-close", "Monthly payment", "Readiness check"],
      href: "/finance",
      cta: "Check your mortgage numbers",
    },
  ];

  const tools = [
    { href: "/tools/hst-rebate-calculator", label: "HST rebate calculator", sub: "Estimate only — may qualify" },
    { href: "/decision?example=1", label: "Buy vs rent vs pre-con", sub: "3-way decision compare" },
    { href: "/home-evaluation", label: "Home Report", sub: "Asking-price range when 8+ comps" },
    { href: "/tools/price-change-tracker", label: "Price-change tracker", sub: "Watch drops + launches" },
    { href: "/tools/deal-score", label: "Deal score", sub: "Findle Score explained" },
    { href: "/guides", label: "Guides", sub: "Plain-English answers" },
  ];

  return (
    <main className="sh-main">
      <VisualDoorsHero countText={countText} resaleText={resaleText} rentalText={rentalText} />
      {/* Sam, Dec 19: home valuation tool highlighted, not a small
          link. Result before contact; asking-price range only with
          8+ comps, never market value; optional REALTOR® review. */}
      <section className="sh-valuation" aria-label="Home Report — home valuation tool">
        <div className="sh-valuation-copy">
          <span className="sh-valuation-tag">Free Home Report · Sell</span>
          <h2>What's your home worth?</h2>
          <p>
            Enter your address and see your result <strong>before</strong> anyone asks
            for contact details: an asking-price range from comparable active listings
            when at least 8 exist (asking prices, not market value — otherwise no number
            is shown), plus a sale-readiness score with your ranked next steps.
            Optional free REALTOR® review from Sales afterwards, only if you want it.
          </p>
        </div>
        <div className="sh-valuation-actions">
          <a className="sh-valuation-cta" href="/home-evaluation">Get my free Home Report →</a>
          <a className="sh-valuation-call" href="tel:+19058054955" aria-label="Call Sales Team at 905-805-4955 about your Home Report">Talk to Sales Team · 905-805-4955</a>
        </div>
      </section>

      <nav className="sh-tabs" aria-label="Findle sections">
        {TABS.map((t) => (
          <a key={t.href} href={t.href} className="sh-tab">
            <strong>{t.label}</strong>
            <small>{t.sub}</small>
          </a>
        ))}
      </nav>

      {/* Sam, Dec 19: pre-con real-count card beside resale/rentals
          (LiveStats fills missing counts from /api/live-counts). */}
      <LiveStats countText={countText} resaleText={resaleText} rentalText={rentalText} />

      <section className="sh-section" aria-label="Ways to use Findle">
        <h2>Everything in Findle, four ways in</h2>
        <p className="sh-lead">Start with one search above. Or pick a way in — each one opens only what you need.</p>
        <div className="sh-ways">
          {ways.map((p) => (
            <article key={p.tag} className="sh-way">
              <span className="sh-tag">{p.tag}</span>
              <h3>{p.title}</h3>
              <p>{p.body}</p>
              <ul>
                {p.points.map((x) => <li key={x}>{x}</li>)}
              </ul>
              <a className="sh-cta" href={p.href}>{p.cta} →</a>
            </article>
          ))}
        </div>
      </section>

      {hotProjects.length > 0 && (
        <section className="sh-section" aria-label="Hot selling projects">
          <h2>Hot selling projects</h2>
          <p className="sh-lead">Selling now — start with these, then confirm current availability and price with the builder.</p>
          <AutoCarousel label="Hot selling projects, auto-sliding" intervalMs={3000}>
            {hotProjects.map((p) => (
              <a key={p.slug} className="sh-hot-card" href={`/projects/${p.slug}`} aria-label={`View ${p.title} pre-construction project in ${p.city}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img decoding="async" src={p.imageUrl} alt={p.imageAlt} loading="lazy" width={640} height={400} />
                <span className="sh-hot-badge">Selling now</span>
                <span className="sh-hot-body">
                  <strong>{p.title}</strong>
                  <small>{p.city}{p.developer ? ` · ${p.developer}` : ""}</small>
                  <span className="sh-hot-price">
                    {p.price}{p.basis ? <em> {p.basis}</em> : null}
                  </span>
                  {p.beds && <small>{p.beds}</small>}
                  <span className="sh-hot-cta">View project →</span>
                </span>
              </a>
            ))}
          </AutoCarousel>
          <p className="sh-section-link"><a href="/directory">See all pre-construction projects →</a></p>
        </section>
      )}

      {specials.length > 0 && (
        <section className="sh-section" aria-label="Findle Specials">
          <h2>Findle Specials 🔥</h2>
          <p className="sh-lead">Current builder promotions — countdown only where the builder gave an end date. Expired specials remove themselves.</p>
          <AutoCarousel label="Findle Specials, auto-sliding" intervalMs={4000}>
            {specials.map((s) => (
              <SpecialCard key={s.id} s={s} />
            ))}
          </AutoCarousel>
          <p className="sh-section-link"><a href="/specials">See all Findle Specials →</a></p>
        </section>
      )}

      {/* Always rendered (Sam, Dec 18, 2026): this section vanished from
          the homepage when the distress query timed out during an ISR
          regeneration. The heading + tracker link now show even if the
          cards fail to load — never silently missing. */}
      <section className="sh-section" aria-label="Power of Sale and Foreclosures">
        <h2>Power of Sale &amp; Foreclosures ⚖️</h2>
        <p className="sh-lead">Ontario MLS® homes listed as power of sale, foreclosure, bank owned, court ordered or estate sale — removed automatically when sold. Listing brokerage + MLS® on every card.</p>
        <PowerCarousel initial={distress.listings} />
        <p className="sh-section-link"><a href="/foreclosures">See all Power of Sale &amp; Foreclosures →</a></p>
      </section>

      <section className="sh-section" aria-label="Popular cities">
        <h2>Start by city</h2>
        <p className="sh-lead">Pick a city — projects, prices and guides for that city only.</p>
        <AutoCarousel label="Cities, auto-sliding" intervalMs={6000}>
          {cityCards.map((c) => (
            <a key={c.slug} className="sh-city-card" href={`/cities/${c.slug}`} aria-label={`Explore pre-construction projects in ${c.name}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img decoding="async" src={c.imageUrl} alt={c.imageAlt} loading="lazy" width={640} height={400} />
              <span className="sh-city-body">
                <strong>{c.name}</strong>
                {c.total ? (
                  <small>{c.total} projects{c.selling ? ` · ${c.selling} selling now` : ""}</small>
                ) : (
                  <small>Projects + city guide</small>
                )}
                {c.fromPrice ? (
                  <span className="sh-city-price">From ${c.fromPrice.toLocaleString("en-CA")}</span>
                ) : null}
                <span className="sh-city-cta">Explore {c.name} →</span>
              </span>
            </a>
          ))}
        </AutoCarousel>
        <p className="sh-section-link"><a href="/cities">All cities →</a></p>
      </section>

      {myListings.length > 0 && (
        <section className="sh-section" aria-label="My listings">
          <h2>My Listings</h2>
          <p className="sh-lead">Including listings from my brokerage — Century 21 Property Zone Realty Inc.</p>
          <AutoCarousel label="My listings, auto-sliding" intervalMs={5000}>
            {myListings.map((l) => (
              <a key={l.key} className="sh-listing-card" href={`/mls/${encodeURIComponent(l.key)}`} aria-label={`View resale listing at ${l.address}`}>
                {l.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img decoding="async" src={l.imageUrl} alt={l.address} loading="lazy" width={640} height={400} />
                ) : null}
                <span className="sh-listing-body">
                  <span className="sh-listing-price">{l.price}{l.perMonth ? <em> /month · For lease</em> : null}</span>
                  <strong>{l.address}</strong>
                  <small>
                    {[l.city, l.beds ? `${l.beds} bed` : null, l.baths ? `${l.baths} bath` : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                  <span className="sh-listing-credit">Listed by {l.office} · MLS® {l.mls}</span>
                </span>
              </a>
            ))}
          </AutoCarousel>
          <p className="sh-section-link"><a href="/my-listings">View all my listings →</a></p>
        </section>
      )}

      <section className="sh-section" aria-label="How Findle works">
        <h2>How it works</h2>
        <ol className="sh-steps">
          <li><strong>1. Search one door.</strong><span>Buy, rent or finance — pre-construction and resale never mixed.</span></li>
          <li><strong>2. Save + get alerts.</strong><span>Free account for saved homes, shared lists and price/new-listing alerts. Only with your consent.</span></li>
          <li><strong>3. Talk to Sales Team.</strong><span>Book a showing or ask on WhatsApp — a named expert replies, not a call centre.</span></li>
        </ol>
      </section>

      <section className="sh-section" aria-label="Free tools">
        <h2>Free tools</h2>
        <div className="sh-tools">
          {tools.map((t) => (
            <a key={t.href} href={t.href} className="sh-tool">
              <strong>{t.label}</strong>
              <small>{t.sub}</small>
            </a>
          ))}
        </div>
      </section>

      <section className="sh-trust" aria-label="Why trust Findle">
        <h2>Straight numbers. No hype.</h2>
        <ul>
          <li>Unknown price, deposit or date? We label it unknown — we never invent it.</li>
          <li>MLS® homes show the listing brokerage on every card.</li>
          <li>Sold history is members-only and never emailed.</li>
          <li>Free for buyers and renters. Alerts only with consent, unsubscribe anytime.</li>
        </ul>
        <a className="sh-cta" href="/sign-in">Create free account →</a>
      </section>

      <details className="sh-more">
        <summary>More in Findle</summary>
        <div className="sh-more-grid">
          {MORE.map((m) => (
            <a key={m.href} href={m.href}>{m.label} →</a>
          ))}
        </div>
      </details>
      <p className="sh-note">
        Start with one search. Saved homes, alerts and agent tools appear after free sign-in.
      </p>
    </main>
  );
}
