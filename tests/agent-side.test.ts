// Findle Experts — Agent side, Phase 2 (2026-11-25, design §4.3).
// Exit-gate security test: the tenancy wall, proven live.
//
//   agent A cannot read/write agent B's leads/deals/tasks;
//   agent A cannot read Sam's HQ rows (agent_id NULL);
//   anon gets nothing from the tenancy tables;
//   pending profiles are invisible on /agents (public read).
//
// Live sections use throwaway auth users (Admin API, service role)
// and synthetic @example.invalid emails; every throwaway user and
// row is deleted in-run (afterAll belt-and-braces). No test row is
// left in a live table, and no lead row uses a real email — the
// lead-notify cron skips @example.invalid by design.
// Skips cleanly when Supabase env (or the service key) is absent.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import dotenv from 'dotenv';
import { randomUUID, createHash } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  AGENT_STORAGE_QUOTA_BYTES,
  BILLING_FOUNDING_OFFER,
  BILLING_PREPAY_TERMS,
  BILLING_TIERS,
  PRICE_TO_DECIDE,
  canWorkAsAgent,
  formatBytes,
  isPendingProfile,
  storageQuotaStatus,
} from '../lib/agent-side';

dotenv.config({ path: '.env.local' });

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const hasEnv = Boolean(url && anonKey);
const hasServiceKey = Boolean(hasEnv && serviceKey);

if (!hasEnv) {
  console.log('[agent-side] SKIPPED live checks: Supabase env not set.');
} else if (!hasServiceKey) {
  console.log('[agent-side] Service-role checks skipped: SUPABASE_SERVICE_ROLE_KEY not set.');
}

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------
describe('agent storage quota', () => {
  it('caps each agent at 100 MB', () => {
    expect(AGENT_STORAGE_QUOTA_BYTES).toBe(100 * 1024 * 1024);
  });

  it('allows a file that fits, refuses one that would exceed the cap', () => {
    expect(storageQuotaStatus(0, 100 * 1024 * 1024).allowed).toBe(true);
    expect(storageQuotaStatus(60 * 1024 * 1024, 40 * 1024 * 1024).allowed).toBe(true);
    expect(storageQuotaStatus(60 * 1024 * 1024, 40 * 1024 * 1024 + 1).allowed).toBe(false);
    expect(storageQuotaStatus(100 * 1024 * 1024, 1).allowed).toBe(false);
  });

  it('reports remaining bytes', () => {
    const q = storageQuotaStatus(25 * 1024 * 1024, 1024);
    expect(q.remainingBytes).toBe(75 * 1024 * 1024);
    expect(q.quotaBytes).toBe(AGENT_STORAGE_QUOTA_BYTES);
  });

  it('formats bytes for the Studio quota line', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1536)).toBe('2 KB');
    expect(formatBytes(100 * 1024 * 1024)).toBe('100.0 MB');
  });
});

describe('agent profile status', () => {
  it('only active profiles may work the workspace', () => {
    expect(canWorkAsAgent('active')).toBe(true);
    expect(canWorkAsAgent('pending')).toBe(false);
    expect(canWorkAsAgent('suspended')).toBe(false);
    expect(canWorkAsAgent(null)).toBe(false);
    expect(isPendingProfile('pending')).toBe(true);
    expect(isPendingProfile('active')).toBe(false);
  });
});

describe('billing placeholders', () => {
  it('every tier, founding offer and prepay term is [PRICE — TO DECIDE] only', () => {
    expect(PRICE_TO_DECIDE).toBe('[PRICE — TO DECIDE]');
    expect(BILLING_TIERS.length).toBeGreaterThan(0);
    for (const tier of BILLING_TIERS) {
      expect(tier.price).toBe('[PRICE — TO DECIDE]');
      expect(/\d/.test(tier.price)).toBe(false);
    }
    expect(BILLING_FOUNDING_OFFER.price).toBe('[PRICE — TO DECIDE]');
    expect(BILLING_PREPAY_TERMS.monthly).toBe('[PRICE — TO DECIDE]');
    expect(BILLING_PREPAY_TERMS.annual).toBe('[PRICE — TO DECIDE]');
  });
});

