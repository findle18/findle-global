import { describe, expect, it } from 'vitest';
import { draftGuard, handoffAlert, needsReply, suggestedDrafts, unifiedThread } from '../lib/crm-conversation';
import type { CrmActivity, CrmContact } from '../lib/crm-phase2';
import type { WaMessage } from '../lib/crm-phase4';

const contact = (over: Partial<CrmContact> = {}): CrmContact => ({
  id: '1', team_id: null, lead_id: null, mortgage_client_id: null, owner_id: null,
  vertical: 'realty', name: 'Priya Sharma', emails: ['priya@example.com'], phones: ['9055550142'],
  contact_type: null, budget_min_cents: null, budget_max_cents: null, timeframe: null,
  home_types: null, areas: ['Brampton'], mortgage_status: null, pre_approved: null,
  first_time_buyer: null, hst_relief_eligible: null, renewal_date: null, source: 'website',
  campaign: null, score: null, stage: 'New', tags: null, is_test: false,
  created_at: '2026-12-17T12:00:00Z', updated_at: '2026-12-17T12:00:00Z', ...over,
});
const wa = (over: Partial<WaMessage>): WaMessage => ({
  id: 'w1', direction: 'in', wa_id: '19055550142', contact_name: 'Priya', lead_id: null,
  body: 'Hi, is this still available?', message_type: 'text', status: null,
  wa_timestamp: '2026-12-17T15:00:00Z', created_at: '2026-12-17T15:00:00Z', ...over,
});
const act = (over: Partial<CrmActivity>): CrmActivity => ({
  id: 'a1', contact_id: '1', kind: 'email', direction: 'outbound', body: 'Sent top picks',
  outcome: null, occurred_at: '2026-12-17T14:00:00Z', ...over,
});

describe('unified thread', () => {
  it('merges WhatsApp + email + call chronologically with channels', () => {
    const t = unifiedThread([wa({})], [
      act({}),
      act({ id: 'a2', kind: 'call', direction: 'inbound', body: 'Called about deposit', occurred_at: '2026-12-17T16:00:00Z' }),
    ]);
    expect(t.map((x) => x.channel)).toEqual(['email', 'whatsapp', 'call']);
    expect(t.map((x) => x.direction)).toEqual(['out', 'in', 'in']);
    expect(needsReply(t)).toBe(true);
  });
  it('no needs-reply when Findle wrote last or thread empty', () => {
    expect(needsReply(unifiedThread([wa({ direction: 'out' })], []))).toBe(false);
    expect(needsReply([])).toBe(false);
  });
});

describe('warm handoff + guard', () => {
  it('flags complaint / has-agent / STOP for human reply', () => {
    expect(handoffAlert(unifiedThread([wa({ body: 'STOP, leave me alone' })], []))).toMatch(/Warm handoff/);
    expect(handoffAlert(unifiedThread([wa({ body: 'I already have an agent' })], []))).toMatch(/Warm handoff/);
    expect(handoffAlert(unifiedThread([wa({})], []))).toBeNull();
  });
  it('blocks drafting for DNC and withdrawn consent', () => {
    expect(draftGuard(contact({ emails: ['sumerarana683@hotmail.ca'] })).blocked).toBe(true);
    expect(draftGuard(contact(), [{ id: 'c', contact_id: '1', channel: 'email', granted_at: '2026-12-01', method: null, form_version: null, withdrawn_at: '2026-12-10' }]).blocked).toBe(true);
    expect(draftGuard(contact()).note).toMatch(/No consent/);
    expect(draftGuard(contact(), [{ id: 'c', contact_id: '1', channel: 'whatsapp', granted_at: '2026-12-01', method: null, form_version: null, withdrawn_at: null }]).blocked).toBe(false);
  });
});

describe('suggested drafts', () => {
  it('warm, named, one question, no invented price', () => {
    const drafts = suggestedDrafts(contact(), unifiedThread([wa({})], []));
    expect(drafts).toHaveLength(3);
    expect(drafts[0].label).toBe('Warm reply');
    expect(drafts[0].text).toContain('Priya');
    expect(drafts.every((d) => !/\$\d/.test(d.text))).toBe(true);
  });
});
