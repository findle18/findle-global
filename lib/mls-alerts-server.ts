// lib/mls-alerts-server.ts — Phase 0 alerts runner (server only).
//
// One run: load consented active alerts + fresh IDX active listings +
// snapshots, detect new / price-drop / no-longer-active events, and —
// ONLY when every gate is on (lib/mls-alerts.ts alertGateStatus) —
// record events, refresh snapshots, and email due digests via Resend.
//
// With any gate off (the default) the run is a pure dry-run: it reads,
// reports what WOULD happen, writes nothing, sends nothing. The first
// real (gates-on) run seeds snapshots and sends nothing, so existing
// inventory never floods subscribers as "new".
//
// VOW/sold tables are never read here. Gone homes email as a generic
// sign-in line only (see composeAlertEmail).

import {
  alertGateStatus, alertEligible, detectEvents, digestDue, composeAlertEmail,
  type AlertListing, type AlertRow, type AlertSnapshot, type DetectedEvent,
} from './mls-alerts';
import { unsubscribeToken } from './phase1-server';
import { freshnessCutoff } from './mls-freshness';

export interface StoredEvent extends DetectedEvent { id: string }

export interface AlertStore {
  loadAlerts(): Promise<AlertRow[]>;
  loadFreshListings(): Promise<AlertListing[]>;
  loadSnapshots(): Promise<AlertSnapshot[]>;
  loadSuppressedEmails(): Promise<Set<string>>;
  /** Insert events ignoring dedupe conflicts; return all unsent events for the alerts. */
  recordEvents(events: DetectedEvent[]): Promise<void>;
  loadUnsentEvents(alertIds: string[]): Promise<StoredEvent[]>;
  markEventsSent(ids: string[], atIso: string): Promise<void>;
  refreshSnapshots(fresh: AlertListing[]): Promise<void>;
  markAlertSent(alertId: string, atIso: string): Promise<void>;
  touchAlertsChecked(atIso: string): Promise<void>;
}

export interface AlertRunSummary {
  mode: 'dry-run' | 'send';
  seeding: boolean;
  blockers: string[];
  alerts: number;
  eligible: number;
  skipped: Record<string, number>;
  listings: number;
  snapshots: number;
  eventsDetected: number;
  emailsSent: number;
  emailsFailed: number;
  deferredDaily: number;
  /** Dry-run preview lines (no email addresses — counts + types only). */
  preview: string[];
}

const SITE = 'https://www.findle.global';
const MIN_FRESH_LISTINGS = 1000; // stale-sync guard, same as the old checker

