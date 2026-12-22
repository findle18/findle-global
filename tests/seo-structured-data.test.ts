// SEO round 4 Phase 3 (Dec 21, 2026): structured-data regression test.
//
// Parses every application/ld+json block on the homepage, one project
// page and one city page, and fails on invalid JSON or missing required
// fields. Two layers:
//  1. Always-run: the exact objects the pages serialize (company graph
//     from the root layout <head>, breadcrumb builder) plus source
//     assertions that the project/city templates still emit
//     BreadcrumbList — runs in CI with no network.
//  2. Live: set SEO_LD_BASE_URL (e.g. https://www.findle.global) to
//     fetch /, /projects/carbon-condos-toronto and /cities/vaughan and
//     validate every block in the served server HTML. Skipped when the
//     env var is unset so CI stays deterministic.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { companyJsonLd } from '../lib/company-schema';
import { breadcrumbNode, graph, jsonLdScript } from '../lib/seo-schema';

type Node = Record<string, unknown>;

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

/** Extract raw JSON-LD block bodies from served HTML, in order. */
export function extractJsonLdBlocks(html: string): string[] {
  return [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(
    (m) => m[1],
  );
}

function flatten(root: unknown): Node[] {
  if (!root || typeof root !== 'object') return [];
  const node = root as Node;
  if (Array.isArray(node['@graph'])) return node['@graph'] as Node[];
  return [node];
}

function requireFields(node: Node, fields: string[], label: string) {
  for (const f of fields) {
    const v = node[f];
    expect(v, `${label} missing required field "${f}"`).toBeDefined();
    if (typeof v === 'string') expect(v.trim(), `${label} field "${f}" is empty`).not.toBe('');
  }
}

function validateBreadcrumb(node: Node, label: string) {
  const items = node.itemListElement as Node[] | undefined;
  expect(Array.isArray(items) && items.length > 0, `${label} BreadcrumbList has no items`).toBe(true);
  items!.forEach((item, i) => {
    expect(item['@type'], `${label} crumb ${i + 1} @type`).toBe('ListItem');
    expect(item.position, `${label} crumb ${i + 1} position`).toBe(i + 1);
    requireFields(item, ['name', 'item'], `${label} crumb ${i + 1}`);
    expect(String(item.item), `${label} crumb ${i + 1} item must be absolute https`).toMatch(
      /^https:\/\//,
    );
  });
}

function validateNode(node: Node, label: string) {
  const type = node['@type'];
  expect(typeof type === 'string' && type.length > 0, `${label} node missing @type`).toBe(true);
  switch (type) {
    case 'RealEstateAgent': {
      requireFields(node, ['name'], `${label} RealEstateAgent`);
      // The site organization node (not the parentOrganization stub)
      // must carry url + full postal address.
      if (node['@id']) {
        requireFields(node, ['url', 'address'], `${label} RealEstateAgent`);
        const addr = node.address as Node;
        expect(addr['@type']).toBe('PostalAddress');
        requireFields(
          addr,
          ['streetAddress', 'addressLocality', 'addressRegion', 'postalCode', 'addressCountry'],
          `${label} RealEstateAgent address`,
        );
      }
      break;
    }
    case 'WebSite':
      requireFields(node, ['name', 'url'], `${label} WebSite`);
      break;
    case 'BreadcrumbList':
      validateBreadcrumb(node, label);
      break;
    case 'RealEstateListing': {
      requireFields(node, ['name', 'url', 'address'], `${label} RealEstateListing`);
      const addr = node.address as Node;
      expect(addr['@type']).toBe('PostalAddress');
      requireFields(addr, ['addressLocality', 'addressCountry'], `${label} listing address`);
      break;
    }
    case 'CollectionPage':
      requireFields(node, ['name', 'url'], `${label} CollectionPage`);
      break;
    case 'ItemList': {
      requireFields(node, ['name', 'numberOfItems', 'itemListElement'], `${label} ItemList`);
      const items = node.itemListElement as Node[];
      expect(node.numberOfItems, `${label} ItemList count`).toBe(items.length);
      items.forEach((item, i) => {
        expect(item.position, `${label} ItemList item ${i + 1} position`).toBe(i + 1);
        requireFields(item, ['name', 'url'], `${label} ItemList item ${i + 1}`);
      });
      break;
    }
    default:
      break; // unknown types: @type presence already asserted
  }
}

/** Parse + validate every JSON-LD block in an HTML string. Returns types seen. */
export function validateHtmlJsonLd(html: string, label: string): string[] {
  const blocks = extractJsonLdBlocks(html);
  expect(blocks.length, `${label}: no JSON-LD blocks found`).toBeGreaterThan(0);
  const types: string[] = [];
  blocks.forEach((raw, i) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      throw new Error(`${label} JSON-LD block ${i} is invalid JSON: ${(e as Error).message}`);
    }
    const root = parsed as Node;
    expect(root['@context'], `${label} block ${i} @context`).toBe('https://schema.org');
    for (const node of flatten(parsed)) {
      validateNode(node, `${label} block ${i}`);
      types.push(String(node['@type']));
    }
  });
  return types;
}

