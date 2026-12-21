// Phase 5 pure-logic tests: allocation statuses, watcher matching,
// dry-run release-alert consent gates + dedupe keys, worksheet/doc types,
// deposit cents math + 7d/1d/late windows, listing health, builder
// pending-update validation, commission status/totals.
import { describe, expect, it } from 'vitest';
import type { CrmContact } from '../lib/crm-phase2';
import {
  UNIT_STATUSES, builderHealth, commissionAmountFromRate, commissionStatus,
  commissionTotals, depositReminderKey, depositSummary, isDocType,
  isWorksheetStatus, listingIssues, normalizeUnitStatus, planReleaseAlerts,
  reminderWindow, validateBuilderUpdate, watcherContactIds,
  type BuilderRow, type DealDeposit, type ListingLite,
} from '../lib/crm-phase5';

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
const consent = (channel: string, withdrawn = false) => ({
  id: channel, contact_id: 'c1', channel, granted_at: '2026-12-01T00:00:00Z',
  method: 'form', form_version: null,
  withdrawn_at: withdrawn ? '2026-12-02T00:00:00Z' : null,
});

describe('allocation tracker', () => {
  it('statuses are exactly the brief list; legacy values map', () => {
    expect([...UNIT_STATUSES]).toEqual(['available', 'held', 'worksheet_in', 'allocated', 'sold']);
    expect(normalizeUnitStatus('Worksheet in')).toBe('worksheet_in');
    expect(normalizeUnitStatus('reserved')).toBe('held');
    expect(normalizeUnitStatus('whatever')).toBeNull();
  });

  it('watchers = unit watches + project watches + saved, nobody else', () => {
    const ids = watcherContactIds({ id: 'u1' }, 'proj-a',
      [
        { id: 'w1', contact_id: 'unit-watcher', project_slug: null, unit_id: 'u1', created_at: '' },
        { id: 'w2', contact_id: 'proj-watcher', project_slug: 'proj-a', unit_id: null, created_at: '' },
        { id: 'w3', contact_id: 'other-unit', project_slug: null, unit_id: 'u2', created_at: '' },
        { id: 'w4', contact_id: 'other-proj', project_slug: 'proj-b', unit_id: null, created_at: '' },
      ],
      [
        { id: 's1', contact_id: 'saver', project_slug: 'proj-a', created_at: '' },
        { id: 's2', contact_id: 'unit-watcher', project_slug: 'proj-a', created_at: '' },
      ]);
    expect(ids.sort()).toEqual(['proj-watcher', 'saver', 'unit-watcher']);
  });
});

describe('release alerts (dry-run, consent-gated, deduped)', () => {
  it('service consent → dry_run; none → skipped; DNC/withdrawn excluded; test = proof', () => {
    const plans = planReleaseAlerts({
      kind: 'unit_release', unitId: 'u1', eventKey: '2026-12-03T00:00:00Z',
      watchers: [
        { contact: contact({ id: 'ok' }), consents: [consent('service_email')] },
        { contact: contact({ id: 'noconsent' }), consents: [] },
        { contact: contact({ id: 'dnc', tags: ['do-not-contact'] }), consents: [consent('service_email')] },
        { contact: contact({ id: 'withdrawn' }), consents: [consent('service_email', true)] },
        { contact: contact({ id: 'test', is_test: true }), consents: [] },
      ],
    });
    const by = Object.fromEntries(plans.map((p) => [p.contactId, p.status]));
    expect(by).toEqual({
      ok: 'dry_run', noconsent: 'skipped_no_consent', dnc: 'skipped_excluded',
      withdrawn: 'skipped_excluded', test: 'dry_run_test_proof',
    });
    // Dedupe key is stable for a replay of the same release event.
    expect(plans[0].dedupeKey).toBe('unit_release:u1:2026-12-03T00:00:00Z:ok');
  });
});

describe('worksheets + documents', () => {
  it('worksheet flow and doc types match the brief', () => {
    expect(isWorksheetStatus('submitted')).toBe(true);
    expect(isWorksheetStatus('signed')).toBe(false);
    expect(['worksheet', 'aps', 'amendment', 'referral'].every(isDocType)).toBe(true);
    expect(isDocType('contract')).toBe(false);
  });
});

describe('deposit schedules', () => {
  const dep = (over: Partial<DealDeposit>): DealDeposit => ({
    id: 'd1', deal_id: 'deal1', label: 'On signing', due_date: '2026-12-10',
    amount_cents: 500000, paid_on: null, paid_amount_cents: null, sort: 0,
    reminder_status: null, ...over,
  });
  it('cents math is exact and checked against the deal total', () => {
    const s = depositSummary([
      dep({ id: 'a', amount_cents: 500001, paid_on: '2026-12-01', paid_amount_cents: 500001 }),
      dep({ id: 'b', amount_cents: 499999 }),
    ], 1000000, new Date('2026-12-03T12:00:00Z'));
    expect(s.instalmentsCents).toBe(1000000);
    expect(s.paidCents).toBe(500001);
    expect(s.outstandingCents).toBe(499999);
    expect(s.matchesDealTotal).toBe(true);
    expect(depositSummary([dep({})], 400000).differenceCents).toBe(100000);
    expect(depositSummary([dep({})], null).matchesDealTotal).toBeNull();
  });
  it('7d / 1d / late windows, paid excluded', () => {
    const asOf = new Date('2026-12-03T12:00:00Z');
    expect(reminderWindow(dep({ due_date: '2026-12-10' }), asOf)).toBe('7d');
    expect(reminderWindow(dep({ due_date: '2026-12-04' }), asOf)).toBe('1d');
    expect(reminderWindow(dep({ due_date: '2026-12-01' }), asOf)).toBe('late');
    expect(reminderWindow(dep({ due_date: '2026-12-20' }), asOf)).toBeNull();
    expect(reminderWindow(dep({ due_date: '2026-12-01', paid_on: '2026-12-01' }), asOf)).toBeNull();
    expect(depositReminderKey('d1', '7d', '2026-12-10')).toBe('deposit_reminder:d1:7d:2026-12-10');
  });
});

