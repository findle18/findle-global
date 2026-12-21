// Findle Security Phase 3 — unified unsubscribe (Dec 20, 2026).
import { describe, it, expect } from 'vitest';
import {
  signToken, verifyToken, unsubscribeUrlFor, listUnsubscribeHeaders,
  isSmsOptOut, isWhatsAppOptOut, normalizeOptOutText, recordOptOut,
} from '../lib/unsubscribe';
import { isStopMessage } from '../lib/crm-marketing-automation';
import { buildFinanceBuyerConfirmation } from '../lib/finance-conversion';
import * as fs from 'node:fs';

const ENV = { MKT_TOKEN_SECRET: 'test-secret' };

describe('signed unsubscribe token', () => {
  it('mints /unsubscribe URL and round-trips', () => {
    const url = unsubscribeUrlFor(ENV, ' Person@Example.com ');
    expect(url.startsWith('https://www.findle.global/unsubscribe?token=')).toBe(true);
    const token = url.split('token=')[1];
    expect(verifyToken(ENV, token)).toMatchObject({ kind: 'unsub', email: 'person@example.com' });
  });
  it('rejects tampered / wrong-secret / garbage tokens', () => {
    const token = signToken(ENV, { kind: 'unsub', email: 'a@b.co' });
    expect(verifyToken(ENV, token + 'x')).toBeNull();
    expect(verifyToken({ MKT_TOKEN_SECRET: 'other' }, token)).toBeNull();
    expect(verifyToken(ENV, '')).toBeNull();
    expect(verifyToken(ENV, 'not-a-token')).toBeNull();
  });
  it('one-click headers are RFC 8058 shaped', () => {
    expect(listUnsubscribeHeaders('https://www.findle.global/unsubscribe?token=t')).toEqual({
      'List-Unsubscribe': '<https://www.findle.global/unsubscribe?token=t>',
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    });
  });
});

describe('opt-out keywords', () => {
  it('SMS: STOP / ARRET / ARRÊT / UNSUBSCRIBE / CANCEL exact-match', () => {
    for (const w of ['STOP', ' stop ', 'Stop.', 'ARRET', 'ARRÊT', 'arrêt', 'UNSUBSCRIBE', 'CANCEL', 'cancel!']) {
      expect(isSmsOptOut(w), w).toBe(true);
    }
  });
  it('SMS: conversation containing a keyword is NOT an opt-out', () => {
    for (const w of ['please cancel my showing', 'stop by the office', 'do not cancel', '', null]) {
      expect(isSmsOptOut(w as any), String(w)).toBe(false);
    }
  });
  it('WhatsApp STOP and clear phrases; normal chat untouched', () => {
    expect(isWhatsAppOptOut('STOP')).toBe(true);
    expect(isWhatsAppOptOut('stop please')).toBe(true);
    expect(isWhatsAppOptOut('unsubscribe')).toBe(true);
    expect(isWhatsAppOptOut('I am looking for a 3 bed in Brampton')).toBe(false);
  });
  it('shared isStopMessage honours ARRET', () => {
    expect(isStopMessage('ARRET')).toBe(true);
    expect(isStopMessage('arrêt')).toBe(true);
    expect(isStopMessage('hello')).toBe(false);
  });
  it('normalizes accents/punctuation', () => {
    expect(normalizeOptOutText('  ARRÊT. ')).toBe('arret');
  });
});

// Minimal chainable Supabase mock recording every write.
function mockDb(opts: { missingUnified?: boolean } = {}) {
  const writes: { table: string; op: string; arg: any }[] = [];
  const missing = { error: { message: 'Could not find the table in the schema cache' } };
  const db = {
    writes,
    from(table: string) {
      const chain: any = {
        upsert(arg: any) {
          writes.push({ table, op: 'upsert', arg });
          return Promise.resolve(opts.missingUnified && table === 'email_suppressions' ? missing : { error: null });
        },
        insert(arg: any) {
          writes.push({ table, op: 'insert', arg });
          return Promise.resolve(opts.missingUnified && table === 'unsubscribe_log' ? missing : { error: null });
        },
        update(arg: any) {
          writes.push({ table, op: 'update', arg });
          chain._update = true;
          return chain;
        },
        select() { return chain; },
        contains() { return chain; },
        eq() { return chain; },
        ilike() { return Promise.resolve({ error: null }); },
        limit() { return Promise.resolve({ data: [], error: null }); },
      };
      return chain;
    },
  };
  return db;
}

