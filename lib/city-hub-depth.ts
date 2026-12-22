// SEO round 4 Phase 5 — deeper city hubs (top 10 cities).
// Every figure is derived from database rows already on the page
// (lib/city-page) or, for nearest cities, from the stored project
// coordinates in c21_portal_listings. Nothing is invented: a deposit
// percentage is shown only when a deposit line states it as a total,
// an occupancy year only when the project's own occupancy line names
// one, and specials come from the public Findle Specials seed
// (lib/specials — broker-private terms never enter that file).
import { cache } from 'react';
import { supabase } from './supabase';
import { occupancyLine } from './project-meta';
import { canonicalCitySlug, displayNameForSlug, provinceForSlug } from './city-slugs';
import type { FindleSpecial } from './specials';

export const TOP10_CITY_SLUGS = new Set([
  'toronto', 'vaughan', 'brampton', 'mississauga', 'oakville',
  'milton', 'markham', 'caledon', 'hamilton', 'ottawa',
]);

/**
 * Stated total deposit percentage from deposit lines, or null.
 * Only an explicit total counts ("15% total", "total deposit 15%",
 * "15% deposit") — an instalment ("5% on signing") is never
 * promoted to a total.
 */
export function depositTotalPercent(depositList: string[] | null | undefined): string | null {
  const lines = depositList || [];
  for (const line of lines) {
    const m =
      line.match(/(\d+(?:\.\d+)?)\s*%\s*(?:total|deposit)\b/i) ||
      line.match(/\btotal(?:\s+deposit)?\s*(?:of\s*)?:?\s*(\d+(?:\.\d+)?)\s*%/i) ||
      line.match(/\bdeposit\s*(?:of\s*)?:?\s*(\d+(?:\.\d+)?)\s*%/i);
    if (m) return `${m[1]}%`;
  }
  return null;
}

/** One-line schedule summary from the stored deposit lines. */
export function depositScheduleSummary(depositList: string[] | null | undefined): string {
  const text = (depositList || []).map((l) => l.trim()).filter(Boolean).join(' · ');
  return text.length > 300 ? `${text.slice(0, 297).trimEnd()}…` : text;
}

/** Published occupancy year from a project's highlights, or null. */
export function occupancyYear(highlights: string[] | null | undefined): number | null {
  const line = occupancyLine(highlights);
  if (!line) return null;
  const years = [...line.matchAll(/\b(20\d\d)\b/g)].map((m) => parseInt(m[1], 10));
  return years.length ? years[years.length - 1] : null;
}

export interface OccupancyTimeline {
  byYear: { year: number; count: number }[];
  published: number;
  notPublished: number;
}

export function occupancyTimeline(
  rows: { highlights?: string[] | null }[],
): OccupancyTimeline {
  const counts = new Map<number, number>();
  let published = 0;
  for (const r of rows) {
    const y = occupancyYear(r.highlights);
    if (y === null) continue;
    published += 1;
    counts.set(y, (counts.get(y) || 0) + 1);
  }
  return {
    byYear: [...counts.entries()]
      .map(([year, count]) => ({ year, count }))
      .sort((a, b) => a.year - b.year),
    published,
    notPublished: rows.length - published,
  };
}

/**
 * Active public specials for one city. The seed city field may name a
 * community plus its city ("Stittsville (Ottawa)") or two places
 * ("Guelph / Elora") — any named place matching the slug counts.
 */
export function specialsForCity<T extends Pick<FindleSpecial, 'city'>>(
  specials: T[],
  citySlug: string,
): T[] {
  return specials.filter((s) =>
    s.city
      .split(/[/()]/)
      .map((part) => canonicalCitySlug(part.trim()))
      .filter(Boolean)
      .includes(citySlug),
  );
}

export interface CityPoint {
  slug: string;
  name: string;
  province: string;
  lat: number;
  lng: number;
}

function haversineKm(a: CityPoint, b: CityPoint): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** Nearest other cities in the same province, by stored coordinates. */
export function nearestCities(points: CityPoint[], slug: string, limit = 4): CityPoint[] {
  const self = points.find((p) => p.slug === slug);
  if (!self) return [];
  return points
    .filter((p) => p.slug !== slug && p.province === self.province)
    .sort((a, b) => haversineKm(self, a) - haversineKm(self, b))
    .slice(0, limit);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * City points from stored project coordinates (median pin per city,
 * so one misplaced pin cannot move a city). Paginated past the
 * 1,000-row PostgREST cap. Failure returns [] — the hub still renders.
 */
export const fetchCityPoints = cache(async (): Promise<CityPoint[]> => {
  try {
    const bySlug = new Map<string, { lats: number[]; lngs: number[] }>();
    for (let from = 0; from < 4000; from += 1000) {
      const { data, error } = await supabase
        .from('c21_portal_listings')
        .select('city, latitude, longitude')
        .not('latitude', 'is', null)
        .not('longitude', 'is', null)
        .range(from, from + 999);
      if (error || !data || data.length === 0) break;
      for (const row of data as { city: string; latitude: number; longitude: number }[]) {
        const slug = canonicalCitySlug(row.city || '');
        if (!slug || !Number.isFinite(row.latitude) || !Number.isFinite(row.longitude)) continue;
        const entry = bySlug.get(slug) || { lats: [], lngs: [] };
        entry.lats.push(row.latitude);
        entry.lngs.push(row.longitude);
        bySlug.set(slug, entry);
      }
      if (data.length < 1000) break;
    }
    return [...bySlug.entries()].map(([slug, v]) => ({
      slug,
      name: displayNameForSlug(slug),
      province: provinceForSlug(slug),
      lat: median(v.lats),
      lng: median(v.lngs),
    }));
  } catch {
    return [];
  }
});