export async function runMlsAlerts(
  store: AlertStore,
  env: Record<string, string | undefined> = process.env,
  deps: { fetchImpl?: typeof fetch; now?: number; forceDryRun?: boolean; minFreshListings?: number } = {},
): Promise<AlertRunSummary> {
  const now = deps.now ?? Date.now();
  const gates = alertGateStatus(env);
  const dryRun = deps.forceDryRun === true || !gates.sendingEnabled;
  const summary: AlertRunSummary = {
    mode: dryRun ? 'dry-run' : 'send', seeding: false,
    blockers: gates.blockers, alerts: 0, eligible: 0, skipped: {},
    listings: 0, snapshots: 0, eventsDetected: 0,
    emailsSent: 0, emailsFailed: 0, deferredDaily: 0, preview: [],
  };

  const [alerts, fresh, snapshotRows, suppressed] = await Promise.all([
    store.loadAlerts(), store.loadFreshListings(),
    store.loadSnapshots(), store.loadSuppressedEmails(),
  ]);
  summary.alerts = alerts.length;
  summary.listings = fresh.length;
  summary.snapshots = snapshotRows.length;

  const minFresh = deps.minFreshListings ?? MIN_FRESH_LISTINGS;
  if (fresh.length < minFresh) {
    summary.preview.push(`ABORT: only ${fresh.length} fresh active listings (< ${minFresh}) — sync may be stale; no events generated.`);
    return summary;
  }

  summary.seeding = snapshotRows.length === 0;
  const snapshots = new Map(snapshotRows.map((s) => [s.listing_key, s]));

  const eligible: AlertRow[] = [];
  for (const a of alerts) {
    const v = alertEligible(a, suppressed);
    if (v.ok) eligible.push(a);
    else summary.skipped[v.reason] = (summary.skipped[v.reason] || 0) + 1;
  }
  summary.eligible = eligible.length;

  const detected: DetectedEvent[] = [];
  if (!summary.seeding) {
    for (const a of eligible) detected.push(...detectEvents(a, fresh, snapshots));
  }
  summary.eventsDetected = detected.length;
  for (const ev of detected.slice(0, 20)) {
    summary.preview.push(`${ev.type}: alert ${ev.alertId.slice(0, 8)}… listing ${ev.type === 'status' ? '(gone, detail withheld)' : ev.listingKey}`);
  }
  if (summary.seeding) {
    summary.preview.push('Seeding run: snapshots would be created from current inventory; no events, no emails.');
  }

  if (dryRun) {
    summary.preview.push('DRY-RUN: nothing written, nothing sent.');
    return summary;
  }

  // ---- real run (every gate on) ----
  const atIso = new Date(now).toISOString();
  if (detected.length) await store.recordEvents(detected);
  await store.refreshSnapshots(fresh);
  await store.touchAlertsChecked(atIso);
  if (summary.seeding) return summary;

  const due = eligible.filter((a) => {
    if (digestDue(a, now)) return true;
    summary.deferredDaily += 1;
    return false;
  });
  const unsent = await store.loadUnsentEvents(due.map((a) => a.id));
  const byAlert = new Map<string, StoredEvent[]>();
  for (const ev of unsent) {
    const arr = byAlert.get(ev.alertId) || [];
    arr.push(ev);
    byAlert.set(ev.alertId, arr);
  }

  const fetchImpl = deps.fetchImpl ?? fetch;
  for (const alert of due) {
    const events = byAlert.get(alert.id);
    if (!events?.length) continue;
    // Send-time re-check: consent/status/suppression may have changed
    // since load (unsubscribe during the run must win).
    const [freshAlerts, freshSuppressed] = await Promise.all([
      store.loadAlerts(), store.loadSuppressedEmails(),
    ]);
    const current = freshAlerts.find((a) => a.id === alert.id);
    if (!current || !alertEligible(current, freshSuppressed).ok) {
      summary.skipped.send_time_recheck = (summary.skipped.send_time_recheck || 0) + 1;
      continue;
    }
    const unsubscribeUrl =
      `${SITE}/api/mls-alerts/unsubscribe?id=${encodeURIComponent(alert.id)}&token=${unsubscribeToken(alert.id)}`;
    const mail = composeAlertEmail({
      alert: current, events, siteUrl: SITE,
      caslMailingAddress: env.MKT_CASL_MAILING_ADDRESS!.trim(),
      unsubscribeUrl,
    });
    try {
      const res = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
          // Same unsent batch re-run can never double-send via provider.
          'Idempotency-Key': `mls-alert:${alert.id}:${events.map((e) => e.id).join(',')}`.slice(0, 256),
        },
        body: JSON.stringify({
          from: 'Findle <connect@findle.global>',
          reply_to: 'connect@findle.global',
          to: [current.email], subject: mail.subject,
          text: mail.text, html: mail.html, headers: mail.headers,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`Resend responded ${res.status}`);
      await store.markEventsSent(events.map((e) => e.id), atIso);
      await store.markAlertSent(alert.id, atIso);
      summary.emailsSent += 1;
    } catch {
      // Events stay unsent and retry next run; nothing is marked sent.
      summary.emailsFailed += 1;
    }
  }
  return summary;
}

// ------------------------------------------------------- Supabase adapter
type Db = any; // Supabase service-role client (server only)

