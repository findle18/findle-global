// City landing page (2026-11-22, P2 audit fix) — /cities/[city].
// Futuristic White rebrand, Brampton Week 1 (Flood Ontario, Tier 1).
// This page is a thin server wrapper: it fetches the live city data
// via lib/city-page.ts and renders app/futuristic-city/FuturisticCity.
// The old dark page that lived here is superseded — do not restore it.
// Metadata + JSON-LD rules unchanged: exactly one H1; unique title /
// description / canonical per city.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import FuturisticCity from '../../futuristic-city/FuturisticCity';
import { fetchCityPageData } from '../../../lib/city-page';
import { C3_CITY_SLUGS, getCityContent } from '../../../lib/city-content';
import { eligibleForCity, fetchLocalSeoIndex } from '../../../lib/local-seo';
import CityAreaGuide from './CityAreaGuide';
import CityHubDepth from './CityHubDepth';
import { CityPhase4 } from '../../components/Phase4Sections';
import { PHASE4_CITIES, PHASE4_CITY_TITLES } from '../../../lib/signup-phase4';

export const revalidate = 300; // Phase 5: 5-min ISR; ?status= views stay dynamic but share cached city data (lib/city-page).

interface PageProps {
  params: Promise<{ city: string }>;
  searchParams?: Promise<{ status?: string | string[]; show?: string | string[] }>;
}

function money(n: number): string {
  return `$${n.toLocaleString('en-CA')}`;
}

// B1 (Phase B): combined-filter canonicalisation. /directory?city=x&status=y
// 301s to /cities/<slug>?status=y, and the city page honours ?status= by
// filtering the project grid to that status (header totals, FAQ and counts
// stay city-wide — they describe the city, not the view). Only the
// directory's status values are recognised; anything else is ignored.
// ?show=all expands the grid past the 12-card cap (the old "view all in
// the directory" links pointed at /directory?city=, which no longer
// exists). Canonical is always the bare city URL.
const STATUS_LABELS: Record<string, string> = {
  selling: 'Selling',
  'coming-soon': 'Coming soon',
  registration: 'Registration',
  'sold-out': 'Sold out',
  'on-hold': 'On hold',
  cancelled: 'Cancelled',
};

function parseStatus(raw: string | string[] | undefined): string | null {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (!v) return null;
  const norm = v.trim().toLowerCase().replace(/\s+/g, '-');
  return STATUS_LABELS[norm] ? norm : null;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { city } = await params;
  const data = await fetchCityPageData(city);
  if (!data) {
    return {
      title: 'City not found | Findle',
      robots: { index: false, follow: true },
    };
  }
  const selling = data.statusCounts.SELLING;
  // C3 (Phase C, 2026-12-01): top-15 cities get the "(2026)" title and a
  // meta description built from the draft's verified pattern with live
  // figures substituted (147–154 chars with Dec 1 figures; the spec §2
  // template was not used — it runs 4 cities over the 155 cap and 6
  // under the 150 floor; see phase-c working notes decision 15).
  // D1: Alberta city titles say "Alberta", never Ontario.
  const provinceSuffix = data.province !== 'Ontario' ? `, ${data.province}` : '';
  const isTop15 = C3_CITY_SLUGS.has(data.slug);
  const title = PHASE4_CITY_TITLES[data.slug] ?? (isTop15
    ? `Pre-Construction Homes in ${data.cityName} (2026) | Findle`
    : `Pre-Construction Homes in ${data.cityName}${provinceSuffix} | Findle`);
  const metaPattern = getCityContent(data.storedCity)?.metaPattern;
  const pricePart =
    data.lowestPrice !== null ? `, from ${money(data.lowestPrice)}` : '';
  const fallbackDescription =
    `Browse ${data.total} pre-construction projects in ${data.cityName}${provinceSuffix} — ${selling} selling now${pricePart}. ` +
    `New condos, towns and detached homes with VIP access to floor plans, pricing and builder incentives.`;
  const description =
    isTop15 && metaPattern && data.medianPrice !== null && data.minPrice !== null
      ? metaPattern
          .replaceAll('{total}', String(data.total))
          .replaceAll('{median}', money(data.medianPrice))
          .replaceAll('{min}', money(data.minPrice))
      : fallbackDescription;
  return {
    title,
    description: description.slice(0, 155),
    alternates: { canonical: `https://www.findle.global/cities/${data.slug}` },
    openGraph: {
      title,
      description: description.slice(0, 155),
      url: `https://www.findle.global/cities/${data.slug}`,
      type: 'website',
      // D4 (2026-12-01): no images here — the colocated
      // opengraph-image.tsx route supplies og:image. Next 16 ignores a
      // file-based image when this segment's metadata sets openGraph.images.
    },
    // D4: twitter block carried explicitly — a child twitter object
    // replaces the root's wholesale, so title/description ride along
    // with the dynamic image pointer. With generateImageMetadata the
    // file-based image URL gains the /<id> suffix (id = city slug) —
    // the bare opengraph-image path 404s.
    twitter: {
      card: 'summary_large_image',
      title,
      description: description.slice(0, 155),
      images: [`/cities/${data.slug}/opengraph-image/${data.slug}`],
    },
  };
}

export default async function CityPage({ params, searchParams }: PageProps) {
  const { city } = await params;
  const data = await fetchCityPageData(city);
  if (!data) notFound();
  const sp = (await searchParams) || {};
  const statusFilter = parseStatus(sp.status);
  const showAll = sp.show === 'all';
  // Dec 3, 2026 (Ontario local SEO): eligible landing pages for this
  // city, linked from the hub. Alberta/sparse cities get none.
  let localSeoLandings: ReturnType<typeof eligibleForCity> = [];
  try {
    localSeoLandings = eligibleForCity(await fetchLocalSeoIndex(), data.slug);
  } catch {
    // Hub must render even if the landing index read fails.
  }

  return (
    <>
    <FuturisticCity
      data={data}
      statusFilter={statusFilter}
      showAll={showAll}
      localSeoLandings={localSeoLandings}
    />
    <CityHubDepth data={data} landings={localSeoLandings} />
    {PHASE4_CITIES.has(data.slug) && <CityPhase4 city={data.cityName} slug={data.slug} listings={data.listings} total={data.total} selling={data.statusCounts.SELLING} medianPrice={data.medianPrice} minPrice={data.minPrice} maxPrice={data.maxPrice} homeTypes={data.homeTypes} depositInfoCount={data.depositInfoCount} />}
    <CityAreaGuide data={data} />
    </>
  );
}
