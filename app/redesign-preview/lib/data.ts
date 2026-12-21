// Findle Demo 2 preview — data module.
// Ported from Appendix D (build.mjs) of the redesign brief, wired to the
// live `c21_portal_listings` rows. Pure functions only; no fetching here.
import React from 'react';
import { displayStatus, displayStatusText } from '../../../lib/status';

export interface RawRow {
  id: string | number;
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
  is_featured: boolean | null;
  neighborhood: string | null;
  latitude: number | null;
  longitude: number | null;
  // Item 6 (Google Maps pins): geo_status gates pins — only 'verified'
  // rows with real coordinates are plotted. Never guess a location.
  geo_status: string | null;
  created_at: string | null;
}

export interface Project {
  id: string;
  slug: string;
  name: string;
  builder: string;
  city: string;
  area: string | null;
  statusRaw: string;
  priceText: string | null;
  priceBasisCol: string | null;
  beds: string | null;
  sqft: string | null;
  image: string | null;
  lat: number | null;
  lon: number | null;
  geoStatus?: string | null;
  createdAt: string;
  isFeatured: boolean;
}

export function normalizeRow(item: RawRow): Project {
  return {
    id: `c21-${item.id}`,
    slug: item.slug ?? '',
    name: item.title ?? 'Untitled project',
    builder: item.developer || 'Independent builder',
    city: item.city ?? '',
    area: item.neighborhood || null,
    statusRaw: item.selling_status || 'Selling',
    priceText: item.price_text ?? null,
    priceBasisCol: item.price_basis ?? null,
    beds: item.beds_text ?? null,
    sqft: item.sqft_text ?? null,
    image: item.image_url ?? null,
    lat: typeof item.latitude === 'number' ? item.latitude : null,
    lon: typeof item.longitude === 'number' ? item.longitude : null,
    geoStatus: item.geo_status ?? null,
    createdAt: item.created_at ?? '',
    isFeatured: !!item.is_featured,
  };
}

// --- Perf-fix caps (map-ai-performance-plan Part 2a / Part 4) ---
export const MAX_PLOTTED_PINS = 120; // max pins plotted on the map
export const LIST_PAGE_SIZE = 30; // results rows rendered up front (+ Show more)

// --- status() — P1 fix 2026-11-22: derived from the ONE shared
// normalizer (lib/status.ts displayStatus). The redesign previously ran
// its own Appendix D rules (with Sam's Stage 3 corrections, approved
// 2026-11-11): ACTIVE / "Now Selling…" -> Selling now, Sold Out its own
// state. Those rules still labelled every "Coming soon - ..." project
// "Pre-launch" on the homepage while its project page said "Coming
// soon", and nothing stopped a Selling project appearing in the Coming
// soon rail. Now the shared normalizer decides the status and every
// label; the four keys below survive ONLY as visual/filter buckets
// (pin colour, chip style, filter chips) and carry no wording of their
// own. Bucket mapping preserves the old filter behaviour: registration
// -> open, selling -> selling, sold out -> sold, everything else
// (coming soon, on hold, cancelled, resale) -> pre. ---
export type StatusKey = 'open' | 'selling' | 'pre' | 'sold';
export function status(raw: string): { key: StatusKey; label: string } {
  const d = displayStatus(raw);
  const key: StatusKey =
    d.status === 'REGISTRATION'
      ? 'open'
      : d.status === 'SELLING'
        ? 'selling'
        : d.status === 'SOLD_OUT'
          ? 'sold'
          : 'pre';
  return { key, label: d.label };
}

/** Badge text identical to the project page / ListingCard: label + note. */
export function statusText(raw: string): string {
  return displayStatusText(raw);
}

