import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  addressScore, parsePastedAddresses, validateSharedItems, sharedItemHref,
  normalizeAlertFilters, isValidEmail, ADDRESS_MATCH_THRESHOLD,
} from '../lib/phase1';

describe('address matching', () => {
  it('matches same home across suffix/unit/postal formats', () => {
    expect(addressScore('123 Main Street, Brampton, ON L6Y 1A1', '123 Main St, Brampton L6Y1A1'))
      .toBeGreaterThanOrEqual(ADDRESS_MATCH_THRESHOLD);
    expect(addressScore('1205 - 45 Queen Street West, Toronto', '45 Queen St W, Toronto'))
      .toBeGreaterThanOrEqual(ADDRESS_MATCH_THRESHOLD);
  });
  it('rejects different number or street', () => {
    expect(addressScore('124 Main St, Brampton', '123 Main St, Brampton')).toBe(0);
    expect(addressScore('123 Queen St, Brampton', '123 Main St, Brampton')).toBe(0);
  });
  it('caps pasted addresses at 30 lines', () => {
    expect(parsePastedAddresses(Array.from({ length: 40 }, (_, i) => `${i} Main St`).join('\n'))).toHaveLength(30);
  });
});

describe('shared list validation', () => {
  it('only allows internal hrefs for known kinds', () => {
    expect(sharedItemHref('mls_sale', 'W1234567')).toBe('/mls/W1234567');
    expect(sharedItemHref('precon', 'my-project')).toBe('/projects/my-project');
    expect(sharedItemHref('precon', '../admin')).toBeNull();
    expect(sharedItemHref('mls_sale', 'https://evil.example')).toBeNull();
  });
  it('rejects sold/unknown kinds and oversize lists, dedupes', () => {
    expect(validateSharedItems([{ kind: 'sold', refKey: 'X1' }]).error).toBeTruthy();
    expect(validateSharedItems(Array.from({ length: 31 }, (_, i) => ({ kind: 'precon', refKey: `p-${i}` }))).error).toBeTruthy();
    expect(validateSharedItems([
      { kind: 'precon', refKey: 'a' }, { kind: 'precon', refKey: 'a' },
    ]).items).toHaveLength(1);
  });
});

describe('alert filters + consent', () => {
  it('normalizes and requires at least one filter', () => {
    expect(normalizeAlertFilters({ kind: 'rental', city: 'Brampton', maxPrice: 3000 }).filters.kind).toBe('rental');
    expect(normalizeAlertFilters({ kind: 'sale' }).error).toBeTruthy();
    expect(normalizeAlertFilters({ city: 'Toronto', minPrice: 9, maxPrice: 1 }).error).toBeTruthy();
  });
  it('validates email', () => {
    expect(isValidEmail('a@b.co')).toBe(true);
    expect(isValidEmail('not-an-email')).toBe(false);
  });
});

describe('safety guards (source)', () => {
  const read = (p: string) => readFileSync(p, 'utf8');
  it('migration: RLS on, no policies (no anon access)', () => {
    const sql = read('supabase/migrations/20261214_phase1_shared_alerts.sql');
    expect(sql).not.toMatch(/create policy/i);
    for (const t of ['shared_lists', 'shared_list_items', 'shared_list_votes',
      'mls_saved_search_alerts', 'mls_alert_snapshots', 'mls_alert_events']) {
      expect(sql).toContain(`alter table ${t} enable row level security`);
    }
  });
  it('phase1 APIs never read the VOW sold table', () => {
    for (const p of ['app/api/address-match/route.ts', 'app/api/shared-lists/route.ts',
      'app/api/shared-lists/[token]/route.ts', 'app/api/mls-alerts/route.ts',
      'scripts/mls-alerts-check.py']) {
      expect(read(p)).not.toContain('mls_sold_listings');
    }
  });
  it('checker is dry-run by default and gated by existing automation env', () => {
    const py = read('scripts/mls-alerts-check.py');
    expect(py).toContain('DRY-RUN IS THE DEFAULT');
    expect(py).toContain('MKT_AUTOMATION_ENABLED');
    expect(py).toContain('MKT_EMAIL_ENABLED');
    expect(py).toContain('REFUSED');
  });
  it('wahi page is original/nominative with non-affiliation disclaimer', () => {
    const page = read('app/wahi-alternative/page.tsx');
    expect(page).toContain('not affiliated with, endorsed by');
    expect(page).toContain('/sign-in');
  });
});
