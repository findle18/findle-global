import { describe, it, expect } from 'vitest';
import { buildTouchIndex, type DashContext } from '../lib/crm-dashboard';
import {
  buildOptOutSet,
  buildQueue,
  isOptOutBody,
  suggestNextAction,
  type QueueLead,
  type WaMessageLite,
} from '../lib/crm-queue';

// Fixed "now": Tue Nov 24, 2026, noon Toronto (17:00 UTC).
const TODAY = '2026-11-24';
const NOW_MS = Date.parse('2026-11-24T17:00:00Z');

function lead(overrides: Partial<QueueLead> = {}): QueueLead {
  return {
    id: 'lead-1',
    full_name: 'Test Lead',
    email: 'test@example.invalid',
    phone: null,
    source: 'website',
    stage: 'New',
    status: 'New',
    created_at: '2026-11-20T15:00:00Z',
    notes: null,
    next_action: null,
    next_action_due: null,
    assigned_agent: null,
    follow_up_task: null,
    budget: null,
    areas: null,
    financing: null,
    requested_action: null,
    campaign: null,
    target_property: null,
    buyer_type: null,
    intent: null,
    timeline: null,
    ...overrides,
  };
}

function ctx(overrides: Partial<DashContext> = {}): DashContext {
  return {
    touch: buildTouchIndex([], []),
    dealLeadIds: new Set<string>(),
    today: TODAY,
    nowMs: NOW_MS,
    ...overrides,
  };
}

function msg(overrides: Partial<WaMessageLite> = {}): WaMessageLite {
  return {
    lead_id: null,
    wa_id: '19055550100',
    direction: 'in',
    body: 'Hello',
    created_at: '2026-11-20T10:00:00Z',
    ...overrides,
  };
}

describe('opt-out body matching', () => {
  it('flags the observed opt-out phrases', () => {
    for (const body of [
      'Not now',
      'Stop',
      'Not interested',
      'Not interested in any project',
      'Please unsubscribe',
      'Remove me',
      'opt out',
      'Do not contact me',
      "Don't contact me again",
    ]) {
      expect(isOptOutBody(body), body).toBe(true);
    }
  });
  it('does not flag ordinary replies', () => {
    for (const body of ['In Brampton', 'Yes please', 'Hello', 'Send me the details', '']) {
      expect(isOptOutBody(body), body).toBe(false);
    }
  });
});

describe('buildOptOutSet', () => {
  it('uses only the latest inbound message per wa_id (Pankaj case)', () => {
    const out = buildOptOutSet([
      msg({ body: 'Not now', created_at: '2026-11-20T10:00:00Z' }),
      msg({ body: 'In Brampton', created_at: '2026-11-20T12:00:00Z' }),
    ]);
    expect(out.optedOutPhone10.has('9055550100')).toBe(false);
  });
  it('opts out when the latest inbound is an opt-out', () => {
    const out = buildOptOutSet([
      msg({ body: 'In Brampton', created_at: '2026-11-20T10:00:00Z' }),
      msg({ body: 'Not now', created_at: '2026-11-20T12:00:00Z', lead_id: 'lead-9' }),
    ]);
    expect(out.optedOutPhone10.has('9055550100')).toBe(true);
    expect(out.optedOutLeadIds.has('lead-9')).toBe(true);
  });
  it('ignores outbound messages', () => {
    const out = buildOptOutSet([msg({ direction: 'out', body: 'Not now' })]);
    expect(out.optedOutPhone10.size).toBe(0);
  });
});

