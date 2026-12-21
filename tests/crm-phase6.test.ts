// Phase 6 pure-logic tests: CSV parsing, exact-cents spend validation +
// dedupe keys, lead consent/test gates, CPL/CPD reconciliation, scanner
// exclusions, referral queue, forecast sums, conversion, leaderboard,
// webhook gate. No I/O, no sends.
import { describe, expect, it } from 'vitest';
import type { CrmContact } from '../lib/crm-phase2';
import {
  commissionForecast, conversionFunnel, dollarsToCentsExact, leaderboard,
  parseCsv, referralQueue, scanReengagement, sourcePerformance,
  validateLeadRows, validateSpendRows, webhookGate,
} from '../lib/crm-phase6';

const contact = (over: Partial<CrmContact>): CrmContact => ({
  id: 'c1', team_id: null, lead_id: null, mortgage_client_id: null, owner_id: null,
  vertical: 'realty', name: 'Test Lead', emails: ['lead@example.invalid'],
  phones: ['4165550100'], contact_type: null, budget_min_cents: null,
  budget_max_cents: null, timeframe: null, home_types: null, areas: null,
  mortgage_status: null, pre_approved: null, first_time_buyer: null,
  hst_relief_eligible: null, renewal_date: null, source: null, campaign: null,
  score: 0, stage: 'New', tags: [], is_test: false,
  created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z', ...over,
});
const consent = (contactId: string, channel = 'service_email', withdrawn = false) => ({
  id: contactId + channel, contact_id: contactId, channel,
  granted_at: '2026-11-01T00:00:00Z', method: 'form', form_version: null,
  withdrawn_at: withdrawn ? '2026-12-01T00:00:00Z' : null,
});

describe('CSV + exact cents', () => {
  it('parses quoted fields and CRLF', () => {
    const rows = parseCsv('date,source,campaign,amount\r\n2026-12-01,"Meta, Ads","Camp ""A""",100.50\r\n');
    expect(rows).toEqual([{ date: '2026-12-01', source: 'Meta, Ads', campaign: 'Camp "A"', amount: '100.50' }]);
  });
  it('dollars to cents is exact and rejects junk', () => {
    expect(dollarsToCentsExact('100.5')).toBe(10050);
    expect(dollarsToCentsExact('$1,234.56')).toBe(123456);
    expect(dollarsToCentsExact('10.999')).toBeNull();
    expect(dollarsToCentsExact('-5')).toBeNull();
    expect(dollarsToCentsExact('abc')).toBeNull();
  });
  it('spend validation + stable dedupe key', () => {
    const { rows, errors } = validateSpendRows([
      { date: '2026-12-01', source: 'Meta Ads', campaign: 'Camp A', amount: '250.00' },
      { date: 'bad', source: 'Meta Ads', campaign: '', amount: '10' },
      { date: '2026-12-01', source: '', campaign: '', amount: '10' },
      { date: '2026-12-01', source: 'Meta Ads', campaign: '', amount: '0' },
    ]);
    expect(rows).toHaveLength(1);
    expect(errors).toHaveLength(3);
    expect(rows[0].amountCents).toBe(25000);
    const again = validateSpendRows([{ date: '2026-12-01', source: 'meta ads', campaign: 'camp a', amount_cents: '25000' }]);
    expect(again.rows[0].importKey).toBe(rows[0].importKey);
  });
  it('lead import requires consent columns, service consent, excludes test', () => {
    const { rows, errors, excludedTest } = validateLeadRows([
      { name: 'Ok', email: 'ok@example.invalid', phone: '', source: 'Meta Ads', campaign: '', consent_service: 'true', consent_marketing: 'false' },
      { name: 'NoConsent', email: 'no@example.invalid', phone: '', source: 'Meta Ads', campaign: '', consent_service: 'false', consent_marketing: 'true' },
      { name: 'Test', email: 't@example.invalid', phone: '', source: 'Meta Ads', campaign: '', consent_service: 'true', consent_marketing: 'true', is_test: 'true' },
      { name: 'Missing', email: 'm@example.invalid', phone: '', source: 'Meta Ads', campaign: '' },
    ]);
    expect(rows.map((r) => r.email)).toEqual(['ok@example.invalid']);
    expect(errors).toHaveLength(2);
    expect(excludedTest).toBe(1);
  });
});

