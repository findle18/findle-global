import { describe, expect, it } from 'vitest';
import { breakdown, consentState, hiddenReason, isWorkable, qualifiedRate } from '../lib/crm-command';
import type { CrmContact } from '../lib/crm-phase2';

const base = (over: Partial<CrmContact>): CrmContact => ({
  id: '1', team_id: null, lead_id: null, mortgage_client_id: null, owner_id: null,
  vertical: 'realty', name: 'Priya Sharma', emails: ['priya@example.com'], phones: ['9055550142'],
  contact_type: null, budget_min_cents: null, budget_max_cents: null, timeframe: null,
  home_types: null, areas: ['Brampton'], mortgage_status: null, pre_approved: null,
  first_time_buyer: null, hst_relief_eligible: null, renewal_date: null, source: 'website',
  campaign: null, score: null, stage: 'New', tags: null, is_test: false,
  created_at: '2026-12-17T12:00:00Z', updated_at: '2026-12-17T12:00:00Z', ...over,
});

describe('Clean Today', () => {
  it('keeps a real lead workable', () => {
    expect(isWorkable(base({}))).toBe(true);
    expect(hiddenReason(base({}))).toBeNull();
  });
  it('hides test, DNC, internal, spam and opted-out', () => {
    expect(hiddenReason(base({ is_test: true }))).toBe('test');
    expect(hiddenReason(base({ emails: ['sumerarana683@hotmail.ca'] }))).toBe('do-not-contact');
    expect(hiddenReason(base({ emails: ['connect@findle.global'] }))).toBe('internal');
    expect(hiddenReason(base({ name: 'Xkcdfrtghyujmklp', emails: ['a.b.c.d.e@gmail.com'] }))).toBe('spam');
    expect(hiddenReason(base({}), [{ id: 'c1', contact_id: '1', channel: 'email', granted_at: '2026-12-01', method: null, form_version: null, withdrawn_at: '2026-12-10' }])).toBe('opted-out');
  });
  it('closed/lost are not workable', () => {
    expect(isWorkable(base({ stage: 'Closed' }))).toBe(false);
    expect(isWorkable(base({ stage: 'Lost' }))).toBe(false);
  });
});

describe('consent + reports', () => {
  it('consent states are honest', () => {
    expect(consentState([]).label).toBe('No consent on file');
    expect(consentState([{ id: 'c1', contact_id: '1', channel: 'whatsapp', granted_at: '2026-12-01', method: null, form_version: null, withdrawn_at: null }]).granted).toBe(true);
    expect(consentState([{ id: 'c1', contact_id: '1', channel: 'email', granted_at: '2026-12-01', method: null, form_version: null, withdrawn_at: '2026-12-10' }]).withdrawn).toBe(true);
  });
  it('breakdown and qualified rate trace to rows', () => {
    expect(breakdown(['website', 'website', null])[0]).toEqual({ label: 'website', n: 2 });
    expect(qualifiedRate([base({ stage: 'Qualified' }), base({ stage: 'New' })])).toEqual({ qualified: 1, total: 2, pct: 50 });
    expect(qualifiedRate([]).pct).toBe(0);
  });
});
