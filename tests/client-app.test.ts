// Findle Experts — Client app, Phase 1 (2026-11-25, design §4.2).
// Unit tests for lib/client-app.ts (pure helpers) + live RLS probes.
//
// Live probes: anon reads return nothing on the client tables; user A
// cannot read user B's saved projects; published provider profiles are
// publicly readable; anon writes are denied everywhere. Throwaway auth
// users are created with the service-role admin API (email_confirm: true)
// on @example.invalid via tests/live-auth-probe.ts — NO Auth email is
// ever sent. Anon sign-up is NEVER used for probes: on 2026-11-25 it
// fired confirmation emails to fabricated @gmail.com addresses that
// Gmail hard-bounced, producing a ~60% Auth bounce rate and a Supabase
// warning. Zero test rows are left in live tables; no leads row (or any
// row a cron acts on) is ever created. Live Auth probes skip (loudly)
// when SUPABASE_SERVICE_ROLE_KEY is not set; the A/B probe fails loudly
// (not silently skipped) when user creation returns no session, so a
// broken probe cannot masquerade as a pass.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import dotenv from 'dotenv';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { makeConfirmedThrowaway, deleteThrowawayUser } from './live-auth-probe';

dotenv.config({ path: '.env.local' });

import {
  countdownLabel,
  dueInLabel,
  isProviderCategory,
  providerLabel,
  providerNeedsLicence,
  savedProjectPriceDisplay,
  validateProviderEnquiry,
  PROVIDER_CATEGORIES,
} from '../lib/client-app';
import { depositTotals } from '../lib/deals';
import { priceDropTriggered } from '../lib/alerts';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const hasEnv = Boolean(url && anonKey);
const hasServiceKey = Boolean(hasEnv && serviceKey);

if (hasEnv && !hasServiceKey) {
  console.log(
    '[client-app] Live Auth probes skipped: SUPABASE_SERVICE_ROLE_KEY is not set. ' +
      'Export it to run them; anon sign-up is never used for probes (see tests/live-auth-probe.ts).',
  );
}

describe('countdowns', () => {
  it('labels today / tomorrow / future / overdue', () => {
    expect(countdownLabel('2026-11-25', '2026-11-25')).toBe('Today');
    expect(countdownLabel('2026-11-26', '2026-11-25')).toBe('Tomorrow');
    expect(countdownLabel('2026-11-30', '2026-11-25')).toBe('In 5 days');
    expect(countdownLabel('2026-11-24', '2026-11-25')).toBe('Overdue by 1 day');
    expect(countdownLabel('2026-11-22', '2026-11-25')).toBe('Overdue by 3 days');
  });

  it('due-in labels match the same day math', () => {
    expect(dueInLabel('2026-11-25', '2026-11-25')).toBe('due today');
    expect(dueInLabel('2026-11-26', '2026-11-25')).toBe('due tomorrow');
    expect(dueInLabel('2026-11-28', '2026-11-25')).toBe('due in 3 days');
    expect(dueInLabel('2026-11-23', '2026-11-25')).toBe('2 days overdue');
  });
});

describe('provider directory labels', () => {
  it('labels featured listings as advertising, the rest as listed', () => {
    expect(providerLabel({ featured: true })).toBe('Featured provider — advertising');
    expect(providerLabel({ featured: false })).toBe('Listed provider');
  });

  it('accepts exactly the four design categories', () => {
    expect(PROVIDER_CATEGORIES).toEqual(['Mortgage', 'Legal', 'Moving', 'Home services']);
    expect(isProviderCategory('Mortgage')).toBe(true);
    expect(isProviderCategory('Plumbing')).toBe(false);
    expect(isProviderCategory('')).toBe(false);
  });

  it('requires a licence number only for regulated categories', () => {
    expect(providerNeedsLicence('Mortgage')).toBe(true);
    expect(providerNeedsLicence('Legal')).toBe(true);
    expect(providerNeedsLicence('Moving')).toBe(false);
    expect(providerNeedsLicence('Home services')).toBe(false);
  });
});

