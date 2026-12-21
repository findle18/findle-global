// CRM Marketing Suite tests (Dec 11, 2026): consent/suppression,
// segment counts, journey dry-run, form consent, RSVP/survey, checklist.
import { describe, expect, it } from 'vitest';
import {
  isSuppressed, hasMarketingConsent, segmentCounts, renderMerge,
  preSendChecklist, simulateJourney, validateFormSubmission,
  rsvpOutcome, aggregateSurvey, funnel, TEMPLATE_LIBRARY, SEED_SUPPRESSIONS,
} from '../lib/crm-marketing';
import type { CrmContact, CrmConsent } from '../lib/crm-phase2';

const contact = (patch: Partial<CrmContact>): CrmContact => ({
  id: 'c1', team_id: null, lead_id: null, mortgage_client_id: null, owner_id: null,
  vertical: 'realty', name: 'Alex Buyer', emails: ['alex@example.invalid'], phones: [],
  contact_type: null, budget_min_cents: 50000000, budget_max_cents: 80000000,
  timeframe: null, home_types: ['townhouse'], areas: ['Brampton'], mortgage_status: null,
  pre_approved: null, first_time_buyer: null, hst_relief_eligible: null, renewal_date: null,
  source: 'website', campaign: null, score: null, stage: 'New', tags: [], is_test: false,
  created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-10T00:00:00Z', ...patch,
});
const consent = (patch: Partial<CrmConsent> = {}): CrmConsent => ({
  id: 'k1', contact_id: 'c1', channel: 'marketing email', granted_at: '2026-12-01T00:00:00Z',
  method: 'express form', form_version: 'v1', withdrawn_at: null, ...patch,
});

describe('suppression + consent', () => {
  it('do-not-contact names and emails are absolutely suppressed', () => {
    expect(isSuppressed(contact({ name: 'Sumera Rana', emails: ['other@example.invalid'] }))).toBe(true);
    expect(isSuppressed(contact({ name: 'Seema Singh', emails: [] }))).toBe(true);
    expect(isSuppressed(contact({ emails: ['sumerarana683@hotmail.ca'] }))).toBe(true);
    expect(SEED_SUPPRESSIONS).toHaveLength(2);
  });
  it('custom suppression by email/phone', () => {
    expect(isSuppressed(contact({}), [{ email: 'ALEX@example.invalid' }])).toBe(true);
    expect(isSuppressed(contact({ phones: ['+1 905-555-0100'] }), [{ phone: '9055550100' }])).toBe(true);
    expect(isSuppressed(contact({}), [])).toBe(false);
  });
  it('marketing consent needs an active marketing row', () => {
    expect(hasMarketingConsent([])).toBe(false);
    expect(hasMarketingConsent([consent()])).toBe(true);
    expect(hasMarketingConsent([consent({ withdrawn_at: '2026-12-05T00:00:00Z' })])).toBe(false);
    expect(hasMarketingConsent([consent({ channel: 'service', method: 'callback' })])).toBe(false);
  });
});

describe('segments', () => {
  const contacts = [
    contact({ id: 'a' }),
    contact({ id: 'b', name: 'No Consent', emails: ['b@example.invalid'], areas: ['Toronto'] }),
    contact({ id: 'c', name: 'Sumera Rana', emails: ['sumerarana683@hotmail.ca'] }),
    contact({ id: 't', is_test: true }),
  ];
  const ctx = { consentsByContact: new Map([['a', [consent()]], ['c', [consent()]]]) };
  it('consent-true counts exclude legacy + suppressed + test', () => {
    const counts = segmentCounts(contacts, { consent: 'marketing' }, ctx);
    expect(counts).toMatchObject({ total: 3, suppressed: 1, matched: 1, sendable: 1 });
  });
  it('city + budget rules', () => {
    expect(segmentCounts(contacts, { consent: 'any', city: 'Toronto' }, ctx).matched).toBe(1);
    expect(segmentCounts(contacts, { consent: 'any', budgetMin: 900000 }, ctx).matched).toBe(0);
  });
});

