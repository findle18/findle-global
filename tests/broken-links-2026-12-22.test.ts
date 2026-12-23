// Dec 22, 2026 broken-link audit fixes (Sam: "Fix all").
// Audit: 4,881 checks; real internal issues were 3 city-hub 404s,
// 2 redirecting sitemap URLs, 3 redirecting internal hrefs, legacy
// /blogs/blog-N + /projects/<slug>/truth + st.-albert/projects 404s,
// and missing root manifest/apple-touch-icon assets.
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  canonicalCitySlug,
  displayNameForSlug,
  storedValuesForSlug,
} from '../lib/city-slugs';
import {
  canonicalAgentHandle,
  canonicalProjectSlug,
  canonicalSitemapUrl,
} from '../lib/sitemap-canonical';
import { viewHref } from '../lib/map-bbox';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

describe('city hub stored-value overrides (sitemap 404s)', () => {
  it('resolves the three 404 city slugs to their stored values', () => {
    expect(storedValuesForSlug('saint-jerome')).toContain('Saint-Jérôme');
    expect(storedValuesForSlug('saint-jerome')).toContain('Saint Jérôme');
    expect(storedValuesForSlug('st-thomas')).toContain('St. Thomas');
    expect(storedValuesForSlug('trois-rivieres')).toContain('Trois-Rivières');
  });
  it('keeps the earlier levis / st-albert overrides', () => {
    expect(storedValuesForSlug('levis')).toContain('Lévis');
    expect(storedValuesForSlug('st-albert')).toContain('St. Albert');
  });
  it('canonicalises accented/dotted spellings to the clean slug', () => {
    expect(canonicalCitySlug('Saint-Jérôme')).toBe('saint-jerome');
    expect(canonicalCitySlug('St. Thomas')).toBe('st-thomas');
    expect(canonicalCitySlug('Trois-Rivières')).toBe('trois-rivieres');
    expect(canonicalCitySlug('st.-thomas')).toBe('st-thomas');
  });
  it('display names carry the real spelling', () => {
    expect(displayNameForSlug('saint-jerome')).toBe('Saint-Jérôme');
    expect(displayNameForSlug('st-thomas')).toBe('St. Thomas');
    expect(displayNameForSlug('trois-rivieres')).toBe('Trois-Rivières');
  });
});

describe('sitemap emits canonical URLs only', () => {
  it('rewrites retired project slugs to the canonical project', () => {
    expect(canonicalProjectSlug('northgate-trails-ajax')).toBe(
      'north-gate-trails-ajax',
    );
    expect(
      canonicalSitemapUrl(
        'https://www.findle.global/projects/northgate-trails-ajax',
      ),
    ).toBe('https://www.findle.global/projects/north-gate-trails-ajax');
  });
  it('rewrites the samsharma handle to sam-sharma', () => {
    expect(canonicalAgentHandle('samsharma')).toBe('sam-sharma');
    expect(
      canonicalSitemapUrl('https://www.findle.global/agents/samsharma'),
    ).toBe('https://www.findle.global/agents/sam-sharma');
  });
  it('leaves canonical URLs untouched', () => {
    for (const url of [
      'https://www.findle.global/projects/north-gate-trails-ajax',
      'https://www.findle.global/agents/sam-sharma',
      'https://www.findle.global/cities/saint-jerome',
      'https://www.findle.global/',
    ]) {
      expect(canonicalSitemapUrl(url)).toBe(url);
    }
  });
  it('sitemap generation applies the canonicalisation', () => {
    const sitemap = read('app/sitemap.ts');
    expect(sitemap).toContain('canonicalProjectSlug(row.slug.trim())');
    expect(sitemap).toContain('canonicalAgentHandle(');
    expect(sitemap).toContain('canonicalSitemapUrl(entry.url)');
  });
});

