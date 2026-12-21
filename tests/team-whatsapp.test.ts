import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  assignConversation, canSeeConversation, composeGate, nextIntakeStage,
  visibleConversations, windowOpen, type WaConversation,
} from '../lib/team-whatsapp';

const sam = { userId: 'sam', role: 'owner' as const };
const nidhi = { userId: 'nidhi', role: 'broker' as const };
const maya = { userId: 'maya', role: 'agent' as const };
const raj = { userId: 'raj', role: 'agent' as const };

const base: WaConversation = {
  id: 'c1', waId: '19055550101', assignedAgentId: 'maya', status: 'open',
  vertical: 'realty', intakeStage: 'greeting', consent: false,
  optedOut: false, isSpam: false, lastInboundAt: new Date().toISOString(),
};
const finance: WaConversation = { ...base, id: 'c2', vertical: 'finance', assignedAgentId: null, status: 'unassigned' };
const unassigned: WaConversation = { ...base, id: 'c3', assignedAgentId: null, status: 'unassigned' };
const samples = [base, finance, unassigned];

describe('role visibility (mirrors RLS)', () => {
  it('owner sees all', () => expect(visibleConversations(sam, samples)).toHaveLength(3));
  it('broker is finance-only', () => {
    expect(visibleConversations(nidhi, samples).map((c) => c.id)).toEqual(['c2']);
  });
  it('agent sees own assigned only, not unassigned queue or others', () => {
    expect(visibleConversations(maya, samples).map((c) => c.id)).toEqual(['c1']);
    expect(canSeeConversation(raj, base)).toBe(false);
    expect(canSeeConversation(maya, unassigned)).toBe(false);
  });
});

describe('compose gates', () => {
  it('open window allows free text draft', () => {
    expect(composeGate(maya, base)).toEqual({ allowed: true, mode: 'free_text' });
  });
  it('closed 24h window is template-only', () => {
    const old = { ...base, lastInboundAt: new Date(Date.now() - 25 * 3600e3).toISOString() };
    expect(windowOpen(old)).toBe(false);
    expect(composeGate(maya, old)).toEqual({ allowed: true, mode: 'template_only' });
  });
  it('STOP/opt-out blocks compose', () => {
    expect(composeGate(sam, { ...base, optedOut: true }))
      .toEqual({ allowed: false, reason: 'opted_out' });
  });
  it('spam is silent', () => {
    expect(composeGate(sam, { ...base, isSpam: true }))
      .toEqual({ allowed: false, reason: 'spam' });
  });
});

describe('contact-first intake inside assigned chat', () => {
  it('walks greeting -> capture -> consent -> qualify -> info', () => {
    let c = base;
    c = { ...c, intakeStage: nextIntakeStage(c, 'greeted') };
    c = { ...c, intakeStage: nextIntakeStage(c, 'captured') };
    c = { ...c, consent: true, intakeStage: nextIntakeStage({ ...c, consent: true }, 'consented') };
    c = { ...c, intakeStage: nextIntakeStage(c, 'qualified') };
    expect(c.intakeStage).toBe('info');
  });
  it('no consent, no qualify', () => {
    const c = { ...base, intakeStage: 'consent' as const, consent: false };
    expect(nextIntakeStage(c, 'consented')).toBe('consent');
  });
  it('refuse / has-agent parks at draft_alert with no info', () => {
    expect(nextIntakeStage(base, 'refused')).toBe('draft_alert');
    expect(nextIntakeStage(base, 'has_agent')).toBe('draft_alert');
  });
});

describe('assignment (Phase 1: owner manual only)', () => {
  it('owner assigns unassigned chat', () => {
    const c = assignConversation(sam, unassigned, 'raj');
    expect(c.assignedAgentId).toBe('raj');
    expect(c.status).toBe('open');
    expect(canSeeConversation(raj, c)).toBe(true);
  });
  it('agent cannot self-assign in Phase 1', () => {
    expect(() => assignConversation(maya, unassigned, 'maya')).toThrow();
  });
});

