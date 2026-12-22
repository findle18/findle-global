// Signup Phase 3 (Dec 22, 2026): project pages that answer the buyer.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  buildBuyerSummary,
  compareMissingFacts,
  missingFactsList,
  priorityRank,
  sectionHasContent,
  PRIORITY_PROJECTS,
} from '../lib/signup-phase3';

const read = (p: string) => readFileSync(p, 'utf8');

describe('3.1 first-screen order', () => {
  it('full-facts project shows every fact in Sam order', () => {
    const s = buildBuyerSummary({
      title: 'Full Facts', builder: 'Builder Co', city: 'Brampton',
      homeTypes: 'Detached, semis', priceLabel: 'From $999,900',
      priceNote: 'HST extra', deposit: '$5,000 on signing',
      moveIn: 'Occupancy 2028', lastChecked: 'Dec 20, 2026',
    });
    expect(s.rows.map((r) => r.key)).toEqual([
      'title', 'builder', 'city', 'homeTypes', 'price', 'deposit', 'moveIn', 'lastChecked',
    ]);
    expect(s.rows.find((r) => r.key === 'price')?.note).toBe('HST extra');
    expect(s.missing).toEqual([]);
    expect(s.hasMissing).toBe(false);
  });

  it('sparse project: price reads "Price not released", nothing invented', () => {
    const s = buildBuyerSummary({
      title: 'Westfield - The Grand Semis', builder: null, city: 'Brampton',
      homeTypes: null, priceLabel: null, priceNote: null,
      deposit: null, moveIn: null, lastChecked: null,
    });
    expect(s.rows.map((r) => r.key)).toEqual(['title', 'city', 'price']);
    expect(s.rows.at(-1)?.value).toBe('Price not released');
    // Missing listed once, in the box; price already stated above.
    expect(s.missing).toEqual(['Builder', 'Home types', 'Deposit', 'Move-in date', 'Last checked date']);
    expect(s.hasMissing).toBe(true);
  });

  it('"Not published" placeholders count as missing, never as facts', () => {
    const s = buildBuyerSummary({
      title: 'X', builder: 'B', city: 'C', homeTypes: 'Not published',
      priceLabel: 'From $1', priceNote: null, deposit: '—',
      moveIn: '', lastChecked: 'Dec 1, 2026',
    });
    expect(s.missing).toEqual(['Home types', 'Deposit', 'Move-in date']);
  });
});

describe('3.2/3.4 sections and buttons', () => {
  it('empty section has no content; any real part keeps it', () => {
    expect(sectionHasContent(null, [], '')).toBe(false);
    expect(sectionHasContent(null, ['highlight'])).toBe(true);
    expect(sectionHasContent('text')).toBe(true);
  });

  it('project shell hides empty sections and keeps one main button + Save', () => {
    const shell = read('app/futuristic-project-detail/FuturisticProjectDetail.tsx');
    expect(shell).toContain('Get price updates');
    expect(shell).toContain('Not released yet');
    expect(shell).toContain('Tell me when this is published');
    expect(shell).toContain('sectionHasContent(description, highlights, incentives)');
    expect(shell).toContain('verifiedUnits.length > 0 ? (');
    // FindleGPT launcher is a small icon on project pages (3.4).
    const widget = read('app/components/FindleGPTWidget.tsx');
    expect(widget).toContain("pathname.startsWith('/projects/')");
  });

  it('Truth Sheet renders further down, not in the top cards (3.3)', () => {
    const page = read('app/projects/[slug]/page.tsx');
    expect(page.indexOf('<TruthSheetCard')).toBeGreaterThan(page.indexOf('bottomCards'));
    expect(page).toContain('Price not released');
  });
});

describe('3.5 admin missing-facts list', () => {
  it('named priority projects rank in Sam order, title variants match', () => {
    expect(priorityRank('Westfield - The Grand Semis')).toBe(0);
    expect(priorityRank('Whitby Meadows')).toBe(7);
    expect(priorityRank('Some Other Project')).toBe(Number.POSITIVE_INFINITY);
    expect(PRIORITY_PROJECTS).toHaveLength(8);
  });

  it('priority first, then fewest facts; complete projects excluded', () => {
    const rows = [
      { title: 'Complete', factsOnFile: 7, missingFacts: [] },
      { title: 'Zeta Towns', factsOnFile: 1, missingFacts: ['Price'] },
      { title: 'Whitby Meadows', factsOnFile: 5, missingFacts: ['Deposit'] },
      { title: 'Alpha Towns', factsOnFile: 1, missingFacts: ['Price'] },
      { title: 'Westfield — The Grand Semis', factsOnFile: 6, missingFacts: ['Deposit'] },
    ];
    expect(missingFactsList(rows).map((r) => r.title)).toEqual([
      'Westfield — The Grand Semis', 'Whitby Meadows', 'Alpha Towns', 'Zeta Towns',
    ]);
    expect(compareMissingFacts(rows[1], rows[3])).toBeGreaterThan(0);
  });

  it('admin page says impressions are not uploaded yet', () => {
    const admin = read('app/admin/seo/page.tsx');
    expect(admin).toContain('Google impressions have not been uploaded yet');
    expect(admin).toContain('missingFactsList');
  });
});