describe('internal hrefs no longer redirect', () => {
  it('footer / talk-to-sam / finance link to /my, not /my-move', () => {
    expect(read('app/components/Footer.tsx')).toContain("href: '/my'");
    expect(read('app/components/Footer.tsx')).not.toContain("href: '/my-move'");
    expect(read('app/talk-to-sam/page.tsx')).not.toContain('href="/my-move"');
    expect(read('app/my/finance/MyFinanceClient.tsx')).not.toContain(
      'href="/my-move"',
    );
  });
  it('book page links to www, not the apex host', () => {
    const book = read('app/book/BookClient.tsx');
    expect(book).toContain('href="https://www.findle.global"');
    expect(book).not.toContain('href="https://findle.global"');
  });
  it('list view is the default: no view=list param to redirect away', () => {
    expect(viewHref('/rentals', {}, 'list')).toBe('/rentals');
    expect(viewHref('/rentals', { view: 'map' }, 'list')).toBe('/rentals');
    expect(viewHref('/rentals', { city: 'Brampton' }, 'list')).toBe(
      '/rentals?city=Brampton',
    );
    expect(viewHref('/rentals', {}, 'map')).toBe('/rentals?view=map');
    expect(viewHref('/mls', {}, 'list')).toBe('/mls');
  });
});

describe('legacy redirect rules (next.config.ts)', () => {
  const config = read('next.config.ts');
  it('/blogs/blog-N mirrors /blog-N targets', () => {
    expect(config).toContain(
      "{ source: '/blogs/blog-1', destination: '/blogs/is-pre-construction-worth-it-2026', statusCode: 301 }",
    );
    expect(config).toContain(
      "{ source: '/blogs/blog-2', destination: '/blogs/best-cities-in-ontario-for-real-estate-investment-2026', statusCode: 301 }",
    );
    expect(config).toContain(
      "{ source: '/blogs/blog-3', destination: '/blogs/how-to-qualify-for-a-preconstruction-property-loan-in-canada-2026', statusCode: 301 }",
    );
  });
  it('/projects/:slug/truth lands on /truth/:slug', () => {
    expect(config).toContain(
      "{ source: '/projects/:slug/truth', destination: '/truth/:slug', statusCode: 301 }",
    );
  });
  it('st.-albert/projects lands on the hub, before the generic rule', () => {
    const specific = config.indexOf("'/cities/st.-albert/projects'");
    const generic = config.indexOf("'/cities/st.-albert/:path*'");
    expect(specific).toBeGreaterThan(-1);
    expect(generic).toBeGreaterThan(specific);
    expect(config).toContain(
      "{ source: '/cities/st-albert/projects', destination: '/cities/st-albert', statusCode: 301 }",
    );
  });
  it('keeps the existing canonical redirects working', () => {
    expect(config).toContain(
      "{ source: '/projects/northgate-trails-ajax', destination: '/projects/north-gate-trails-ajax', permanent: true }",
    );
    expect(config).toContain(
      "{ source: '/agents/samsharma', destination: '/agents/sam-sharma', statusCode: 301 }",
    );
    expect(config).toContain(
      "{ source: '/my-move', destination: '/my', permanent: true }",
    );
  });
});

describe('root manifest + apple-touch-icon assets', () => {
  it('public/manifest.json is valid and points at existing icons', () => {
    const manifest = JSON.parse(read('public/manifest.json'));
    expect(manifest.name).toBe('Findle');
    expect(manifest.start_url).toBe('/?source=pwa');
    for (const icon of manifest.icons) {
      expect(existsSync(join(process.cwd(), 'public', icon.src))).toBe(true);
    }
    expect(JSON.parse(read('public/site.webmanifest'))).toEqual(manifest);
  });
  it('root apple-touch-icon exists (copy of /icons one)', () => {
    expect(existsSync(join(process.cwd(), 'public/apple-touch-icon.png'))).toBe(
      true,
    );
  });
  it('layout already links the webmanifest route', () => {
    expect(read('app/layout.tsx')).toContain("manifest: '/manifest.webmanifest'");
    expect(existsSync(join(process.cwd(), 'app/manifest.ts'))).toBe(true);
  });
});
