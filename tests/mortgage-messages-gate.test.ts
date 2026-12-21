// tests/mortgage-messages-gate.test.ts — the Outbox approval gate,
// live against the shared Supabase project (Phase 1).
//
// The gate under test: a message row is born 'draft'; only draft ->
// approved is possible (approveDraft); approved/sent/failed rows are
// frozen for edits; supersede closes a row for good; another broker
// cannot see or approve a row they do not own. The delivery script
// is the only sender and it only reads 'approved' rows — these
// transitions are what make that true.
//
// LIVE test, same rules as tests/live-auth-probe.ts: throwaway users
// are admin-created, pre-confirmed, @example.invalid (no Auth email
// ever sent), created and deleted via the service-role admin API.
// The suite SKIPS (loudly) when SUPABASE_SERVICE_ROLE_KEY is not
// set; anon sign-up is never used. All rows created here are deleted
// in afterAll (broker-row delete cascades to clients + messages).
// Mortgage tables are not read by any cron, so no test row here can
// trigger a send.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import dotenv from 'dotenv';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { makeConfirmedThrowaway, deleteThrowawayUser } from './live-auth-probe';
import {
  approveDraft,
  createDraft,
  getMortgageMessage,
  supersedeDraft,
  updateDraftBody,
} from '../lib/mortgage-messages';

dotenv.config();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const hasServiceKey = Boolean(url && anonKey && serviceKey);

if (url && anonKey && !serviceKey) {
  console.log(
    '[mortgage-gate] Live gate probes skipped: SUPABASE_SERVICE_ROLE_KEY is not set. ' +
      'Export it to run them; anon sign-up is never used for probes (see tests/live-auth-probe.ts).',
  );
}

describe.skipIf(!hasServiceKey)('mortgage message approval gate (live)', () => {
  let svc: SupabaseClient;
  let anon: SupabaseClient;
  let userA: { id: string; token: string } | null = null;
  let userB: { id: string; token: string } | null = null;
  let brokerA = '';
  let brokerB = '';
  let clientA = '';
  let draftId = '';

  beforeAll(async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = serviceKey;
    svc = createClient(url, serviceKey);
    anon = createClient(url, anonKey);
    userA = await makeConfirmedThrowaway({ svc, anon, tag: 'mortgage-gate-a' });
    userB = await makeConfirmedThrowaway({ svc, anon, tag: 'mortgage-gate-b' });

    const { data: bA, error: bAErr } = await svc
      .from('mortgage_brokers')
      .insert({ user_id: userA.id, display_name: 'Gate Test Broker A', status: 'active' })
      .select('id')
      .single();
    expect(bAErr).toBeNull();
    brokerA = String((bA as { id: string }).id);
    const { data: bB, error: bBErr } = await svc
      .from('mortgage_brokers')
      .insert({ user_id: userB.id, display_name: 'Gate Test Broker B', status: 'active' })
      .select('id')
      .single();
    expect(bBErr).toBeNull();
    brokerB = String((bB as { id: string }).id);

    const { data: cA, error: cAErr } = await svc
      .from('mortgage_clients')
      .insert({
        broker_id: brokerA,
        first_name: 'Gate',
        last_name: 'Test',
        email: 'gate-test@example.invalid',
        phone: '+16475550102',
        stage: 'lead',
        source: 'Gate test',
      })
      .select('id')
      .single();
    expect(cAErr).toBeNull();
    clientA = String((cA as { id: string }).id);
  });

  afterAll(async () => {
    // Broker-row delete cascades to clients + tasks + messages.
    if (brokerA) await svc.from('mortgage_brokers').delete().eq('id', brokerA);
    if (brokerB) await svc.from('mortgage_brokers').delete().eq('id', brokerB);
    if (userA) await deleteThrowawayUser(svc, userA.id);
    if (userB) await deleteThrowawayUser(svc, userB.id);
  });

  it('a draft is born draft, and an empty draft is refused', async () => {
    const row = await createDraft(brokerA, clientA, {
      channel: 'whatsapp',
      kind: 'first_reply',
      body: 'Hi Gate, it’s Nidhi from Findle Finance.',
    });
    expect(row.status).toBe('draft');
    draftId = row.id;
    await expect(
      createDraft(brokerA, clientA, { channel: 'whatsapp', kind: 'manual', body: '   ' }),
    ).rejects.toThrow();
  });

  it('approve flips draft -> approved exactly once', async () => {
    const approved = await approveDraft(brokerA, draftId, userA!.id);
    expect(approved).not.toBeNull();
    expect(approved!.status).toBe('approved');
    expect(approved!.approvedBy).toBe(userA!.id);
    expect(approved!.approvedAt).not.toBeNull();
    // Second approval is refused — the row is no longer a draft.
    expect(await approveDraft(brokerA, draftId, userA!.id)).toBeNull();
  });

  it('an approved row is frozen for edits', async () => {
    expect(await updateDraftBody(brokerA, draftId, 'Changed text')).toBeNull();
    const row = await getMortgageMessage(brokerA, draftId);
    expect(row!.body).toContain('Hi Gate');
  });

  it('another broker cannot see or approve the row', async () => {
    expect(await getMortgageMessage(brokerB, draftId)).toBeNull();
    expect(await approveDraft(brokerB, draftId, userB!.id)).toBeNull();
  });

  it('supersede closes the row; approval after supersede is refused', async () => {
    const closed = await supersedeDraft(brokerA, draftId);
    expect(closed).not.toBeNull();
    expect(closed!.status).toBe('superseded');
    expect(await approveDraft(brokerA, draftId, userA!.id)).toBeNull();
  });
});
