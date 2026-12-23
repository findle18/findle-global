import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
const read = (p: string) => readFileSync(p, 'utf8');
// Updated Dec 21, 2026 to production: FuturisticHeader delegates to the
// one SharedNav (Four Doors), rentals are live (no "coming soon"), and
// homepage metadata is the SEO round-2 title + live-count description.
describe('guided flow spec validation Dec 9', () => {
  it('shared nav vocabulary', () => {
    // Legacy header is a thin delegate — vocabulary lives in SharedNav.
    const header = read('app/components/FuturisticHeader.tsx');
    expect(header).toContain("import SharedNav, { type SharedNavDoor } from './SharedNav'");
    expect(header).toContain('<SharedNav active={active} />');
    const nav = read('app/components/SharedNav.tsx');
    // Four Doors, kept separate: Pre-Con / Resale / Rent / Finance.
    for (const door of [
      "{ key: 'precon', href: '/directory', label: 'Pre-Con'",
      "{ key: 'resale', href: '/mls', label: 'Resale'",
      "{ key: 'rent', href: '/rentals', label: 'Rent'",
      "{ key: 'finance', href: '/finance', label: 'Finance'",
    ]) {
      expect(nav).toContain(door);
    }
    expect(nav).toContain('aria-label="Findle — Four doors. One home. Findle."');
    expect(nav).toContain('>Saved Homes</Link>');
    // Public copy says Sales, not Sam.
    expect(nav).toContain('>Call Sales</a>');
    expect(nav).not.toContain('Call Sam');
    // Retired Dec 9 vocabulary does not come back.
    for (const stale of ["label: 'Projects'", "label: 'Cities'", "label: 'New Projects'"]) {
      expect(nav).not.toContain(stale);
    }
  });
  it('rentals are live in footer (no coming-soon honesty copy)', () => {
    const f = read('app/components/FuturisticFooter.tsx');
    expect(f).toContain('<a href="/rentals">Rental homes</a>');
    expect(f).toContain('Pre-construction, resale MLS®, rentals and finance tools.');
    expect(f).toContain('Pre-construction · Resale · Rentals · Finance');
    expect(f.toLowerCase()).not.toContain('coming soon');
    expect(f).not.toContain('List a rental');
  });
  it('honest homepage metadata', () => {
    const page = read('app/page.tsx');
    // Signup Phase 4 exact title (Sam, Dec 22, 2026); description carries the live published
    // count (never hardcoded) and names resale MLS® + rentals.
    expect(page).toContain(
      "const title = 'Findle Global: Pre-Construction Homes in Canada';",
    );
    expect(page).toContain('await getListingCount()');
    expect(page).toContain(
      'pre-construction projects across Canada with prices, deposits and incentives. Plus Ontario resale MLS®, rentals and mortgage tools.',
    );
    expect(page).toContain("alternates: { canonical: 'https://www.findle.global/' }");
    expect(page).not.toContain('published prices, deposits and closing dates where available');
  });
  it('accessible primary colour and focus', () => {
    expect(read('app/components/compare-tray.css')).toContain('#0e7490');
    expect(read('app/components/guided-flow.css')).toContain('outline: 3px solid #0e7490');
  });
});
