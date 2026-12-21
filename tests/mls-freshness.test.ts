import { describe, expect, it, beforeEach } from 'vitest';
import {
  isSyncFresh, syncFresh, freshnessCutoff, _resetFreshnessCache, FRESH_WINDOW_MS,
} from '../lib/mls-freshness';

const NOW = Date.parse('2026-12-16T17:00:00Z');
const hoursAgo = (h: number) => new Date(NOW - h * 3600e3).toISOString();

function fakeDb(rows: { kind: string; last_full_at: string | null }[] | Error) {
  return {
    from: () => ({
      select: () => ({
        in: async (_col: string, kinds: string[]) => {
          if (rows instanceof Error) return { data: null, error: rows };
          return { data: rows.filter((r) => kinds.includes(r.kind)), error: null };
        },
      }),
    }),
  } as any;
}

describe('mls freshness (changed-rows-only sync, Dec 16 2026)', () => {
  beforeEach(() => _resetFreshnessCache());

  it('48h window on last_full_at', () => {
    expect(isSyncFresh(hoursAgo(6), NOW)).toBe(true);
    expect(isSyncFresh(hoursAgo(47.9), NOW)).toBe(true);
    expect(isSyncFresh(hoursAgo(48.1), NOW)).toBe(false);
    expect(isSyncFresh(null, NOW)).toBe(false);
    expect(isSyncFresh(undefined, NOW)).toBe(false);
    expect(isSyncFresh('not-a-date', NOW)).toBe(false);
    expect(FRESH_WINDOW_MS).toBe(48 * 3600e3);
  });

  it('fresh state -> no per-row cutoff (unchanged rows stay visible)', async () => {
    const db = fakeDb([{ kind: 'sale', last_full_at: new Date().toISOString() }]);
    expect(await freshnessCutoff(db, ['sale'])).toBeNull();
  });

  it('stale state -> old per-row cutoff fallback', async () => {
    const db = fakeDb([{ kind: 'sale', last_full_at: hoursAgo(72) }]);
    const cutoff = await freshnessCutoff(db, ['sale']);
    expect(cutoff).not.toBeNull();
    expect(Math.abs(Date.parse(cutoff!) - (Date.now() - FRESH_WINDOW_MS))).toBeLessThan(5000);
  });

  it('missing state row -> fallback, never state-only display', async () => {
    expect(await freshnessCutoff(fakeDb([]), ['rental'])).not.toBeNull();
  });

  it('state query error -> fallback, not cached as fresh', async () => {
    const db = fakeDb(new Error('boom'));
    expect(await syncFresh(db, ['sale'])).toBe(false);
    expect(await freshnessCutoff(db, ['sale'])).not.toBeNull();
  });

  it('both kinds must be fresh to drop the cutoff (alerts/address-match)', async () => {
    const db = fakeDb([
      { kind: 'sale', last_full_at: new Date().toISOString() },
      { kind: 'rental', last_full_at: hoursAgo(96) },
    ]);
    expect(await syncFresh(db, ['sale', 'rental'])).toBe(false);
    expect(await freshnessCutoff(db, ['sale', 'rental'])).not.toBeNull();
  });
});