describe('source performance CPL/CPD', () => {
  it('reconciles spend/leads/deals in range, cents exact, test excluded', () => {
    const contacts = [
      contact({ id: 'a', source: 'Meta Ads', campaign: 'Camp A', created_at: '2026-12-02T00:00:00Z' }),
      contact({ id: 'b', source: 'Meta Ads', campaign: 'Camp A', created_at: '2026-12-03T00:00:00Z' }),
      contact({ id: 't', source: 'Meta Ads', campaign: 'Camp A', is_test: true, created_at: '2026-12-03T00:00:00Z' }),
      contact({ id: 'old', source: 'Meta Ads', campaign: 'Camp A', created_at: '2026-10-01T00:00:00Z' }),
    ];
    const { rows, totals } = sourcePerformance({
      spend: [{ spend_date: '2026-12-01', amount_cents: 10001, source: 'Meta Ads', campaign_name: 'Camp A' }],
      contacts,
      deals: [{ id: 'd1', contact_id: 'a', status: 'Firm', vertical: 'realty', created_at: '2026-12-04T00:00:00Z' }],
      from: '2026-12-01', to: '2026-12-31',
    });
    expect(rows).toHaveLength(1);
    expect(totals.spendCents).toBe(10001);
    expect(totals.leads).toBe(2);
    expect(totals.deals).toBe(1);
    expect(totals.cplCents).toBe(5001); // round(10001/2)
    expect(totals.cpdCents).toBe(10001);
  });
  it('legacy campaign-in-source matches spend campaign key', () => {
    const { totals } = sourcePerformance({
      spend: [{ spend_date: '2026-12-01', amount_cents: 5000, source: 'Meta Ads', campaign_name: 'South Cal Campaign' }],
      contacts: [contact({ id: 'a', source: 'South Cal Campaign', campaign: null, created_at: '2026-12-02T00:00:00Z' })],
      deals: [], from: '2026-12-01', to: '2026-12-31',
    });
    expect(totals.leads).toBe(1);
    expect(totals.cplCents).toBe(5000);
  });
});

describe('re-engagement scanner', () => {
  const asOf = new Date('2026-12-03T12:00:00Z');
  const ev = (contactId: string, at: string) => ({
    id: contactId + at, visitor_id: null, contact_id: contactId, event: 'page_view',
    project_slug: null, page: '/', metadata: null, occurred_at: at,
  });
  it('flags dormant-returned only; DNC/test/no-consent excluded', () => {
    const contacts = [
      contact({ id: 'returned', created_at: '2026-09-01T00:00:00Z' }),
      contact({ id: 'dnc', tags: ['do-not-contact'], created_at: '2026-09-01T00:00:00Z' }),
      contact({ id: 'test', is_test: true, created_at: '2026-09-01T00:00:00Z' }),
      contact({ id: 'noconsent', created_at: '2026-09-01T00:00:00Z' }),
      contact({ id: 'fresh', created_at: '2026-12-01T00:00:00Z' }),
    ];
    const events = ['returned', 'dnc', 'test', 'noconsent'].map((id) => ev(id, '2026-12-02T00:00:00Z'));
    const consents = new Map(contacts.map((c) => [c.id, c.id === 'noconsent' ? [] : [consent(c.id)]]));
    const { hits, excluded } = scanReengagement({
      contacts, events, activities: [], consentsByContact: consents, asOf,
    });
    expect(hits.map((h) => [h.contactId, h.kind])).toEqual([['returned', 'dormant_returned']]);
    expect(excluded).toBe(3);
    expect(hits[0].dedupeKey).toBe('reengagement:dormant_returned:returned:2026-12-03');
  });
  it('dormant 30d+ when no touch', () => {
    const { hits } = scanReengagement({
      contacts: [contact({ id: 'idle', created_at: '2026-10-01T00:00:00Z' })],
      events: [], activities: [],
      consentsByContact: new Map([['idle', [consent('idle')]]]), asOf,
    });
    expect(hits[0].kind).toBe('dormant_30d');
  });
});

