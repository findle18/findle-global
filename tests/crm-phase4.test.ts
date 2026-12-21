// Phase 4 pure-logic tests: dialer queue gates/order, dispositions,
// rule-based prompts (no invented figures), WhatsApp 24h window,
// approved-template list, channel gates, video progress.
import { describe, expect, it } from 'vitest';
import type { CrmContact } from '../lib/crm-phase2';
import {
  APPROVED_WA_TEMPLATES, CALL_DISPOSITIONS, OBJECTION_PROMPTS, buildDialerQueue,
  channelStatus, isDisposition, talkingPoints, videoProgress, waMessagesForContact,
  whatsappWindow, type WaMessage,
} from '../lib/crm-phase4';

const contact = (over: Partial<CrmContact>): CrmContact => ({
  id: 'c1', team_id: null, lead_id: null, mortgage_client_id: null, owner_id: null,
  vertical: 'realty', name: 'Test Lead', emails: ['lead@example.invalid'],
  phones: ['4165550100'], contact_type: null, budget_min_cents: null,
  budget_max_cents: null, timeframe: null, home_types: null, areas: null,
  mortgage_status: null, pre_approved: null, first_time_buyer: null,
  hst_relief_eligible: null, renewal_date: null, source: null, campaign: null,
  score: 0, stage: 'New', tags: [], is_test: false,
  created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', ...over,
});
const score = (n: number) => ({ score: n, band: (n >= 80 ? 'Hot' : n >= 60 ? 'Warm' : 'Cool') as 'Hot' | 'Warm' | 'Cool', lines: [] });
const wa = (over: Partial<WaMessage>): WaMessage => ({
  id: 'm1', direction: 'in', wa_id: '14165550100', contact_name: null, lead_id: null,
  body: 'hi', message_type: 'text', status: null,
  wa_timestamp: '2026-12-03T10:00:00Z', created_at: '2026-12-03T10:00:00Z', ...over,
});

describe('dialer queue', () => {
  it('excludes DNC, test, no-phone and withdrawn-consent contacts', () => {
    const contacts = [
      contact({ id: 'ok' }),
      contact({ id: 'dnc', tags: ['do-not-contact'] }),
      contact({ id: 'test', is_test: true }),
      contact({ id: 'nophone', phones: [] }),
      contact({ id: 'withdrawn' }),
    ];
    const q = buildDialerQueue({
      contacts, scoreOf: () => score(50),
      eventsByContact: new Map(), activitiesByContact: new Map(),
      consentsByContact: new Map([['withdrawn', [{ id: 'x', contact_id: 'withdrawn', channel: 'email', granted_at: null, method: null, form_version: null, withdrawn_at: '2026-12-01T00:00:00Z' }]]]),
    });
    expect(q.map((e) => e.contact.id)).toEqual(['ok']);
  });

  it('ranks score desc, then live, then longest since contact', () => {
    const now = Date.parse('2026-12-03T12:00:00Z');
    const contacts = [contact({ id: 'a' }), contact({ id: 'b' }), contact({ id: 'c' })];
    const scores: Record<string, number> = { a: 90, b: 90, c: 95 };
    const q = buildDialerQueue({
      contacts, scoreOf: (c) => score(scores[c.id]),
      eventsByContact: new Map([['b', [{ id: 'e', visitor_id: null, contact_id: 'b', event: 'page_view', project_slug: null, page: '/', metadata: {}, occurred_at: '2026-12-03T11:59:00Z' }]]]),
      activitiesByContact: new Map(), consentsByContact: new Map(), now,
    });
    expect(q.map((e) => e.contact.id)).toEqual(['c', 'b', 'a']);
  });

  it('dispositions are exactly the brief list', () => {
    expect([...CALL_DISPOSITIONS]).toEqual(['connected', 'no_answer', 'voicemail', 'wrong_number', 'not_interested', 'booked']);
    expect(isDisposition('booked')).toBe(true);
    expect(isDisposition('sold')).toBe(false);
  });
});

describe('prompts', () => {
  it('talking points are rule-based, grounded, and state no prices/deposits', () => {
    const pts = talkingPoints({
      contact: contact({ areas: ['Brampton'], timeframe: '3 months', budget_max_cents: 80000000 }),
      events: [{ id: 'e', visitor_id: null, contact_id: 'c1', event: 'deposit_view', project_slug: 'some-project', page: null, metadata: {}, occurred_at: '2026-12-03T10:00:00Z' }],
      activities: [], matchingProjectTitles: ['Some Project'], projectInterest: 'Some Project',
    });
    expect(pts.every((p) => p.source === 'rule-based')).toBe(true);
    expect(pts.some((p) => p.text.includes('some-project'))).toBe(true);
    // No prompt states a deposit figure (budget-on-file is the lead's own).
    for (const p of pts) expect(p.text).not.toMatch(/deposit[^.]*\$\d|\$\d[^.]*deposit/i);
    expect(OBJECTION_PROMPTS.every((p) => p.source === 'rule-based')).toBe(true);
  });
});

describe('whatsapp window', () => {
  const now = Date.parse('2026-12-03T12:00:00Z');
  it('open inside 24h of last inbound', () => {
    expect(whatsappWindow([wa({})], now).state).toBe('open');
  });
  it('closed after 24h, with template/reopen step named', () => {
    const w = whatsappWindow([wa({ wa_timestamp: '2026-12-01T10:00:00Z' })], now);
    expect(w.state).toBe('closed');
    expect(w.detail).toMatch(/approved template/i);
  });
  it('never when no inbound (outbound does not open the window)', () => {
    expect(whatsappWindow([wa({ direction: 'out' })], now).state).toBe('never');
    expect(whatsappWindow([], now).state).toBe('never');
  });
  it('matches thread by lead_id or phone digits', () => {
    const msgs = [wa({ id: '1', wa_id: '14165550100' }), wa({ id: '2', wa_id: '19999999999', lead_id: 'lead-9' }), wa({ id: '3', wa_id: '18888888888' })];
    const thread = waMessagesForContact(contact({ lead_id: 'lead-9' }), msgs);
    expect(thread.map((m) => m.id)).toEqual(['1', '2']);
  });
  it('only the verifiable approved template is listed', () => {
    expect(APPROVED_WA_TEMPLATES.map((t) => t.name)).toEqual(['findle_reactivation']);
  });
});

describe('channel gates + video progress', () => {
  it('Twilio last, Instagram stopped, WhatsApp draft-only', () => {
    const board = channelStatus({});
    const by = Object.fromEntries(board.map((c) => [c.channel, c.state]));
    expect(by['SMS / Twilio calling']).toMatch(/Twilio setup last/);
    expect(by['Instagram']).toMatch(/Stopped/);
    expect(by['WhatsApp']).toMatch(/draft-only/);
    expect(by['Call recording / transcripts / AI call notes']).toMatch(/Twilio setup \(last\)/);
  });
  it('video progress counts plays and max percent per path', () => {
    const ev = (event: string, percent: number, path = 'c1/v.webm') => ({
      id: event + percent, visitor_id: null, contact_id: 'c1', event,
      project_slug: null, page: '/crm/inbox', metadata: { video_path: path, percent },
      occurred_at: '2026-12-03T10:00:00Z',
    });
    expect(videoProgress([ev('video_play', 0), ev('video_progress', 75)], 'c1/v.webm'))
      .toEqual({ plays: 1, maxPercent: 75 });
    expect(videoProgress([ev('video_progress', 75, 'c1/other.webm')], 'c1/v.webm'))
      .toEqual({ plays: 0, maxPercent: 0 });
  });
});
