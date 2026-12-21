import { describe, expect, it } from 'vitest';
import {
  PETS_OK_EXCLUSIONS, PETS_OK_OR_CLAUSE, RENTAL_UNITS, RENTAL_UNIT_IDS,
  UTILITIES_INCLUDED_OR_CLAUSE, furnishedLabel, parseFurnished, parseRentalUnit,
} from '../lib/mls-filters';
import {
  openHouseBadge, openHouseWhen, planWeekendRoute, weekendWindow,
  whatsappReminderDraft, type OpenHouse,
} from '../lib/open-house';

describe('rental taxonomy clauses match stated data only', () => {
  it('covers whole/upper/main/basement/room/condo', () => {
    expect(RENTAL_UNIT_IDS).toEqual(['whole', 'upper', 'main', 'basement', 'room', 'condo']);
  });
  it('basement unit needs subtype or explicit unit phrasing, not a bare basement mention', () => {
    expect(RENTAL_UNITS.basement.orClause).toContain('property_sub_type.eq."Lower Level"');
    expect(RENTAL_UNITS.basement.orClause).toContain('"%basement apartment%"');
    expect(RENTAL_UNITS.basement.orClause).not.toContain('"%basement%"');
  });
  it('condo is structured subtype; whole/main are stated phrasing only', () => {
    expect(RENTAL_UNITS.condo.orClause).toContain('property_sub_type.ilike."%condo%"');
    expect(RENTAL_UNITS.whole.orClause).toContain('"%entire house%"');
    expect(RENTAL_UNITS.main.orClause).toContain('"%main floor unit%"');
    expect(RENTAL_UNITS.main.orClause).not.toContain('"%main floor%"');
  });
  it('no clause touches commission/co-op or sold data', () => {
    const all = [...Object.values(RENTAL_UNITS).map((u) => u.orClause),
      PETS_OK_OR_CLAUSE, UTILITIES_INCLUDED_OR_CLAUSE].join(' ');
    expect(all.toLowerCase()).not.toMatch(/commission|co-?op fee|sold|close_price/);
  });
  it('pets filter excludes no-pets listings; utilities is mentioned-only', () => {
    expect(PETS_OK_OR_CLAUSE).toContain('"%pets allowed%"');
    expect(PETS_OK_EXCLUSIONS).toContain('%no pet%');
    expect(UTILITIES_INCLUDED_OR_CLAUSE).toContain('"%utilities included%"');
  });
  it('parses only known unit/furnished values', () => {
    expect(parseRentalUnit('basement')).toBe('basement');
    expect(parseRentalUnit('penthouse')).toBeUndefined();
    expect(parseFurnished('Partially')).toBe('Partially');
    expect(parseFurnished('yes')).toBeUndefined();
    expect(furnishedLabel('Partially')).toBe('Partially furnished');
  });
});

const oh = (date: string, startTime?: string, endTime?: string): OpenHouse =>
  ({ openHouseKey: `${date}-${startTime}`, listingKey: 'X1', date, startTime, endTime });

describe('open house helpers', () => {
  it('weekend window: Wed Dec 16 2026 -> Sat Dec 19 / Sun Dec 20', () => {
    expect(weekendWindow(new Date('2026-12-16T17:00:00Z'))).toEqual({ sat: '2026-12-19', sun: '2026-12-20' });
    expect(weekendWindow(new Date('2026-12-19T17:00:00Z'))).toEqual({ sat: '2026-12-19', sun: '2026-12-20' });
    expect(weekendWindow(new Date('2026-12-20T17:00:00Z'))).toEqual({ sat: '2026-12-19', sun: '2026-12-20' });
  });
  it('formats stated times exactly, invents none when missing', () => {
    expect(openHouseWhen(oh('2026-12-19', '14:00:00', '16:00:00'))).toBe('Sat, Dec 19 · 2:00 PM-4:00 PM');
    expect(openHouseWhen(oh('2026-12-20'))).toBe('Sun, Dec 20');
  });
  it('badge picks soonest upcoming, ignores past', () => {
    expect(openHouseBadge([oh('2026-12-12', '14:00:00'), oh('2026-12-20', '12:00:00'), oh('2026-12-19', '14:00:00')], '2026-12-16'))
      .toBe('Open house Sat, Dec 19 · 2:00 PM');
    expect(openHouseBadge([oh('2026-12-12')], '2026-12-16')).toBeNull();
  });
  it('route planner orders by date/time, untimed last; draft is text only', () => {
    const stops = [
      { address: 'B St', city: 'Brampton', openHouse: oh('2026-12-19') },
      { address: 'A St', city: 'Brampton', openHouse: oh('2026-12-19', '12:00:00') },
      { address: 'C St', openHouse: oh('2026-12-20', '11:00:00') },
    ];
    expect(planWeekendRoute(stops).map((s) => s.address)).toEqual(['A St', 'B St', 'C St']);
    const draft = whatsappReminderDraft(stops);
    expect(draft).toContain('1. A St, Brampton - Sat, Dec 19 · 12:00 PM');
    expect(whatsappReminderDraft([])).toBe('');
  });
});