describe('referral queue', () => {
  it('closed+30d, birthday, home-value; excluded without consent', () => {
    const asOf = new Date('2026-12-03T12:00:00Z');
    const contacts = [
      contact({ id: 'closed', stage: 'Closed', created_at: '2026-06-01T00:00:00Z' }),
      contact({ id: 'bday', birthday: '1990-12-20', created_at: '2026-11-01T00:00:00Z' } as any),
      contact({ id: 'noconsent', stage: 'Closed', created_at: '2026-06-01T00:00:00Z' }),
    ];
    const { hits, excluded } = referralQueue({
      contacts: contacts as any,
      deals: [{ id: 'd1', contact_id: 'closed', status: 'Closed', vertical: 'realty', created_at: '2026-10-01T00:00:00Z', closing_date: '2026-10-15' }],
      consentsByContact: new Map([
        ['closed', [consent('closed')]], ['bday', [consent('bday')]], ['noconsent', []],
      ]),
      asOf,
    });
    expect(hits.map((h) => h.kind).sort()).toEqual(['birthday', 'closed_plus_30d', 'home_value']);
    expect(excluded).toBe(1);
  });
});

describe('forecast, conversion, leaderboard, webhook gate', () => {
  it('forecast sums match rows; overdue folds to month 1; no double count', () => {
    const asOf = new Date('2026-12-03T12:00:00Z');
    const commissions = [
      { id: '1', deal_id: 'd1', builder_id: null, vertical: 'realty', rate_bps: 400, amount_cents: 3240000, schedule: null, due_date: '2027-02-15', paid_date: null, overdue: false, created_at: '' },
      { id: '2', deal_id: 'd2', builder_id: null, vertical: 'realty', rate_bps: null, amount_cents: 100000, schedule: null, due_date: '2026-11-01', paid_date: null, overdue: true, created_at: '' },
      { id: '3', deal_id: 'd3', builder_id: null, vertical: 'realty', rate_bps: null, amount_cents: 999, schedule: null, due_date: '2027-01-01', paid_date: '2026-12-01', overdue: false, created_at: '' },
    ];
    const deals = [
      { id: 'd1', contact_id: null, status: 'Firm', vertical: 'realty', created_at: '', commission_amount_cents: 3240000 },
      { id: 'd4', contact_id: null, status: 'Firm', vertical: 'realty', created_at: '', closing_date: '2027-03-01', commission_rate_bps: 250, purchase_price_cents: 80000000 },
    ];
    const f = commissionForecast({ commissions: commissions as any, deals: deals as any, asOf });
    expect(f.months).toHaveLength(12);
    expect(f.totalCents).toBe(3240000 + 100000 + 2000000);
    expect(f.months[0].overdueCents).toBe(100000);
    expect(f.months.reduce((s, m) => s + m.cents, 0)).toBe(f.totalCents);
  });
  it('conversion + leaderboard from real rows, test excluded', () => {
    const contacts = [
      contact({ id: 'a', owner_id: 'u1', stage: 'Closed' }),
      contact({ id: 'b', owner_id: 'u1', stage: 'Qualified' }),
      contact({ id: 'c', owner_id: 'u2', stage: 'New' }),
      contact({ id: 't', owner_id: 'u1', stage: 'Closed', is_test: true }),
    ];
    const conv = conversionFunnel(contacts);
    expect(conv.total).toBe(3);
    expect(conv.closed).toBe(1);
    expect(conv.qualifiedRate).toBe(66.7);
    const board = leaderboard({
      members: [
        { user_id: 'u1', email: 'a@example.invalid', role: 'agent', vertical: 'realty' },
        { user_id: 'u2', email: 'b@example.invalid', role: 'agent', vertical: 'realty' },
      ],
      contacts, deals: [], commissions: [],
    });
    expect(board[0].userId).toBe('u1');
    expect(board[0].contacts).toBe(2);
  });
  it('webhook disabled by default and without secret', () => {
    expect(webhookGate({}).enabled).toBe(false);
    expect(webhookGate({ CRM_LEAD_WEBHOOK_ENABLED: 'true' }).enabled).toBe(false);
    expect(webhookGate({ CRM_LEAD_WEBHOOK_ENABLED: 'true', CRM_LEAD_WEBHOOK_SECRET: 'x' }).enabled).toBe(true);
  });
});