async function pageAll<T>(fetchPage: (from: number, to: number) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const rows = await fetchPage(from, from + PAGE - 1);
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

export function supabaseAlertStore(db: Db): AlertStore {
  return {
    async loadAlerts() {
      const { data } = await db.from('mls_saved_search_alerts')
        .select('*').eq('status', 'active').eq('consent', true).limit(5000);
      return (data || []) as AlertRow[];
    },
    async loadFreshListings() {
      // IDX active only — the VOW sold table is never read here.
      // Freshness via sync state (changed-rows-only sync); per-row
      // synced_at cutoff only as fallback when state is stale/missing.
      const cutoff = await freshnessCutoff(db, ['sale', 'rental']);
      return pageAll(async (from, to) => {
        let q = db.from('mls_listings')
          .select('listing_key,listing_kind,list_price,city,address,beds,property_sub_type,status,list_office_name')
          .eq('status', 'Active');
        if (cutoff) q = q.gte('synced_at', cutoff);
        const { data } = await q.order('listing_key').range(from, to);
        return (data || []) as AlertListing[];
      });
    },
    async loadSnapshots() {
      return pageAll(async (from, to) => {
        // select * tolerates pre-migration snapshots (no beds/type yet).
        const { data } = await db.from('mls_alert_snapshots')
          .select('*').order('listing_key').range(from, to);
        return (data || []) as AlertSnapshot[];
      });
    },
    async loadSuppressedEmails() {
      const { data } = await db.from('crm_mkt_suppressions')
        .select('name,payload').eq('status', 'active').limit(5000);
      const set = new Set<string>();
      for (const r of data || []) {
        const e = (r.payload?.email || r.name || '').toString().trim().toLowerCase();
        if (e.includes('@')) set.add(e);
      }
      // Phase 4: unified global email suppressions also stop alerts.
      // Scoped alert:<id> opt-outs are handled per-alert, not here.
      try {
        const { data: uni } = await db.from('email_suppressions')
          .select('email,channel,scope').eq('scope', 'global').limit(5000);
        for (const r of uni || []) {
          if ((r.channel === 'email' || r.channel === 'finance') && r.email) set.add(String(r.email).trim().toLowerCase());
        }
      } catch { /* mirror above still gates */ }
      return set;
    },
    async recordEvents(events) {
      const rows = events.map((ev) => ({
        alert_id: ev.alertId, listing_key: ev.listingKey, event_type: ev.type,
        old_price: ev.oldPrice, new_price: ev.newPrice,
        old_status: ev.type === 'status' ? 'Active' : null,
        new_status: ev.type === 'status' ? 'No longer active' : 'Active',
        dedupe_key: ev.dedupeKey, payload: ev.display,
      }));
      for (let i = 0; i < rows.length; i += 500) {
        const chunk = rows.slice(i, i + 500);
        const { error } = await db.from('mls_alert_events')
          .upsert(chunk, { onConflict: 'dedupe_key', ignoreDuplicates: true });
        if (error) {
          // Pre-migration fallback: payload column may not exist yet.
          const stripped = chunk.map(({ payload: _payload, ...rest }) => rest);
          await db.from('mls_alert_events')
            .upsert(stripped, { onConflict: 'dedupe_key', ignoreDuplicates: true });
        }
      }
    },
    async loadUnsentEvents(alertIds) {
      if (!alertIds.length) return [];
      const { data } = await db.from('mls_alert_events')
        .select('*').in('alert_id', alertIds).is('sent_at', null)
        .order('created_at', { ascending: true }).limit(5000);
      return (data || []).map((r: any) => ({
        id: r.id, alertId: r.alert_id, listingKey: r.listing_key,
        type: r.event_type, oldPrice: r.old_price != null ? Number(r.old_price) : null,
        newPrice: r.new_price != null ? Number(r.new_price) : null,
        // Status events never carry display detail, even if a legacy row
        // somehow stored some.
        display: r.event_type === 'status' ? {} : (r.payload || {}),
        dedupeKey: r.dedupe_key,
      })) as StoredEvent[];
    },
    async markEventsSent(ids, atIso) {
      await db.from('mls_alert_events').update({ sent_at: atIso }).in('id', ids);
    },
    async refreshSnapshots(fresh) {
      const rows = fresh.map((l) => ({
        listing_key: l.listing_key, listing_kind: l.listing_kind || 'sale',
        list_price: l.list_price, status: l.status || 'Active', city: l.city,
        beds: l.beds, property_sub_type: l.property_sub_type,
        updated_at: new Date().toISOString(),
      }));
      for (let i = 0; i < rows.length; i += 500) {
        const chunk = rows.slice(i, i + 500);
        const { error } = await db.from('mls_alert_snapshots')
          .upsert(chunk, { onConflict: 'listing_key' });
        if (error) {
          const stripped = chunk.map(({ beds: _beds, property_sub_type: _sub, ...rest }) => rest);
          await db.from('mls_alert_snapshots').upsert(stripped, { onConflict: 'listing_key' });
        }
      }
      // Anything previously Active but absent from the fresh feed is gone.
      const { data: active } = await db.from('mls_alert_snapshots')
        .select('listing_key').eq('status', 'Active').limit(20000);
      const freshKeys = new Set(fresh.map((l) => l.listing_key));
      const gone = (active || []).map((r: any) => r.listing_key).filter((k: string) => !freshKeys.has(k));
      for (let i = 0; i < gone.length; i += 500) {
        await db.from('mls_alert_snapshots')
          .update({ status: 'No longer active', updated_at: new Date().toISOString() })
          .in('listing_key', gone.slice(i, i + 500));
      }
    },
    async markAlertSent(alertId, atIso) {
      // Best-effort: last_sent_at arrives with the Phase 0 migration.
      await db.from('mls_saved_search_alerts')
        .update({ last_sent_at: atIso }).eq('id', alertId).then(() => {}, () => {});
    },
    async touchAlertsChecked(atIso) {
      await db.from('mls_saved_search_alerts')
        .update({ last_checked_at: atIso }).eq('status', 'active').eq('consent', true);
    },
  };
}
