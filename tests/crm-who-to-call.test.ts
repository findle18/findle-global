import { describe, expect, it } from 'vitest';
import { rankWhoToCall, type WhoToCallInput } from '../lib/crm-who-to-call';
import type { CrmConsent, CrmContact } from '../lib/crm-phase2';

const NOW = Date.parse('2026-12-22T15:00:00Z'); // Dec 22, 2026 Toronto morning
const base = (over: Partial<CrmContact>): CrmContact => ({
  id: '1', team_id: null, lead_id: null, mortgage_client_id: null, owner_id: null,
  vertical: 'realty', name: 'Priya Sharma', emails: ['priya@example.com'], phones: ['9055550142'],
  contact_type: null, budget_min_cents: null, budget_max_cents: null, timeframe: null,
  home_types: null, areas: ['Brampton'], mortgage_status: null, pre_approved: null,
  first_time_buyer: null, hst_relief_eligible: null, renewal_date: null, source: 'website',
  campaign: null, score: null, stage: 'New', tags: null, is_test: false,
  created_at: '2026-12-01T12:00:00Z', updated_at: '2026-12-01T12:00:00Z', ...over,
});
const consent = (over: Partial<CrmConsent> = {}): CrmConsent => ({
  id: 'c1', contact_id: '1', channel: 'whatsapp', granted_at: '2026-12-01',
  method: null, form_version: null, withdrawn_at: null, ...over,
});
const row = (over: Partial<WhoToCallInput> = {}): WhoToCallInput => ({
  contact: base({}), consents: [consent()], pursuit: 50, ...over,
});

describe('who to call today', () => {
  it('hard-excludes DNC/test/withdrawn/closed/no-phone', () => {
    const inputs = [
      row({ contact: base({ id: 'ok' }) }),
      row({ contact: base({ id: 'dnc', emails: ['sumerarana683@hotmail.ca'] }) }),
      row({ contact: base({ id: 'dnc2', emails: ['seema7526@yahoo.com'] }) }),
      row({ contact: base({ id: 'test', is_test: true }) }),
      row({ contact: base({ id: 'wd' }), consents: [consent({ withdrawn_at: '2026-12-10' })] }),
      row({ contact: base({ id: 'closed', stage: 'Closed' }) }),
      row({ contact: base({ id: 'lost', stage: 'Lost' }) }),
      row({ contact: base({ id: 'nophone', phones: [] }) }),
      row({ contact: base({ id: 'internal', emails: ['connect@findle.global'] }) }),
    ];
    expect(rankWhoToCall(inputs, NOW).map((r) => r.contact.id)).toEqual(['ok']);
  });

  it('reply+overdue+fresh outranks plain pursuit', () => {
    const plain = row({ contact: base({ id: 'plain', name: 'Plain' }), pursuit: 90 });
    const urgent = row({
      contact: base({ id: 'urgent', name: 'Urgent', created_at: '2026-12-21T12:00:00Z' }),
      pursuit: 50, replyWaiting: true, earliestDueDate: '2026-12-20',
    });
    const ranked = rankWhoToCall([plain, urgent], NOW);
    expect(ranked[0].contact.id).toBe('urgent');
    expect(ranked[0].window).toBe('Now — reply waiting');
    expect(ranked[0].reasons.length).toBeLessThanOrEqual(3);
  });

  it('consent beats no-consent, touched-today sinks, top-25 ranks', () => {
    const withConsent = row({ contact: base({ id: 'consented', name: 'A' }) });
    const noConsent = row({ contact: base({ id: 'noconsent', name: 'B' }), consents: [] });
    const touched = row({
      contact: base({ id: 'touched', name: 'C' }), pursuit: 60,
      lastTouchIso: '2026-12-22T14:00:00Z',
    });
    const ranked = rankWhoToCall([noConsent, touched, withConsent], NOW);
    expect(ranked.find((r) => r.contact.id === 'consented')!.callScore)
      .toBeGreaterThan(ranked.find((r) => r.contact.id === 'noconsent')!.callScore);
    expect(ranked.find((r) => r.contact.id === 'noconsent')!.phoneOnly).toBe(true);
    expect(ranked[ranked.length - 1].contact.id).toBe('touched');

    const many = Array.from({ length: 30 }, (_, i) => row({
      contact: base({ id: `c${i}`, name: `Lead ${String(i).padStart(2, '0')}` }),
      pursuit: i,
    }));
    const top25 = rankWhoToCall(many, NOW, 25);
    expect(top25).toHaveLength(25);
    expect(top25[0].rank).toBe(1);
    expect(top25[24].rank).toBe(25);
    expect(rankWhoToCall(many, NOW, 5)).toHaveLength(5);
  });
});