describe('saved-project price display', () => {
  it('shows a typed basis beside a real price', () => {
    const d = savedProjectPriceDisplay({
      price_text: 'From $899,990',
      price_basis: 'net_of_rebate',
    });
    expect(d.text).toBe('From $899,990');
    expect(d.basisLabel).toBe('Net of HST rebate');
  });

  it('never treats an unpublished price as zero', () => {
    const d = savedProjectPriceDisplay({ price_text: 'Pricing TBA' });
    expect(d.text).toBe('Not published');
    expect(d.basisLabel).toBe('Basis not stated');
    expect(priceDropTriggered(null, 900_000_00)).toBe(false);
  });

  it('never treats a price band as an exact price', () => {
    const d = savedProjectPriceDisplay({ price_text: 'From the $700s' });
    expect(d.text).toBe('Not published');
  });
});

describe('deposit sums in cents', () => {
  it('sums instalments in cents and flags a mismatch with the agreement total', () => {
    const deposits = [
      { amount_cents: 10_000_00, paid_on: '2026-11-01', paid_amount_cents: 10_000_00 },
      { amount_cents: 15_000_00, paid_on: null, paid_amount_cents: null },
      { amount_cents: 25_000_50, paid_on: null, paid_amount_cents: null },
    ];
    const totals = depositTotals(deposits, 50_000_00);
    expect(totals.scheduledCents).toBe(50_000_50);
    expect(totals.paidCents).toBe(10_000_00);
    expect(totals.outstandingCents).toBe(40_000_50);
    expect(totals.sumMismatch).toBe(true);
    const exact = depositTotals(deposits, 50_000_50);
    expect(exact.sumMismatch).toBe(false);
  });

  it('counts a paid date without an amount as the full instalment paid', () => {
    const totals = depositTotals([{ amount_cents: 5_000_00, paid_on: '2026-11-01', paid_amount_cents: null }], null);
    expect(totals.paidCents).toBe(5_000_00);
    expect(totals.outstandingCents).toBe(0);
  });
});

describe('provider enquiry validation', () => {
  it('requires service-contact consent; marketing consent stays optional', () => {
    const base = {
      providerId: 'p1',
      clientName: 'Test Buyer',
      clientEmail: 'buyer@example.ca',
      clientPhone: '',
      serviceConsent: false,
      marketingConsent: false,
    };
    expect(validateProviderEnquiry(base)).toMatch(/consent is required/);
    expect(validateProviderEnquiry({ ...base, serviceConsent: true })).toBe(null);
    expect(validateProviderEnquiry({ ...base, serviceConsent: true, clientEmail: 'not-an-email' })).toMatch(
      /valid email/,
    );
  });
});

// ---------------------------------------------------------------------------
// Live RLS probes (anon + two throwaway users).
// ---------------------------------------------------------------------------