// --- Explore Ontario list views (Sam's change #2, 2026-11-24) ---
// "Recently launched" = added to Findle within the last RECENT_DAYS.
// The window is deliberately 14 days, not 30: c21_portal_listings was
// bulk-loaded on 2026-11-04 (745 of 795 rows share that created_at),
// so a 30-day window would currently swallow the whole catalogue and
// the tab would mean nothing. 14 days isolates the genuine one-by-one
// additions (the daily launch tracker's finds) and stays correct as
// the catalogue ages.
export const RECENT_DAYS = 14;
export const RECENT_MS = RECENT_DAYS * 24 * 3600 * 1000;

export function createdMs(p: Project): number {
  const t = Date.parse(p.createdAt);
  return Number.isFinite(t) ? t : 0;
}

export function isRecentProject(p: Project, now: number): boolean {
  const t = createdMs(p);
  return t > 0 && t <= now && now - t <= RECENT_MS;
}

// "Upcoming" = not yet on sale (Coming soon / Registration per the
// shared normalizer) — plus Selling projects that only just launched
// (added within RECENT_DAYS), the other half of what a buyer means by
// "new". On hold / cancelled / resale rows are never "upcoming".
export function isUpcomingProject(p: Project, now: number): boolean {
  const s = displayStatus(p.statusRaw).status;
  if (s === 'COMING_SOON' || s === 'REGISTRATION') return true;
  return s === 'SELLING' && isRecentProject(p, now);
}

// --- TBA rule (Stage 1 blocker 12): these exact price_text values are no-price ---
export const TBA_TEXTS = new Set(['tba', 'pricing tba', 'coming soon', 'pending']);
export function isTbaPrice(priceText: string | null): boolean {
  if (!priceText) return true;
  return TBA_TEXTS.has(priceText.trim().toLowerCase());
}

// --- price() — Appendix D, with the basis composed from price_text +
//     the typed price_basis column (live DB stores the basis separately).
//     Rule: a trailing "(...)" in the published text wins (published text
//     shown exactly); otherwise the column maps net -> 'Net of HST rebate',
//     inclusive -> 'Incl. HST', exclusive -> 'Excl. HST' (same mapping as
//     app/my-move/page.tsx priceBasisLabel). Returns null when TBA.
export interface PriceParts {
  lines: string[];
  basis: string | null;
}
export function priceParts(p: Project): PriceParts | null {
  if (isTbaPrice(p.priceText)) return null;
  const text = (p.priceText as string).trim();
  const m = text.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  const main = m ? m[1] : text;
  let basis: string | null = m ? m[2] : null;
  if (!basis) {
    const col = (p.priceBasisCol || '').trim().toLowerCase();
    if (col === 'net') basis = 'Net of HST rebate';
    else if (col === 'inclusive') basis = 'Incl. HST';
    else if (col === 'exclusive') basis = 'Excl. HST';
  }
  const parts = main
    .split(';')
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => t.charAt(0).toUpperCase() + t.slice(1));
  return { lines: parts, basis };
}

// --- priceNum() — Appendix D, verbatim. TBA stays null; never guessed. ---
export function priceNum(p: Project): number | null {
  if (!p.priceText) return null;
  const t = p.priceText.toLowerCase();
  const m = t.match(/\$\s?([\d,]+)/);
  if (m && !/\$\d+0s/.test(t.replace(/,/g, ''))) return Number(m[1].replace(/,/g, ''));
  const s = t.match(/\$(\d+)s/);
  return s ? Number(s[1]) * 1000 : null;
}

export const tidyBeds = (b: string | null): string | null => {
  if (!b) return null;
  const n = b.match(/\d\+?/g) || [];
  const bath = b.match(/(\d+)\s*bath/i);
  let out = n.length >= 2 && !bath ? `${n[0]}–${n[1]} bed` : n.length ? `${n[0]} bed` : b;
  if (bath) out += ` · ${bath[1]} bath`;
  return out;
};

export const tidySqft = (s: string | null): string | null =>
  s ? s.replace(/\s*-\s*/g, '–').replace('sq. ft.', 'sq ft') : null;

export const specs = (p: Project): string =>
  [tidyBeds(p.beds), tidySqft(p.sqft)].filter(Boolean).join(' · ');

