import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
const src = readFileSync(new URL('../app/mls/map.tsx', import.meta.url), 'utf8');
// Sam Dec 18 2026: free OpenFreeMap only. Google script/key removed so an
// InvalidKey error box can never appear; Liberty + Esri satellite remain.
describe('openfreemap map (no google)', () => {
  it('Liberty primary, no Google/Mapbox key or script, satellite kept', () => {
    expect(src).toContain('tiles.openfreemap.org/styles/liberty');
    expect(src).toContain('hasGoogleKey = false');
    expect(src).not.toContain('maps.googleapis.com');
    expect(src).not.toContain('NEXT_PUBLIC_GOOGLE_MAPS_API_KEY');
    expect(src).not.toContain('NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN');
    expect(src).not.toContain('gm_authFailure');
    // Dec 19, 2026 map fix: pins are fetched per viewport (bbox), not
    // one unscoped fetch(pinsUrl, ...) for the whole catalogue.
    expect(src).toContain('fetch(`${pinsUrl}');
    expect(src).toContain('bbox=${bbox}');
    expect(src).toContain('Satellite');
    expect(src).toContain('server.arcgisonline.com');
  });
  it('navy/cyan tail pins, clusters, draw, bottom card, Sale/Lease/Sold tabs', () => {
    for (const t of ['#0B1533', '#42E5F7', 'cluster: true', 'Draw area', 'mapInfoPhoto',
      "'Sale','/mls'", "'Lease','/rentals'", "'Sold','/mls/sold'", "'Pre-con','/directory'",
      'on market', 'MLS®'])
      expect(src).toContain(t);
    expect(src).not.toContain('De-Listed');
  });
  it('no key hardcoded', () => { expect(src).not.toMatch(/AIza[0-9A-Za-z_-]{10,}/); });
});
