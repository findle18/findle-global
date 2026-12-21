// tests/stage1-data.test.ts — Stage 1 evidence pack (Sam's Nov 11,
// 2026 directive), fixture (h): tonight's data repairs, asserted
// READ-ONLY against the live c21_portal_listings table (anon key,
// SELECT only — same pattern as tests/db-integrity.test.ts).
//
// State asserted (repairs applied 2026-11-11 evening, approved by Sam):
//   - total listings 757 (758 − 1 merged Homestead Meadows duplicate)
//     → updated 2026-11-13: 755 after two more Sam-approved merges
//     (Classic Drive duplicate and the Vallybrooke/Barrie duplicate,
//     both retired into their survivors with 301 redirects).
//   - Toronto = 178 rows (132 + 46 former district rows)
//   - zero rows filed under Toronto district names as `city`
//   - 77 distinct city values (was 99 before the cleanup)
//   - Homestead Meadows = exactly 1 row, the merged survivor
// Skips cleanly when .env.local credentials are absent.
import { describe, it, expect, beforeAll } from 'vitest';
import dotenv from 'dotenv';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

dotenv.config({ path: '.env.local' });

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const hasEnv = Boolean(url && anonKey);

type Row = {
  id: string;
  title: string | null;
  slug: string | null;
  city: string | null;
  neighborhood: string | null;
  price_text: string | null;
  beds_text: string | null;
  sqft_text: string | null;
  deposit_list: string[] | null;
};

let rows: Row[] = [];

beforeAll(async () => {
  if (!hasEnv) return;
  const sb: SupabaseClient = createClient(url, anonKey);
  const { data, error } = await sb
    .from('c21_portal_listings')
    .select('id,title,slug,city,neighborhood,price_text,beds_text,sqft_text,deposit_list')
    .limit(2000);
  if (error) throw new Error(`DB read failed: ${error.message}`);
  rows = (data ?? []) as Row[];
  console.log(`[stage1-data] read ${rows.length} rows from c21_portal_listings`);
});

describe.skipIf(!hasEnv)('Stage 1 fixture (h) — region cleanup + merge state (live, read-only)', () => {
  it('total listings = 755', () => {
    expect(rows.length).toBe(755);
  });

  it('Toronto = 178 rows, and no row is filed under a Toronto district name', () => {
    expect(rows.filter((r) => r.city === 'Toronto')).toHaveLength(178);
    for (const district of ['North York', 'Scarborough', 'Etobicoke', 'York', 'East York']) {
      expect(rows.filter((r) => r.city === district)).toHaveLength(0);
    }
  });

  it('distinct city values = 77', () => {
    expect(new Set(rows.map((r) => r.city)).size).toBe(77);
  });

  it('Homestead Meadows = exactly 1 row — the merged $824,990 survivor', () => {
    const hm = rows.filter((r) => (r.title ?? '').trim().toLowerCase() === 'homestead meadows');
    expect(hm).toHaveLength(1);
    expect(hm[0].slug).toBe('homestead-meadows-keswick');
    expect(hm[0].price_text).toBe('From $824,990');
    expect(hm[0].city).toBe('Georgina');
    expect(hm[0].neighborhood).toBe('Keswick');
    expect(hm[0].beds_text).toBe('3 Bedroom');
    expect(hm[0].sqft_text).toBe('1583 - 2706 Sq.Ft');
  });

  it('Bridgelands deposit_list still carries the F07 towns line verbatim ($80,000 total)', () => {
    const b = rows.find((r) => r.slug === 'bridgelands-vaughan');
    expect(b).toBeDefined();
    expect((b?.deposit_list ?? []).join('\n')).toMatch(
      /Townhomes \(OPUS \+ DECO\): \$80,000 total - \$20,000 with offer\/signing; \$15,000 at 30\/60\/120\/180 days/,
    );
  });

  // Phase 3 (2026-11-27, item 2): the identity question is RESOLVED —
  // "Maya Towns" and "Maya Urban Towns" were the same release (same
  // builder LIV Communities, same address 11613 Bramalea Road, same
  // beds/sqft ranges, 16 floor plans). The duplicate was merged into
  // Maya Urban Towns (301 from the old slug); exactly one row survives.
  it('S03 queue state: the Maya duplicate is merged — one row survives (Maya Urban Towns)', () => {
    const maya = rows.filter((r) => /^maya/i.test((r.title ?? '').trim()));
    expect(maya.map((r) => r.slug).sort()).toEqual(['maya-urban-towns-brampton']);
  });
});