describe('recordOptOut', () => {
  it('global email: suppression + mirror + consent false everywhere + log', async () => {
    const db = mockDb();
    const r = await recordOptOut(db as any, {
      email: 'Person@Example.com', channel: 'email', reason: 'Unsubscribed', source: 'one-click',
    });
    expect(r.recorded).toBe(true);
    expect(r.pendingMigration).toBe(false);
    expect(r.consentWithdrawn).toEqual(expect.arrayContaining(
      ['leads', 'service_requests', 'mortgage_clients', 'mortgage_drip_audience', 'consent_records']));
    const tables = db.writes.map((w) => `${w.table}:${w.op}`);
    expect(tables).toContain('email_suppressions:upsert');
    expect(tables).toContain('crm_mkt_suppressions:insert');
    expect(tables).toContain('crm_mkt_consent_ledger:insert');
    expect(tables).toContain('unsubscribe_log:insert');
    expect(tables).toContain('crm_mkt_audit_log:insert');
    // Service consent is never flipped by a marketing unsubscribe.
    for (const w of db.writes.filter((x) => x.op === 'update')) {
      expect(w.arg).toMatchObject({ marketing_consent: false });
      expect(w.arg).not.toHaveProperty('contact_consent');
    }
    const sup = db.writes.find((w) => w.table === 'email_suppressions');
    expect(sup?.arg).toMatchObject({ email: 'person@example.com', channel: 'email', scope: 'global' });
  });

  it('pre-migration: unified tables absent -> still recorded via mirror, flagged pending', async () => {
    const db = mockDb({ missingUnified: true });
    const r = await recordOptOut(db as any, {
      email: 'a@b.co', channel: 'email', reason: 'Unsubscribed', source: 'unsubscribe-page',
    });
    expect(r.recorded).toBe(true);
    expect(r.pendingMigration).toBe(true);
    expect(db.writes.map((w) => w.table)).toContain('crm_mkt_suppressions');
  });

  it('scoped agent-digest opt-out does NOT globally suppress or flip consent', async () => {
    const db = mockDb();
    const r = await recordOptOut(db as any, {
      channel: 'agent_digest', scope: 'agent:11111111-1111-1111-1111-111111111111',
      reason: 'Agent digest unsubscribe', source: 'agents_unsubscribe',
      followerUserId: '22222222-2222-2222-2222-222222222222',
      agentId: '11111111-1111-1111-1111-111111111111',
    });
    expect(r.recorded).toBe(true);
    expect(r.consentWithdrawn).toEqual([]);
    expect(db.writes.map((w) => w.table)).not.toContain('crm_mkt_suppressions');
    expect(db.writes.filter((w) => w.op === 'update')).toEqual([]);
  });

  it('SMS STOP by phone records phone suppression', async () => {
    const db = mockDb();
    const r = await recordOptOut(db as any, {
      phone: '+14165550123', channel: 'sms', reason: 'SMS STOP/opt-out', source: 'sms_inbound',
    });
    expect(r.recorded).toBe(true);
    const mirror = db.writes.find((w) => w.table === 'crm_mkt_suppressions');
    expect(mirror?.arg.payload).toMatchObject({ phone: '+14165550123', channel: 'sms' });
  });
});

describe('finance buyer confirmation (Resend beyond worker/alerts)', () => {
  const notice = { name: 'Test Buyer', email: 'buyer@example.com', projectTitle: 'Demo' };
  it('carries footer + List-Unsubscribe headers when URL supplied', () => {
    const msg: any = buildFinanceBuyerConfirmation(notice, 'https://www.findle.global/unsubscribe?token=t');
    expect(msg.text).toContain('unsubscribe at https://www.findle.global/unsubscribe?token=t');
    expect(msg.text).toContain('does not cancel your introduction request');
    expect(msg.headers).toEqual({
      'List-Unsubscribe': '<https://www.findle.global/unsubscribe?token=t>',
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    });
  });
  it('unchanged without a URL (no invented link)', () => {
    const msg: any = buildFinanceBuyerConfirmation(notice);
    expect(msg.text).not.toContain('unsubscribe');
    expect(msg.headers).toBeUndefined();
  });
});

describe('phase 3 surfaces exist with honest wording', () => {
  const read = (p: string) => fs.readFileSync(p, 'utf8');
  it('/unsubscribe route: GET+POST, invalid changes nothing, connect@ help', () => {
    const s = read('app/unsubscribe/route.ts');
    expect(s).toContain('export const GET = handle');
    expect(s).toContain('export const POST = handle');
    expect(s).toContain('Nothing has been changed');
    expect(s).toContain('connect@findle.global');
    expect(s).toContain('Marketing emails from Findle will stop');
  });
  it('worker mints /unsubscribe URLs; old route kept as alias', () => {
    expect(read('lib/crm-marketing-server.ts')).toContain('unsubscribeUrlFor');
    expect(fs.existsSync('app/api/crm/marketing/unsubscribe/route.ts')).toBe(true);
  });
  it('SMS + WhatsApp STOP wired to unified recorder', () => {
    expect(read('app/api/sms/inbound/route.ts')).toContain('isSmsOptOut');
    expect(read('app/api/sms/inbound/route.ts')).toContain('recordOptOut');
    expect(read('lib/whatsapp-instant-server.ts')).toContain('recordOptOut');
  });
  it('migration file present, additive, not-applied banner', () => {
    const s = read('supabase/migrations/20261220_security_phase3_unsubscribe.sql');
    expect(s).toContain('DO NOT APPLY WITHOUT SAM');
    expect(s).toContain('create table if not exists public.email_suppressions');
    expect(s).toContain('create table if not exists public.unsubscribe_log');
    expect(s).toContain('agent_digest_unsubscribes');
    expect(s).not.toMatch(/drop table|delete from|alter table public\.(leads|service_requests)/i);
  });
});