// --- pickHomepageSets() — Appendix D, verbatim logic ---
export function pickHomepageSets(
  all: Project[],
  home: { featured: string[]; comingSoon: string[]; newest: string[] },
): { featured: Project[]; comingSoon: Project[]; newest: Project[] } {
  const bySlug = new Map(all.map((p) => [p.slug, p]));
  const seen = new Set<string>();
  const take = (slugs: string[]) =>
    slugs
      .map((s) => bySlug.get(s))
      .filter((p): p is Project => !!p && !seen.has(p.slug) && !!seen.add(p.slug));
  return { featured: take(home.featured), comingSoon: take(home.comingSoon), newest: take(home.newest) };
}

// Reference homepage sets (Appendix E slugs, verified live Nov 10).
export const HOME_SLUGS = {
  featured: [
    'five-oaks-oakville',
    'founders-walk-whitchurch-stouffville',
    'preserve-north-oakville',
    'queensville-east-gwillimbury',
    'bridle-path-toronto',
  ],
  comingSoon: [
    'sunstone-towns-vaughan',
    'heartlake-collection-brampton',
    'avenue-towns-markham',
    'arpeggio-caledon',
    'one-bloor-west-toronto',
    'the-bridle-estate-the-bridle-prestige-toronto',
  ],
  // Newest is computed live from created_at (sample list is stale); the
  // slugs below are only the dedupe fallback if the live query is empty.
  newestFallback: [
    'seatonville-by-arista-homes-pickering',
    'soleil-milton',
    'westfield-the-grand-semis-brampton',
    'pangea-condos-markham',
    'the-mason-towns-at-brightwater-mississauga',
  ],
};

// Demo scenes (Appendix D SCENES) — verified live Nov 10.
export const SCENES: { q: string; a: string; slugs: string[] }[] = [
  {
    q: 'Which Vaughan towns are launching soon?',
    a: 'Sunstone Towns by Edenbrook Homes has registration open. Pricing from the $900s.',
    slugs: ['sunstone-towns-vaughan'],
  },
  {
    q: "What's selling in Oakville right now?",
    a: 'Two Oakville communities are selling now. Both prices are shown after the HST rebate.',
    slugs: ['five-oaks-oakville', 'preserve-north-oakville'],
  },
  {
    q: 'Any Markham condos under $650K?',
    a: 'Pangea Condos in Uptown Markham starts at $629,000.',
    slugs: ['pangea-condos-markham'],
  },
];

export const MARKETS = [
  'Toronto', 'Mississauga', 'Brampton', 'Vaughan', 'Markham', 'Oakville',
  'Milton', 'Barrie', 'Pickering', 'Caledon', 'Whitchurch-Stouffville', 'East Gwillimbury',
];

export const WHATSAPP = '14374320003';
export const waProject = (p: Project) =>
  `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(`Hi Sam, I'm interested in ${p.name} on Findle. Can you share more details?`)}`;
