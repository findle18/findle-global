// Phase 0 alerts — synthetic data only. No real users, no provider calls
// (fetch is stubbed), no DB. Sending must stay OFF unless every gate is on.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  alertGateStatus, detectEvents, digestDue, alertEligible, composeAlertEmail,
  isLikelySpamEmail, matchesAlertFilters, type AlertRow, type AlertListing,
  type AlertSnapshot, type DetectedEvent,
} from '../lib/mls-alerts';
import { runMlsAlerts, type AlertStore, type StoredEvent } from '../lib/mls-alerts-server';
import { normalizeAlertFilters, ALERT_CONSENT_TEXT } from '../lib/phase1';

const filters = (over: Record<string, unknown> = {}) =>
  normalizeAlertFilters({ kind: 'sale', city: 'Brampton', maxPrice: 900000, minBeds: 3, ...over }).filters;

const alert = (over: Partial<AlertRow> = {}): AlertRow => ({
  id: '11111111-1111-4111-8111-111111111111',
  email: 'synthetic-user@example.invalid',
  filters: filters(), consent: true, status: 'active', last_sent_at: null,
  ...over,
});
const listing = (over: Partial<AlertListing> = {}): AlertListing => ({
  listing_key: 'W0000001', listing_kind: 'sale', list_price: 850000,
  city: 'Brampton', address: '1 Synthetic St', beds: 3,
  property_sub_type: 'Detached', status: 'Active',
  list_office_name: 'Synthetic Realty Inc.', ...over,
});
const snap = (over: Partial<AlertSnapshot> = {}): AlertSnapshot => ({
  listing_key: 'W0000001', listing_kind: 'sale', list_price: 850000,
  status: 'Active', city: 'Brampton', beds: 3, property_sub_type: 'Detached', ...over,
});
const ALL_GATES = {
  ALERTS_SENDING_ENABLED: 'true', MKT_AUTOMATION_ENABLED: 'true',
  MKT_EMAIL_ENABLED: 'true', MKT_CASL_MAILING_ADDRESS: '1 Synthetic Way, Brampton ON',
  RESEND_API_KEY: 'test-key-not-real',
};

describe('gates: OFF by default', () => {
  it('empty env = sending disabled with named blockers', () => {
    const g = alertGateStatus({});
    expect(g.sendingEnabled).toBe(false);
    expect(g.blockers.join(' ')).toContain('ALERTS_SENDING_ENABLED');
  });
  it('marketing gates alone do NOT enable alerts (dedicated switch required)', () => {
    const { ALERTS_SENDING_ENABLED: _off, ...rest } = ALL_GATES;
    expect(alertGateStatus(rest).sendingEnabled).toBe(false);
  });
  it('all gates on = enabled; any one off = disabled', () => {
    expect(alertGateStatus(ALL_GATES).sendingEnabled).toBe(true);
    for (const k of Object.keys(ALL_GATES)) {
      expect(alertGateStatus({ ...ALL_GATES, [k]: '' }).sendingEnabled).toBe(false);
    }
  });
});

describe('frequency + consent copy', () => {
  it('defaults to daily, accepts instant, rejects junk to daily', () => {
    expect(filters().frequency).toBe('daily');
    expect(filters({ frequency: 'instant' }).frequency).toBe('instant');
    expect(filters({ frequency: 'hourly' }).frequency).toBe('daily');
  });
  it('consent text promises no sold prices by email', () => {
    expect(ALERT_CONSENT_TEXT).toContain('sold prices are never emailed');
    expect(ALERT_CONSENT_TEXT).toContain('unsubscribe');
  });
  it('daily digest due logic: never sent / 20h window; instant always due', () => {
    const now = Date.parse('2026-12-16T12:00:00Z');
    expect(digestDue(alert(), now)).toBe(true);
    expect(digestDue(alert({ last_sent_at: '2026-12-16T08:00:00Z' }), now)).toBe(false);
    expect(digestDue(alert({ last_sent_at: '2026-12-15T08:00:00Z' }), now)).toBe(true);
    expect(digestDue(alert({
      filters: filters({ frequency: 'instant' }),
      last_sent_at: '2026-12-16T11:59:00Z',
    }), now)).toBe(true);
  });
});

