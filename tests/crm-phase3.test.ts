// CRM Phase 3 (Speed to lead) pure-logic tests. No network, no sends.
import { describe, expect, it } from 'vitest';
import type { CrmContact, CrmConsent } from '../lib/crm-phase2';
import {
  buildDailyBrief, consentVerdict, dedupe, evaluateReassignment, evaluateRouting,
  inboxThreads, instantReplyEmail, NURTURE_STEPS, renderNurtureStep, smsStatus,
  type RoutingRule, type TeamMemberLite,
} from '../lib/crm-phase3';

const contact = (over: Partial<CrmContact> = {}): CrmContact => ({
  id: 'c1', team_id: 't1', lead_id: null, mortgage_client_id: null, owner_id: null,
  vertical: 'realty', name: 'Test Lead', emails: ['lead@example.invalid'], phones: [],
  contact_type: null, budget_min_cents: null, budget_max_cents: 80_000_000,
  timeframe: null, home_types: [], areas: ['Brampton'], mortgage_status: null,
  pre_approved: null, first_time_buyer: null, hst_relief_eligible: null,
  renewal_date: null, source: 'vip', campaign: null, score: 0, stage: 'New',
  tags: [], is_test: false, created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  ...over,
});
const members: TeamMemberLite[] = [
  { user_id: 'owner', email: 'connect@findle.global', role: 'owner', vertical: 'both' },
  { user_id: 'agent1', email: 'a1@example.invalid', role: 'agent', vertical: 'realty' },
  { user_id: 'broker', email: 'finance@findle.global', role: 'broker', vertical: 'finance' },
];
const rule = (over: Partial<RoutingRule> = {}): RoutingRule => ({
  id: 'r1', team_id: 't1', name: 'Brampton realty', conditions: { vertical: 'realty', area: 'Brampton' },
  assignees: ['agent1', 'broker'], round_robin_pointer: 0, response_timeout_seconds: 300, enabled: true, ...over,
});
const consent = (channel: string, withdrawn = false): CrmConsent => ({
  id: channel, contact_id: 'c1', channel, granted_at: new Date().toISOString(),
  method: 'test', form_version: null, withdrawn_at: withdrawn ? new Date().toISOString() : null,
});

describe('routing', () => {
  it('round-robins eligible assignees only (broker skipped for realty)', () => {
    const d = evaluateRouting(contact(), [rule()], members);
    expect(d.assigneeId).toBe('agent1');
    expect(d.nextPointer).toBe(1);
  });
  it('finance routes to broker/owner only', () => {
    const d = evaluateRouting(contact({ vertical: 'finance' }),
      [rule({ conditions: { vertical: 'finance' }, assignees: ['agent1', 'broker'] })], members);
    expect(d.assigneeId).toBe('broker');
  });
  it('no matching enabled rule falls back to owner', () => {
    expect(evaluateRouting(contact(), [rule({ enabled: false })], members).assigneeId).toBe('owner');
    expect(evaluateRouting(contact({ areas: ['Toronto'] }), [rule()], members).assigneeId).toBe('owner');
  });
  it('budget condition gates the rule', () => {
    const d = evaluateRouting(contact(), [rule({ conditions: { budget_min_cents: 90_000_000 } })], members);
    expect(d.assigneeId).toBe('owner');
  });
});

describe('consent gates', () => {
  it('service consent required for instant reply; marketing separate', () => {
    expect(consentVerdict(contact(), []).service).toBe(false);
    expect(consentVerdict(contact(), [consent('service_email')]).service).toBe(true);
    expect(consentVerdict(contact(), [consent('service_email')]).marketing).toBe(false);
    expect(consentVerdict(contact(), [consent('email')]).marketing).toBe(true); // legacy marketing seed
    expect(consentVerdict(contact(), [], { contact_consent: true }).service).toBe(true);
  });
  it('withdrawn / do-not-contact / test are excluded', () => {
    expect(consentVerdict(contact(), [consent('service_email', true)]).excluded).toBe(true);
    expect(consentVerdict(contact({ tags: ['unsubscribed'] }), [consent('service_email')]).excluded).toBe(true);
    expect(consentVerdict(contact({ is_test: true }), [consent('service_email')]).excluded).toBe(true);
  });
});

describe('templates + nurture', () => {
  it('instant reply is project-aware with no invented price', () => {
    const t = instantReplyEmail(contact(), 'Example Towns');
    expect(t.subject).toContain('Example Towns');
    expect(t.body).not.toMatch(/\$\d/);
  });
  it('nurture is 4 steps over 7 days, placeholders only', () => {
    expect(NURTURE_STEPS.map((s) => s.day)).toEqual([1, 3, 5, 7]);
    for (const s of NURTURE_STEPS) expect(renderNurtureStep(s, 'Example Towns')).not.toMatch(/\$\d/);
  });
});

describe('reassignment + dedupe + sms', () => {
  it('due only after timeout with no response and another assignee', () => {
    const base = { assignedAtMs: 0, timeoutSeconds: 300, currentOwnerId: 'agent1', pool: ['agent1', 'owner'], responded: false };
    expect(evaluateReassignment({ ...base, nowMs: 299_000 }).due).toBe(false);
    expect(evaluateReassignment({ ...base, nowMs: 301_000 }).nextAssigneeId).toBe('owner');
    expect(evaluateReassignment({ ...base, nowMs: 301_000, responded: true }).due).toBe(false);
  });
  it('dedupe keys are stable per contact/event', () => {
    expect(dedupe.ownerAlert('c1')).toBe(dedupe.ownerAlert('c1'));
    expect(dedupe.ownerAlert('c1')).not.toBe(dedupe.instantEmail('c1'));
  });
  it('SMS-BLOCKED without Twilio env, never a fake send', () => {
    expect(smsStatus({}).state).toBe('SMS-BLOCKED');
    expect(smsStatus({ TWILIO_ACCOUNT_SID: 'x' }).state).toBe('SMS-BLOCKED');
    expect(smsStatus({ TWILIO_ACCOUNT_SID: 'ACplaceholderplaceholderplacehol', TWILIO_AUTH_TOKEN: 'placeholderplaceholderplacehold', TWILIO_FROM_NUMBER: '+10000000000' }).state).toBe('SMS-BLOCKED');
  });
});

describe('daily brief + inbox', () => {
  it('brief counts new/hot and excludes test contacts', () => {
    const now = Date.now();
    const brief = buildDailyBrief({
      nowMs: now,
      contacts: [contact(), contact({ id: 'c2', is_test: true })],
      scores: new Map([['c1', 90], ['c2', 99]]),
      tasks: [{ title: 'Call', due_at: new Date(now).toISOString(), due_date: null, done: false }],
      activities: [],
    });
    expect(brief.newLeads).toBe(1);
    expect(brief.hotLeads).toBe(1);
    expect(brief.lines.join(' ')).toContain('preview only');
  });
  it('inbox groups email/SMS per lead, newest thread first', () => {
    const threads = inboxThreads([
      { id: 'a', contact_id: 'c1', kind: 'email', direction: 'outbound', body: 'a', outcome: null, occurred_at: '2026-12-03T10:00:00Z' },
      { id: 'a', contact_id: 'c1', kind: 'sms', direction: 'inbound', body: 'b', outcome: null, occurred_at: '2026-12-03T11:00:00Z' },
      { id: 'a', contact_id: 'c1', kind: 'note', direction: null, body: 'n', outcome: null, occurred_at: '2026-12-03T12:00:00Z' },
    ]);
    expect(threads).toHaveLength(1);
    expect(threads[0].entries).toHaveLength(2);
  });
});
