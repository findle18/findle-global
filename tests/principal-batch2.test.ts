// Principal SEO Batch 2 (Dec 21, 2026): schema completion, internal
// linking, dynamic cities/builders, conditional sitemap landings,
// admin SEO dashboard + health cron, IndexNow key hosting only.
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { groupBuilders, builderSlug } from '../lib/builder-pages';
import { countSitemapUrls } from '../lib/seo-health';
import { indexNowKey, indexNowEnabled } from '../lib/indexnow';
import { faqNode, itemListNode, webApplicationNode } from '../lib/seo-schema';

const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');
const rows = (developer: string, n: number) =>
  Array.from({ length: n }, () => ({ developer }));

describe('principal batch2 builder gate', () => {
  it('every non-curated, non-JV builder earns a page (index-everything, gate=1)', () => {
    const groups = groupBuilders([
      ...rows('Acme Homes', 3),
      ...rows('Tiny Builder', 2),
      ...rows('Mattamy Homes', 9),
      ...rows('Arista, DECO & OPUS Homes', 8),
      ...rows('Branthaven', 5), // alias of curated Branthaven Homes profile slug family
      ...rows('', 4),
      ...rows('Multiple Builders', 6),
      ...rows('Not Specified', 6),
      ...rows('Minto Communities', 6),
      ...rows('Branthaven Homes', 6),
    ]);
    const slugs = groups.map((g) => g.slug);
    expect(slugs).toContain('acme-homes');
    expect(slugs).toContain('tiny-builder'); // 2 projects: index-everything
    expect(slugs).not.toContain('mattamy-homes');
    expect(slugs.some((s) => s.includes('opus'))).toBe(false);
    expect(slugs).not.toContain('multiple-builders');
    expect(slugs).not.toContain('not-specified');
    expect(slugs).not.toContain('minto-communities');
    expect(slugs).not.toContain('branthaven-homes');
  });
  it('slugifies names', () => {
    expect(builderSlug("Reid's Heritage Homes")).toBe('reids-heritage-homes');
  });
  it('dynamic route 404s below the gate', () => {
    const page = read('app/developers/[builder]/page.tsx');
    expect(page).toContain('if (!group) notFound()');
    expect(page).toContain('groupBuilders(rows)');
  });
});

describe('principal batch2 schema helpers', () => {
  it('webApplication carries no offer/rating', () => {
    const node = webApplicationNode({ name: 'X calculator', description: 'd', path: '/finance/x' });
    expect(node['@type']).toBe('WebApplication');
    expect(JSON.stringify(node)).not.toMatch(/offers|aggregateRating|review/);
  });
  it('faq/itemlist mirror passed visible content', () => {
    expect(faqNode([{ q: 'Q?', a: 'A.' }]).mainEntity[0].acceptedAnswer.text).toBe('A.');
    expect(itemListNode('L', [{ name: 'N', path: '/cities/brampton' }]).itemListElement[0].url)
      .toBe('https://www.findle.global/cities/brampton');
  });
  it('countSitemapUrls counts url entries', () => {
    expect(countSitemapUrls('<urlset><url></url><url></url></urlset>')).toBe(2);
  });
});