export const WA_GENERAL = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent('Hi Sam, I found Findle and I have a question.')}`;

// --- Map: CITY table + projection (Appendix D, verbatim) ---
export const CITY: Record<string, [number, number]> = {
  Toronto: [43.653, -79.383],
  Mississauga: [43.589, -79.644],
  Brampton: [43.731, -79.762],
  Vaughan: [43.837, -79.508],
  Markham: [43.856, -79.337],
  Oakville: [43.467, -79.687],
  Milton: [43.518, -79.877],
  Pickering: [43.838, -79.086],
  Caledon: [43.876, -79.733],
  'Whitchurch-Stouffville': [43.971, -79.245],
  'East Gwillimbury': [44.105, -79.44],
};

export const MAP = { lon0: -80.0, lon1: -78.95, lat0: 43.35, lat1: 44.27, w: 760 };
const KX = Math.cos((43.8 * Math.PI) / 180);
export const MAP_H = Math.round((MAP.w * (MAP.lat1 - MAP.lat0)) / ((MAP.lon1 - MAP.lon0) * KX));
export const proj = (lat: number, lon: number): [number, number] => [
  ((lon - MAP.lon0) / (MAP.lon1 - MAP.lon0)) * MAP.w,
  ((MAP.lat1 - lat) / (MAP.lat1 - MAP.lat0)) * MAP_H,
];
export const poly = (pts: [number, number][]): string =>
  pts.map(([la, lo]) => proj(la, lo).map((v) => v.toFixed(1)).join(',')).join(' ');

export const SHORE: [number, number][] = [
  [43.30, -79.79], [43.36, -79.76], [43.42, -79.70], [43.47, -79.65], [43.53, -79.60],
  [43.56, -79.56], [43.59, -79.51], [43.62, -79.46], [43.635, -79.40], [43.64, -79.36],
  [43.66, -79.31], [43.68, -79.26], [43.71, -79.21], [43.75, -79.16], [43.79, -79.12],
  [43.81, -79.07], [43.83, -79.02], [43.845, -78.95],
];
export const ROADS: [number, number][][] = [
  [[43.50, -79.95], [43.56, -79.80], [43.63, -79.64], [43.68, -79.56], [43.72, -79.48], [43.75, -79.38], [43.77, -79.28], [43.80, -79.17], [43.83, -79.06], [43.85, -78.95]],
  [[43.72, -79.53], [43.80, -79.54], [43.92, -79.56], [44.05, -79.58], [44.2, -79.60]],
  [[43.77, -79.35], [43.88, -79.38], [44.0, -79.41], [44.12, -79.44], [44.2, -79.45]],
  [[43.63, -79.47], [43.58, -79.56], [43.51, -79.63], [43.45, -79.70], [43.38, -79.77]],
];

// --- Map fan-out: DEVIATION from the brief (Sam-approved) ---
// The reference fans same-city pins at a FIXED 36px radius with angles
// stepping 120°, so pins 1, 4, 7, 10… land on the exact same offset —
// Toronto alone (132 pins) stacks ~44 pins on each of 3 points. Instead:
// a golden-angle spiral with a GROWING radius (15px * sqrt(n)), so no two
// pins in a city share an offset and 14px cores do not overlap.
export function fanOffset(n: number): { dx: number; dy: number } {
  if (n === 0) return { dx: 0, dy: 0 };
  const ang = n * 2.399963; // golden angle, radians
  const r = 15 * Math.sqrt(n);
  return { dx: Math.round(Math.cos(ang) * r), dy: Math.round(Math.sin(ang) * r) };
}

export interface ExplorePin {
  p: Project;
  x: number;
  y: number;
  dx: number;
  dy: number;
  num: number | null;
  realCoords: boolean;
}

export function exploreProjects(all: Project[], limit = Infinity): ExplorePin[] {
  const counts: Record<string, number> = {};
  const placed: { x: number; y: number }[] = [];
  // De-collision: two real-coordinate pins (Derry Lane / Meadowvale Brooks,
  // both Mississauga) project 0.44px apart in the live data. Nudge any pin
  // that would land within 39 projection units of an already-placed pin.
  // 39 units renders as >=32px even at the Lighthouse 1350px viewport
  // (canvas ~640px wide, scale ~0.84) — the pin buttons are 32px, so
  // their boxes never overlap, which is what axe target-size actually
  // checks (a diagonal neighbour leaves an unobscured rect <24px even
  // when centres are 24px+ apart). This is the brief's tap-target rule
  // (perf-fix: the old 16px minimum left desktop pins failing Lighthouse
  // target-size after the pin cap changed which pins are plotted). The nudge
  // is a BFS over grid cells expanding from the candidate, so it always
  // finds the closest free cell — the earlier golden-angle spiral search
  // exhausted itself in the dense Toronto/Mississauga blob and left pins
  // stacked (verified by replication: 10 exhausted nudges, min pair
  // distance 6.7 units). Deterministic (price order).
  const CELL = 39;
  // The BFS lattice is finer than the exclusion distance (13 units):
  // nudged pins land on varied offsets instead of one global 39-unit
  // lattice, so dense areas read as a natural scatter, not a dot matrix.
  const GRID = 13;
  const nudge = (x: number, y: number, dx: number, dy: number): { dx: number; dy: number } => {
    const bx = x + dx;
    const by = y + dy;
    const ccx = Math.round(bx / GRID);
    const ccy = Math.round(by / GRID);
    for (let ring = 0; ring <= 120; ring++) {
      for (let ox = -ring; ox <= ring; ox++) {
        for (let oy = -ring; oy <= ring; oy++) {
          if (Math.max(Math.abs(ox), Math.abs(oy)) !== ring) continue;
          const nx = (ccx + ox) * GRID;
          const ny = (ccy + oy) * GRID;
          // Keep the 32px button fully inside the canvas (no half-clipped
          // pins at the map edge).
          if (nx < 20 || nx > MAP.w - 20 || ny < 20 || ny > MAP_H - 20) continue;
          if (!placed.some((q) => (q.x - nx) ** 2 + (q.y - ny) ** 2 < CELL * CELL)) {
            return { dx: nx - x, dy: ny - y };
          }
        }
      }
    }
    return { dx, dy };
  };
  // Perf-fix: place only the pins that will actually be plotted (cheapest
  // first, TBA last, capped by `limit`). Placing all 393 eligible pins and
  // then discarding 273 saturated the 39-unit de-collision grid — late
  // pins exhausted the BFS and landed stacked (verified by replication:
  // 10 exhausted nudges at 393 pins, 0 at 120). The caller still gets
  // the eligible total separately for the "Showing N of M" note.
  return all
    .filter((p) => p.image && CITY[p.city])
    .sort((a, b) => (priceNum(a) ?? Infinity) - (priceNum(b) ?? Infinity))
    .slice(0, limit)
    .map((p) => {
      const n = (counts[p.city] = (counts[p.city] || 0) + 1) - 1;
      let x: number, y: number, dx = 0, dy = 0, realCoords = false;
      if (p.lat !== null && p.lon !== null) {
        [x, y] = proj(p.lat, p.lon);
        realCoords = true;
      } else {
        [x, y] = proj(...CITY[p.city]);
        ({ dx, dy } = fanOffset(n));
      }
      if (placed.some((q) => (q.x - (x + dx)) ** 2 + (q.y - (y + dy)) ** 2 < CELL * CELL)) {
        ({ dx, dy } = nudge(x, y, dx, dy));
      }
      placed.push({ x: x + dx, y: y + dy });
      return { p, x, y, dx, dy, num: priceNum(p), realCoords };
    })
    .sort((a, b) => (a.num ?? Infinity) - (b.num ?? Infinity));
}

// --- Hologram filter definition (Appendix D holoDefs) ---
export function HoloDefs() {
  return React.createElement(
    'svg',
    { className: 'holo-defs', width: 0, height: 0, 'aria-hidden': true, focusable: false },
    React.createElement(
      'filter',
      { id: 'holo-f', colorInterpolationFilters: 'sRGB' },
      React.createElement('feColorMatrix', {
        type: 'matrix',
        values: '0.3 0.59 0.11 0 0 0.3 0.59 0.11 0 0 0.3 0.59 0.11 0 0 0 0 0 1 0',
      }),
      React.createElement('feGaussianBlur', { stdDeviation: 0.7 }),
      React.createElement('feConvolveMatrix', {
        order: 3,
        kernelMatrix: '-1 -1 -1 -1 8 -1 -1 -1 -1',
        preserveAlpha: true,
      }),
      React.createElement('feColorMatrix', {
        type: 'matrix',
        values: '0 0 0 0 0.26 0 0 0 0 0.9 0 0 0 0 0.97 4 4 4 0 -0.12',
      }),
    ),
  );
}

// --- towerSVG() — Appendix D, ported to a React component ---
export function TowerSvg() {
  const cx = 160, w = 150, d = 76, fh = 22, floors = 13, base = 470;
  const pt = (x: number, y: number) => `${x.toFixed(1)},${y.toFixed(1)}`;
  const slab = (y: number) =>
    `M${pt(cx, y - d / 2)} L${pt(cx + w / 2, y)} L${pt(cx, y + d / 2)} L${pt(cx - w / 2, y)} Z`;
  const floorEls: React.ReactNode[] = [];
  for (let i = 0; i <= floors; i++) {
    const y = base - i * fh;
    const cols =
      i < floors
        ? `M${pt(cx - w / 2, y)} V${(y - fh).toFixed(1)} M${pt(cx, y + d / 2)} V${(y + d / 2 - fh).toFixed(1)} M${pt(cx + w / 2, y)} V${(y - fh).toFixed(1)}`
        : '';
    const win =
      i < floors && i > 0
        ? Array.from({ length: 4 }, (_, k) => {
            const t = (k + 1) / 5;
            const x = cx - w / 2 + (w / 2) * t;
            const yy = y + (d / 2) * t - fh * 0.62;
            return `M${pt(x, yy)} v${(fh * 0.4).toFixed(1)}`;
          }).join(' ')
        : '';
    const front = `M${pt(cx - w / 2, y)} L${pt(cx, y + d / 2)} L${pt(cx + w / 2, y)}`;
    floorEls.push(
      React.createElement(
        'g',
        { key: i, className: 'floor', style: { '--n': i } as React.CSSProperties },
        React.createElement('path', {
          className: 'slab',
          pathLength: 1,
          d: i === floors || i === 0 ? slab(y) : front,
        }),
        cols ? React.createElement('path', { className: 'cols', pathLength: 1, d: cols }) : null,
        win ? React.createElement('path', { className: 'win', d: win }) : null,
      ),
    );
  }
  const topY = base - floors * fh;
  const crane = React.createElement(
    'g',
    { className: 'crane' },
    React.createElement('path', {
      d: `M${pt(cx + 20, topY - 4)} V${(topY - 120).toFixed(1)} M${pt(cx - 70, topY - 112)} H${(cx + 120).toFixed(1)} M${pt(cx + 20, topY - 120)} L${pt(cx - 70, topY - 112)} M${pt(cx + 20, topY - 120)} L${pt(cx + 120, topY - 112)}`,
    }),
    React.createElement('path', {
      className: 'hook',
      d: `M${pt(cx + 92, topY - 112)} V${(topY - 60).toFixed(1)}`,
    }),
  );
  return React.createElement(
    'svg',
    { className: 'tower', viewBox: '0 0 320 540', 'aria-hidden': true, focusable: false },
    React.createElement(
      'defs',
      null,
      React.createElement(
        'linearGradient',
        { id: 'tw-g', x1: 0, y1: 1, x2: 0, y2: 0 },
        React.createElement('stop', { offset: 0, stopColor: '#fff', stopOpacity: 0.95 }),
        React.createElement('stop', { offset: 1, stopColor: 'var(--c-cyan)' }),
      ),
    ),
    React.createElement('ellipse', { className: 'tower-pad', cx, cy: base, rx: w * 0.78, ry: d * 0.66 }),
    React.createElement('ellipse', { className: 'tower-pad tower-pad--in', cx, cy: base, rx: w * 0.6, ry: d * 0.5 }),
    React.createElement(
      'g',
      { className: 'tower-lines', stroke: 'url(#tw-g)', fill: 'none', strokeLinejoin: 'round', strokeLinecap: 'round' },
      ...floorEls,
      crane,
    ),
    React.createElement('rect', { className: 'tower-scan', x: 40, y: 0, width: 240, height: 2, rx: 1 }),
  );
}
