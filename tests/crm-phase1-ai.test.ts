import { describe, expect, it } from 'vitest';
import { askCrm, pursuitScore, staleInfo } from '../lib/crm-phase1-ai';
import type { CrmContact } from '../lib/crm-phase2';

const now = Date.parse('2026-12-19T12:00:00Z');
const base = (p: Partial<CrmContact>): CrmContact => ({
  id: '1', team_id: null, lead_id: null, mortgage_client_id: null, owner_id: null,
  vertical: null, name: 'Test Lead', emails: [], phones: [], contact_type: null,
  budget_min_cents: null, budget_max_cents: null, timeframe: null, home_types: [],
  areas: ['Caledon'], mortgage_status: null, pre_approved: false,
  first_time_buyer: null, hst_relief_eligible: null, renewal_date: null,
  source: 'test', campaign: null, score: null, stage: 'New', tags: [],
  is_test: false, created_at: '2026-12-01T12:00:00Z', updated_at: '2026-12-01T12:00:00Z', ...p,
});

describe('crm phase1 ai', () => {
  it('pursuit rewards reply + pre-approved', () => {
    const p = pursuitScore(base({ pre_approved: true }), 70, null, true, false, now);
    expect(p.score).toBeGreaterThanOrEqual(65);
    expect(p.band).toBe('Pursue now');
  });
  it('stale past SLA, closed never stale', () => {
    expect(staleInfo(base({}), null, now)?.days).toBe(18);
    expect(staleInfo(base({ stage: 'Closed' }), null, now)).toBeNull();
  });
  it('ask hot in Caledon under $1.5M', () => {
    const rows = [
      { contact: base({ id: 'a', budget_max_cents: 140_000_000 }), baseScore: 80, lastTouchIso: null, replyWaiting: false, hasOpenTask: true },
      { contact: base({ id: 'b', areas: ['Toronto'], budget_max_cents: 140_000_000 }), baseScore: 80, lastTouchIso: null, replyWaiting: false, hasOpenTask: true },
      { contact: base({ id: 'c', budget_max_cents: 200_000_000 }), baseScore: 80, lastTouchIso: null, replyWaiting: false, hasOpenTask: true },
    ];
    const r = askCrm('Who is hot in Caledon under $1.5M?', rows, now);
    expect(r.contacts.map((c) => c.id)).toEqual(['a']);
  });
  it('ask untouched 14 days', () => {
    const rows = [{ contact: base({}), baseScore: 10, lastTouchIso: null, replyWaiting: false, hasOpenTask: true }];
    expect(askCrm('not touched in 14 days', rows, now).contacts).toHaveLength(1);
    expect(askCrm('not touched in 30 days', rows, now).contacts).toHaveLength(0);
  });
});
