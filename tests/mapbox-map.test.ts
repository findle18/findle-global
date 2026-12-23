import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  parseBBox, formatBBox, inBBox, pinLabel, cardId,
  buildMapUrl, viewHref, searchAreaHref,
} from '../lib/map-bbox';

describe('bbox parsing', () => {
  it('parses minLng,minLat,maxLng,maxLat', () => {
    expect(parseBBox('-79.9,43.6,-79.6,43.8')).toEqual({
      minLng: -79.9, minLat: 43.6, maxLng: -79.6, maxLat: 43.8,
    });
    expect(parseBBox(' -79.9 , 43.6 , -79.6 , 43.8 ')).toBeDefined();
  });
  it('rejects missing, malformed, reversed and out-of-range input', () => {
    for (const bad of [undefined, null, '', 'abc', '1,2,3', '1,2,3,4,5',
      '-79.6,43.6,-79.9,43.8', // reversed lng
      '-79.9,43.8,-79.6,43.6', // reversed lat
      '-79.9,43.6,-79.6,43.6', // zero height
      '-181,43.6,-79.6,43.8', '-79.9,-91,-79.6,43.8',
      'NaN,43.6,-79.6,43.8', '-79.9,43.6,,43.8']) {
      expect(parseBBox(bad as string), String(bad)).toBeUndefined();
    }
  });
  it('formats back to the URL form', () => {
    const b = parseBBox('-79.9000001,43.6,-79.6,43.8')!;
    expect(formatBBox(b)).toBe('-79.9,43.6,-79.6,43.8');
    expect(parseBBox(formatBBox(b))).toEqual({ minLng: -79.9, minLat: 43.6, maxLng: -79.6, maxLat: 43.8 });
  });
});

describe('bbox filtering (exact coords)', () => {
  const b = parseBBox('-79.9,43.6,-79.6,43.8')!;
  it('includes points inside and on the edge, excludes outside', () => {
    expect(inBBox(b, 43.7, -79.76)).toBe(true);
    expect(inBBox(b, 43.6, -79.9)).toBe(true);
    expect(inBBox(b, 43.81, -79.76)).toBe(false);
    expect(inBBox(b, 43.7, -79.5)).toBe(false);
  });
  it('listings without coordinates never match', () => {
    expect(inBBox(b, undefined, -79.76)).toBe(false);
    expect(inBBox(b, 43.7, null)).toBe(false);
    expect(inBBox(b)).toBe(false);
  });
});

describe('price pin labels', () => {
  it('sale $839K / $1.38M, rent $x.xk/mo', () => {
    expect(pinLabel(839000)).toBe('$839K');
    expect(pinLabel(899000)).toBe('$899K');
    expect(pinLabel(1380000)).toBe('$1.38M');
    expect(pinLabel(1250000)).toBe('$1.25M');
    expect(pinLabel(1000000)).toBe('$1M');
    expect(pinLabel(2400, { rental: true })).toBe('$2.4k/mo');
    expect(pinLabel(1850, { rental: true })).toBe('$1.9k/mo');
  });
  it('approximate pins are labelled ~, missing price falls back to city', () => {
    expect(pinLabel(899000, { approximate: true })).toBe('~$899K');
    expect(pinLabel(1380000, { approximate: true })).toBe('~$1.38M');
    expect(pinLabel(2400, { rental: true, approximate: true })).toBe('~$2.4k/mo');
    expect(pinLabel(undefined, { fallback: 'Brampton' })).toBe('Brampton');
    expect(pinLabel(0, { approximate: true, fallback: 'Brampton' })).toBe('~Brampton');
  });
});

describe('toggle + search-area URL param preservation', () => {
  const sp = {
    city: 'Brampton', q: 'Main St', min: '700000', max: '1100000', beds: '3',
    baths: '2', type: 'Detached', parking: '2', sqft: '1200',
    basement: 'finished', lot: '0.1', sort: 'price-asc', view: 'list',
  };
  it('List/Map toggle preserves ALL filter params on both pages', () => {
    for (const path of ['/mls', '/rentals']) {
      const href = viewHref(path, sp, 'map');
      const got = Object.fromEntries(new URLSearchParams(href.split('?')[1]));
      expect(got).toEqual({ ...sp, view: 'map' });
      const back = viewHref(path, got, 'list');
      // List is the default view: no view param (view=list redirects
      // to the clean URL on /rentals — Dec 22, 2026 audit).
      const { view: _view, ...rest } = sp;
      expect(Object.fromEntries(new URLSearchParams(back.split('?')[1])))
        .toEqual(rest);
    }
  });
  it('search-this-area adds bbox and keeps every existing param + map view', () => {
    const current = '?city=Brampton&beds=3&sort=price-asc&view=map&bbox=-80,43,-79,44';
    const href = searchAreaHref('/mls', current, { minLng: -79.9, minLat: 43.6, maxLng: -79.6, maxLat: 43.8 });
    const got = Object.fromEntries(new URLSearchParams(href.split('?')[1]));
    expect(got).toEqual({
      city: 'Brampton', beds: '3', sort: 'price-asc', view: 'map',
      bbox: '-79.9,43.6,-79.6,43.8',
    });
  });
  it('clearing bbox keeps the rest; empty params are dropped', () => {
    expect(buildMapUrl('/rentals', { city: 'Milton', bbox: '-80,43,-79,44', q: '', view: 'map' }, { bbox: null }))
      .toBe('/rentals?city=Milton&view=map');
    expect(buildMapUrl('/mls', {})).toBe('/mls');
  });
});

describe('card id', () => {
  it('is stable and DOM-safe', () => {
    expect(cardId('W1234567')).toBe('mls-card-W1234567');
    expect(cardId('a/b c')).toBe('mls-card-a-b-c');
  });
});

describe('no-token fallback style', () => {
  const src = readFileSync(new URL('../app/mls/map.tsx', import.meta.url), 'utf8');
  it('uses OpenFreeMap Liberty (full-colour), never pale Positron', () => {
    expect(src).toContain('https://tiles.openfreemap.org/styles/liberty');
    expect(src).not.toContain('styles/positron');
  });
  it('OpenFreeMap only: fallback chain kept, no Mapbox/Google token read', () => {
    expect(src).toContain('MAP_STYLE_FALLBACKS');
    expect(src).not.toContain('mapbox://');
    expect(src).not.toContain('NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN');
    expect(src).not.toContain('maps.googleapis.com');
  });
  it('keeps exact navy/cyan + hollow amber approximate pins and attribution', () => {
    expect(src).toContain("'#0B1533'");
    expect(src).toContain("'#42E5F7'");
    expect(src).toContain("'#B45309'");
    expect(src).toContain('attributionControl: { compact: true }');
    expect(src).toContain('cluster: true');
  });
});

describe('free map polish (Dec 15)', () => {
  const src = readFileSync(new URL('../app/mls/map.tsx', import.meta.url), 'utf8');
  it('price pill pins: white pill navy text, cyan selected, amber approx', () => {
    expect(src).toContain('makePill');
    expect(src).toContain("'#42E5F7'");
    expect(src).toContain("'#B45309'");
    expect(src).toContain("'icon-image': ['get', 'pill']");
  });
  it('Liberty contrast tune + fullscreen + smooth cluster zoom', () => {
    expect(src).toContain('tuneLiberty');
    expect(src).toContain('requestFullscreen');
    expect(src).toContain('duration: 650');
  });
});