describe('matching + event detection', () => {
  it('matches filters, fails closed on unknown beds/price', () => {
    expect(matchesAlertFilters(listing(), filters())).toBe(true);
    expect(matchesAlertFilters(listing({ city: 'Toronto' }), filters())).toBe(false);
    expect(matchesAlertFilters(listing({ beds: null }), filters())).toBe(false);
    expect(matchesAlertFilters(listing({ list_price: null }), filters())).toBe(false);
    expect(matchesAlertFilters(listing({ listing_kind: 'rental' }), filters())).toBe(false);
  });
  it('new listing (absent from snapshot) = new event with display detail', () => {
    const evs = detectEvents(alert(), [listing()], new Map());
    expect(evs).toHaveLength(1);
    expect(evs[0].type).toBe('new');
    expect(evs[0].display.address).toBe('1 Synthetic St');
  });
  it('price drop only: decrease fires, increase/unchanged do not', () => {
    const snaps = new Map([['W0000001', snap({ list_price: 880000 })]]);
    expect(detectEvents(alert(), [listing()], snaps)[0]?.type).toBe('price');
    const up = new Map([['W0000001', snap({ list_price: 800000 })]]);
    expect(detectEvents(alert(), [listing()], up)).toHaveLength(0);
    const same = new Map([['W0000001', snap()]]);
    expect(detectEvents(alert(), [listing()], same)).toHaveLength(0);
  });
  it('gone home = status event with NO address/price/key detail (VOW)', () => {
    const snaps = new Map([['W0000001', snap()]]);
    const evs = detectEvents(alert(), [], snaps);
    expect(evs).toHaveLength(1);
    expect(evs[0].type).toBe('status');
    expect(evs[0].display).toEqual({});
    expect(evs[0].oldPrice).toBeNull();
    expect(evs[0].newPrice).toBeNull();
  });
  it('legacy snapshot without beds cannot prove a beds-filtered match', () => {
    const snaps = new Map([['W0000001', snap({ beds: undefined })]]);
    expect(detectEvents(alert(), [], snaps)).toHaveLength(0);
  });
});

describe('consent / suppression / spam-silent', () => {
  it('requires active + consent; suppressed and spam skipped silently', () => {
    expect(alertEligible(alert({ email: 'real.person@gmail.com' }), new Set()).ok).toBe(true);
    expect(alertEligible(alert({ status: 'unsubscribed' }), new Set()).ok).toBe(false);
    expect(alertEligible(alert({ consent: false }), new Set()).ok).toBe(false);
    expect(alertEligible(alert({ email: 'real.person@gmail.com' }),
      new Set(['real.person@gmail.com'])).reason).toBe('suppressed');
    // synthetic fixture address is spam-silent by design
    expect(alertEligible(alert(), new Set()).reason).toBe('spam_silent');
  });
  it('spam heuristic is narrow', () => {
    expect(isLikelySpamEmail('x@example.invalid')).toBe(true);
    expect(isLikelySpamEmail('xqzwkjvbnmplkjhgfds@example.com')).toBe(true);
    expect(isLikelySpamEmail('sam.sharma@gmail.com')).toBe(false);
    expect(isLikelySpamEmail('priya.patel2026@outlook.com')).toBe(false);
  });
});

