// Pure helpers for the MLS map (Mapbox-ready, MapLibre fallback):
// bbox parsing/filtering, price-pin labels, and URL building that preserves
// every existing search param. No React / map-library imports — unit-tested
// in tests/mapbox-map.test.ts.

export type BBox = { minLng: number; minLat: number; maxLng: number; maxLat: number };

/** Parse `bbox=minLng,minLat,maxLng,maxLat`. Invalid input -> undefined. */
export function parseBBox(raw?: string | null): BBox | undefined {
  if (!raw) return undefined;
  const parts = raw.split(',').map((s) => (s.trim() === '' ? NaN : Number(s.trim())));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return undefined;
  const [minLng, minLat, maxLng, maxLat] = parts;
  if (minLng < -180 || maxLng > 180 || minLat < -90 || maxLat > 90) return undefined;
  if (minLng >= maxLng || minLat >= maxLat) return undefined;
  return { minLng, minLat, maxLng, maxLat };
}

export function formatBBox(b: BBox): string {
  const r = (n: number) => Number(n.toFixed(6)).toString();
  return `${r(b.minLng)},${r(b.minLat)},${r(b.maxLng)},${r(b.maxLat)}`;
}

/** Exact-coordinate containment check (inclusive edges). */
export function inBBox(b: BBox, lat?: number | null, lng?: number | null): boolean {
  return lat != null && lng != null
    && lng >= b.minLng && lng <= b.maxLng
    && lat >= b.minLat && lat <= b.maxLat;
}

/**
 * Price-pin label, same logic the map has always used:
 * sale `$xk`, rent `$x.xk/mo`, `~` prefix for approximate area pins,
 * city fallback when there is no price.
 */
export function pinLabel(price?: number | null, opts: { rental?: boolean; approximate?: boolean; fallback?: string } = {}): string {
  const approx = opts.approximate ? '~' : '';
  if (!price) return `${approx}${opts.fallback ?? ''}`;
  if (opts.rental) return `${approx}$${(price / 1000).toFixed(1)}k/mo`;
  // PropertyZone-style short price (Sam Dec 18): $1.38M / $839K.
  if (price >= 1_000_000) return `${approx}$${(price / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`;
  return `${approx}$${Math.round(price / 1000)}K`;
}

/** DOM id of a listing card, so a pin click can select/scroll to it. */
export function cardId(listingKey: string): string {
  return `mls-card-${listingKey.replace(/[^A-Za-z0-9_-]/g, '-')}`;
}

type ParamInput = string | URLSearchParams | Record<string, string | undefined>;

/**
 * Build `path?params` preserving ALL existing search params, applying
 * `updates` on top (a null/undefined update removes that param).
 * Used for the List/Map toggle and "Search this area" so filters,
 * sort, bbox etc. are never dropped.
 */
export function buildMapUrl(path: string, current: ParamInput, updates: Record<string, string | null | undefined> = {}): string {
  const p = new URLSearchParams();
  if (typeof current === 'string') {
    new URLSearchParams(current.startsWith('?') ? current.slice(1) : current)
      .forEach((v, k) => p.set(k, v));
  } else if (current instanceof URLSearchParams) {
    current.forEach((v, k) => p.set(k, v));
  } else {
    for (const [k, v] of Object.entries(current)) if (v != null && v !== '') p.set(k, v);
  }
  for (const [k, v] of Object.entries(updates)) {
    if (v == null) p.delete(k); else p.set(k, v);
  }
  const qs = p.toString();
  return qs ? `${path}?${qs}` : path;
}

/** List/Map toggle href that keeps every filter param. List is the
 *  default view, so it carries no `view` param — the clean-URL repair
 *  on /rentals (and canonical search params) strips `view=list`, and
 *  linking to it cost a 307 hop (Dec 22, 2026 broken-link audit). */
export function viewHref(path: string, current: ParamInput, view: 'list' | 'map'): string {
  return buildMapUrl(path, current, { view: view === 'list' ? null : view });
}

/** "Search this area" href: current params + new bbox, staying in map view. */
export function searchAreaHref(path: string, current: ParamInput, bbox: BBox): string {
  return buildMapUrl(path, current, { bbox: formatBBox(bbox), view: 'map' });
}