describe('listing health', () => {
  const listing = (over: Partial<ListingLite>): ListingLite => ({
    id: 'l1', slug: 'p', title: 'P', developer: 'Builder A', city: 'Brampton',
    price_text: 'From $500,000', price_basis: 'list', deposit_list: ['$5,000 on signing'],
    image_url: 'https://example.invalid/x.jpg', selling_status: 'Selling Now',
    created_at: '2026-11-01T00:00:00Z', ...over,
  });
  const builder = (over: Partial<BuilderRow>): BuilderRow => ({
    id: 'b1', name: 'Builder A', contact_name: null, email: null, phone: null,
    website: null, portal_url: null, projects_count: null, with_deposit_count: null,
    last_verified_at: null, created_at: '2026-11-01T00:00:00Z', ...over,
  });
  it('issues come from real fields only', () => {
    expect(listingIssues(listing({}))).toEqual([]);
    expect(listingIssues(listing({ price_text: 'Pricing TBA', deposit_list: [], image_url: null, selling_status: '' })))
      .toEqual(['missing price', 'missing deposit', 'missing image', 'missing status']);
  });
  it('health per builder; unmatched developer surfaces; stale without verification', () => {
    const rows = builderHealth([builder({})], [
      listing({ id: 'l1' }),
      listing({ id: 'l2', price_text: null }),
      listing({ id: 'l3', developer: 'Unknown Dev' }),
    ], new Date('2026-12-03T12:00:00Z'));
    const a = rows.find((r) => r.developerName === 'Builder A')!;
    expect(a.projects).toBe(2);
    expect(a.missingPrice).toBe(1);
    expect(a.stale).toBe(true);
    expect(a.healthScore).toBe(50);
    const unknown = rows.find((r) => r.developerName === 'Unknown Dev')!;
    expect(unknown.builder).toBeNull();
    expect(unknown.staleReason).toMatch(/No builder record/);
  });
});

describe('builder pending updates', () => {
  it('source + date + proposed value are mandatory', () => {
    expect(validateBuilderUpdate({ field: 'price', proposedValue: '$1', source: 'sheet', sourceDate: '2026-12-03' })).toBeNull();
    expect(validateBuilderUpdate({ field: 'price', proposedValue: '', source: 'sheet', sourceDate: '2026-12-03' })).toMatch(/never invented/);
    expect(validateBuilderUpdate({ field: 'price', proposedValue: '$1', source: '', sourceDate: '2026-12-03' })).toMatch(/Source/);
    expect(validateBuilderUpdate({ field: 'nope', proposedValue: '$1', source: 's', sourceDate: '2026-12-03' })).toMatch(/Choose/);
  });
});

describe('commission tracker (private)', () => {
  const row = (over: Record<string, unknown>) => ({
    id: 'x', deal_id: 'd', builder_id: 'b', vertical: 'realty', rate_bps: 400,
    amount_cents: 100000, schedule: '50% at firm', due_date: '2026-12-20',
    paid_date: null, overdue: false, created_at: '2026-12-01T00:00:00Z', ...over,
  });
  it('status + totals by status', () => {
    const asOf = new Date('2026-12-03T12:00:00Z');
    expect(commissionStatus(row({ paid_date: '2026-12-02' }), asOf)).toBe('paid');
    expect(commissionStatus(row({ due_date: '2026-12-01' }), asOf)).toBe('overdue');
    expect(commissionStatus(row({ due_date: '2026-12-20' }), asOf)).toBe('due');
    expect(commissionStatus(row({ due_date: '2027-06-01' }), asOf)).toBe('scheduled');
    const totals = commissionTotals([
      row({ paid_date: '2026-12-02', amount_cents: 500 }),
      row({ due_date: '2026-12-01', amount_cents: 700 }),
    ], asOf);
    expect(totals.paid).toEqual({ count: 1, cents: 500 });
    expect(totals.overdue).toEqual({ count: 1, cents: 700 });
  });
  it('amount from entered rate is exact cents', () => {
    expect(commissionAmountFromRate(85000000, 400)).toBe(3400000);
    expect(commissionAmountFromRate(33333333, 250)).toBe(833333);
  });
});

import { PAGE_ROWS, TINTS, tint, tintFor } from '../app/crm/ui';

describe('Sam colour + max-5-rows direction (Dec 3 2026)', () => {
  it('lists cap at 20 rows per page (current CRM brief; supersedes Dec 3 max-5)', () => {
    expect(PAGE_ROWS).toBe(20);
  });
  it('tints are light soothing pastels (high luminance, navy-readable)', () => {
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    for (const t of TINTS) {
      expect(lum(t.bg)).toBeGreaterThan(0.85);
      expect(lum(t.text)).toBeLessThan(0.45);
    }
    expect(TINTS.length).toBeGreaterThanOrEqual(6);
  });
  it('stage/status tints are stable and distinct per pipeline stage', () => {
    const stages = ['New', 'Contacted', 'Qualified', 'Presentation', 'Worksheet', 'Signed (APS)', 'Closed'];
    const bgs = stages.map((s) => tintFor(s).bg);
    expect(new Set(bgs).size).toBe(stages.length);
    expect(tintFor('available').bg).toBe(tint(1).bg);
    expect(tintFor('overdue').bg).toBe(tint(3).bg);
  });
});
