import { describe, expect, it } from 'vitest';
import {
  LANDINGS, buildProjectQa, filterLandingRows, landingFaq, projectSeoTitle,
  type Phase2Row,
} from '../lib/seo-phase2';

const row = (over: Partial<Phase2Row>): Phase2Row => ({
  id: '1', slug: 'x', title: 'Test Towns', price_text: '$649,990', beds_text: '3 Bed',
  sqft_text: null, image_url: null, city: 'Whitby', developer: 'Builder',
  selling_status: 'Selling Now', neighborhood: null, deposit_list: ['Total $50,000'],
  highlights: ['Townhomes near Whitby GO Station'], facts_list: [], incentives_list: [],
  price_basis: null, property_type: 'Townhome', ...over,
});
const dep = (lines: string[] | null | undefined) => {
  const m = (lines ?? []).join(' ').match(/Total \$([\d,]+)/);
  return m ? parseInt(m[1].replace(/,/g, ''), 10) : null;
};

describe('seo phase2 project template', () => {
  it('honest title names only what is on file (SEO round 2)', () => {
    expect(projectSeoTitle('Arbor West', 'Caivan', 'Brampton', { hasPrice: true, hasDeposit: true, hasFloorPlans: true }))
      .toBe('Arbor West in Brampton | Prices, Deposits & Floor Plans | Findle'); // by-builder dropped: full form is 67 chars
    expect(projectSeoTitle('Nido', 'Wanson Group', 'Burnaby', { hasPrice: true, hasDeposit: false, hasFloorPlans: false }))
      .toBe('Nido by Wanson Group in Burnaby | Prices | Findle');
    expect(projectSeoTitle('Carbon Condos', null, 'Toronto'))
      .toBe('Carbon Condos in Toronto | Register for Details | Findle');
    expect(projectSeoTitle('A Very Long Project Name Residences', 'Some Long Builder Name', 'Mississauga', { hasPrice: true, hasDeposit: true, hasFloorPlans: true }).length)
      .toBeLessThan(65);
  });
  it('Q&A never invents price/deposit/occupancy', () => {
    const qa = buildProjectQa({
      title: 'WestHaven', developer: null, city: 'Whitby', priceLabel: 'Pricing TBA',
      priceBasis: null, depositFact: null, occupancyLine: null, bedsDisplay: null,
      sqftDisplay: null, homeTypes: null, statusText: 'Selling',
    });
    const all = qa.map((x) => x.a).join(' ');
    expect(all).toContain('not published');
    expect(all).not.toMatch(/\$\d/);
    expect(all).toContain('March 31, 2027');
  });
});

describe('seo phase2 landings', () => {
  it('has 12 unique landing slugs with unique meta', () => {
    expect(LANDINGS).toHaveLength(12);
    expect(new Set(LANDINGS.map((l) => l.slug)).size).toBe(12);
    expect(new Set(LANDINGS.map((l) => l.meta)).size).toBe(12);
    for (const l of LANDINGS) expect(l.meta.length).toBeLessThanOrEqual(155);
  });
  it('price-band filter needs exact price under band, active, right city/type', () => {
    const def = LANDINGS.find((l) => l.slug === 'durham-townhomes-under-900k')!;
    const cards = filterLandingRows(def, [
      row({ id: 'a' }),
      row({ id: 'b', price_text: '$950,000' }),
      row({ id: 'c', price_text: '$600,000s' }),
      row({ id: 'd', city: 'Brampton' }),
      row({ id: 'e', selling_status: 'Sold Out' }),
    ], dep);
    expect(cards.map((c) => c.row.id)).toEqual(['a']);
  });
  it('GO page only includes rows naming a GO station', () => {
    const def = LANDINGS.find((l) => l.slug === 'pre-construction-near-go-stations')!;
    const cards = filterLandingRows(def, [
      row({ id: 'a' }), row({ id: 'b', highlights: ['Great parks'] }),
    ], dep);
    expect(cards.map((c) => c.row.id)).toEqual(['a']);
  });
  it('low-deposit sorts by published total and excludes unpublished', () => {
    const def = LANDINGS.find((l) => l.slug === 'low-deposit-pre-construction-ontario')!;
    const cards = filterLandingRows(def, [
      row({ id: 'a', deposit_list: ['Total $80,000'] }),
      row({ id: 'b', deposit_list: ['Total $20,000'] }),
      row({ id: 'c', deposit_list: [] }),
    ], dep);
    expect(cards.map((c) => c.row.id)).toEqual(['b', 'a']);
  });
  it('landing FAQ states count, basis and separation', () => {
    const def = LANDINGS[0];
    const faq = landingFaq(def, [], 'December 14, 2026');
    expect(faq[0].a).toContain('0 active-selling');
    expect(faq.map((f) => f.a).join(' ')).toContain('never mixed');
  });
});
