// Permanent map resilience (Dec 16, 2026 blank-map incident).
// Root cause: HomeMap never called setWorkerUrl, so MapLibre's worker
// 404'd under Next and tiles never rendered (blank grey on iOS Safari).
// Every MapLibre surface MUST set the worker to the public/ copy, and
// every map MUST have a tile-provider fallback chain so one provider
// outage can never ship a blank map again.
export const MAPLIBRE_WORKER_URL = '/maplibre-gl-worker.mjs';

export function ensureMapLibreWorker(ml: unknown): void {
  (ml as { setWorkerUrl?: (u: string) => void }).setWorkerUrl?.(MAPLIBRE_WORKER_URL);
}

// Ordered tile styles: OpenFreeMap variants, then plain OSM raster as
// the last resort (different provider + protocol, no vector worker
// dependency for tiles). Glyphs stay on OpenFreeMap for pin labels.
export const MAP_STYLE_FALLBACKS: unknown[] = [
  'https://tiles.openfreemap.org/styles/positron',
  'https://tiles.openfreemap.org/styles/bright',
  'https://tiles.openfreemap.org/styles/liberty',
  {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      osm: {
        type: 'raster',
        tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        attribution: '© OpenStreetMap contributors',
      },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#eef2f5' } },
      { id: 'osm', type: 'raster', source: 'osm' },
    ],
  },
];