describe('principal batch2 surfaces', () => {
  it('all 6 finance calculators render methodology/FAQ section', () => {
    for (const slug of ['monthly-payment', 'affordability', 'minimum-down-payment',
      'cmhc-insurance', 'land-transfer-tax', 'investment-snapshot']) {
      const page = read(`app/finance/${slug}/page.tsx`);
      expect(page, slug).toContain('CalculatorSeoSection');
      expect(page, slug).toContain('Last reviewed'.length ? 'reviewed="December 21, 2026"' : '');
    }
    const section = read('app/components/CalculatorSeoSection.tsx');
    expect(section).toContain('SHARED_ASSUMPTIONS_NOTE');
    expect(section).toContain('webApplicationNode');
    expect(section).toContain('faqNode(input.faqs)');
  });
  it('all 22 curated builder profiles emit schema from visible projects', () => {
    const index = read('app/developers/page.tsx');
    const slugs = [...index.matchAll(/\{ slug: '([^']+)', name:/g)].map((m) => m[1]);
    expect(slugs.length).toBe(22);
    for (const slug of slugs) {
      expect(read(`app/developers/${slug}/page.tsx`), slug).toContain('BuilderProfileSeo');
    }
  });
  it('specials/findle-score schema; foreclosures noindex kept, no MLS items', () => {
    expect(read('app/specials/page.tsx')).toContain('itemListNode');
    expect(read('app/findle-score/page.tsx')).toContain('faqNode(FAQS)');
    const fore = read('app/foreclosures/page.tsx');
    expect(fore).toContain('robots: { index: false, follow: true }');
    expect(fore).toContain('"@type": "WebPage"');
    expect(fore).not.toContain('itemListNode');
  });
  it('cities index is dynamic and gated', () => {
    const page = read('app/cities/page.tsx');
    expect(page).toContain('c21_portal_listings');
    expect(page).toContain('CITY_INDEX_MIN_PROJECTS = 1');
    expect(page).toContain('itemListNode');
  });
  it('footers link developers/cities/guides/calculators', () => {
    for (const f of ['app/components/Footer.tsx', 'app/components/FuturisticFooter.tsx']) {
      const t = read(f);
      expect(t, f).toContain('/developers');
      expect(t, f).toContain('/cities');
      expect(t, f).toContain('/guides');
      expect(t, f).toContain('/finance/monthly-payment');
    }
  });
});

describe('principal batch2 sitemap/admin/cron/indexnow', () => {
  it('sitemap: new pages in, landings ungated, foreclosures out', () => {
    const sm = read('app/sitemap.ts');
    expect(sm).toContain('"/finance/investment-snapshot"');
    expect(sm).toContain('"/findle-score"');
    expect(sm).not.toContain('"/foreclosures"');
    // Index-everything (Dec 21, 2026): eight parts, landings and
    // builders listed ungated — no match-count or >=3-project gate.
    for (const id of ['projects', 'cities', 'landings', 'developers', 'guides', 'blog', 'tools', 'pages']) {
      expect(sm).toContain(`{ id: "${id}" }`);
    }
    expect(sm).toContain('LANDINGS.map');
    expect(sm).toContain('"/best-pre-construction-homes-brampton"');
    expect(sm).not.toContain('SEO_PHASE2_MIN_PROJECTS');
    expect(sm).not.toContain('isProjectIndexable');
    const idx = read('public/sitemap.xml');
    for (const id of ['projects', 'cities', 'landings', 'developers', 'guides', 'blog', 'tools', 'pages']) {
      expect(idx).toContain(`/sitemap/${id}.xml`);
    }
  });
  it('admin layout noindex; dashboard + API admin-gated, honest integrations', () => {
    expect(read('app/admin/layout.tsx')).toContain('robots: { index: false, follow: false }');
    expect(read('app/admin/seo/page.tsx')).toContain('isAdmin(user)');
    const api = read('app/api/admin/seo/route.ts');
    expect(api).toContain('requireAdminUser(req)');
    expect(api).toContain('googleSearchConsole');
    expect(api).toContain('connected: false');
  });
  it('seo-health cron uses existing secret pattern and is scheduled daily', () => {
    const route = read('app/api/cron/seo-health/route.ts');
    expect(route).toContain('CRON_SECRET');
    expect(route).toContain('MKT_CRON_SECRET');
    expect(route).toContain('timingSafeEqual');
    const vercel = JSON.parse(read('vercel.json'));
    expect(vercel.crons).toContainEqual({ path: '/api/cron/seo-health', schedule: '15 11 * * *' });
    expect(vercel.crons).toContainEqual({ path: '/api/cron/mls-alerts', schedule: '*/30 * * * *' });
  });
  it('IndexNow key file hosted, ping disabled', async () => {
    // Round 4 Phase 2: key is env-only, no key file in public/, real
    // submission gated on INDEXNOW_ENABLED (off in tests/preview).
    expect(indexNowEnabled()).toBe(false);
    expect(indexNowKey()).toBe(process.env.INDEXNOW_KEY || '');
    const { submitIndexNow } = await import('../lib/indexnow'); await expect(submitIndexNow(['https://www.findle.global/'])).resolves.toMatchObject([{ sent: false, dryRun: true }]);
  });
});
