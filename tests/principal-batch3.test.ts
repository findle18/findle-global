// Principal SEO Batch 3 (Dec 21, 2026): unified conversion taxonomy,
// contextual CTA labels, image decoding/book cover, font trim, crawl
// fixes (book canonical, blog duplicate title), a11y global CSS,
// admin queues, weekly monitoring logic.
import { readFileSync, existsSync, statSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import {
  CONVERSION_TAXONOMY, classifyConversion, sanitizeConversionLabel, surfaceForPath,
} from '../lib/analytics';
import { buildSeoQueues } from '../lib/seo-queues';
import { weeklySeoSummary } from '../lib/seo-health';
import { postMetadata, type BlogPost } from '../lib/blog';

const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');

describe('batch3 conversion taxonomy', () => {
  it('classifies the defined GA events', () => {
    const c = (href: string, label: string, pathname = '/projects/x') =>
      classifyConversion({ href, label, pathname })?.name;
    expect(c('https://wa.me/14374320003?text=Hi', 'WhatsApp')).toBe('whatsapp_click');
    expect(c('tel:+19058054955', 'Call Sales')).toBe('call_click');
    expect(c('/x.pdf', 'Download price list')).toBe('pricing_click');
    expect(c('', 'View floor plans')).toBe('floorplan_click');
    expect(c('', 'Check availability')).toBe('check_availability_click');
    expect(c('/tools/pre-construction-cash-needed', 'Cash needed')).toBe('estimate_cash_click');
    expect(c('/finance/monthly-payment', 'Monthly Payment calculator', '/finance')).toBe('calculator_click');
    expect(c('', 'Calculate', '/finance/monthly-payment')).toBe('calculator_run');
    expect(c('', 'Save this project')).toBe('save_click');
    expect(c('/compare', 'Compare')).toBe('compare_click');
    expect(c('/mls', 'Search resale homes', '/')).toBe('cta_click');
    expect(c('/rentals', 'Explore rentals', '/')).toBe('cta_click');
  });
  it('never tracks auth/crm/admin or sends query strings/PII labels', () => {
    expect(classifyConversion({ href: '/sign-in', label: 'Sign in', pathname: '/' })).toBeNull();
    expect(classifyConversion({ href: 'https://wa.me/1', label: 'WhatsApp', pathname: '/crm/leads' })).toBeNull();
    const hit = classifyConversion({
      href: '/mls?q=secret-search', label: 'Search resale', pathname: '/',
    });
    expect(JSON.stringify(hit)).not.toContain('secret-search');
    expect(sanitizeConversionLabel('Call 905-805-4955 now')).toBe('');
    expect(sanitizeConversionLabel('Email a@b.com')).toBe('');
    expect(sanitizeConversionLabel('  View   floor plans ')).toBe('View floor plans');
  });
  it('surfaces keep pre-con/resale/rent/finance separate', () => {
    expect(surfaceForPath('/directory')).toBe('precon');
    expect(surfaceForPath('/mls/abc')).toBe('resale');
    expect(surfaceForPath('/rentals')).toBe('rent');
    expect(surfaceForPath('/finance/affordability')).toBe('finance');
  });
  it('taxonomy maps GA names to first-party names', () => {
    expect(CONVERSION_TAXONOMY.whatsapp_click.conversion).toBe(true);
    expect(CONVERSION_TAXONOMY.floorplan_click.firstParty).toBe('floor_plan_download');
    expect(CONVERSION_TAXONOMY.calculator_run.firstParty).toBe('calculator_run');
    expect(CONVERSION_TAXONOMY.save_click.firstParty).toBe('project_saved');
  });
  it('tracker + trackEvent are consent-gated', () => {
    expect(read('app/components/ConversionTracker.tsx')).toContain("readConsent() !== 'granted'");
    expect(read('lib/analytics.ts')).toContain("readConsent() !== 'granted'");
    expect(read('app/layout.tsx')).toContain('<ConversionTracker />');
  });
});

describe('batch3 crawl fixes', () => {
  it('book canonical is www (crawl found apex)', () => {
    const page = read('app/book/page.tsx');
    expect(page).toContain('https://www.findle.global/book');
    expect(page).not.toContain('https://findle.global/');
  });
  it('later blog edition gets a distinct title within the cap', () => {
    const post = {
      slug: 'toronto-pre-con-8-new-projects-to-know-2',
      title: 'Toronto Pre-Con: 8 New Projects to Know',
      description: 'd', published_at: '2026-12-01T12:59:44Z',
    } as BlogPost;
    const title = String(postMetadata(post).title);
    expect(title).toContain('Dec 2026');
    expect(title.length).toBeLessThanOrEqual(60);
    const first = { ...post, slug: 'toronto-pre-con-8-new-projects-to-know' } as BlogPost;
    expect(String(postMetadata(first).title)).not.toContain('Dec 2026');
  });
});

describe('batch3 perf/a11y surfaces', () => {
  it('book cover ships resized WebP, original kept for OG', () => {
    expect(existsSync(join(process.cwd(), 'public/images/book-cover-132.webp'))).toBe(true);
    expect(existsSync(join(process.cwd(), 'public/images/book-cover-680.webp'))).toBe(true);
    expect(statSync(join(process.cwd(), 'public/images/book-cover-132.webp')).size)
      .toBeLessThan(statSync(join(process.cwd(), 'public/images/book-cover.jpg')).size / 10);
    expect(read('app/components/BookStrip.tsx')).toContain('book-cover-132.webp');
    expect(read('app/book/BookClient.tsx')).toContain('book-cover-680.webp');
  });
  it('homepage/key imgs decode async; font trim drops Inter 800 only', () => {
    expect(read('app/cinematic/SimpleHome.tsx').match(/decoding="async"/g)?.length).toBeGreaterThanOrEqual(3);
    const layout = read('app/layout.tsx');
    expect(layout).toContain('family=Inter:wght@400;600&');
    expect(layout).not.toContain('Inter:wght@400;600;800');
    for (const fam of ['Bricolage+Grotesque', 'Geist', 'Inter+Tight', 'Source+Code+Pro', 'Source+Serif+4', 'Space+Grotesk']) {
      expect(layout).toContain(fam);
    }
  });
  it('global CSS: focus-visible, reduced motion, coarse touch targets', () => {
    const css = read('app/globals.css');
    expect(css).toContain(':focus-visible');
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain('pointer: coarse');
    expect(css).toContain('min-height: 44px');
  });
  it('contextual CTA labels on doors/cards', () => {
    const home = read('app/cinematic/SimpleHome.tsx');
    expect(home).toContain('Search Ontario resale homes');
    expect(home).toContain('Explore Ontario rentals');
    expect(home).toContain('Check your mortgage numbers');
    expect(read('app/components/SharedNav.tsx')).toContain('browse Canada pre-construction projects');
  });
});

describe('batch3 admin queues + weekly monitoring', () => {
  it('queues derive from centralized decisions, no fabricated metrics (index-everything Dec 21, 2026)', () => {
    const q = buildSeoQueues({
      totalProjects: 1994, thinProjectsNoindex: 317, soldOutOrCancelled: 10,
      citiesTotal: 79, citiesAtSitemapGate: 60,
      citiesNearGate: [{ slug: 'ajax', projects: 5 }, { slug: 'barrie', projects: 4 }],
      landings: [
        { slug: 'a', h1: 'A', matches: 4, indexable: false },
        { slug: 'b', h1: 'B', matches: 2, indexable: false },
        { slug: 'c', h1: 'C', matches: 9, indexable: true },
      ],
      landingGate: 6, dynamicBuilderProfiles: 152,
      healthOk: false, healthFailures: ['/mls stays noindex'],
    });
    expect(q.actionQueue[0].title).toContain('Health check failing');
    expect(q.actionQueue.some((i) => i.title.includes('317 projects need content'))).toBe(true);
    expect(q.contentOpportunityQueue.some((i) => i.href === '/cities/ajax')).toBe(true);
    expect(q.contentOpportunityQueue.some((i) => i.href === '/a')).toBe(true);
    expect(q.note).toContain('No GSC/GA4/PageSpeed data');
    expect(JSON.stringify(q)).not.toMatch(/impressions|ranking position|traffic of/i);
  });
  it('weekly summary computes Monday week + next review', () => {
    // Dec 21, 2026 is a Monday.
    const w = weeklySeoSummary(
      { checks: [{ name: 'x', ok: true, detail: '' }], sitemapCounts: { pages: 229, projects: 1677 } },
      new Date('2026-12-21T12:00:00Z'), true,
    );
    expect(w.weekOf).toBe('2026-12-21');
    expect(w.nextWeeklyReview).toBe('2026-12-28');
    expect(w.sitemapTotal).toBe(1906);
    expect(w.extendedRun).toBe(true);
    const sun = weeklySeoSummary(
      { checks: [], sitemapCounts: {} }, new Date('2026-12-20T12:00:00Z'), false,
    );
    expect(sun.weekOf).toBe('2026-12-14');
  });
  it('admin page renders queues; cron accepts ?weekly=1', () => {
    expect(read('app/admin/seo/page.tsx')).toContain('Content opportunity queue');
    expect(read('app/api/admin/seo/route.ts')).toContain('buildSeoQueues');
    expect(read('app/api/cron/seo-health/route.ts')).toContain("get('weekly')");
    expect(read('lib/seo-health.ts')).toContain('weekly crawl sample');
  });
  it('MLS noindex preserved (no batch3 change to MLS surfaces)', () => {
    expect(read('app/mls/page.tsx')).toMatch(/index:\s*false/);
    expect(read('app/rentals/page.tsx')).toMatch(/index:\s*false/);
  });
});
