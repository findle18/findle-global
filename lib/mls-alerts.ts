// lib/mls-alerts.ts — Phase 0 (Dec 16, 2026): MLS saved-search alerts,
// sending-ready but GATED OFF by default.
//
// Pure logic only (matching, event detection, gates, email compose).
// The runner is lib/mls-alerts-server.ts; the cron route is
// app/api/cron/mls-alerts/route.ts.
//
// Hard rules:
// - Sending requires ALERTS_SENDING_ENABLED=true (Sam's explicit alerts
//   switch) AND the existing marketing gates. Any gate off = dry-run:
//   nothing is written, nothing is sent.
// - IDX active listings only. VOW/sold data is NEVER read and NEVER
//   emailed: a home that leaves the active feed produces only a generic
//   "no longer active — sign in" line (no address, price, or listing key).
// - Consent + unsubscribe + suppression are re-checked at send time.
// - Spam/synthetic addresses are silent: skipped, never emailed, and
//   never notified about.
// - Price alerts are drops only (strict decrease). Price increases and
//   unchanged listings never generate an event.

import type { MlsAlertFilters } from './phase1';
import { isSyntheticEmail } from './crm-marketing-automation';

export type AlertFrequency = 'instant' | 'daily';
export const ALERT_FREQUENCIES: AlertFrequency[] = ['instant', 'daily'];
export const DEFAULT_FREQUENCY: AlertFrequency = 'daily';

export function normalizeFrequency(raw: unknown): AlertFrequency {
  return raw === 'instant' ? 'instant' : 'daily';
}

/** Frequency may live on the row (post-migration) or inside filters jsonb. */
export function alertFrequency(row: {
  frequency?: string | null;
  filters?: { frequency?: unknown } | null;
}): AlertFrequency {
  return normalizeFrequency(row.frequency ?? row.filters?.frequency);
}

// ------------------------------------------------------------------ gates
export interface AlertGateStatus {
  /** True only when every gate is on; otherwise the runner is dry-run. */
  sendingEnabled: boolean;
  blockers: string[];
}

export function alertGateStatus(env: Record<string, string | undefined>): AlertGateStatus {
  const blockers: string[] = [];
  if (env.ALERTS_SENDING_ENABLED !== 'true') {
    blockers.push('ALERTS_SENDING_ENABLED is off (default) — Sam has not switched alerts ON');
  }
  if (env.MKT_AUTOMATION_ENABLED !== 'true') blockers.push('MKT_AUTOMATION_ENABLED is off (default)');
  if (env.MKT_EMAIL_ENABLED !== 'true') blockers.push('MKT_EMAIL_ENABLED is off (default)');
  if (!env.MKT_CASL_MAILING_ADDRESS?.trim()) blockers.push('MKT_CASL_MAILING_ADDRESS not set (CASL footer incomplete)');
  if (!env.RESEND_API_KEY) blockers.push('RESEND_API_KEY not configured');
  return { sendingEnabled: blockers.length === 0, blockers };
}

// --------------------------------------------------------------- listings
export interface AlertListing {
  listing_key: string;
  listing_kind?: string | null;
  list_price?: number | string | null;
  city?: string | null;
  address?: string | null;
  beds?: number | null;
  property_sub_type?: string | null;
  status?: string | null;
  list_office_name?: string | null;
}

export interface AlertSnapshot {
  listing_key: string;
  listing_kind?: string | null;
  list_price?: number | string | null;
  status?: string | null;
  city?: string | null;
  beds?: number | null;
  property_sub_type?: string | null;
}

export interface AlertRow {
  id: string;
  email: string;
  filters: MlsAlertFilters & { frequency?: string };
  consent: boolean;
  status: string;
  frequency?: string | null;
  last_sent_at?: string | null;
  created_at?: string | null;
}

const priceOf = (v: number | string | null | undefined): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Does one active IDX listing match one saved search? Unknown never matches an active filter. */
export function matchesAlertFilters(
  l: AlertListing | AlertSnapshot,
  f: MlsAlertFilters,
): boolean {
  if ((l.listing_kind || 'sale') !== f.kind) return false;
  if (f.city && (l.city || '').trim().toLowerCase() !== f.city.trim().toLowerCase()) return false;
  if (f.minPrice != null || f.maxPrice != null) {
    const p = priceOf(l.list_price);
    if (p == null) return false;
    if (f.minPrice != null && p < f.minPrice) return false;
    if (f.maxPrice != null && p > f.maxPrice) return false;
  }
  if (f.minBeds != null && (l.beds == null || l.beds < f.minBeds)) return false;
  if (f.homeType) {
    const sub = (l.property_sub_type || '').toLowerCase();
    if (!sub.includes(f.homeType.trim().toLowerCase())) return false;
  }
  return true;
}

// ----------------------------------------------------------------- events
export type AlertEventType = 'new' | 'price' | 'status';