const script = (obj: unknown) =>
  `<script type="application/ld+json">${jsonLdScript(obj)}</script>`;

describe('structured data — serialized objects (always run)', () => {
  it('homepage company graph: RealEstateAgent + WebSite valid', () => {
    const types = validateHtmlJsonLd(script(companyJsonLd), 'homepage');
    expect(types).toContain('RealEstateAgent');
    expect(types).toContain('WebSite');
  });

  it('project breadcrumb valid', () => {
    const html = script(
      graph(
        breadcrumbNode([
          { name: 'Projects', path: '/directory' },
          { name: 'Toronto', path: '/cities/toronto' },
          { name: 'Carbon Condos', path: '/projects/carbon-condos-toronto' },
        ]),
      ),
    );
    expect(validateHtmlJsonLd(html, 'project')).toContain('BreadcrumbList');
  });

  it('city breadcrumb valid', () => {
    const html = script(
      graph(
        breadcrumbNode([
          { name: 'Home', path: '/' },
          { name: 'Listings', path: '/directory' },
          { name: 'Vaughan', path: '/cities/vaughan' },
        ]),
      ),
    );
    expect(validateHtmlJsonLd(html, 'city')).toContain('BreadcrumbList');
  });

  it('templates still emit the blocks (source guard)', () => {
    const layout = read('app/layout.tsx');
    expect(layout).toContain('JSON.stringify(companyJsonLd)');
    expect(layout.indexOf('<head>')).toBeLessThan(
      layout.indexOf('JSON.stringify(companyJsonLd)'),
    );
    expect(layout.indexOf('JSON.stringify(companyJsonLd)')).toBeLessThan(
      layout.indexOf('</head>'),
    );
    expect(read('app/projects/[slug]/page.tsx')).toContain("'@type': 'BreadcrumbList'");
    expect(read('app/futuristic-city/FuturisticCity.tsx')).toContain("'@type': 'BreadcrumbList'");
  });

  it('validator actually fails: invalid JSON and missing fields', () => {
    expect(() =>
      validateHtmlJsonLd('<script type="application/ld+json">{not json</script>', 'bad'),
    ).toThrow(/invalid JSON/);
    expect(() =>
      validateHtmlJsonLd(
        script({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [] }),
        'bad',
      ),
    ).toThrow(/no items/);
    expect(() =>
      validateHtmlJsonLd(
        script({
          '@context': 'https://schema.org',
          '@type': 'RealEstateAgent',
          '@id': 'https://www.findle.global/#organization',
          name: 'Findle',
        }),
        'bad',
      ),
    ).toThrow(/missing required field/);
  });
});

const BASE = process.env.SEO_LD_BASE_URL?.replace(/\/$/, '');

describe.skipIf(!BASE)('structured data — live server HTML', () => {
  const pages: Array<{ path: string; mustContain: string[] }> = [
    { path: '/', mustContain: ['RealEstateAgent', 'WebSite'] },
    { path: '/projects/carbon-condos-toronto', mustContain: ['RealEstateAgent', 'BreadcrumbList'] },
    { path: '/cities/vaughan', mustContain: ['RealEstateAgent', 'BreadcrumbList', 'CollectionPage'] },
  ];

  for (const { path, mustContain } of pages) {
    it(`${path} every JSON-LD block parses with required fields`, async () => {
      const res = await fetch(`${BASE}${path}`, { signal: AbortSignal.timeout(30_000) });
      expect(res.status, `${path} status`).toBe(200);
      const html = await res.text();
      const types = validateHtmlJsonLd(html, path);
      for (const t of mustContain) expect(types, `${path} must contain ${t}`).toContain(t);
      if (path === '/') {
        // RealEstateAgent must be in <head> of the first HTML response.
        const head = html.split('</head>')[0];
        expect(validateHtmlJsonLd(head, 'homepage <head>')).toContain('RealEstateAgent');
      }
    }, 45_000);
  }
});
