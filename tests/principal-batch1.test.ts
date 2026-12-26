// Principal Batch 1 (Dec 21, 2026): CLS/contrast/technical SEO guards.
import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');

describe('principal batch1', () => {
  it('live counts dedupe + always-render fallbacks (CLS)', () => {
    expect(read('lib/use-live-counts.ts')).toContain('sharedFetch');
    const stats = read('app/cinematic/LiveStats.tsx');
    expect(stats).toContain("live.resale ?? 'Resale'");
    expect(stats).toContain("live.rentals ?? 'Rentals'");
    const hero = read('app/cinematic/VisualDoorsHero.tsx');
    expect(hero).toContain("'Resale homes'");
    expect(hero).toContain('loading="lazy" decoding="async"');
    expect(hero).toContain('prefers-reduced-motion');
    expect(hero).toContain('IntersectionObserver');
  });
  it('power carousel reserves skeleton height', () => {
    expect(read('app/cinematic/PowerCarousel.tsx')).toContain('44 + 14 + 540');
  });
  it('contrast fixes', () => {
    const vd = read('app/cinematic/visual-doors.css');
    expect(vd).toMatch(/\.vd-go\{[^}]*color:#042033/);
    expect(vd).toMatch(/\.vd-cta\{[^}]*color:#042033/);
    expect(vd).toContain('.vd-note{color:#5b7186');
    const sh = read('app/cinematic/simple-home.css');
    expect(sh).toContain('.sh-tag{display:inline-block;background:#e8fbfe;color:#0e7490');
    expect(read('app/components/PwaInstall.tsx')).toContain('min-h-[44px]');
    expect(read('app/components/FuturisticFooter.tsx')).toContain('fw-wordmark" aria-hidden="true"');
  });
  it('tracker consent-gated, no supabase import', () => {
    expect(read('app/components/LazySiteTracker.tsx')).toContain("readConsent() === 'granted'");
    expect(read('app/components/SiteTracker.tsx')).not.toContain("from '../../lib/supabase'");
  });
  it('technical SEO', () => {
    expect(read('app/mls/sold/layout.tsx')).toContain('index: false');
    expect(read('app/foreclosures/page.tsx')).toContain('robots: { index: false, follow: true }');
    expect(read('app/rentals/page.tsx')).toContain('/rentals');
    expect(read('app/open-houses/page.tsx')).toContain('/open-houses');
    expect(read('app/mls/[key]/page.tsx')).toContain('generateMetadata');
    expect(read('app/page.tsx')).toContain("canonical: 'https://www.findle.global/'");
    const sm = read('app/sitemap.ts');
    expect(sm).toContain('"/specials"');
    expect(sm).not.toContain('"/foreclosures"');
    // SEO master (Dec 25, 2026): answer pages listed only with >=3
    // verified matches; thin answers are noindex AND unlisted (parity).
    expect(sm).toContain('for (const def of ANSWER_PAGES)');
    expect(sm).toContain('cards.length >= 3');
    const llms = read('public/llms.txt');
    expect(llms).toContain('2,017 projects');
    expect(llms).toContain('1,037 city');
    expect(JSON.parse(read('package.json')).browserslist).toBeTruthy();
  });
});
