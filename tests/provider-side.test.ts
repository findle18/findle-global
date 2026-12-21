// Findle Experts — Provider side, Phase 3 (2026-11-25, design §4.4, Flow D).
// Unit tests for lib/providers.ts (pure helpers) + live RLS probes.
//
// Licence gate: regulated categories (Mortgage, Legal, Insurance)
// require a licence number, enforced in the application validator
// AND by the database CHECK. Unresolved-complaint takedown: an open
// complaint suspends the listing (database trigger). Labels: every
// provider card carries "Listed provider" or "Featured provider —
// advertising" — never the word that would imply an endorsement.
// Pricing: placeholders only, "[PRICE — TO DECIDE]".
//
// Live probes: anon sees only published/active profiles (Nidhi Sharma
// Mortgages); a pending application is invisible to anon and to
// other providers; provider A cannot read provider B's enquiries or
// complaints; a provider cannot self-publish or self-feature.
// Throwaway auth users are created with the service-role admin API
// (email_confirm: true) on @example.invalid via
// tests/live-auth-probe.ts — NO Auth email is ever sent. Anon sign-up
// is NEVER used for probes: on 2026-11-25 it fired confirmation emails
// to fabricated @gmail.com addresses that Gmail hard-bounced, producing
// a ~60% Auth bounce rate and a Supabase warning. Zero test rows are
// left in live tables; no leads row (or any row a cron acts on) is ever
// created. Live Auth probes skip (loudly) when SUPABASE_SERVICE_ROLE_KEY
// is not set; the probes fail loudly (not silently skipped) when user
// creation returns no session, so a broken probe cannot masquerade as
// a pass.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import dotenv from 'dotenv';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { makeConfirmedThrowaway, deleteThrowawayUser } from './live-auth-probe';

dotenv.config({ path: '.env.local' });

import {
  PROVIDER_APPLICATION_CATEGORIES,
  PROVIDER_LISTING_TIER_PRICING,
  PROVIDER_PAY_PER_INTRO_PRICING,
  monthlyReport,
  providerCategoryNeedsLicence,
  providerListingVisible,
  providerStatusLabel,
  shouldSuspendListing,
  validateComplaint,
  validateProviderApplication,
  type ProviderApplicationInput,
} from '../lib/providers';
import { providerLabel } from '../lib/client-app';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const hasEnv = Boolean(url && anonKey);
const hasServiceKey = Boolean(hasEnv && serviceKey);

if (hasEnv && !hasServiceKey) {
  console.log(
    '[provider-side] Live Auth probes skipped: SUPABASE_SERVICE_ROLE_KEY is not set. ' +
      'Export it to run them; anon sign-up is never used for probes (see tests/live-auth-probe.ts).',
  );
}

function baseApplication(overrides: Partial<ProviderApplicationInput> = {}): ProviderApplicationInput {
  return {
    businessName: 'Test Movers Ltd',
    category: 'Moving',
    serviceArea: 'Greater Toronto Area',
    contactName: 'Test Owner',
    phone: '905-555-0100',
    email: 'owner@example.ca',
    website: 'https://example.ca',
    licenceNumber: '',
    licenceRegulator: '',
    photoUrl: '',
    logoUrl: '',
    ...overrides,
  };
}

describe('provider application validation — the licence gate', () => {
  it('requires a licence number for Mortgage, Legal, and Insurance', () => {
    expect(validateProviderApplication(baseApplication({ category: 'Mortgage' }))).toMatch(/licence/);
    expect(validateProviderApplication(baseApplication({ category: 'Legal' }))).toMatch(/licence/);
    expect(validateProviderApplication(baseApplication({ category: 'Insurance' }))).toMatch(/licence/);
    expect(
      validateProviderApplication(
        baseApplication({ category: 'Mortgage', licenceNumber: '10530', licenceRegulator: 'FSRA' }),
      ),
    ).toBe(null);
  });

  it('does not require a licence for Moving, Home services, or Inspector', () => {
    expect(validateProviderApplication(baseApplication({ category: 'Moving' }))).toBe(null);
    expect(validateProviderApplication(baseApplication({ category: 'Home services' }))).toBe(null);
    expect(validateProviderApplication(baseApplication({ category: 'Inspector' }))).toBe(null);
  });

  it('refuses a missing business name, a bad category, a bad email, and a bad photo URL', () => {
    expect(validateProviderApplication(baseApplication({ businessName: '  ' }))).toMatch(/Business name/);
    expect(validateProviderApplication(baseApplication({ category: 'Plumbing' }))).toMatch(/valid category/);
    expect(validateProviderApplication(baseApplication({ email: 'not-an-email' }))).toMatch(/valid email/);
    expect(validateProviderApplication(baseApplication({ photoUrl: 'not-a-url' }))).toMatch(/Photo/);
    expect(validateProviderApplication(baseApplication({ logoUrl: 'ftp://example.ca/x.png' }))).toMatch(/Logo/);
  });

  it('knows which categories are regulated', () => {
    expect(providerCategoryNeedsLicence('Mortgage')).toBe(true);
    expect(providerCategoryNeedsLicence('Legal')).toBe(true);
    expect(providerCategoryNeedsLicence('Insurance')).toBe(true);
    expect(providerCategoryNeedsLicence('Moving')).toBe(false);
    expect(providerCategoryNeedsLicence('Inspector')).toBe(false);
  });

  it('offers the design categories plus Inspector and Insurance', () => {
    expect(PROVIDER_APPLICATION_CATEGORIES).toEqual([
      'Mortgage',
      'Legal',
      'Moving',
      'Home services',
      'Inspector',
      'Insurance',
    ]);
  });
});