describe('email compose', () => {
  it('includes brokerage, CASL address, one-click unsubscribe; gone = login-link only', () => {
    const events: DetectedEvent[] = [
      ...detectEvents(alert(), [listing()], new Map()),
      ...detectEvents(alert(), [], new Map([['W9999999', snap({ listing_key: 'W9999999' })]])),
    ];
    const mail = composeAlertEmail({
      alert: alert(), events, siteUrl: 'https://www.findle.global',
      caslMailingAddress: '1 Synthetic Way, Brampton ON',
      unsubscribeUrl: 'https://www.findle.global/api/mls-alerts/unsubscribe?id=x&token=y',
    });
    expect(mail.text).toContain('Century 21 Property Zone Realty Inc.');
    expect(mail.text).toContain('1 Synthetic Way');
    expect(mail.text).toContain('Unsubscribe: https://www.findle.global/api/mls-alerts/unsubscribe');
    expect(mail.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    expect(mail.text).toContain('no longer active');
    expect(mail.text).toContain('/sign-in?next=/my-portal');
    expect(mail.text).not.toContain('W9999999'); // gone key never emailed
    expect(mail.text.toLowerCase()).not.toContain('commission');
  });
});

// ------------------------------------------------------------ runner
function fakeStore(over: Partial<AlertStore> = {}) {
  const state = {
    recorded: [] as DetectedEvent[], sentIds: [] as string[],
    refreshed: false, touched: false, markedAlerts: [] as string[],
    unsent: [] as StoredEvent[],
  };
  const store: AlertStore = {
    loadAlerts: async () => [alert({ email: 'real.person@gmail.com' })],
    loadFreshListings: async () => [listing()],
    loadSnapshots: async () => [snap({ listing_key: 'W0000002' })],
    loadSuppressedEmails: async () => new Set<string>(),
    recordEvents: async (evs) => { state.recorded.push(...evs); },
    loadUnsentEvents: async () => state.unsent,
    markEventsSent: async (ids) => { state.sentIds.push(...ids); },
    refreshSnapshots: async () => { state.refreshed = true; },
    markAlertSent: async (id) => { state.markedAlerts.push(id); },
    touchAlertsChecked: async () => { state.touched = true; },
    ...over,
  };
  return { store, state };
}
const okFetch = (calls: any[]) => async (url: string, init: any) => {
  calls.push({ url, init });
  return { ok: true, status: 200, json: async () => ({ id: 'synthetic' }) } as Response;
};

describe('runner', () => {
  it('gates OFF (default): dry-run, zero writes, zero provider calls', async () => {
    const { store, state } = fakeStore();
    const calls: any[] = [];
    const s = await runMlsAlerts(store, {}, { fetchImpl: okFetch(calls) as any, minFreshListings: 1 });
    expect(s.mode).toBe('dry-run');
    expect(s.eventsDetected).toBeGreaterThan(0);
    expect(state.recorded).toHaveLength(0);
    expect(state.refreshed).toBe(false);
    expect(calls).toHaveLength(0);
    expect(s.emailsSent).toBe(0);
  });
  it('first gates-on run seeds snapshots and sends nothing', async () => {
    const { store, state } = fakeStore({ loadSnapshots: async () => [] });
    const calls: any[] = [];
    const s = await runMlsAlerts(store, ALL_GATES, { fetchImpl: okFetch(calls) as any, minFreshListings: 1 });
    expect(s.seeding).toBe(true);
    expect(state.refreshed).toBe(true);
    expect(calls).toHaveLength(0);
    expect(s.emailsSent).toBe(0);
  });
  it('gates ON: sends one digest, marks events+alert sent, idempotency key set', async () => {
    const { store, state } = fakeStore();
    state.unsent = [{
      id: 'evt-1', alertId: alert().id, listingKey: 'W0000001', type: 'new',
      oldPrice: null, newPrice: 850000, dedupeKey: 'd1',
      display: { address: '1 Synthetic St', city: 'Brampton', price: 850000, href: '/mls/W0000001' },
    }];
    const calls: any[] = [];
    const s = await runMlsAlerts(store, ALL_GATES, { fetchImpl: okFetch(calls) as any, minFreshListings: 1 });
    expect(s.emailsSent).toBe(1);
    expect(calls).toHaveLength(1);
    expect(calls[0].init.headers['Idempotency-Key']).toContain('mls-alert:');
    expect(JSON.parse(calls[0].init.body).to).toEqual(['real.person@gmail.com']);
    expect(state.sentIds).toEqual(['evt-1']);
    expect(state.markedAlerts).toEqual([alert().id]);
  });
  it('provider failure: events stay unsent for retry', async () => {
    const { store, state } = fakeStore();
    state.unsent = [{
      id: 'evt-1', alertId: alert().id, listingKey: 'W0000001', type: 'new',
      oldPrice: null, newPrice: 850000, dedupeKey: 'd1', display: {},
    }];
    const fail = async () => ({ ok: false, status: 500, json: async () => ({}) } as Response);
    const s = await runMlsAlerts(store, ALL_GATES, { fetchImpl: fail as any, minFreshListings: 1 });
    expect(s.emailsFailed).toBe(1);
    expect(state.sentIds).toHaveLength(0);
  });
  it('daily subscriber emailed recently is deferred, instant is not', async () => {
    const recent = new Date(Date.now() - 3600_000).toISOString();
    const { store, state } = fakeStore({
      loadAlerts: async () => [alert({ email: 'real.person@gmail.com', last_sent_at: recent })],
    });
    state.unsent = [{
      id: 'evt-1', alertId: alert().id, listingKey: 'W0000001', type: 'new',
      oldPrice: null, newPrice: 850000, dedupeKey: 'd1', display: {},
    }];
    const calls: any[] = [];
    const s = await runMlsAlerts(store, ALL_GATES, { fetchImpl: okFetch(calls) as any, minFreshListings: 1 });
    expect(s.deferredDaily).toBe(1);
    expect(calls).toHaveLength(0);
  });
  it('stale sync guard aborts before any event', async () => {
    const { store } = fakeStore();
    const s = await runMlsAlerts(store, ALL_GATES, { fetchImpl: okFetch([]) as any });
    expect(s.preview.join(' ')).toContain('ABORT');
    expect(s.eventsDetected).toBe(0);
  });
});

describe('source guards', () => {
  const read = (p: string) => readFileSync(p, 'utf8');
  it('alerts code never reads the VOW sold table', () => {
    for (const p of ['lib/mls-alerts.ts', 'lib/mls-alerts-server.ts',
      'app/api/cron/mls-alerts/route.ts', 'app/api/mls-alerts/route.ts',
      'app/api/mls-alerts/unsubscribe/route.ts',
      'supabase/migrations/20261216_phase0_alerts.sql']) {
      expect(read(p)).not.toContain('mls_sold_listings');
    }
  });
  it('cron route requires a bearer secret; migration adds no policies', () => {
    const route = read('app/api/cron/mls-alerts/route.ts');
    expect(route).toContain('CRON_SECRET');
    expect(route).toContain('timingSafeEqual');
    expect(read('supabase/migrations/20261216_phase0_alerts.sql')).not.toMatch(/create policy/i);
  });
  it('old python checker refuses --send (superseded)', () => {
    const py = read('scripts/mls-alerts-check.py');
    expect(py).toContain('SUPERSEDED');
    expect(py).toContain('REFUSED: this checker is superseded');
  });
});
