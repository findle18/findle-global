import { describe, expect, it } from 'vitest';
import { hstCountdown } from '../lib/hst-countdown';

describe('hstCountdown — deadline Mar 31, 2027 midnight Toronto', () => {
  it('counts calendar months/days from Dec 12, 2026 Toronto', () => {
    // Dec 12, 2026 16:21 EST = 21:21 UTC
    const p = hstCountdown(new Date('2026-12-12T21:21:00Z'));
    expect(p.expired).toBe(false);
    expect(p.months).toBe(3);
    expect(p.days).toBe(19);
    expect(p.hours).toBe(7);
    expect(p.minutes).toBe(39);
    expect(p.seconds).toBe(0);
  });

  it('last day: Mar 31, 2027 noon Toronto', () => {
    // Mar 31, 2027 12:00 EDT = 16:00 UTC
    const p = hstCountdown(new Date('2027-03-31T16:00:00Z'));
    expect(p).toMatchObject({ months: 0, days: 0, hours: 12, minutes: 0, expired: false });
  });

  it('expired at/after Apr 1, 2027 00:00 Toronto (04:00 UTC)', () => {
    expect(hstCountdown(new Date('2027-04-01T04:00:00Z')).expired).toBe(true);
    expect(hstCountdown(new Date('2027-04-01T03:59:59Z')).expired).toBe(false);
  });
});
