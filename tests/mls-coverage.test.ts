import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  MLS_SYNC_CITIES, MLS_SALE_QUOTAS, MLS_RENTAL_QUOTAS,
  MLS_DELTA_REFRESH_MINS, deltaRefreshMinsFromEnv,
} from '../lib/mls-coverage';

describe('mls coverage plan (Dec 16 2026 preview)', () => {
  it('31 cities, quotas for every city in both kinds', () => {
    expect(MLS_SYNC_CITIES).toHaveLength(31);
    for (const c of MLS_SYNC_CITIES) {
      expect(MLS_SALE_QUOTAS[c], c).toBeGreaterThan(0);
      expect(MLS_RENTAL_QUOTAS[c], c).toBeGreaterThan(0);
    }
  });

  it('quota sums match the Dec 16 plan', () => {
    const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);
    expect(sum(MLS_SALE_QUOTAS)).toBe(23950);
    expect(sum(MLS_RENTAL_QUOTAS)).toBe(15200);
  });

  it('sync script quotas stay in step with the TS mirror', () => {
    const py = readFileSync('scripts/mls-sync/mls_sync.py', 'utf8');
    for (const [city, q] of Object.entries(MLS_SALE_QUOTAS)) {
      expect(py, `sale ${city}`).toContain(`"${city}": ${q}`);
    }
    for (const [city, q] of Object.entries(MLS_RENTAL_QUOTAS)) {
      expect(py, `rental ${city}`).toContain(`"${city}": ${q}`);
    }
  });

  it('refresh claim is env-gated off by default', () => {
    expect(MLS_DELTA_REFRESH_MINS).toBe(15);
    expect(deltaRefreshMinsFromEnv(undefined)).toBeUndefined();
    expect(deltaRefreshMinsFromEnv('')).toBeUndefined();
    expect(deltaRefreshMinsFromEnv('0')).toBeUndefined();
    expect(deltaRefreshMinsFromEnv('15')).toBe(15);
  });

  it('no commission language in coverage surfaces', () => {
    const src = readFileSync('lib/mls-coverage.ts', 'utf8')
      + readFileSync('scripts/mls-sync/mls_sync.py', 'utf8');
    expect(src.toLowerCase()).not.toContain('commission');
    expect(src.toLowerCase()).not.toContain('co-op');
  });
});