export interface DetectedEvent {
  alertId: string;
  listingKey: string;
  type: AlertEventType;
  oldPrice: number | null;
  newPrice: number | null;
  /** Email-safe display payload. For 'status' (gone) this is deliberately
   *  empty of address/price/key detail — VOW rule. */
  display: {
    address?: string;
    city?: string;
    price?: number;
    brokerage?: string;
    href?: string;
  };
  dedupeKey: string;
}

export const MAX_EVENTS_PER_ALERT_PER_RUN = 50;
export const MAX_ITEMS_PER_EMAIL = 20;

function dedupe(alertId: string, key: string, type: string, oldP: number | null, newP: number | null): string {
  // Deterministic; the DB unique index on dedupe_key makes re-runs idempotent.
  return `${alertId}:${key}:${type}:${oldP ?? ''}:${newP ?? ''}`;
}

/**
 * Detect events for one alert against the fresh active feed + snapshots.
 * - new: matching listing absent from snapshots (existing inventory was
 *   seeded, so it never floods as "new").
 * - price: matching listing whose price strictly dropped vs snapshot.
 * - status: snapshot listing that matched and is no longer in the fresh
 *   active feed. Display payload carries NO identifying detail.
 */
export function detectEvents(
  alert: AlertRow,
  fresh: AlertListing[],
  snapshots: Map<string, AlertSnapshot>,
): DetectedEvent[] {
  const f = alert.filters;
  const events: DetectedEvent[] = [];
  const freshKeys = new Set<string>();

  for (const l of fresh) {
    freshKeys.add(l.listing_key);
    if (!matchesAlertFilters(l, f)) continue;
    const snap = snapshots.get(l.listing_key);
    const newPrice = priceOf(l.list_price);
    const display = {
      address: l.address || undefined,
      city: l.city || undefined,
      price: newPrice ?? undefined,
      brokerage: l.list_office_name || undefined,
      href: `/mls/${encodeURIComponent(l.listing_key)}`,
    };
    if (!snap) {
      events.push({
        alertId: alert.id, listingKey: l.listing_key, type: 'new',
        oldPrice: null, newPrice, display,
        dedupeKey: dedupe(alert.id, l.listing_key, 'new', null, newPrice),
      });
    } else {
      const oldPrice = priceOf(snap.list_price);
      if (oldPrice != null && newPrice != null && newPrice < oldPrice) {
        events.push({
          alertId: alert.id, listingKey: l.listing_key, type: 'price',
          oldPrice, newPrice, display,
          dedupeKey: dedupe(alert.id, l.listing_key, 'price', oldPrice, newPrice),
        });
      }
    }
    if (events.length >= MAX_EVENTS_PER_ALERT_PER_RUN) return events;
  }

  for (const snap of snapshots.values()) {
    if (freshKeys.has(snap.listing_key)) continue;
    if ((snap.status || 'Active') !== 'Active') continue;
    // Snapshot must carry enough fields to prove it matched; legacy
    // snapshots without beds/type only match filters that don't need them
    // (matchesAlertFilters fails closed on unknown beds/type).
    if (!matchesAlertFilters(snap, f)) continue;
    events.push({
      alertId: alert.id, listingKey: snap.listing_key, type: 'status',
      oldPrice: null, newPrice: null,
      display: {}, // VOW: no address, price, brokerage, or key in email
      dedupeKey: dedupe(alert.id, snap.listing_key, 'status', null, null),
    });
    if (events.length >= MAX_EVENTS_PER_ALERT_PER_RUN) break;
  }
  return events;
}

// ------------------------------------------------------- consent / spam
/** Extreme random-token local parts (bot signups). Deliberately narrow so
 *  real addresses are never silently dropped. */
export function isLikelySpamEmail(email: string): boolean {
  const e = (email || '').trim().toLowerCase();
  if (!e.includes('@')) return true;
  if (isSyntheticEmail(e)) return true;
  const local = e.split('@')[0].replace(/[._+-]/g, '');
  if (local.length >= 18 && !/[aeiou]/.test(local)) return true;
  if (local.length >= 14 && (local.match(/\d/g) || []).length / local.length > 0.6) return true;
  return false;
}

export function alertEligible(
  alert: AlertRow,
  suppressedEmails: Set<string>,
): { ok: boolean; reason: string } {
  if (alert.status !== 'active') return { ok: false, reason: 'not_active' };
  if (alert.consent !== true) return { ok: false, reason: 'no_consent' };
  const email = (alert.email || '').trim().toLowerCase();
  if (!email || isLikelySpamEmail(email)) return { ok: false, reason: 'spam_silent' };
  if (suppressedEmails.has(email)) return { ok: false, reason: 'suppressed' };
  return { ok: true, reason: 'ok' };
}

/** Instant = due every run (cron cadence + MLS sync cadence bound it).
 *  Daily = one digest per ~20h, so a daily subscriber is never emailed
 *  twice in a day even if the cron runs often. */
export function digestDue(alert: AlertRow, now = Date.now()): boolean {
  if (alertFrequency(alert) === 'instant') return true;
  if (!alert.last_sent_at) return true;
  const t = Date.parse(alert.last_sent_at);
  return !Number.isFinite(t) || now - t >= 20 * 3600_000;
}