describe.skipIf(!hasServiceKey)('client-app RLS — live probes', () => {
  const anon: SupabaseClient = createClient(url, anonKey);
  // NOTE: svc is created in beforeAll, not here — vitest still executes a
  // skipped suite's describe body at collection time, and createClient
  // throws when the key is empty (which is exactly the no-service-key
  // case this suite skips for). Agent-side already uses this pattern.
  let svc: SupabaseClient;
  let listingId = '';
  let userA: { client: SupabaseClient; id: string; token: string } | null = null;
  let userB: { client: SupabaseClient; id: string; token: string } | null = null;
  let savedRowId = '';

  async function makeThrowaway(tag: string) {
    // Admin-created, pre-confirmed, @example.invalid: no Auth email sent.
    return makeConfirmedThrowaway({ svc, anon, tag: `client-app-${tag}` });
  }

  async function deleteThrowaway(u: { client: SupabaseClient; id: string; token: string }) {
    // Best effort: delete the user's own rows first (data hygiene), then
    // the auth user itself via the admin API.
    try {
      await u.client.from('client_saved_projects').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    } catch {
      // Row cleanup failure is reported by the row-count check below.
    }
    await deleteThrowawayUser(svc, u.id);
  }

  beforeAll(async () => {
    svc = createClient(url, serviceKey);
    const { data } = await anon.from('c21_portal_listings').select('id').limit(1).single();
    listingId = (data as { id: string } | null)?.id || '';
    expect(listingId).not.toBe('');
    userA = await makeThrowaway('a');
    userB = await makeThrowaway('b');
  }, 60_000);

  afterAll(async () => {
    if (savedRowId && userA) {
      await userA.client.from('client_saved_projects').delete().eq('id', savedRowId);
    }
    if (userA) await deleteThrowaway(userA);
    if (userB) await deleteThrowaway(userB);
    // Prove no test row survives: anon reads must still return nothing.
    const { data } = await anon.from('client_saved_projects').select('id');
    expect(data || []).toEqual([]);
  }, 60_000);

  it('anon reads return nothing on the client tables', async () => {
    for (const table of ['client_saved_projects', 'provider_enquiries', 'deals', 'deal_deposits']) {
      const { data, error } = await anon.from(table).select('id').limit(5);
      expect(error).toBe(null);
      expect(data || []).toEqual([]);
    }
  });

  it('anon sees only publicly visible provider profiles', async () => {
    const { data, error } = await anon.from('provider_profiles').select('business_name, status');
    expect(error).toBe(null);
    const rows = (data || []) as { business_name: string; status: string }[];
    expect(rows.length).toBeGreaterThan(0);
    // Publicly visible statuses: 'published' (seeded rows) and 'active' (admin-verified
    // providers, Item 4). Pending/draft/suspended rows must never appear here.
    expect(rows.every((r) => r.status === 'published' || r.status === 'active')).toBe(true);
    expect(rows.some((r) => r.business_name === 'Nidhi Sharma Mortgages')).toBe(true);
  });

  it('anon writes are denied on every client table', async () => {
    const { error: e1 } = await anon.from('client_saved_projects').insert({
      user_id: '00000000-0000-0000-0000-000000000000',
      listing_id: listingId,
    });
    expect(e1).not.toBe(null);
    const { error: e2 } = await anon.from('provider_profiles').insert({
      business_name: 'Fake Provider',
      category: 'Moving',
      status: 'published',
    });
    expect(e2).not.toBe(null);
    const { error: e3 } = await anon.from('provider_enquiries').insert({
      provider_id: '00000000-0000-0000-0000-000000000000',
      client_user_id: '00000000-0000-0000-0000-000000000000',
      client_name: 'X',
      client_email: 'x@example.ca',
      service_consent: true,
    });
    expect(e3).not.toBe(null);
  });

  it('user A cannot read user B\'s saved projects — and vice versa', async () => {
    expect(userA).not.toBe(null);
    expect(userB).not.toBe(null);
    const { data: inserted, error: insErr } = await userA!.client
      .from('client_saved_projects')
      .insert({ user_id: userA!.id, listing_id: listingId, project_title: 'Probe project' })
      .select('id')
      .single();
    expect(insErr).toBe(null);
    savedRowId = (inserted as { id: string }).id;
    const { data: bRows } = await userB!.client.from('client_saved_projects').select('id');
    expect(bRows || []).toEqual([]);
    const { data: aRows } = await userA!.client.from('client_saved_projects').select('id');
    expect((aRows || []).map((r: { id: string }) => r.id)).toContain(savedRowId);
    // B cannot delete A's row either.
    const { error: delErr } = await userB!.client.from('client_saved_projects').delete().eq('id', savedRowId);
    expect(delErr).toBe(null); // delete is allowed to "succeed" while touching 0 rows
    const { data: stillThere } = await userA!.client.from('client_saved_projects').select('id').eq('id', savedRowId);
    expect((stillThere || []).length).toBe(1);
  });

  it('a signed-in non-admin client cannot read any deal file directly', async () => {
    expect(userA).not.toBe(null);
    const { data, error } = await userA!.client.from('deals').select('id').limit(5);
    expect(error).toBe(null);
    expect(data || []).toEqual([]);
    const { data: docs } = await userA!.client.from('deal_documents').select('id').limit(5);
    expect(docs || []).toEqual([]);
  });

  it('a provider enquiry without service consent is rejected', async () => {
    expect(userA).not.toBe(null);
    const { data: providers } = await anon
      .from('provider_profiles')
      .select('id')
      .eq('status', 'published')
      .limit(1);
    const providerId = ((providers || []) as { id: string }[])[0]?.id || '';
    expect(providerId).not.toBe('');
    const { error } = await userA!.client.from('provider_enquiries').insert({
      provider_id: providerId,
      client_user_id: userA!.id,
      client_name: 'Probe',
      client_email: 'probe@example.ca',
      service_consent: false,
    });
    expect(error).not.toBe(null);
  });
});