describe('provider listing visibility', () => {
  it('is public only when published or active', () => {
    expect(providerListingVisible('published')).toBe(true);
    expect(providerListingVisible('active')).toBe(true);
    expect(providerListingVisible('pending')).toBe(false);
    expect(providerListingVisible('draft')).toBe(false);
    expect(providerListingVisible('suspended')).toBe(false);
  });

  it('labels each status in plain English', () => {
    expect(providerStatusLabel('pending')).toBe('Pending verification');
    expect(providerStatusLabel('active')).toBe('Listed');
    expect(providerStatusLabel('published')).toBe('Listed');
    expect(providerStatusLabel('suspended')).toBe('Suspended — under review');
    expect(providerStatusLabel('draft')).toBe('Draft');
  });
});

describe('complaint takedown rule', () => {
  it('suspends the listing while any complaint is unresolved', () => {
    expect(shouldSuspendListing(0)).toBe(false);
    expect(shouldSuspendListing(1)).toBe(true);
    expect(shouldSuspendListing(3)).toBe(true);
  });

  it('validates complaint text (1–2000 characters)', () => {
    expect(validateComplaint('')).toMatch(/Write what went wrong/);
    expect(validateComplaint('   ')).toMatch(/Write what went wrong/);
    expect(validateComplaint('x'.repeat(2001))).toMatch(/2000 characters/);
    expect(validateComplaint('The mover never showed up.')).toBe(null);
  });
});

describe('provider labels and pricing placeholders', () => {
  it('labels featured listings as advertising, the rest as listed — never as an endorsement', () => {
    const featured = providerLabel({ featured: true });
    const listed = providerLabel({ featured: false });
    expect(featured).toBe('Featured provider — advertising');
    expect(listed).toBe('Listed provider');
    expect(featured).not.toContain('recommended');
    expect(listed).not.toContain('recommended');
  });

  it('shows pricing placeholders only — no invented prices', () => {
    expect(PROVIDER_LISTING_TIER_PRICING).toBe('[PRICE — TO DECIDE]');
    expect(PROVIDER_PAY_PER_INTRO_PRICING).toBe('[PRICE — TO DECIDE]');
  });
});

describe('provider monthly report', () => {
  it('counts enquiries this month + all time, by source', () => {
    const rows = [
      { created_at: '2026-11-01T10:00:00Z', source: 'directory' },
      { created_at: '2026-11-20T10:00:00Z', source: 'closing-checklist' },
      { created_at: '2026-10-15T10:00:00Z', source: 'directory' },
    ];
    const report = monthlyReport(rows, '2026-11-25T15:00:00-05:00');
    expect(report.thisMonthTotal).toBe(2);
    expect(report.thisMonthBySource).toEqual({ directory: 1, 'closing-checklist': 1 });
    expect(report.allTimeTotal).toBe(3);
    expect(report.allTimeBySource).toEqual({ directory: 2, 'closing-checklist': 1 });
  });

  it('reports zero honestly when there are no enquiries', () => {
    const report = monthlyReport([], '2026-11-25T15:00:00-05:00');
    expect(report).toEqual({ thisMonthTotal: 0, thisMonthBySource: {}, allTimeTotal: 0, allTimeBySource: {} });
  });
});

// ---------------------------------------------------------------------------
// Live RLS probes (anon + three throwaway users: two providers, one client).
// ---------------------------------------------------------------------------