// ------------------------------------------------------------------ email
const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = (n: number) => `$${Math.round(n).toLocaleString('en-CA')}`;

export function filterSummary(f: MlsAlertFilters): string {
  const parts = [f.kind === 'rental' ? 'For rent' : 'For sale'];
  if (f.city) parts.push(f.city);
  if (f.minPrice != null) parts.push(`from ${money(f.minPrice)}`);
  if (f.maxPrice != null) parts.push(`up to ${money(f.maxPrice)}`);
  if (f.minBeds != null) parts.push(`${f.minBeds}+ beds`);
  if (f.homeType) parts.push(f.homeType);
  return parts.join(' · ');
}

export interface ComposedAlertEmail {
  subject: string;
  text: string;
  html: string;
  headers: Record<string, string>;
}

export function composeAlertEmail(opts: {
  alert: AlertRow;
  events: DetectedEvent[];
  siteUrl: string;
  caslMailingAddress: string;
  unsubscribeUrl: string;
}): ComposedAlertEmail {
  const { alert, siteUrl, caslMailingAddress, unsubscribeUrl } = opts;
  const items = opts.events.slice(0, MAX_ITEMS_PER_EMAIL);
  const extra = opts.events.length - items.length;
  const freq = alertFrequency(alert);
  const lines: string[] = [];
  const htmlItems: string[] = [];

  for (const ev of items) {
    if (ev.type === 'status') {
      // Login-link only. No address/price/key — sold data is VOW-only.
      lines.push(`- A home matching your search is no longer active. Sign in to see its status and, where available, members-only sold history: ${siteUrl}/sign-in?next=/my-portal`);
      htmlItems.push(`<li>A home matching your search is no longer active. <a href="${siteUrl}/sign-in?next=/my-portal">Sign in</a> to see its status and, where available, members-only sold history.</li>`);
      continue;
    }
    const d = ev.display;
    const label = ev.type === 'new' ? 'New listing' : 'Price drop';
    const where = [d.address, d.city].filter(Boolean).join(', ') || 'Matching home';
    const price = d.price != null
      ? (ev.type === 'price' && ev.oldPrice != null
          ? `${money(ev.oldPrice)} → ${money(d.price)}`
          : money(d.price))
      : 'Price on listing page';
    const brokerage = d.brokerage ? ` · Listed by ${d.brokerage}` : '';
    const href = d.href ? `${siteUrl}${d.href}` : siteUrl;
    lines.push(`- ${label}: ${where} — ${price}${brokerage}\n  ${href}`);
    htmlItems.push(`<li><b>${esc(label)}:</b> <a href="${esc(href)}">${esc(where)}</a> — ${esc(price)}${esc(brokerage)}</li>`);
  }
  if (extra > 0) {
    lines.push(`- …and ${extra} more matching change${extra === 1 ? '' : 's'} on Findle.`);
    htmlItems.push(`<li>…and ${extra} more matching change${extra === 1 ? '' : 's'} on Findle.</li>`);
  }

  const subject = freq === 'daily'
    ? `Findle daily alert: ${opts.events.length} change${opts.events.length === 1 ? '' : 's'} for ${filterSummary(alert.filters)}`
    : `Findle alert: ${opts.events.length} new match${opts.events.length === 1 ? '' : 'es'} for ${filterSummary(alert.filters)}`;

  const footerText = [
    '—',
    'You are receiving this because you asked Findle for MLS® saved-search alerts matching these filters.',
    'Operated by Sam Sharma, REALTOR®, Century 21 Property Zone Realty Inc., Brokerage. MLS® data under approved IDX agreement, personal non-commercial use; deemed reliable, not guaranteed. Sold prices are members-only (VOW) and are never emailed.',
    `Findle · ${caslMailingAddress}`,
    `Unsubscribe: ${unsubscribeUrl}`,
    `Manage alerts: ${siteUrl}/my-portal`,
  ].join('\n');

  const text = [
    `Your Findle saved-search alert (${filterSummary(alert.filters)}):`,
    '',
    ...lines,
    '',
    footerText,
  ].join('\n');

  const html = `<div style="font-family:Calibri,Arial,sans-serif;color:#060d36;line-height:1.6">
<p>Your Findle saved-search alert (${esc(filterSummary(alert.filters))}):</p>
<ul>${htmlItems.join('')}</ul>
<hr style="border:none;border-top:1px solid #dbe4ee;margin:24px 0 12px">
<p style="font-size:12px;color:#5B6B8C">You are receiving this because you asked Findle for MLS® saved-search alerts matching these filters.<br>
Operated by Sam Sharma, REALTOR®, Century 21 Property Zone Realty Inc., Brokerage. MLS® data under approved IDX agreement, personal non-commercial use; deemed reliable, not guaranteed. Sold prices are members-only (VOW) and are never emailed.<br>
Findle · ${esc(caslMailingAddress)}<br>
<a href="${esc(unsubscribeUrl)}">Unsubscribe</a> · <a href="${siteUrl}/my-portal">Manage alerts</a></p>
</div>`;

  return {
    subject, text, html,
    headers: {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  };
}
