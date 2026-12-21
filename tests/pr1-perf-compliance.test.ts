import { describe, expect, it } from 'vitest';
import { SPECIALS, validateSpecial } from '../lib/specials';
import { searchDemoResale } from '../lib/demo-listings';
import { FINDLEGPT_DEMO_RESALE_ENABLED } from '../lib/flags';
import { isPublicBuilderDocument, PUBLIC_BUILDER_DOCUMENT_URLS } from '../lib/builder-documents';

describe('PR1 compliance', () => {
  it('no internal note leaks into public specials copy', () => {
    for (const s of SPECIALS) {
      expect(validateSpecial(s)).not.toContain('internal note leaked into public copy');
      expect(`${s.badge} ${s.headline} ${s.terms}`).not.toMatch(/Builder stated 30 days/);
    }
    const arbor = SPECIALS.find((s) => s.id === 'arbor-grove-homeownership-event');
    expect(arbor?.internalNote).toMatch(/Builder stated 30 days/);
  });

  it('FindleGPT demo resale hidden by default flag', () => {
    expect(FINDLEGPT_DEMO_RESALE_ENABLED).toBe(false);
    expect(searchDemoResale({ city: 'Brampton' })).toEqual([]);
    expect(searchDemoResale({})).toEqual([]);
  });

  it('builder documents: none public by default', () => {
    expect(PUBLIC_BUILDER_DOCUMENT_URLS.size).toBe(0);
    expect(isPublicBuilderDocument('https://drive.google.com/drive/folders/x')).toBe(false);
  });
});

describe('PR1 carousel decision (Sam Dec 19: restore all speeds)', () => {
  it('Hot 3s / Specials 4s / Power 5s / City 6s, pause + reduced-motion kept', async () => {
    const fs = await import('node:fs');
    const home = fs.readFileSync('app/cinematic/SimpleHome.tsx', 'utf8');
    const power = fs.readFileSync('app/cinematic/PowerCarousel.tsx', 'utf8');
    const auto = fs.readFileSync('app/cinematic/AutoCarousel.tsx', 'utf8');
    expect(home).toContain('label="Hot selling projects, auto-sliding" intervalMs={3000}');
    expect(home).toContain('label="Findle Specials, auto-sliding" intervalMs={4000}');
    expect(power).toContain('intervalMs={5000}');
    expect(home).toContain('label="Cities, auto-sliding" intervalMs={6000}');
    expect(home + power).not.toContain('auto={false}');
    expect(auto).toContain('prefers-reduced-motion: reduce');
    expect(auto).toContain('aria-pressed={userPaused}');
  });
});
