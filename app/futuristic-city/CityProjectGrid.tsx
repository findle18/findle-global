'use client';

// City project grid — client island (cache fix, Dec 22, 2026).
//
// ?status= / ?show=all used to be read from server `searchParams`,
// which made /cities/[city] dynamic (private, no-store) despite
// `revalidate = 300`. The filter now lives here so the bare city URL
// (the canonical) is ISR-cached and shared by every visitor; saved /
// signed-in state stays client-only (ListingCard / FavoriteButton).
//
// The grid itself server-renders with the bare-URL view (selling
// first, 12-card cap) so the canonical HTML keeps its cards and
// internal links. Only the tiny SearchParamsReader sits inside
// <Suspense>: useSearchParams client-renders up to the closest
// Suspense boundary on a static route, so wrapping the whole grid
// would drop it from the initial HTML. The reader syncs the params
// into grid state after hydration and on every search-only
// navigation (View all / Show all / MarketPulse ?status=selling
// links, back/forward) — the same views the server used to render.
import Link from 'next/link';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import ListingCard from '../components/ListingCard';
import { displayStatus } from '../../lib/status';
import { CITY_STATUS_LABELS, parseCityShowAll, parseCityStatus } from '../../lib/city-filter';

const GRID_LIMIT = 12;

export interface CityGridListing {
  id: string;
  slug?: string | null;
  title: string;
  price_text?: string;
  beds_text?: string;
  sqft_text?: string;
  image_url?: string;
  video_url?: string;
  city?: string;
  developer?: string;
  selling_status?: string;
  neighborhood?: string;
}

interface CityFilter {
  statusFilter: string | null;
  showAll: boolean;
}

function SearchParamsReader({ onChange }: { onChange: (f: CityFilter) => void }) {
  const searchParams = useSearchParams();
  const status = searchParams.get('status');
  const show = searchParams.get('show');
  useEffect(() => {
    onChange({ statusFilter: parseCityStatus(status), showAll: parseCityShowAll(show) });
  }, [status, show, onChange]);
  return null;
}

export default function CityProjectGrid({
  cityName,
  slug,
  total,
  listings,
}: {
  cityName: string;
  slug: string;
  total: number;
  listings: CityGridListing[];
}) {
  const [filter, setFilter] = useState<CityFilter>({ statusFilter: null, showAll: false });
  const onChange = useCallback((next: CityFilter) => {
    setFilter((prev) =>
      prev.statusFilter === next.statusFilter && prev.showAll === next.showAll ? prev : next,
    );
  }, []);
  const { statusFilter, showAll } = filter;
  const statusLabel = statusFilter ? CITY_STATUS_LABELS[statusFilter] : null;
  const filteredListings = statusFilter
    ? listings.filter(
        (r) => displayStatus(r.selling_status).status === statusFilter.toUpperCase().replace(/-/g, '_'),
      )
    : listings;
  const grid = showAll ? filteredListings : filteredListings.slice(0, GRID_LIMIT);
  const showAllHref = statusFilter ? `?status=${statusFilter}&show=all` : '?show=all';
  const bareCityHref = `/cities/${slug}`;

  return (
    <section aria-label={`Pre-construction projects in ${cityName}`} className="city-section">
      <Suspense fallback={null}>
        <SearchParamsReader onChange={onChange} />
      </Suspense>
      <div className="city-section-head">
        <h2>{statusLabel ? `${statusLabel} projects in ${cityName}` : `${cityName} projects — selling first`}</h2>
        {statusFilter ? (
          <Link href={bareCityHref} className="city-text-link shrink-0">
            Show all {total} {cityName} projects →
          </Link>
        ) : !showAll && filteredListings.length > GRID_LIMIT ? (
          <Link href={showAllHref} className="city-text-link shrink-0">
            View all {filteredListings.length} {cityName} projects →
          </Link>
        ) : null}
      </div>
      <div className="city-grid">
        {grid.map((r) => (
          <ListingCard key={r.id} listing={r} />
        ))}
      </div>
      <p className="city-grid-more">
        {statusFilter ? (
          <Link href={bareCityHref} className="city-btn city-btn-dark">
            Show all {total} {cityName} projects <span className="city-arr">↗</span>
          </Link>
        ) : !showAll && filteredListings.length > GRID_LIMIT ? (
          <Link href={showAllHref} className="city-btn city-btn-dark">
            Browse all {filteredListings.length} {cityName} projects <span className="city-arr">↗</span>
          </Link>
        ) : showAll ? (
          <Link href={bareCityHref} className="city-btn city-btn-dark">
            Show fewer {cityName} projects <span className="city-arr">↗</span>
          </Link>
        ) : null}
      </p>
    </section>
  );
}
