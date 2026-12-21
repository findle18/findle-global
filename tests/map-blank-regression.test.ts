import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, statSync } from 'fs';
import { join } from 'path';
import { MAPLIBRE_WORKER_URL, MAP_STYLE_FALLBACKS } from '../lib/map-fallback';

// Dec 16, 2026: homepage map blank grey on iPhone — HomeMap never set
// the MapLibre worker URL. These tests fail the build if any map
// surface loses its worker setup or fallback chain again.
const root = join(__dirname, '..');
const MAP_SURFACES = [
  'app/cinematic/HomeMap.tsx',
  'app/mls/map.tsx',
  'app/futuristic-new-projects/NpMap.tsx',
];

describe('blank-map regression', () => {
  it('worker file exists in public/ and is non-trivial', () => {
    const p = join(root, 'public', MAPLIBRE_WORKER_URL);
    expect(existsSync(p)).toBe(true);
    expect(statSync(p).size).toBeGreaterThan(100_000);
  });

  it.each(MAP_SURFACES)('%s sets the MapLibre worker URL', (file) => {
    const src = readFileSync(join(root, file), 'utf8');
    expect(src).toMatch(/setWorkerUrl|ensureMapLibreWorker/);
    expect(src).toMatch(/maplibre-gl-worker\.mjs|ensureMapLibreWorker|MAPLIBRE_WORKER_URL/);
  });

  it('home map uses the fallback chain, not a single style', () => {
    const src = readFileSync(join(root, 'app/cinematic/HomeMap.tsx'), 'utf8');
    expect(src).toContain('MAP_STYLE_FALLBACKS');
    expect(MAP_STYLE_FALLBACKS.length).toBeGreaterThanOrEqual(3);
    // last resort must be a different provider (OSM raster)
    expect(JSON.stringify(MAP_STYLE_FALLBACKS.at(-1))).toContain('tile.openstreetmap.org');
  });
});
