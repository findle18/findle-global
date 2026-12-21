// Week 1 audit fixes (Dec 3, 2026) — no-decision items only.
// Static source checks + finance zero-rate units. No network, no DB.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  maxMortgageFromPaymentCents,
  monthlyMortgagePaymentCents,
} from '../lib/finance';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('internal labels removed (item 1)', () => {
  it('cinematic landing has no internal concept/anchor labels', () => {
    const src = read('app/cinematic/CinematicLanding.tsx');
    expect(src).not.toContain('Cinematic concept');
    expect(src).not.toContain('Verified anchors');
    expect(src).toContain('Featured projects');
  });
});

describe('SAMPLE footer scope (item 2)', () => {
  it.each([
    'app/components/FuturisticFooter.tsx',
    'app/futuristic-city/FuturisticCity.tsx',
    'app/futuristic-new-projects/FuturisticNewProjects.tsx',
    'app/futuristic-project-detail/FuturisticProjectDetail.tsx',
    'app/futuristic-offer-check/FuturisticOfferCheck.tsx',
  ])('%s footer carries no SAMPLE sentence, brokerage wording intact', (p) => {
    const src = read(p);
    expect(src).not.toContain('marked SAMPLE are sample listings');
    // Brokerage disclosure may wrap across source lines ("Century 21\n
    // Property Zone Realty Inc.") — compare whitespace-normalised.
    expect(src.replace(/\s+/g, ' ')).toContain(
      'Century 21 Property Zone Realty Inc.',
    );
  });

  it('sample surface keeps the SAMPLE sentence; live rentals page no longer carries it', () => {
    // My Findle still renders SAMPLE rental fixtures, so its disclaimer
    // stays. /list-rental retired the SAMPLE sentence when live MLS®
    // rentals shipped (Dec 2026): it now points at real lease listings.
    expect(read('app/my-findle/MyFindleClient.tsx')).toContain(
      'marked SAMPLE are sample listings',
    );
    const listRental = read('app/futuristic-list-rental/FuturisticListRental.tsx');
    expect(listRental).not.toContain('marked SAMPLE are sample listings');
    expect(listRental).toContain('Rentals are live');
    expect(listRental).toContain('live MLS® rental homes');
    expect(listRental.replace(/\s+/g, ' ')).toContain(
      'Century 21 Property Zone Realty Inc.',
    );
  });
});

describe('directory null verification label hidden (item 3)', () => {
  it('server emits null, card renders only a real label', () => {
    const page = read('app/directory/page.tsx');
    expect(page).not.toContain('Price verification date not available');
    expect(page).toContain('`Price verified ${sheet.sheetDate}` : null');
    const card = read('app/futuristic-new-projects/FuturisticNewProjects.tsx');
    expect(card).toContain('{project.verifiedLabel && (');
    expect(read('app/futuristic-new-projects/types.ts')).toContain(
      'verifiedLabel: string | null',
    );
  });
});

describe('featured/hero alt text (item 4)', () => {
  it('hero poster and every featured slide carry descriptive alt', () => {
    const src = read('app/cinematic/CinematicLanding.tsx');
    expect(src).toContain(
      'alt="Toronto street at dusk leading to high-rise towers under construction with cranes"',
    );
    expect(src).toContain('alt={slide.imageAlt}');
    expect(src).not.toContain('alt={i === index ? slide.imageAlt : ""}');
  });
});

describe('project H2 spacing (item 5)', () => {
  it('soft line is preceded by a real space in all three H2s', () => {
    const src = read('app/futuristic-project-detail/FuturisticProjectDetail.tsx');
    expect(src).toContain("{title}{' '}");
    expect(src).toContain("What&apos;s answered,{' '}");
    expect(src).toContain("Similar projects{' '}");
  });
});

describe('directory crawlable pagination (item 6)', () => {
  it('server passes ?page=N links and the shell renders real anchors', () => {
    const page = read('app/directory/page.tsx');
    expect(page).toContain('pagination={{');
    expect(page).toContain('href: pageHref(i + 1)');
    const shell = read('app/futuristic-new-projects/FuturisticNewProjects.tsx');
    expect(shell).toContain('className="np-pagination"');
    expect(shell).toContain('href={link.href}');
    expect(shell).toContain("aria-current={link.page === pagination.page ? 'page' : undefined}");
  });
});

describe('directory card action row wraps (item 7)', () => {
  it('.np-actions wraps instead of clipping', () => {
    const css = read('app/futuristic-new-projects/futuristic-new-projects.css');
    expect(css).toMatch(/\.np-actions \{\n  display: flex;\n  flex-wrap: wrap;/);
  });
});

describe('ONHAP labelled Ontario, not federal (item 8)', () => {
  it.each([
    'app/finance/page.tsx',
    'lib/finance-engine.ts',
    'app/components/finance/finance-ui.ts',
  ])('%s', (p) => {
    const src = read(p);
    expect(src).not.toContain('federal ONHAP');
    expect(src).toContain('Ontario ONHAP');
  });
});

describe('finance zero rate (item 9)', () => {
  it('engine: 0% payment is principal/n and inverse is payment*n', () => {
    expect(monthlyMortgagePaymentCents(600000_00, 0, 25)).toBe(200000);
    expect(maxMortgageFromPaymentCents(200000, 0, 25)).toBe(600000_00);
    expect(maxMortgageFromPaymentCents(200000, -1, 25)).toBe(0);
  });

  it('calculators accept 0 and explain it instead of hiding the result', () => {
    const monthly = read('app/finance/monthly-payment/MonthlyPaymentCalculator.tsx');
    expect(monthly).toContain('Number(rate) >= 0');
    expect(monthly).toContain('0% rate entered — the payment above is principal only');
    const afford = read('app/finance/affordability/AffordabilityCalculator.tsx');
    expect(afford).toContain('Number(rate) >= 0');
    expect(afford).toContain('0% rate entered — the maximum mortgage above');
  });
});
