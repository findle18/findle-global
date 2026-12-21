// Explore Ontario list views (Nov 24, 2026 — Sam's change #2):
//  1. The homepage list is the FULL catalogue, decoupled from the map
//     pins (was: the same capped 120-pin subset — "Showing 120 of 456
//     map projects").
//  2. An "Upcoming" tab: coming soon / registration projects, plus
//     selling projects added within the last 14 days.
//  3. A "Recently launched" tab: added within the last 14 days, sorted
//     by created_at ASCENDING (Sam's explicit direction).
// The 14-day window exists because the catalogue was bulk-loaded on
// 2026-11-04 — a 30-day window would currently match every row.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  RECENT_DAYS,
  RECENT_MS,
  createdMs,
  isRecentProject,
  isUpcomingProject,
  type Project,
} from '../app/redesign-preview/lib/data';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

const NOW = Date.parse('2026-11-24T17:00:00Z');
const daysAgo = (d: number) => new Date(NOW - d * 24 * 3600 * 1000).toISOString();

function proj(partial: Partial<Project>): Project {
  return {
    id: 'c21-1',
    slug: 'test-project-toronto',
    name: 'Test Project',
    builder: 'Test Builder',
    city: 'Toronto',
    area: null,
    statusRaw: 'Selling Now',
    priceText: '$500,000',
    priceBasisCol: null,
    beds: null,
    sqft: null,
    image: 'https://example.com/x.jpg',
    lat: null,
    lon: null,
    createdAt: daysAgo(1),
    isFeatured: false,
    ...partial,
  };
}

describe('isRecentProject — the 14-day window', () => {
  it('RECENT_DAYS is 14 (the bulk-load guard)', () => {
    expect(RECENT_DAYS).toBe(14);
    expect(RECENT_MS).toBe(14 * 24 * 3600 * 1000);
  });

  it('inside the window counts, outside does not', () => {
    expect(isRecentProject(proj({ createdAt: daysAgo(0) }), NOW)).toBe(true);
    expect(isRecentProject(proj({ createdAt: daysAgo(13) }), NOW)).toBe(true);
    expect(isRecentProject(proj({ createdAt: daysAgo(14) }), NOW)).toBe(true);
    expect(isRecentProject(proj({ createdAt: daysAgo(15) }), NOW)).toBe(false);
    // The 2026-11-04 bulk-load cohort is NOT "recently launched".
    expect(isRecentProject(proj({ createdAt: '2026-11-04T16:42:02Z' }), NOW)).toBe(false);
  });

  it('missing or future dates never count', () => {
    expect(isRecentProject(proj({ createdAt: '' }), NOW)).toBe(false);
    expect(isRecentProject(proj({ createdAt: daysAgo(-2) }), NOW)).toBe(false);
    expect(createdMs(proj({ createdAt: '' }))).toBe(0);
  });
});

describe('isUpcomingProject — not-yet-on-sale plus just-launched selling', () => {
  it('coming soon and registration are upcoming regardless of age', () => {
    expect(isUpcomingProject(proj({ statusRaw: 'Coming Soon', createdAt: daysAgo(90) }), NOW)).toBe(true);
    expect(isUpcomingProject(proj({ statusRaw: 'Coming soon - Registration open', createdAt: daysAgo(90) }), NOW)).toBe(true);
    expect(isUpcomingProject(proj({ statusRaw: 'Registration Phase', createdAt: daysAgo(90) }), NOW)).toBe(true);
  });

  it('selling counts only when it just launched', () => {
    expect(isUpcomingProject(proj({ statusRaw: 'Selling Now', createdAt: daysAgo(3) }), NOW)).toBe(true);
    expect(isUpcomingProject(proj({ statusRaw: 'Selling Now', createdAt: daysAgo(40) }), NOW)).toBe(false);
  });

  it('sold out / on hold / cancelled are never upcoming', () => {
    expect(isUpcomingProject(proj({ statusRaw: 'Sold Out', createdAt: daysAgo(1) }), NOW)).toBe(false);
    expect(isUpcomingProject(proj({ statusRaw: 'On Hold', createdAt: daysAgo(1) }), NOW)).toBe(false);
    expect(isUpcomingProject(proj({ statusRaw: 'Cancelled', createdAt: daysAgo(1) }), NOW)).toBe(false);
  });
});

describe('wiring — homepage, section, client', () => {
  it('the homepage passes the full catalogue as the list', () => {
    const page = read('app/page.tsx');
    expect(page).toContain('listProjects');
    expect(page).toContain('list={listProjects}');
  });

  it('Explore renders the three tabs and carries the view fields', () => {
    const ex = read('app/redesign-preview/components/Explore.tsx');
    expect(ex).toContain('data-xtab');
    expect(ex).toContain('Recently launched');
    expect(ex).toContain('Upcoming');
    expect(ex).toContain('data-added');
    expect(ex).toContain('data-upcoming');
    expect(ex).toContain('data-list-empty');
    // The list no longer derives from the pins.
    expect(ex).not.toContain('const firstRows = pins.slice');
  });

  it('ExploreClient wires tabs, ascending date sort, and on-demand rows', () => {
    const client = read('app/redesign-preview/components/ExploreClient.tsx');
    expect(client).toContain('[data-xtab]');
    expect(client).toContain('RECENT_MS');
    expect(client).toContain('ensureRow');
    expect(client).toContain('sortList');
  });
});
