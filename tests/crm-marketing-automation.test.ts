// Automation engine tests (Dec 11, 2026). Pure logic + token/webhook
// crypto only — no DB, no provider, no live anything.
import { describe, it, expect } from 'vitest';
import { createHmac } from 'node:crypto';
import {
  resolveConfig, channelBlockers, channelLive, sendTimeCheck, backoffMs,
  retryDecision, rateAllowance, caslFooter, listUnsubscribeHeaders,
  advanceEnrolment, evalCondition, matchTrigger, whatsappGate,
  isStopMessage, mapResendEvent, deliveryAnalytics, validatePreferences,
  idempotencyKey, DEFAULT_CONFIG,
} from '../lib/crm-marketing-automation';
import { signToken, verifyToken, verifyResendWebhook } from '../lib/crm-marketing-server';

const consent = [{ channel: 'marketing email', method: 'express', granted_at: '2026-12-01T00:00:00Z', withdrawn_at: null }] as any;
const liveEnv = { MKT_AUTOMATION_ENABLED: 'true', MKT_EMAIL_ENABLED: 'true', MKT_CASL_MAILING_ADDRESS: '1 Test St, Brampton ON' };

describe('gates default OFF', () => {
  it('no env = nothing live, blockers named', () => {
    const cfg = resolveConfig({}, null);
    expect(channelLive(cfg, 'email')).toBe(false);
    expect(channelBlockers(cfg, 'email').join(' ')).toMatch(/MKT_AUTOMATION_ENABLED/);
    expect(channelBlockers(cfg, 'email').join(' ')).toMatch(/CASL mailing address/);
    expect(channelBlockers(cfg, 'whatsapp').join(' ')).toMatch(/quality RED/);
    expect(channelBlockers(cfg, 'sms').join(' ')).toMatch(/Twilio last/);
  });
  it('DB settings can never enable gates', () => {
    const cfg = resolveConfig({}, { automationEnabled: true, emailEnabled: true, caslMailingAddress: 'x' } as any);
    expect(cfg.automationEnabled).toBe(false);
    expect(cfg.emailEnabled).toBe(false);
  });
  it('env + CASL address clears email; kill switch re-blocks', () => {
    expect(channelLive(resolveConfig(liveEnv, null), 'email')).toBe(true);
    expect(channelLive(resolveConfig(liveEnv, { killSwitch: true }), 'email')).toBe(false);
  });
});

describe('send-time re-check', () => {
  const base = { channel: 'email' as const, email: 'a@b.ca', name: 'A B', consents: consent, suppressions: [], approved: true };
  it('passes consented + approved', () => expect(sendTimeCheck(base).ok).toBe(true));
  it('blocks unapproved (approval-once)', () => expect(sendTimeCheck({ ...base, approved: false }).ok).toBe(false));
  it('blocks no consent', () => expect(sendTimeCheck({ ...base, consents: [] }).ok).toBe(false));
  it('blocks withdrawn consent', () =>
    expect(sendTimeCheck({ ...base, consents: [{ ...consent[0], withdrawn_at: '2026-12-02' }] }).ok).toBe(false));
  it('blocks do-not-contact absolutely', () => {
    expect(sendTimeCheck({ ...base, email: 'sumerarana683@hotmail.ca' }).ok).toBe(false);
    expect(sendTimeCheck({ ...base, email: 'seema7526@yahoo.com' }).ok).toBe(false);
    expect(sendTimeCheck({ ...base, name: 'Sumera Rana' }).ok).toBe(false);
  });
  it('blocks suppression list + synthetic + test', () => {
    expect(sendTimeCheck({ ...base, suppressions: [{ email: 'a@b.ca' }] }).ok).toBe(false);
    expect(sendTimeCheck({ ...base, email: 'x@example.invalid' }).ok).toBe(false);
    expect(sendTimeCheck({ ...base, isTest: true }).ok).toBe(false);
  });
  it('double opt-in confirmation is transactional but still suppression-checked', () => {
    expect(sendTimeCheck({ ...base, consents: [], transactional: true }).ok).toBe(true);
    expect(sendTimeCheck({ ...base, consents: [], transactional: true, suppressions: [{ email: 'a@b.ca' }] }).ok).toBe(false);
  });
});

describe('queue mechanics', () => {
  it('backoff grows and caps; dead after max attempts', () => {
    expect(backoffMs(1)).toBe(60_000);
    expect(backoffMs(2)).toBe(300_000);
    expect(backoffMs(99)).toBe(6 * 3600_000);
    expect(retryDecision(5).status).toBe('dead');
    expect(retryDecision(1).status).toBe('queued');
  });
  it('rate allowance respects minute + daily caps', () => {
    const cfg = { ...DEFAULT_CONFIG, ratePerMinute: 30, dailyCap: 500 };
    expect(rateAllowance(0, 0, cfg)).toBe(30);
    expect(rateAllowance(29, 0, cfg)).toBe(1);
    expect(rateAllowance(0, 499, cfg)).toBe(1);
    expect(rateAllowance(30, 500, cfg)).toBe(0);
  });
  it('idempotency key stable + normalized', () => {
    expect(idempotencyKey(['Journey', ' ABC ', 'Email'])).toBe('journey|abc|email');
  });
});

