import { describe, expect, it } from 'vitest';
import {
  crmStageOf, scoreContact, sortCallQueue, matchesSearch,
  sanitizeEventMetadata, isDoNotContact, type CrmContact,
} from '../lib/crm-phase2';

const base: CrmContact = {
  id: 'c1', team_id: 't1', lead_id: null, mortgage_client_id: null,
  owner_id: null, vertical: 'realty', name: 'Synthetic Buyer',
  emails: ['buyer@example.invalid'], phones: ['9055550100'],
  contact_type: 'buyer', budget_min_cents: null, budget_max_cents: null,
  timeframe: null, home_types: [], areas: ['Brampton'],
  mortgage_status: null, pre_approved: null, first_time_buyer: null,
  hst_relief_eligible: null, renewal_date: null, source: 'website',
  campaign: null, score: 0, stage: 'New', tags: [], is_test: true,
  created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
};
const ev = (event: string, daysAgo = 0, metadata: Record<string, unknown> = {}) => ({
  id: Math.random().toString(), visitor_id: 'v1', contact_id: 'c1', event,
  project_slug: null, page: '/', metadata,
  occurred_at: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
});

describe('crm phase2 stage mapping', () => {
  it('maps legacy stages to pipeline stages', () => {
    expect(crmStageOf('Contact requested')).toBe('New');
    expect(crmStageOf('Consultation scheduled')).toBe('Showing');
    expect(crmStageOf('Offer preparation')).toBe('Offer');
    expect(crmStageOf('Under contract')).toBe('Firm');
    expect(crmStageOf(null)).toBe('New');
    expect(crmStageOf('Signed (APS)')).toBe('Firm');
    expect(crmStageOf('Nurture')).toBe('Nurture');
  });
});

describe('crm phase2 scoring', () => {
  it('scores VIP + timeframe + pre-approved + downloads + calculator', () => {
    const c = { ...base, source: 'vip', timeframe: '0-3 months', pre_approved: true };
    const r = scoreContact(c, [ev('download'), ev('download'), ev('calculator_run')], [], []);
    expect(r.score).toBe(25 + 15 + 10 + 16 + 6);
    expect(r.band).toBe('Warm');
  });
  it('caps downloads and clamps to 100', () => {
    const c = { ...base, source: 'vip', timeframe: '0-3 months', pre_approved: true };
    const r = scoreContact(c, [ev('download'), ev('download'), ev('download'), ev('deposit_view'), ev('deposit_view'), ev('deposit_view'), ev('calculator_run')], [], [], { budgetMatchesProject: true });
    expect(r.score).toBeLessThanOrEqual(100);
    expect(r.lines.find((l) => l.label.includes('downloads'))?.points).toBe(16);
  });
  it('unsubscribed and do-not-contact score 0', () => {
    const consent = [{ id: 'x', contact_id: 'c1', channel: 'email', granted_at: null, method: null, form_version: null, withdrawn_at: new Date().toISOString() }];
    expect(scoreContact(base, [], [], consent).score).toBe(0);
    expect(isDoNotContact({ emails: ['sumerarana683@hotmail.ca'], tags: [] })).toBe(true);
    expect(scoreContact({ ...base, emails: ['seema7526@yahoo.com'] }, [], [], []).score).toBe(0);
  });
  it('inactivity decays', () => {
    const old = { ...base, created_at: new Date(Date.now() - 30 * 86_400_000).toISOString() };
    const r = scoreContact(old, [], [], []);
    expect(r.lines.some((l) => l.points <= -10)).toBe(true);
  });
});

describe('crm phase2 queue + search + sanitize', () => {
  it('sorts by score, live, then longest since contact', () => {
    const mk = (id: string, score: number, liveNow: boolean, lastContact: number) => ({
      contact: { ...base, id }, score: { score, band: 'Cool' as const, lines: [] }, liveNow, lastContact,
    });
    const sorted = sortCallQueue([mk('a', 50, false, 100), mk('b', 50, true, 999), mk('c', 80, false, 999), mk('d', 50, false, 10)]);
    expect(sorted.map((s) => s.contact.id)).toEqual(['c', 'b', 'd', 'a']);
  });
  it('search matches name/email/area words', () => {
    expect(matchesSearch(base, 'synthetic brampton')).toBe(true);
    expect(matchesSearch(base, 'toronto')).toBe(false);
  });
  it('strips sensitive metadata keys', () => {
    expect(sanitizeEventMetadata({ password: 'x', card_number: '1', percent: 80, page: '/' }))
      .toEqual({ percent: 80, page: '/' });
  });
});