describe('templates + merge + checklist', () => {
  it('library covers required types, no commission wording', () => {
    expect(TEMPLATE_LIBRARY.length).toBeGreaterThanOrEqual(14);
    for (const t of TEMPLATE_LIBRARY) expect(`${t.subject} ${t.body}`).not.toMatch(/commission|co-?op\b/i);
    expect(TEMPLATE_LIBRARY.some((t) => t.brand === 'SSR')).toBe(true);
    expect(TEMPLATE_LIBRARY.some((t) => t.brand === 'Finance')).toBe(true);
  });
  it('merge fallbacks are safe', () => {
    expect(renderMerge('Hi {{first_name|there}} in {{city}}', {})).toBe('Hi there in your area');
    expect(renderMerge('Hi {{first_name}}', { first_name: 'Alex' })).toBe('Hi Alex');
  });
  it('checklist blocks missing CASL + zero sendable', () => {
    const base = { name: 'x', subject: 's', preheader: 'p', body: 'b', senderName: 'Findle', senderEmail: 'connect@findle.global', ctaUrl: 'https://www.findle.global', utmSource: 'a', utmMedium: 'email', utmCampaign: 'c', caslAddress: '', unsubscribeUrl: '' };
    expect(preSendChecklist(base, { sendable: 5, suppressed: 1 }).ready).toBe(false);
    expect(preSendChecklist({ ...base, caslAddress: '1 Main St', unsubscribeUrl: 'https://www.findle.global/unsubscribe' }, { sendable: 0, suppressed: 1 }).ready).toBe(false);
    expect(preSendChecklist({ ...base, caslAddress: '1 Main St', unsubscribeUrl: 'https://www.findle.global/unsubscribe' }, { sendable: 5, suppressed: 1 }).ready).toBe(true);
  });
});

describe('journeys dry-run', () => {
  const steps = [
    { kind: 'email' as const, label: 'Welcome' },
    { kind: 'wait' as const, label: 'Wait', waitDays: 2 },
    { kind: 'sms' as const, label: 'SMS nudge' },
    { kind: 'whatsapp' as const, label: 'WA draft' },
    { kind: 'task' as const, label: 'Call task' },
  ];
  it('gates SMS/WhatsApp, queues email+task only', () => {
    const r = simulateJourney(steps, { consented: true, suppressed: false });
    expect(r.queued).toBe(2);
    expect(r.log.filter((l) => l.gated)).toHaveLength(2);
  });
  it('unconsented email skipped; suppressed exits; kill switch halts', () => {
    expect(simulateJourney(steps, { consented: false, suppressed: false }).queued).toBe(1);
    expect(simulateJourney(steps, { consented: true, suppressed: true }).queued).toBe(0);
    expect(simulateJourney(steps, { consented: true, suppressed: false }, { killSwitch: true }).queued).toBe(0);
  });
});

describe('forms, RSVP, surveys, funnel', () => {
  it('no service consent = no lead; honeypot = spam; marketing separate', () => {
    expect(validateFormSubmission({ email: 'a@example.invalid', serviceConsent: false }).ok).toBe(false);
    expect(validateFormSubmission({ email: 'a@example.invalid', serviceConsent: true, honeypot: 'x' })).toEqual({ ok: false, error: 'spam' });
    expect(validateFormSubmission({ email: 'a@example.invalid', serviceConsent: true })).toEqual({ ok: true, marketingConsent: false });
  });
  it('RSVP capacity + waitlist', () => {
    expect(rsvpOutcome(10, 9, 1)).toEqual({ status: 'confirmed', spotsLeft: 0 });
    expect(rsvpOutcome(10, 10, 1).status).toBe('waitlist');
    expect(rsvpOutcome(0, 999).status).toBe('confirmed');
  });
  it('survey aggregation', () => {
    const qs = [
      { id: 'q1', kind: 'rating' as const, label: 'Rating' },
      { id: 'q2', kind: 'choice' as const, label: 'City', options: ['Brampton', 'Toronto'] },
    ];
    const out = aggregateSurvey(qs, [{ q1: '5', q2: 'Brampton' }, { q1: '3', q2: 'Brampton' }]);
    expect(out[0]).toMatchObject({ average: 4, count: 2 });
    expect(out[1]).toMatchObject({ counts: { Brampton: 2 } });
  });
  it('funnel honest zeros', () => {
    const f = funnel({ queued: 10, sent: 0, opens: 0, clicks: 0, conversions: 2 });
    expect(f[1]).toMatchObject({ stage: 'Sent', value: 0, rate: 0 });
    expect(f[2].rate).toBeNull();
  });
});