describe('migration file (dry-run validity, not applied)', () => {
  const sql = readFileSync(
    'supabase/migrations/20261215_team_whatsapp_phase1.sql', 'utf8')
    .split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
  it('creates both tables additively with RLS', () => {
    expect(sql).toContain('create table if not exists public.whatsapp_conversations');
    expect(sql).toContain('create table if not exists public.whatsapp_notes');
    expect(sql).toContain('enable row level security');
    expect(sql).not.toMatch(/drop table|delete from|truncate/i);
  });
  it('encodes owner-all / broker-finance / agent-own', () => {
    expect(sql).toContain("crm_role() = 'owner'");
    expect(sql).toContain("crm_role() = 'broker'");
    expect(sql).toContain('assigned_agent_id = auth.uid()');
  });
  it('has no anon policy', () => {
    expect(sql).not.toMatch(/to anon/i);
  });
});

import { aiDraft, filterConversations, responseStats } from '../lib/team-whatsapp';
describe('Phase 2 UI helpers', () => {
  const now = new Date('2026-12-15T20:00:00Z');
  const mk = (id: string, a: string | null, v: 'realty'|'finance'|'both' = 'realty') => ({
    id, waId: id, assignedAgentId: a, status: a ? 'open' as const : 'unassigned' as const,
    vertical: v, intakeStage: 'qualify' as const, consent: true, optedOut: false, isSpam: false,
    lastInboundAt: now.toISOString(),
  });
  const all = [mk('1','maya'), mk('2','sam'), mk('3',null), mk('4','nidhi','finance')];
  it('filters mine/unassigned within role visibility', () => {
    expect(filterConversations({userId:'sam',role:'owner'}, all, 'unassigned').map(c=>c.id)).toEqual(['3']);
    expect(filterConversations({userId:'maya',role:'agent'}, all, 'mine').map(c=>c.id)).toEqual(['1']);
    expect(filterConversations({userId:'maya',role:'agent'}, all, 'all').map(c=>c.id)).toEqual(['1']);
    expect(filterConversations({userId:'nidhi',role:'broker'}, all, 'all').map(c=>c.id)).toEqual(['4']);
  });
  it('response stats average per agent', () => {
    const s = responseStats([{assignedAgentId:'maya',firstResponseMins:4},{assignedAgentId:'maya',firstResponseMins:10},{assignedAgentId:null,firstResponseMins:1}]);
    expect(s).toEqual([{agentId:'maya',chats:2,avgFirstResponseMins:7}]);
  });
  it('ai draft fills text, empty for STOP/spam', () => {
    expect(aiDraft(mk('1','maya'), 'Priya S.')).toContain('Priya');
    expect(aiDraft({...mk('1','maya'), optedOut:true}, 'Priya')).toBe('');
    expect(aiDraft({...mk('1','maya'), isSpam:true}, 'Priya')).toBe('');
  });
});