// ---------------------------------------------------------------------------
// Live RLS probes — anonymous first (no service key needed)
// ---------------------------------------------------------------------------
describe.skipIf(!hasEnv)('agent tenancy — anon gets nothing', () => {
  let anon: SupabaseClient;

  beforeAll(() => {
    anon = createClient(url, anonKey);
  });

  it('anon SELECT on leads/deals/crm_tasks/agent_registrations returns 0 rows', async () => {
    for (const table of ['leads', 'deals', 'crm_tasks', 'agent_registrations']) {
      const { data, error } = await anon.from(table).select('id').limit(5);
      expect(error).toBeNull();
      expect(data ?? []).toHaveLength(0);
    }
  });

  it('anon INSERT into agent_registrations is refused by RLS', async () => {
    const { error } = await anon.from('agent_registrations').insert({
      agent_id: randomUUID(),
      project_slug: 'anon-probe',
      project_title: 'Anon probe — must fail',
    });
    expect(error).not.toBeNull();
  });

  it('anon SELECT on agent_profiles returns Sam (active) only', async () => {
    const { data, error } = await anon.from('agent_profiles').select('handle, status').limit(20);
    expect(error).toBeNull();
    const handles = (data || []).map((r: { handle: string }) => r.handle);
    expect(handles).toContain('samsharma');
    for (const row of (data || []) as { status: string }[]) {
      expect(row.status).toBe('active');
    }
  });
});

