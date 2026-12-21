import { describe, expect, it } from 'vitest';
import { buildTruthSheet } from '../lib/truth-sheet';
import {
  decide,
  decisionHref,
  monthlyMortgageDollars,
  parseAssumptions,
  parseSelection,
} from '../lib/decision-compare';

const field = (row: Parameters<typeof buildTruthSheet>[0], key: string) =>
  buildTruthSheet(row).fields.find((f) => f.key === key)!;

describe('Precon Truth Sheet', () => {
  it('quotes on-file fields and labels the rest Unknown — never invented', () => {
    const sheet = buildTruthSheet({
      developer: 'Caivan',
      price_text: 'From $799,106 net of HST',
      deposit_list: ['Total deposit $80,000: $20,000 at signing; $20,000 at 30 days; $20,000 at 60 days; $20,000 at 90 days'],
      incentives_list: ['Free assignments', 'Capped development levies at $5,000'],
      highlights: ['Occupancy Aug 2028'],
    });
    expect(sheet.knownCount).toBe(6);
    expect(sheet.unknownLabels).toEqual(['Source + date']);
    expect(field({ developer: 'Caivan' }, 'builder').value).toBe('Caivan Communities');
    expect(sheet.priceBasis).toBe('net_of_rebate');
    expect(sheet.exactPriceDollars).toBe(799106);
  });

  it('a capped mortgage rate is NOT a levy cap; closing costs are NOT occupancy', () => {
    const row = {
      developer: 'X',
      price_text: 'From $700,000s',
      incentives_list: ['Capped mortgage rates for 2 years', 'Closing costs apply'],
    };
    expect(field(row, 'levyCap').state).toBe('unknown');
    expect(field(row, 'occupancy').state).toBe('unknown');
    expect(field(row, 'hst').state).toBe('unknown');
    // A band is never an exact price.
    expect(buildTruthSheet(row).exactPriceDollars).toBeNull();
  });

  it('dated builder source in the record is the source; updated_at never is', () => {
    const row = {
      developer: 'Royal Pine',
      deposit_list: ['$20,000 at signing per Royal Pine price list, Nov 24, 2026'],
      updated_at: '2026-12-14T00:00:00Z',
    };
    const src = field(row, 'source');
    expect(src.state).toBe('on_file');
    expect(src.value).toContain('Nov 24, 2026');
    expect(field({ developer: 'Y', updated_at: '2026-12-14' }, 'source').state).toBe('unknown');
  });

  it('empty record: everything unknown except nothing invented', () => {
    const sheet = buildTruthSheet({});
    expect(sheet.knownCount).toBe(0);
    expect(sheet.fields.every((f) => f.value === null)).toBe(true);
  });
});

describe('3-way decision compare math', () => {
  const a = parseAssumptions({});
  it('defaults are the labelled example assumptions', () => {
    expect(a).toMatchObject({ downPct: 20, ratePct: 4.79, amortYears: 25, isExample: true });
    expect(parseAssumptions({ down: '10', rate: '5.5', amort: '30' }).isExample).toBe(false);
    expect(parseAssumptions({ down: '999', rate: '-1' })).toMatchObject({ downPct: 20, ratePct: 4.79 });
  });

  it('Canadian mortgage payment (semi-annual compounding)', () => {
    // $720,000 at 4.79% / 25y ≈ $4,102/mo.
    expect(monthlyMortgageDollars(720000, 4.79, 25)).toBeCloseTo(4102, -1);
    expect(monthlyMortgageDollars(120000, 0, 10)).toBe(1000);
    expect(monthlyMortgageDollars(0, 4.79, 25)).toBeNull();
  });

  it('resale cash = down + Ontario LTT, Toronto adds municipal LTT', () => {
    const base = {
      kind: 'resale' as const, title: '1 Main St', priceDollars: 900000,
      priceLabel: '$900,000', depositLines: [], timeline: null,
      hstNote: '', risks: [], attribution: 'Listed by X · MLS® 1', href: '/mls/1',
    };
    const brampton = decide({ ...base, city: 'Brampton' }, a);
    // 20% down 180,000 + Ontario LTT on 900k = 14,475
    expect(brampton.cashDollars).toBeCloseTo(194475, 0);
    expect(brampton.monthlyLabel).toContain('/month mortgage');
    const toronto = decide({ ...base, city: 'Toronto' }, a);
    expect(toronto.cashDollars).toBeCloseTo(194475 + 14475, 0);
  });

  it('precon HST-extra adds 13% cash; HST-unknown labels cash incomplete', () => {
    const base = {
      kind: 'precon' as const, title: 'P', city: 'Brampton', priceDollars: 800000,
      priceLabel: '$800,000', depositLines: [], timeline: null,
      hstNote: '', risks: [], attribution: null, href: '/projects/p',
    };
    const extra = decide({ ...base, priceBasis: 'hst_extra' }, a);
    const net = decide({ ...base, priceBasis: 'net_of_rebate' }, a);
    expect((extra.cashDollars ?? 0) - (net.cashDollars ?? 0)).toBeCloseTo(104000, 0);
    const unknown = decide({ ...base, priceBasis: 'unknown' }, a);
    expect(unknown.cashLabel).toContain('HST unknown');
    expect(unknown.cashDetail).toContain('HST may apply on top');
  });

  it('no exact price → cash/monthly unknown, never band-derived', () => {
    const r = decide(
      { kind: 'precon', title: 'P', city: null, priceDollars: null, priceLabel: 'From the $700s',
        depositLines: [], timeline: null, hstNote: '', risks: [], attribution: null, href: '#' },
      a,
    );
    expect(r.cashDollars).toBeNull();
    expect(r.monthlyDollars).toBeNull();
  });

  it('rent is rent: monthly = listed rent, cash = at least first month', () => {
    const r = decide(
      { kind: 'rental', title: 'R', city: 'Brampton', priceDollars: 2400, priceLabel: '$2,400/month',
        depositLines: [], timeline: null, hstNote: '', risks: [], attribution: 'Listed by X', href: '#' },
      a,
    );
    expect(r.monthlyDollars).toBe(2400);
    expect(r.cashLabel).toBe('At least $2,400');
    expect(r.cashDetail).toContain('confirm');
  });

  it('selection caps at 4 mixed, dedupes, reports dropped', () => {
    const sel = parseSelection({ precon: 'a,b,a', mls: 'k1,k2', rent: 'r1,r2' });
    expect(sel.total).toBe(4);
    expect(sel.precon).toEqual(['a', 'b']);
    expect(sel.dropped).toBe(2);
    expect(sel.rent).toEqual([]); // precon+resale filled the sheet first
    expect(decisionHref({ precon: ['a'], mls: [], rent: ['r1'] }, a, { kind: 'rental', id: 'r9' })).toContain('rent=r1%2Cr9');
    expect(decisionHref({ precon: ['a'], mls: [], rent: [] }, a)).toBe('/decision?precon=a');
  });
});