describe('buildQueue', () => {
  it('orders never-touched oldest first, then the rest oldest first', () => {
    const leads = [
      lead({ id: 'touched-new', created_at: '2026-11-19T10:00:00Z', stage: 'Contacted' }),
      lead({ id: 'never-old', created_at: '2026-11-18T10:00:00Z' }),
      lead({ id: 'never-new', created_at: '2026-11-21T10:00:00Z' }),
      lead({ id: 'touched-old', created_at: '2026-11-17T10:00:00Z', stage: 'Contacted' }),
    ];
    const touch = buildTouchIndex(
      [],
      [
        { lead_id: 'touched-new', created_at: '2026-11-20T10:00:00Z' },
        { lead_id: 'touched-old', created_at: '2026-11-19T10:00:00Z' },
      ],
    );
    const { entries, counts } = buildQueue(leads, touch, buildOptOutSet([]), ctx({ touch }));
    expect(entries.map((e) => e.lead.id)).toEqual([
      'never-old',
      'never-new',
      'touched-old',
      'touched-new',
    ]);
    expect(counts.queueTotal).toBe(4);
    expect(counts.neverTouched).toBe(2);
    expect(counts.touchedNoNext).toBe(2);
  });

  it('excludes leads with a next action set', () => {
    const leads = [
      lead({ id: 'has-action', next_action: 'Call Tuesday' }),
      lead({ id: 'no-action' }),
    ];
    const { entries, counts } = buildQueue(leads, buildTouchIndex([], []), buildOptOutSet([]), ctx());
    expect(entries.map((e) => e.lead.id)).toEqual(['no-action']);
    expect(counts.candidates).toBe(1);
  });

  it('excludes do-not-contact emails and reports them', () => {
    const leads = [
      lead({ id: 'dnc-1', email: 'sumerarana683@hotmail.ca' }),
      lead({ id: 'dnc-2', email: 'Seema7526@Yahoo.com' }),
      lead({ id: 'ok' }),
    ];
    const { entries, counts } = buildQueue(leads, buildTouchIndex([], []), buildOptOutSet([]), ctx());
    expect(entries.map((e) => e.lead.id)).toEqual(['ok']);
    expect(counts.excludedDnc).toBe(2);
  });

  it('excludes opted-out contacts by linked lead id and by phone', () => {
    const leads = [
      lead({ id: 'by-id', phone: '905-111-2222' }),
      lead({ id: 'by-phone', phone: '9055550100' }),
      lead({ id: 'ok', phone: '905-999-8888' }),
    ];
    const optOut = buildOptOutSet([
      msg({ lead_id: 'by-id', body: 'Stop', wa_id: '19051112222' }),
      msg({ body: 'Not now', wa_id: '19055550100' }),
    ]);
    const { entries, counts } = buildQueue(leads, buildTouchIndex([], []), optOut, ctx());
    expect(entries.map((e) => e.lead.id)).toEqual(['ok']);
    expect(counts.excludedOptOut).toBe(2);
  });

  it('keeps a lead that re-engaged after opting out (Pankaj case)', () => {
    const leads = [lead({ id: 'pankaj', phone: '9055550100' })];
    const optOut = buildOptOutSet([
      msg({ body: 'Not now', created_at: '2026-11-20T10:00:00Z' }),
      msg({ body: 'In Brampton', created_at: '2026-11-20T12:00:00Z' }),
    ]);
    const { entries } = buildQueue(leads, buildTouchIndex([], []), optOut, ctx());
    expect(entries.map((e) => e.lead.id)).toEqual(['pankaj']);
  });

  it('treats a lead arrived under 24h ago as not-yet-never-touched, but still in the queue', () => {
    const leads = [lead({ id: 'fresh', created_at: '2026-11-24T10:00:00Z' })];
    const { entries } = buildQueue(leads, buildTouchIndex([], []), buildOptOutSet([]), ctx());
    expect(entries).toHaveLength(1);
    expect(entries[0].neverTouched).toBe(false);
  });
});

describe('suggestNextAction', () => {
  it('gives a first-touch pick action for a never-touched lead with a target', () => {
    const l = lead({ target_property: 'Maya Towns' });
    expect(suggestNextAction(l, false, null)).toBe(
      'First touch — send verified picks for Maya Towns; ask budget + timeline',
    );
  });
  it('gives a first-touch intro when there is no target', () => {
    expect(suggestNextAction(lead(), false, null)).toBe(
      'First touch — introduce Sam; ask city + budget',
    );
  });
  it('gives a first call for a never-touched contact request', () => {
    const l = lead({ stage: 'Contact requested', target_property: 'Elements' });
    expect(suggestNextAction(l, false, null)).toContain('First call');
    expect(suggestNextAction(l, false, null)).toContain('Elements');
  });
  it('gives a follow-up pick action for a touched Contacted lead with budget + areas', () => {
    const l = lead({
      stage: 'Contacted',
      budget: '$800K',
      areas: 'Brampton',
      target_property: 'Rolling Woods',
    });
    expect(suggestNextAction(l, true, '2026-11-22T10:00:00Z')).toBe(
      'Follow up — send picks for Rolling Woods',
    );
  });
  it('asks for city + budget when a touched Contacted lead has neither', () => {
    const l = lead({ stage: 'Contacted' });
    expect(suggestNextAction(l, true, '2026-11-22T10:00:00Z')).toBe(
      'Follow up — ask city + budget, then send picks',
    );
  });
  it('routes deal-stage leads to the deal file', () => {
    const l = lead({ stage: 'Offer preparation' });
    expect(suggestNextAction(l, true, '2026-11-22T10:00:00Z')).toBe(
      'Open the deal file and confirm the next step with the client',
    );
  });
});