describe('CASL footer', () => {
  it('complete only with confirmed address; headers one-click', () => {
    const cfg = resolveConfig(liveEnv, null);
    const f = caslFooter(cfg, 'https://x/unsub', 'https://x/prefs');
    expect(f.complete).toBe(true);
    expect(f.text).toContain('1 Test St');
    expect(f.text).toContain('Unsubscribe: https://x/unsub');
    expect(caslFooter(DEFAULT_CONFIG, 'u', 'p').complete).toBe(false);
    expect(listUnsubscribeHeaders('https://x/unsub')['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  });
});

describe('journey runner', () => {
  const steps = [
    { kind: 'email' as const, label: 'Welcome' },
    { kind: 'wait' as const, label: 'Wait', waitDays: 2 },
    { kind: 'condition' as const, label: 'Engaged?', condition: 'engaged = true' },
    { kind: 'whatsapp' as const, label: 'WA draft' },
  ];
  const enr = { id: 'e1', journeyId: 'j1', contactId: 'c1', stepIndex: 0, status: 'active' as const, nextRunAt: '', mode: 'live' as const };
  const facts = { consented: true, suppressed: false, engaged: true };
  it('live mode needs journey approval, else dry-run queue', () => {
    expect(advanceEnrolment(steps, enr, facts, { journeyApproved: true }).action).toMatchObject({ type: 'queue', mode: 'live' });
    expect(advanceEnrolment(steps, enr, facts, { journeyApproved: false }).action).toMatchObject({ type: 'queue', mode: 'dry_run' });
  });
  it('wait sets nextRunAt; condition exits when unmet', () => {
    const now = Date.parse('2026-12-11T00:00:00Z');
    const w = advanceEnrolment(steps, { ...enr, stepIndex: 1 }, facts, { now });
    expect(w.action.type).toBe('wait');
    expect(w.enrolment.nextRunAt).toBe('2026-12-13T00:00:00.000Z');
    const c = advanceEnrolment(steps, { ...enr, stepIndex: 2 }, { ...facts, engaged: false }, { now });
    expect(c.action.type).toBe('exit');
  });
  it('suppressed / unsubscribed / replied / closed / kill switch exit', () => {
    for (const f of [{ suppressed: true }, { unsubscribed: true }, { replied: true }, { stage: 'Closed' }]) {
      expect(advanceEnrolment(steps, enr, { ...facts, ...f }).action.type).toBe('exit');
    }
    expect(advanceEnrolment(steps, enr, facts, { killSwitch: true }).enrolment.status).toBe('halted');
  });
  it('unconsented email step skips, journey continues', () => {
    const r = advanceEnrolment(steps, enr, { ...facts, consented: false });
    expect(r.action).toMatchObject({ type: 'skip' });
    expect(r.enrolment.stepIndex).toBe(1);
  });
  it('evalCondition fails closed on unknown syntax', () => {
    expect(evalCondition('stage = Qualified', { ...facts, stage: 'Qualified' })).toBe(true);
    expect(evalCondition('drop table', facts)).toBe(false);
    expect(evalCondition('', facts)).toBe(true);
  });
});

describe('trigger matching', () => {
  const journeys = [
    { id: 'j1', trigger: 'new_lead', status: 'approved', mode: 'live' as const },
    { id: 'j2', trigger: 'new_lead', status: 'draft', mode: 'live' as const },
    { id: 'j3', trigger: 'rsvp', status: 'dry_run', mode: 'dry_run' as const },
  ];
  it('only approved/dry journeys enrol; drafts never', () => {
    const m = matchTrigger({ trigger: 'new_lead', contactId: 'c1', source: 'vip' }, journeys, []);
    expect(m).toEqual([{ journeyId: 'j1', mode: 'live' }]);
  });
  it('no duplicate active enrolment; re-enrol only when allowed', () => {
    const active = [{ journeyId: 'j1', contactId: 'c1', status: 'active' }];
    expect(matchTrigger({ trigger: 'new_lead', contactId: 'c1', source: 'vip' }, journeys, active)).toEqual([]);
    const done = [{ journeyId: 'j1', contactId: 'c1', status: 'completed' }];
    expect(matchTrigger({ trigger: 'new_lead', contactId: 'c1', source: 'vip' }, journeys, done)).toEqual([]);
  });
});

describe('whatsapp gate + STOP', () => {
  it('stays blocked with default config even inside window', () => {
    const g = whatsappGate({ cfg: DEFAULT_CONFIG, lastInboundAt: new Date().toISOString() });
    expect(g.allowed).toBe(false);
  });
  it('window/template logic when channel enabled', () => {
    const cfg = { ...DEFAULT_CONFIG, automationEnabled: true, whatsappEnabled: true };
    const now = Date.now();
    expect(whatsappGate({ cfg, lastInboundAt: new Date(now - 3600_000).toISOString(), now }).mode).toBe('free_form');
    expect(whatsappGate({ cfg, lastInboundAt: new Date(now - 48 * 3600_000).toISOString(), now }).allowed).toBe(false);
    expect(whatsappGate({ cfg, lastInboundAt: null, templateApproved: true, now }).mode).toBe('template');
  });
  it('STOP detection', () => {
    expect(isStopMessage('STOP')).toBe(true);
    expect(isStopMessage(' stop. ')).toBe(true);
    expect(isStopMessage('please stop by')).toBe(false);
  });
});

describe('delivery events + analytics', () => {
  it('bounce/complaint suppress; complaint withdraws', () => {
    expect(mapResendEvent('email.bounced')).toMatchObject({ suppress: true, withdraw: false });
    expect(mapResendEvent('email.complained')).toMatchObject({ suppress: true, withdraw: true });
    expect(mapResendEvent('email.unknown')).toBeNull();
  });
  it('honest rates, unique opens/clicks', () => {
    const ev = [
      { kind: 'sent', email: 'a@x.ca' }, { kind: 'sent', email: 'b@x.ca' },
      { kind: 'delivered', email: 'a@x.ca' }, { kind: 'delivered', email: 'b@x.ca' },
      { kind: 'opened', email: 'a@x.ca' }, { kind: 'opened', email: 'a@x.ca' },
      { kind: 'clicked', email: 'a@x.ca' }, { kind: 'bounced', email: 'c@x.ca' },
    ];
    const a = deliveryAnalytics(ev);
    expect(a.deliveryRate).toBe(100);
    expect(a.uniqueOpens).toBe(1);
    expect(a.openRate).toBe(50);
    expect(a.labels.opens).toMatch(/Apple/);
    expect(deliveryAnalytics([]).sent).toBe(0);
  });
  it('engine + webhook sent events dedupe by providerId (Dec 12: 3 not 6)', () => {
    const ev = ['a@x.ca', 'b@x.ca', 'c@x.ca'].flatMap((email, i) => [
      { kind: 'sent', email, providerId: `p${i}` },
      { kind: 'sent', email, providerId: `p${i}` },
      { kind: 'delivered', email, providerId: `p${i}` },
    ]);
    const a = deliveryAnalytics(ev);
    expect(a.sent).toBe(3);
    expect(a.delivered).toBe(3);
    expect(a.deliveryRate).toBe(100);
  });
});

describe('tokens + webhook signature', () => {
  const env = { MKT_TOKEN_SECRET: 'test-secret' };
  it('sign/verify roundtrip; tamper + expiry rejected', () => {
    const t = signToken(env, { kind: 'unsub', email: 'a@b.ca' });
    expect(verifyToken(env, t)?.email).toBe('a@b.ca');
    expect(verifyToken(env, t.replace(/.$/, 'x'))).toBeNull();
    expect(verifyToken({ MKT_TOKEN_SECRET: 'other' }, t)).toBeNull();
    const exp = signToken(env, { kind: 'optin', email: 'a@b.ca', exp: Date.now() - 1 });
    expect(verifyToken(env, exp)).toBeNull();
  });
  it('svix verification', () => {
    const secret = Buffer.from('whsec-test-key-material').toString('base64');
    const body = JSON.stringify({ type: 'email.delivered' });
    const id = 'msg_1'; const ts = String(Math.floor(Date.now() / 1000));
    const sig = createHmac('sha256', Buffer.from(secret, 'base64')).update(`${id}.${ts}.${body}`).digest('base64');
    const e = { RESEND_WEBHOOK_SECRET: `whsec_${secret}` };
    expect(verifyResendWebhook(e, { id, timestamp: ts, signature: `v1,${sig}` }, body)).toBe(true);
    expect(verifyResendWebhook(e, { id, timestamp: ts, signature: 'v1,bad' }, body)).toBe(false);
    expect(verifyResendWebhook({}, { id, timestamp: ts, signature: `v1,${sig}` }, body)).toBe(false);
    expect(verifyResendWebhook(e, { id, timestamp: '1', signature: `v1,${sig}` }, body)).toBe(false);
  });
  it('preferences validation', () => {
    expect(validatePreferences({ marketing: true }).prefs).toMatchObject({ marketing: true, alerts: false });
    expect(validatePreferences(null).ok).toBe(false);
  });
});