describe.skipIf(!hasServiceKey)('provider-side RLS — live probes', () => {
  // NOTE: anon and svc are created in beforeAll, not here — vitest still
  // executes a skipped suite's describe body at collection time, and
  // createClient throws when the URL/key is empty (exactly the no-env /
  // no-service-key case this suite skips for; Dec 21, 2026: anon was
  // still created here, so collection failed with "supabaseUrl is
  // required" wherever .env.local was absent). Agent-side already
  // uses this pattern.
  let anon: SupabaseClient;
  let svc: SupabaseClient;
  let providerA: { client: SupabaseClient; id: string; token: string } | null = null;
  let providerB: { client: SupabaseClient; id: string; token: string } | null = null;
  let clientC: { client: SupabaseClient; id: string; token: string } | null = null;
  let profileAId = '';
  let profileBId = '';
  let enquiryId = '';
  let complaintId = '';

  async function makeThrowaway(tag: string) {
    // Admin-created, pre-confirmed, @example.invalid: no Auth email sent.
    return makeConfirmedThrowaway({ svc, anon, tag: `provider-side-${tag}` });
  }

  async function deleteThrowaway(u: { client: SupabaseClient; id: string; token: string }) {
    try {
      await u.client.from('provider_profiles').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    } catch {
      // Row cleanup failure is reported by the row-count check below.
    }
    await deleteThrowawayUser(svc, u.id);
  }

  beforeAll(async () => {
    anon = createClient(url, anonKey);
    svc = createClient(url, serviceKey);
    providerA = await makeThrowaway('a');
    providerB = await makeThrowaway('b');
    clientC = await makeThrowaway('c');
  }, 60_000);

  afterAll(async () => {
    // Delete rows first (each owner deletes their own), then the users.
    try {
      if (complaintId && clientC) {
        await clientC.client.from('provider_complaints').delete().eq('id', complaintId);
      }
      if (enquiryId && clientC) {
        await clientC.client.from('provider_enquiries').delete().eq('id', enquiryId);
      }
      if (profileBId && providerB) {
        await providerB.client.from('provider_profiles').delete().eq('id', profileBId);
      }
      if (profileAId && providerA) {
        await providerA.client.from('provider_profiles').delete().eq('id', profileAId);
      }
    } catch {
      // Row-count check below reports leftovers.
    }
    if (providerA) await deleteThrowaway(providerA);
    if (providerB) await deleteThrowaway(providerB);
    if (clientC) await deleteThrowaway(clientC);
    // Prove no test row survives: anon sees only the seeded anchor.
    const { data } = await anon.from('provider_profiles').select('business_name, status');
    const rows = (data || []) as { business_name: string; status: string }[];
    expect(rows.length).toBe(1);
    expect(rows[0].business_name).toBe('Nidhi Sharma Mortgages');
    expect(rows[0].status).toBe('published');
    const { data: complaints } = await anon.from('provider_complaints').select('id');
    expect(complaints || []).toEqual([]);
  }, 60_000);

  it('anon sees only published listings — the seeded anchor, nothing else', async () => {
    const { data, error } = await anon.from('provider_profiles').select('business_name, status');
    expect(error).toBe(null);
    const rows = (data || []) as { business_name: string; status: string }[];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.status === 'published' || r.status === 'active')).toBe(true);
    expect(rows.some((r) => r.business_name === 'Nidhi Sharma Mortgages')).toBe(true);
  });

  it('anon writes are denied on the provider tables', async () => {
    const { error: e1 } = await anon.from('provider_profiles').insert({
      business_name: 'Fake Provider',
      category: 'Moving',
      status: 'pending',
    });
    expect(e1).not.toBe(null);
    const { error: e2 } = await anon.from('provider_complaints').insert({
      provider_id: '00000000-0000-0000-0000-000000000000',
      client_user_id: '00000000-0000-0000-0000-000000000000',
      client_name: 'X',
      client_email: 'x@example.ca',
      body: 'Bad listing.',
      status: 'open',
    });
    expect(e2).not.toBe(null);
  });

  it('the licence gate holds at the database: a regulated profile without a licence is refused', async () => {
    expect(providerA).not.toBe(null);
    const { error: noLicence } = await providerA!.client.from('provider_profiles').insert({
      owner_user_id: providerA!.id,
      business_name: 'Probe Mortgage No Licence',
      category: 'Mortgage',
      licence_number: null,
      status: 'pending',
    });
    expect(noLicence).not.toBe(null);
    const { data: inserted, error: withLicence } = await providerA!.client
      .from('provider_profiles')
      .insert({
        owner_user_id: providerA!.id,
        business_name: 'Probe Mortgage With Licence',
        category: 'Mortgage',
        licence_number: 'TEST-12345',
        status: 'pending',
      })
      .select('id')
      .single();
    expect(withLicence).toBe(null);
    profileAId = (inserted as { id: string }).id;
  });

  it('a pending application is invisible to anon and to other providers', async () => {
    expect(providerB).not.toBe(null);
    const { data: inserted, error } = await providerB!.client
      .from('provider_profiles')
      .insert({
        owner_user_id: providerB!.id,
        business_name: 'Probe Movers',
        category: 'Moving',
        status: 'pending',
      })
      .select('id')
      .single();
    expect(error).toBe(null);
    profileBId = (inserted as { id: string }).id;
    // Anon cannot see either pending profile.
    const { data: anonA } = await anon.from('provider_profiles').select('id').eq('id', profileAId);
    expect(anonA || []).toEqual([]);
    const { data: anonB } = await anon.from('provider_profiles').select('id').eq('id', profileBId);
    expect(anonB || []).toEqual([]);
    // Provider A cannot read provider B's profile row.
    const { data: aSeesB } = await providerA!.client
      .from('provider_profiles')
      .select('id')
      .eq('owner_user_id', providerB!.id);
    expect(aSeesB || []).toEqual([]);
    // Each provider reads their own pending row.
    const { data: aOwn } = await providerA!.client.from('provider_profiles').select('id').eq('id', profileAId);
    expect((aOwn || []).map((r: { id: string }) => r.id)).toContain(profileAId);
  });

  it('a provider cannot self-publish or self-feature their own listing', async () => {
    const { error: statusErr } = await providerA!.client
      .from('provider_profiles')
      .update({ status: 'active' })
      .eq('id', profileAId);
    expect(statusErr).not.toBe(null);
    const { error: featuredErr } = await providerA!.client
      .from('provider_profiles')
      .update({ featured: true })
      .eq('id', profileAId);
    expect(featuredErr).not.toBe(null);
    const { data: stillPending } = await providerA!.client
      .from('provider_profiles')
      .select('status, featured')
      .eq('id', profileAId)
      .single();
    expect((stillPending as { status: string }).status).toBe('pending');
    expect((stillPending as { featured: boolean }).featured).toBe(false);
  });

  it('provider A cannot read provider B\'s enquiries — provider B can', async () => {
    expect(clientC).not.toBe(null);
    const {
      data: { user },
    } = await clientC!.client.auth.getUser();
    const { data: inserted, error: insErr } = await clientC!.client
      .from('provider_enquiries')
      .insert({
        provider_id: profileBId,
        client_user_id: clientC!.id,
        client_name: 'Probe Client',
        client_email: user?.email || '',
        service_consent: true,
        marketing_consent: false,
        source: 'directory',
        status: 'new',
      })
      .select('id')
      .single();
    expect(insErr).toBe(null);
    enquiryId = (inserted as { id: string }).id;
    const { data: bRows } = await providerB!.client
      .from('provider_enquiries')
      .select('id')
      .eq('provider_id', profileBId);
    expect((bRows || []).map((r: { id: string }) => r.id)).toContain(enquiryId);
    const { data: aRows } = await providerA!.client
      .from('provider_enquiries')
      .select('id')
      .eq('provider_id', profileBId);
    expect(aRows || []).toEqual([]);
  });

  it('an open complaint suspends the listing and stays invisible to other providers', async () => {
    expect(clientC).not.toBe(null);
    const {
      data: { user },
    } = await clientC!.client.auth.getUser();
    const { data: inserted, error: insErr } = await clientC!.client
      .from('provider_complaints')
      .insert({
        provider_id: profileBId,
        client_user_id: clientC!.id,
        client_name: 'Probe Client',
        client_email: user?.email || '',
        body: 'Probe complaint: the listing details were wrong.',
        status: 'open',
      })
      .select('id')
      .single();
    expect(insErr).toBe(null);
    complaintId = (inserted as { id: string }).id;
    // The takedown trigger suspends B's listing in the same transaction.
    const { data: bProfile } = await providerB!.client
      .from('provider_profiles')
      .select('status')
      .eq('id', profileBId)
      .single();
    expect((bProfile as { status: string }).status).toBe('suspended');
    // Anon still cannot see it (suspended is not public).
    const { data: anonRows } = await anon.from('provider_profiles').select('id').eq('id', profileBId);
    expect(anonRows || []).toEqual([]);
    // Provider A cannot read B's complaints at all (no provider policy).
    const { data: aComplaints } = await providerA!.client
      .from('provider_complaints')
      .select('id')
      .eq('provider_id', profileBId);
    expect(aComplaints || []).toEqual([]);
    // The complainant reads their own complaint.
    const { data: cComplaints } = await clientC!.client
      .from('provider_complaints')
      .select('id')
      .eq('id', complaintId);
    expect((cComplaints || []).map((r: { id: string }) => r.id)).toContain(complaintId);
  });
});
