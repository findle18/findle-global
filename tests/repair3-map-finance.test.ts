import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// Repair3 Dec 18 2026: map could-not-load / retry-fails, directory popup
// spacing, Finance shared nav. Source-level guards (behaviour verified
// headless against the production build + failure injection).
describe('repair3 map resilience', () => {
  const map = read('app/mls/map.tsx');
  const css = read('app/mls/mls.module.css');

  it('cluster font is a single OpenFreeMap fontstack (combined stack 404s)', () => {
    expect(map).not.toContain("'Noto Sans Bold', 'Noto Sans Regular'");
    expect(map).toContain("'text-font': ['Noto Sans Bold']");
  });

  it('glyph/sprite/font errors never raise the banner or walk fallbacks', () => {
    expect(map).toContain('/glyph|sprite|font/i');
    expect(map).toContain('tileErrCount >= 6');
  });

  it('pins re-added on every style load (fallback/satellite setStyle)', () => {
    expect(map).toContain("map.on('style.load'");
    expect(map).toContain('addPinLayers(map)');
  });

  it('error note wraps and Retry stays tappable (no nowrap pill clip)', () => {
    const fix = css.slice(css.indexOf('Repair3 Dec 18'));
    expect(fix).toContain('.mapNote{white-space:normal;overflow:visible');
    expect(fix).toContain('.mapNote button{');
    expect(fix).toContain('min-height:40px');
  });

  it('directory hover tip name and city do not run together', () => {
    const np = read('app/futuristic-new-projects/NpMap.tsx');
    expect(np).toContain("<strong>{hovered.pin.name}</strong>{' '}");
    const npCss = read('app/futuristic-new-projects/futuristic-new-projects.css');
    expect(npCss).toContain('.np-hover-tip strong{display:block}');
  });
});

describe('repair3 finance shared nav', () => {
  const layout = read('app/finance/layout.tsx');

  it('uses SharedNav with Finance active, not legacy SiteNavbar', () => {
    expect(layout).toContain('<SharedNav active="finance" />');
    expect(layout).not.toContain('import SiteNavbar');
    expect(layout).not.toContain('import SiteChrome');
  });

  it('shared disclosure footer carries provider, licence and phone', () => {
    expect(layout).toContain('FINANCE_PROVIDER.brokerageLicence');
    expect(layout).toContain('FINANCE_PROVIDER.phone');
    expect(layout).toContain('RELATIONSHIP_DISCLOSURE');
    expect(layout).not.toContain('438-580');
  });

  it('keeps SiteChrome widgets', () => {
    expect(layout).toContain('PersistentCompareTray');
    expect(layout).toContain('FindleGPTWidget');
  });
});

describe('repair3 geocoder recovery', () => {
  const geo = read('scripts/mls-geocode.py');

  it('transient failures are not cached as 30-day misses', () => {
    expect(geo).toContain('"transient": True');
    expect(geo).toContain('elif r.get("transient"):');
  });

  it('legacy/city-tier rows are upgradeable to exact', () => {
    expect(geo).toContain("geo_source in ('postal','city')");
  });

  it('GTA-first, most-rows-per-building priority; pacing unchanged', () => {
    expect(geo).toContain('todo.sort(key=prio)');
    expect(geo).toContain('PACE_S = 15');
  });
});
