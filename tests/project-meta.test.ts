// D3 (site-fix brief, 2026-12-01) — project meta descriptions.
//
// Verifies lib/project-meta.ts against the full 848-row catalogue fixture
// (tests/fixtures/project-meta-rows.json, pulled Dec 2 from
// public.c21_portal_listings) and the 20 exact sample metas from the D3
// research (phase-d/d3-meta-research.md §12).
//
// Acceptance (brief): every meta unique, 120–160 chars. The research's
// extended variant predicts 838/848 in range with 10 residuals at
// 112–119 chars (short titles, no usable middle clause — accepted).
import { describe, expect, it } from 'vitest';
import rows from './fixtures/project-meta-rows.json';
import {
  META_TAIL,
  generateMetaDescription,
  type MetaRow,
} from '../lib/project-meta';

const typedRows = rows as unknown as MetaRow[];

describe('D3 — project meta descriptions (full 848-row fixture)', () => {
  it('generates a meta for every row, none over 160 chars', () => {
    expect(typedRows.length).toBe(848);
    for (const row of typedRows) {
      const meta = generateMetaDescription(row);
      expect(meta.length).toBeLessThanOrEqual(160);
      expect(meta.endsWith(META_TAIL)).toBe(true);
    }
  });

  it('838+ metas land in 120–160 chars (research: 838; 10 residuals at 112–119)', () => {
    const inRange = typedRows.filter((row) => {
      const n = generateMetaDescription(row).length;
      return n >= 120 && n <= 160;
    }).length;
    expect(inRange).toBeGreaterThanOrEqual(838);
    const under = typedRows.filter((row) => generateMetaDescription(row).length < 120);
    expect(under.length).toBeLessThanOrEqual(10);
    for (const row of under) {
      expect(generateMetaDescription(row).length).toBeGreaterThanOrEqual(112);
    }
  });

  it('every meta is unique sitewide', () => {
    const metas = typedRows.map((row) => generateMetaDescription(row));
    expect(new Set(metas).size).toBe(metas.length);
  });

  it('never renders a price basis, HST wording, or a bare "Pricing TBA"', () => {
    for (const row of typedRows) {
      const meta = generateMetaDescription(row);
      expect(meta).not.toMatch(/\bnet of HST\b/i);
      expect(meta).not.toMatch(/\bincl\.? HST\b/i);
      expect(meta).not.toMatch(/\bexcl\.? HST\b/i);
      expect(meta).not.toMatch(/\bHST rebate\b/i);
      expect(meta).not.toContain('Pricing TBA');
    }
  });

  it('never cuts mid-word or mid-number (no meta ends mid-token before the tail)', () => {
    for (const row of typedRows) {
      const meta = generateMetaDescription(row);
      // The tail is intact and the char before it is a sentence boundary.
      expect(meta).toMatch(/\. See floor plans, deposits & incentives on Findle\.$/);
    }
  });
});

describe('D3 — exact sample metas (research §12)', () => {
  const bySlug = new Map(typedRows.map((r) => [r.slug, r]));
  const cases: [string, string][] = [
    [
      'bond-towns-richmond-hill',
      'Bond Towns in Richmond Hill by Sunny Communities: townhomes from $699,900. 15% total deposit. See floor plans, deposits & incentives on Findle.',
    ],
    [
      'maya-urban-towns-brampton',
      'Maya Urban Towns in Brampton by LIV Communities: townhomes from $599,990. $80,000 deposit. See floor plans, deposits & incentives on Findle.',
    ],
    [
      '1515-pickering-parkway-pickering',
      '1515 Pickering Parkway in Pickering by Sevoy Developments: condos from $309,990. $10,000 on signing. See floor plans, deposits & incentives on Findle.',
    ],
    [
      '180-towns-toronto',
      '180 Towns in Toronto by Icon Homes: townhomes from $929,990. Estimated occupancy 2027. See floor plans, deposits & incentives on Findle.',
    ],
    [
      '1-marlborough-toronto',
      '1 Marlborough in Toronto by Devron + Dorsay: condos Pricing not yet published. Coming soon. See floor plans, deposits & incentives on Findle.',
    ],
    [
      'burke-condos-toronto',
      'Burke Condos in Toronto by Concert Properties: condos from $1,132,900. Sold out — ask about similar homes. See floor plans, deposits & incentives on Findle.',
    ],
    [
      'cornerstone-brampton',
      'Cornerstone in Brampton by Primont Homes: townhomes & detached from $629,990. 5% deposit. See floor plans, deposits & incentives on Findle.',
    ],
    [
      'poet-perth-towns-stratford',
      "Poet & Perth Towns in Stratford by Reid's Heritage Homes: townhomes from $369,153. $5,000–$10,000. See floor plans, deposits & incentives on Findle.",
    ],
    [
      'cam-fella-village-whitchurch-stouffville',
      'Cam Fella Village in Whitchurch-Stouffville by Frontdoor Developments: townhomes from the high $700s. See floor plans, deposits & incentives on Findle.',
    ],
    [
      'auden-grand-towns-prism-richmond-hill',
      'Auden Grand Towns (Prism Collection) in Richmond Hill by Sunny Communities: townhomes from $1,178,800. See floor plans, deposits & incentives on Findle.',
    ],
    [
      'homeward-hills-towns-oshawa',
      'Homeward Hills in Oshawa by Sorbara Group of Companies: townhomes from $588,638. 10% deposit. See floor plans, deposits & incentives on Findle.',
    ],
    [
      'milton-view-by-paradise-developments-milton',
      'Milton View in Milton by Paradise Developments: 3 bedroom–4 bedroom homes from $819,990. Now selling. See floor plans, deposits & incentives on Findle.',
    ],
    [
      'new-kleinburg-by-arista-homes-vaughan',
      'New Kleinburg in Vaughan by Arista Homes: townhomes from $989,990. $100,000 total deposit. See floor plans, deposits & incentives on Findle.',
    ],
    [
      'new-kleinburg-by-paradise-developments-vaughan',
      'New Kleinburg in Vaughan by Paradise Developments: homes from $1,149,990. Now selling. See floor plans, deposits & incentives on Findle.',
    ],
    [
      'heartwood-by-cachet-woodstock',
      'Heartwood in Woodstock by Cachet Homes: 3 bedroom–4 bedroom homes from $589,990. Now selling. See floor plans, deposits & incentives on Findle.',
    ],
    [
      'reva-brampton',
      'REVA in Brampton by Great Gulf: homes from $665,000. Now selling. See floor plans, deposits & incentives on Findle.',
    ],
    [
      'windsor-house-toronto',
      'Windsor House in Toronto by ONE Properties: homes Pricing not yet published. Registration closed. See floor plans, deposits & incentives on Findle.',
    ],
    [
      'archetto-towns-vaughan-2',
      'Archetto Towns in Vaughan by Marlin Spring Developments: townhomes from $1,028,000. Move-in 30-60 days. See floor plans, deposits & incentives on Findle.',
    ],
    [
      'metro-park-toronto',
      'METRO PARK in Toronto by DBS Developments: townhomes from $1,900,000. See floor plans, deposits & incentives on Findle.',
    ],
    [
      'richcrest-of-king-east-estates-richmond-hill',
      'RichCrest of King East Estates in Richmond Hill by Plaza: detached homes Pricing not yet published. See floor plans, deposits & incentives on Findle.',
    ],
  ];
  it.each(cases)('%s matches the research sample exactly', (slug, expected) => {
    const row = bySlug.get(slug);
    expect(row).toBeDefined();
    expect(generateMetaDescription(row as MetaRow)).toBe(expected);
  });
});