import { runIntakeSimulation, simulateIntakeInbound, triageQueue } from '../lib/team-whatsapp-intake';
describe('Phase 3 intake merged in assigned chat (dry-run simulation)', () => {
  const now = Date.parse('2026-12-15T20:00:00Z');
  const fresh: WaConversation = { ...base, id: 'sim1', assignedAgentId: null, status: 'unassigned', lastInboundAt: new Date(now).toISOString() };
  it('happy path: greeting -> capture -> qualify -> info, zero outbound', () => {
    const r = runIntakeSimulation(fresh, [
      'Hi, saw a project on Findle',
      'My name is Priya Shah, yes this number is best, yes I consent to contact',
      'Looking in Brampton, budget under 900k, 3 bed townhome',
    ], { now });
    expect(r.audit.map((a) => a.stageTo)).toEqual(['capture', 'qualify', 'info']);
    expect(r.audit.every((a) => a.outboundSent === 0 && a.dryRun)).toBe(true);
    expect(r.audit[0].infoAllowed).toBe(false);
    expect(r.audit[2].infoAllowed).toBe(true);
    expect(r.outboundSent).toBe(0);
  });
  it('refuse -> draft + alert Sam, no info', () => {
    const r = simulateIntakeInbound(fresh, 'Just send listings without my details, no thanks', { now });
    expect(r.conversation.intakeStage).toBe('draft_alert');
    expect(r.alertSam).toBe(true); expect(r.infoAllowed).toBe(false); expect(r.outboundSent).toBe(0);
  });
  it('has-agent -> draft + alert Sam, no info', () => {
    const r = simulateIntakeInbound(fresh, 'I already have an agent helping me', { now });
    expect(r.conversation.intakeStage).toBe('draft_alert');
    expect(r.alertSam).toBe(true); expect(r.infoAllowed).toBe(false);
  });
  it('STOP -> opted out, closed, no draft', () => {
    const r = simulateIntakeInbound(fresh, 'STOP', { now });
    expect(r.conversation.optedOut).toBe(true);
    expect(r.conversation.status).toBe('closed');
    expect(r.draft).toBeNull(); expect(r.outboundSent).toBe(0);
  });
  it('spam -> silent, flagged, never in triage queue', () => {
    const r = simulateIntakeInbound(fresh, 'crypto winner claim your free money www.example.xyz', { now });
    expect(r.decision.action).toBe('silent');
    expect(r.alertSam).toBe(false); expect(r.draft).toBeNull();
    expect(triageQueue(sam, [r.conversation])).toEqual([]);
  });
  it('closed 24h window -> draft + alert, no send, no info', () => {
    const old = { ...fresh, lastInboundAt: new Date(now - 30 * 3600e3).toISOString() };
    const r = simulateIntakeInbound(old, 'Hi, any Brampton homes?', { now, inboundAt: old.lastInboundAt! });
    expect(r.decision.action).toBe('draft_alert');
    expect(r.alertSam).toBe(true); expect(r.infoAllowed).toBe(false); expect(r.outboundSent).toBe(0);
  });
  it('triage queue is Sam-only; agents/Nidhi see none of it', () => {
    expect(triageQueue(sam, [fresh]).map((c) => c.id)).toEqual(['sim1']);
    expect(triageQueue(maya, [fresh])).toEqual([]);
    expect(triageQueue(nidhi, [fresh])).toEqual([]);
  });
});

import { WA_QUICK_REPLIES, WA_TEMPLATES, composeOptions, fillQuickReply, fillTemplate } from '../lib/team-whatsapp-templates';
describe('Phase 4 templates + quick replies (wording approved, not submitted)', () => {
  const closed = { ...base, lastInboundAt: new Date(Date.now() - 30 * 3600e3).toISOString() };
  it('exactly the 5 approved templates, none finance, reactivation Findle-only', () => {
    expect(WA_TEMPLATES.map((t) => t.name)).toEqual([
      'findle_followup_inquiry', 'findle_appointment_reminder',
      'findle_next_step_reminder', 'findle_price_update', 'findle_reactivation',
    ]);
    expect(WA_TEMPLATES.filter((t) => t.name !== 'findle_reactivation').every((t) => t.status === 'submitted_pending_meta')).toBe(true);
    expect(WA_TEMPLATES.find((t) => t.name === 'findle_reactivation')?.status).toBe('meta_approved_existing');
    expect(WA_TEMPLATES.some((t) => /mortgage|finance/i.test(t.body))).toBe(false);
    expect(WA_TEMPLATES[4].body).not.toMatch(/Sam/);
    expect(WA_TEMPLATES[4].body).toContain('this is Findle');
  });
  it('8 quick replies, no STOP/spam reply', () => {
    expect(WA_QUICK_REPLIES).toHaveLength(8);
    expect(fillQuickReply(WA_QUICK_REPLIES[1], 'Priya S.')).toContain('Thanks, Priya.');
  });
  it('closed window: templates only; marketing needs consent', () => {
    const noConsent = composeOptions(sam, { ...closed, consent: false });
    expect(noConsent.quickReplies).toEqual([]);
    // Meta reclassified followup + next_step to marketing Dec 15: consent-gated.
    expect(noConsent.templates.map((t) => t.name)).toEqual(['findle_appointment_reminder']);
    expect(composeOptions(sam, { ...closed, consent: true }).templates).toHaveLength(5);
  });
  it('open window: quick replies only; STOP/spam: nothing', () => {
    const open = composeOptions(sam, base);
    expect(open.templates).toEqual([]); expect(open.quickReplies).toHaveLength(8);
    expect(composeOptions(sam, { ...base, optedOut: true })).toEqual({ templates: [], quickReplies: [] });
    expect(composeOptions(sam, { ...closed, isSpam: true })).toEqual({ templates: [], quickReplies: [] });
  });
  it('variable fill preview reports missing, never hides them', () => {
    const t = WA_TEMPLATES[0];
    expect(fillTemplate(t, ['Priya', 'Brampton'])).toEqual({
      text: 'Hi Priya, thanks for your interest in Brampton on Findle. Reply here and our team will share the latest prices, deposits and incentives. Prices and incentives are subject to change — confirm with the builder.',
      missing: [],
    });
    const half = fillTemplate(t, ['Priya', '']);
    expect(half.missing).toEqual(['Project / city']);
    expect(half.text).toContain('{{2}}');
  });
  it('phase 4 migration: additive, seeded, not_submitted, no anon', () => {
    const sql = readFileSync(
      'supabase/migrations/20261215_team_whatsapp_phase4.sql', 'utf8')
      .split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
    expect(sql).toContain('create table if not exists public.whatsapp_templates');
    expect(sql).toContain('create table if not exists public.whatsapp_quick_replies');
    expect(sql).toContain("'not_submitted'");
    expect(sql).toContain('findle_reactivation');
    expect(sql).not.toMatch(/drop table|delete from|truncate|to anon/i);
  });
});