// ---------------------------------------------------------------------------
// Live tenancy — throwaway users A, B, C (service key required)
// ---------------------------------------------------------------------------
describe.skipIf(!hasServiceKey)('agent tenancy — A cannot touch B or HQ', () => {
  let svc: SupabaseClient;
  let anon: SupabaseClient;
  const tag = createHash('sha256').update(randomUUID()).digest('hex').slice(0, 8);
  const userIds: string[] = [];
  const profileIds: string[] = [];
  const leadIds: string[] = [];
  const dealIds: string[] = [];
  const taskIds: string[] = [];
  const regIds: string[] = [];
  const postIds: string[] = [];
  let clientA: SupabaseClient;
  let clientB: SupabaseClient;
  let clientC: SupabaseClient;
  let profileA = '';
  let profileB = '';
  let profileC = '';
  let hqLeadId = '';
  let hqDealId = '';
  let dealAId = '';

  async function makeProfile(userId: string, handle: string, status: string): Promise<string> {
    const { data, error } = await svc
      .from('agent_profiles')
      .insert({ user_id: userId, handle, display_name: `Test Agent ${handle}`, status })
      .select('id')
      .single();
    if (error || !data) throw new Error(`create profile failed: ${error?.message}`);
    profileIds.push((data as { id: string }).id);
    return (data as { id: string }).id;
  }

  async function signIn(email: string, password: string): Promise<SupabaseClient> {
    const { data, error } = await anon.auth.signInWithPassword({ email, password });
    if (error || !data?.session) throw new Error(`signIn failed: ${error?.message}`);
    return createClient(url, anonKey, {
      global: { headers: { Authorization: `Bearer ${data.session.access_token}` } },
    });
  }

  beforeAll(async () => {
    svc = createClient(url, serviceKey);
    anon = createClient(url, anonKey);
    const passA = `Tmp-${randomUUID().slice(0, 12)}!`;
    const passB = `Tmp-${randomUUID().slice(0, 12)}!`;
    const passC = `Tmp-${randomUUID().slice(0, 12)}!`;
    const emailA = `agent-test-a-${tag}@example.invalid`;
    const emailB = `agent-test-b-${tag}@example.invalid`;
    const emailC = `agent-test-c-${tag}@example.invalid`;
    const [idA, idB, idC] = await Promise.all([
      (async () => {
        const { data, error } = await svc.auth.admin.createUser({ email: emailA, password: passA, email_confirm: true });
        if (error || !data?.user) throw new Error(`createUser A: ${error?.message}`);
        userIds.push(data.user.id);
        return data.user.id;
      })(),
      (async () => {
        const { data, error } = await svc.auth.admin.createUser({ email: emailB, password: passB, email_confirm: true });
        if (error || !data?.user) throw new Error(`createUser B: ${error?.message}`);
        userIds.push(data.user.id);
        return data.user.id;
      })(),
      (async () => {
        const { data, error } = await svc.auth.admin.createUser({ email: emailC, password: passC, email_confirm: true });
        if (error || !data?.user) throw new Error(`createUser C: ${error?.message}`);
        userIds.push(data.user.id);
        return data.user.id;
      })(),
    ]);
    profileA = await makeProfile(idA, `tagt-a-${tag}`, 'active');
    profileB = await makeProfile(idB, `tagt-b-${tag}`, 'active');
    profileC = await makeProfile(idC, `tagt-c-${tag}`, 'pending');
    [clientA, clientB, clientC] = await Promise.all([
      signIn(emailA, passA),
      signIn(emailB, passB),
      signIn(emailC, passC),
    ]);
    // Sam's HQ rows: synthetic emails only (cron-skipped), agent_id NULL.
    const { data: hqLead } = await svc
      .from('leads')
      .insert({
        full_name: 'HQ Test Lead',
        email: `hq-test-${tag}@example.invalid`,
        status: 'new',
        source: 'agent-test',
        contact_consent: true,
        consent_at: new Date().toISOString(),
      })
      .select('id')
      .single();
    hqLeadId = (hqLead as { id: string } | null)?.id || '';
    leadIds.push(hqLeadId);
    const { data: hqDeal } = await svc
      .from('deals')
      .insert({ project_title: 'HQ Test Deal', status: 'Offer submitted', price_basis: 'As recorded on the agreement' })
      .select('id')
      .single();
    hqDealId = (hqDeal as { id: string } | null)?.id || '';
    dealIds.push(hqDealId);
  }, 120_000);

  afterAll(async () => {
    // Belt-and-braces cleanup: delete every throwaway row + user.
    if (!svc) return;
    for (const id of postIds) await svc.from('agent_posts').delete().eq('id', id);
    for (const id of regIds) await svc.from('agent_registrations').delete().eq('id', id);
    for (const id of taskIds) await svc.from('crm_tasks').delete().eq('id', id);
    for (const id of dealIds) await svc.from('deals').delete().eq('id', id);
    for (const id of leadIds) await svc.from('leads').delete().eq('id', id);
    for (const id of profileIds) await svc.from('agent_profiles').delete().eq('id', id);
    for (const id of userIds) await svc.auth.admin.deleteUser(id);
  });

  it('A creates a lead in their own tenancy; B cannot read, update or plant one there', async () => {
    const { data, error } = await clientA
      .from('leads')
      .insert({
        full_name: 'Agent A Test Lead',
        email: `lead-a-${tag}@example.invalid`,
        status: 'new',
        source: 'agent-test',
        agent_id: profileA,
        contact_consent: true,
        consent_at: new Date().toISOString(),
      })
      .select('id')
      .single();
    expect(error).toBeNull();
    const leadId = (data as { id: string }).id;
    leadIds.push(leadId);

    const readB = await clientB.from('leads').select('id').eq('id', leadId);
    expect(readB.error).toBeNull();
    expect(readB.data ?? []).toHaveLength(0);

    const readA = await clientA.from('leads').select('id').eq('id', leadId);
    expect(readA.data ?? []).toHaveLength(1);

    // B planting a lead inside A's tenancy is refused by RLS.
    const plant = await clientB.from('leads').insert({
      full_name: 'Planted',
      email: `plant-${tag}@example.invalid`,
      agent_id: profileA,
    });
    expect(plant.error).not.toBeNull();

    // B updating A's lead touches zero rows.
    const upd = await clientB
      .from('leads')
      .update({ stage: 'Lost' })
      .eq('id', leadId)
      .select('id');
    expect(upd.error).toBeNull();
    expect(upd.data ?? []).toHaveLength(0);
  });

  it('A cannot read Sam HQ leads (agent_id NULL, user_id NULL)', async () => {
    expect(hqLeadId).not.toBe('');
    const readA = await clientA.from('leads').select('id').eq('id', hqLeadId);
    expect(readA.error).toBeNull();
    expect(readA.data ?? []).toHaveLength(0);
  });

  it('A cannot tag a lead to HQ (agent_id NULL insert is refused)', async () => {
    const { error } = await clientA.from('leads').insert({
      full_name: 'HQ tag attempt',
      email: `hqtag-${tag}@example.invalid`,
      agent_id: null,
    });
    // The anon-insert policy allows NULL agent_id only for anonymous
    // callers; an authenticated agent insert requires their own
    // profile id, so this must fail.
    expect(error).not.toBeNull();
  });

  it('deals: A creates and reads their own; B sees nothing; HQ deal invisible to A', async () => {
    const { data, error } = await clientA
      .from('deals')
      .insert({
        project_title: 'Agent A Test Deal',
        status: 'Offer submitted',
        price_basis: 'As recorded on the agreement',
        agent_id: profileA,
      })
      .select('id')
      .single();
    expect(error).toBeNull();
    dealAId = (data as { id: string }).id;
    dealIds.push(dealAId);

    const readB = await clientB.from('deals').select('id').eq('id', dealAId);
    expect(readB.data ?? []).toHaveLength(0);

    const readHq = await clientA.from('deals').select('id').eq('id', hqDealId);
    expect(readHq.data ?? []).toHaveLength(0);

    const updB = await clientB
      .from('deals')
      .update({ status: 'Closed' })
      .eq('id', dealAId)
      .select('id');
    expect(updB.data ?? []).toHaveLength(0);
  });

  it('tasks + deposits follow the parent deal/lead tenancy', async () => {
    expect(dealAId).not.toBe('');
    const { data: task, error: taskErr } = await clientA
      .from('crm_tasks')
      .insert({ title: 'Agent A Test Task', deal_id: dealAId, agent_id: profileA })
      .select('id')
      .single();
    expect(taskErr).toBeNull();
    taskIds.push((task as { id: string }).id);

    const readB = await clientB.from('crm_tasks').select('id').eq('id', (task as { id: string }).id);
    expect(readB.data ?? []).toHaveLength(0);

    const { error: depErr } = await clientA.from('deal_deposits').insert({
      deal_id: dealAId,
      label: 'First deposit',
      due_date: '2027-01-15',
      amount_cents: 5000000,
    });
    expect(depErr).toBeNull();

    // B cannot add a deposit to A's deal (scoped through the parent).
    const depB = await clientB.from('deal_deposits').insert({
      deal_id: dealAId,
      label: 'Planted deposit',
      due_date: '2027-01-15',
      amount_cents: 1,
    });
    expect(depB.error).not.toBeNull();
  });

  it('registrations are private per agent; anon gets nothing', async () => {
    const { data, error } = await clientA.from('agent_registrations').insert({
      agent_id: profileA,
      project_slug: 'maya-towns-brampton',
      project_title: 'Maya Towns',
    });
    expect(error).toBeNull();
    const { data: rows } = await clientA
      .from('agent_registrations')
      .select('id')
      .eq('agent_id', profileA);
    const regId = ((rows || []) as { id: string }[])[0]?.id || '';
    expect(regId).not.toBe('');
    regIds.push(regId);

    const readB = await clientB.from('agent_registrations').select('id').eq('id', regId);
    expect(readB.data ?? []).toHaveLength(0);
    void data;
  });

  it('pending profile C is invisible to anon and to A, visible to C; C cannot self-activate', async () => {
    const anonClient = createClient(url, anonKey);
    const anonRows = await anonClient.from('agent_profiles').select('id').eq('id', profileC);
    expect(anonRows.data ?? []).toHaveLength(0);

    const aRows = await clientA.from('agent_profiles').select('id').eq('id', profileC);
    expect(aRows.data ?? []).toHaveLength(0);

    const cRows = await clientC.from('agent_profiles').select('id, status').eq('id', profileC);
    expect(cRows.data ?? []).toHaveLength(1);
    expect((cRows.data as { status: string }[])[0].status).toBe('pending');

    // Self-activation is blocked by the status-guard trigger.
    const selfActivate = await clientC
      .from('agent_profiles')
      .update({ status: 'active' })
      .eq('id', profileC);
    expect(selfActivate.error).not.toBeNull();

    // A pending agent's post is never publicly readable.
    const { data: post, error: postErr } = await clientC
      .from('agent_posts')
      .insert({ agent_id: profileC, body: 'Pending agent post — must stay invisible.' })
      .select('id')
      .single();
    expect(postErr).toBeNull();
    postIds.push((post as { id: string }).id);
    const anonPost = await anonClient.from('agent_posts').select('id').eq('id', (post as { id: string }).id);
    expect(anonPost.data ?? []).toHaveLength(0);
  });
});