import { validateSend, sendConfigured } from '../lib/team-whatsapp-send';
describe('supervised real-send gates', () => {
  const sam = { userId: 'sam', role: 'owner' as const };
  const base: any = { id: 'x', waId: '19055550100', assignedAgentId: 'sam', status: 'open', vertical: 'realty', intakeStage: 'info', consent: true, optedOut: false, isSpam: false, lastInboundAt: new Date().toISOString() };
  const closed = { ...base, lastInboundAt: new Date(Date.now() - 30 * 3600e3).toISOString() };
  it('open window: text ok, template refused, empty refused', () => {
    expect(validateSend(sam, base, { kind: 'text', body: ' hi ' })).toMatchObject({ ok: true, body: 'hi' });
    expect(validateSend(sam, base, { kind: 'template', template: 'findle_price_update', variables: ['A', 'B'] }).ok).toBe(false);
    expect(validateSend(sam, base, { kind: 'text', body: '  ' }).ok).toBe(false);
  });
  it('closed window: text refused, approved template ok, missing vars refused', () => {
    expect(validateSend(sam, closed, { kind: 'text', body: 'hi' }).ok).toBe(false);
    expect(validateSend(sam, closed, { kind: 'template', template: 'findle_appointment_reminder', variables: ['Sam', 'call', 'Tue 11:30'] }).ok).toBe(true);
    expect(validateSend(sam, closed, { kind: 'template', template: 'findle_appointment_reminder', variables: ['Sam', '', ''] }).ok).toBe(false);
    expect(validateSend(sam, closed, { kind: 'template', template: 'nope', variables: [] }).ok).toBe(false);
  });
  it('marketing needs consent; STOP/spam/no-access blocked', () => {
    expect(validateSend(sam, { ...closed, consent: false }, { kind: 'template', template: 'findle_price_update', variables: ['Sam', 'Five Oaks'] }).ok).toBe(false);
    expect(validateSend(sam, { ...base, optedOut: true }, { kind: 'text', body: 'hi' }).ok).toBe(false);
    expect(validateSend(sam, { ...base, isSpam: true }, { kind: 'text', body: 'hi' }).ok).toBe(false);
    expect(validateSend({ userId: 'other', role: 'agent' }, base, { kind: 'text', body: 'hi' }).ok).toBe(false);
  });
  it('sendConfigured needs both env names', () => {
    expect(sendConfigured({})).toBe(false);
    expect(sendConfigured({ WHATSAPP_ACCESS_TOKEN: 'x' })).toBe(false);
    expect(sendConfigured({ WHATSAPP_ACCESS_TOKEN: 'x', WHATSAPP_PHONE_NUMBER_ID: '1' })).toBe(true);
  });
});
