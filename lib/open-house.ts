// Open house layer (Dec 16 2026 preview).
//
// Feed reality, verified Dec 16 2026 with a bounded IDX read: the PropTx
// AMPRE feed DOES expose a RESO OpenHouse resource (1,233 records, 1,230
// dated today or later, 937 on Sat Dec 19 - Sun Dec 20 2026; fields
// OpenHouseKey, ListingKey, OpenHouseDate, OpenHouseStartTime,
// OpenHouseEndTime, OpenHouseStatus, OpenHouseType, OpenHouseFormat,
// OpenHouseURL). Findle's sync (custom.proptx-idx/bin/mls_sync.py) never
// fetches it and mls_listings has no open-house column, so no open-house
// time exists in Findle's database today. This module is the read side,
// ready for the mls_open_houses table in
// supabase/migrations/20261216_open_houses.sql (NOT applied in preview):
// until that table exists and the sync fills it, every fetch returns
// available=false and the UI shows an honest empty state. No open-house
// date or time is ever invented, estimated or scraped from remarks.
import { createClient } from '@supabase/supabase-js';
import { unstable_cache } from 'next/cache';
import { timedServerFetch } from './supabase';

export type OpenHouse = {
  openHouseKey: string;
  listingKey: string;
  date: string; // YYYY-MM-DD, listing-local (America/Toronto)
  startTime?: string; // HH:MM:SS as provided by the feed
  endTime?: string;
  status?: string;
  type?: string;
  format?: string;
};

/** Saturday/Sunday of the current (or, Mon-Fri, upcoming) weekend, Toronto. */
export function weekendWindow(now: Date = new Date()): { sat: string; sun: string } {
  const toronto = new Date(now.toLocaleString('en-US', { timeZone: 'America/Toronto' }));
  const day = toronto.getDay(); // 0 Sun .. 6 Sat
  const toSat = day === 0 ? -1 : 6 - day;
  const sat = new Date(toronto); sat.setDate(toronto.getDate() + toSat);
  const sun = new Date(sat); sun.setDate(sat.getDate() + 1);
  const iso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { sat: iso(sat), sun: iso(sun) };
}

export function todayToronto(now: Date = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
}

/** "2026-12-19" + "14:00:00" -> "Sat, Dec 19 · 2:00 PM" (no timezone math:
 *  feed times are listing-local wall clock, shown exactly as provided). */
export function openHouseWhen(oh: Pick<OpenHouse, 'date' | 'startTime' | 'endTime'>): string {
  const [y, m, d] = oh.date.split('-').map(Number);
  const label = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-CA', {
    weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC',
  });
  const t = (v?: string) => {
    if (!v) return undefined;
    const [h, min] = v.split(':').map(Number);
    if (!Number.isFinite(h)) return undefined;
    const ap = h >= 12 ? 'PM' : 'AM';
    return `${h % 12 === 0 ? 12 : h % 12}:${String(min || 0).padStart(2, '0')} ${ap}`;
  };
  const start = t(oh.startTime); const end = t(oh.endTime);
  return start ? `${label} · ${start}${end ? `-${end}` : ''}` : label;
}

/** Badge text for a listing card: soonest upcoming open house, or null. */
export function openHouseBadge(list: OpenHouse[], today: string): string | null {
  const upcoming = list.filter((o) => o.date >= today)
    .sort((a, b) => `${a.date}${a.startTime ?? ''}`.localeCompare(`${b.date}${b.startTime ?? ''}`));
  return upcoming.length ? `Open house ${openHouseWhen(upcoming[0])}` : null;
}

/** Weekend route planner: order stops by date then start time; stops with
 *  no stated time go last within their day. Pure ordering only - no travel
 *  time is estimated (no routing data in the feed). */
export function planWeekendRoute<T extends { openHouse: OpenHouse }>(stops: T[]): T[] {
  return [...stops].sort((a, b) =>
    `${a.openHouse.date}${a.openHouse.startTime ?? '99'}`.localeCompare(
      `${b.openHouse.date}${b.openHouse.startTime ?? '99'}`));
}

/** Draft WhatsApp reminder text for Sam to review/send himself. Preview
 *  only: nothing in this codebase sends it. Human WhatsApp sends stay
 *  supervised (Sam approves each message); automated reminders need his
 *  separate go. */
export function whatsappReminderDraft(stops: { address: string; city?: string; openHouse: OpenHouse }[]): string {
  if (!stops.length) return '';
  const lines = planWeekendRoute(stops).map((s, i) =>
    `${i + 1}. ${s.address}${s.city ? `, ${s.city}` : ''} - ${openHouseWhen(s.openHouse)}`);
  return `Hi, a quick reminder about your open house visits this weekend:\n${lines.join('\n')}\nReply here if you would like to change the plan.`;
}

type Row = Record<string, unknown>;
const toOpenHouse = (r: Row): OpenHouse => ({
  openHouseKey: String(r.open_house_key), listingKey: String(r.listing_key),
  date: String(r.open_house_date).slice(0, 10),
  startTime: (r.open_house_start_time as string) ?? undefined,
  endTime: (r.open_house_end_time as string) ?? undefined,
  status: (r.open_house_status as string) ?? undefined,
  type: (r.open_house_type as string) ?? undefined,
  format: (r.open_house_format as string) ?? undefined,
});

export type OpenHouseResult = { available: boolean; rows: OpenHouse[] };

/** Upcoming open houses in [from, to]. available=false when the table is
 *  not synced yet (preview / pre-migration) - callers show the empty
 *  state, never substitute remarks text or sample times. */
export async function fetchOpenHouses(from: string, to: string, listingKeys?: string[]): Promise<OpenHouseResult> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
  if (!url || !key) return { available: false, rows: [] };
  if (listingKeys && listingKeys.length === 0) return { available: true, rows: [] };
  const sb = createClient(url, key, { auth: { persistSession: false }, global: { fetch: timedServerFetch } });
  let q = sb.from('mls_open_houses')
    .select('open_house_key,listing_key,open_house_date,open_house_start_time,open_house_end_time,open_house_status,open_house_type,open_house_format')
    .gte('open_house_date', from).lte('open_house_date', to)
    .order('open_house_date').order('open_house_start_time', { nullsFirst: false })
    .limit(1000);
  if (listingKeys) q = q.in('listing_key', listingKeys);
  const { data, error } = await q;
  if (error) return { available: false, rows: [] };
  return { available: true, rows: (data ?? []).map((r) => toOpenHouse(r as Row)) };
}

/** listingKey -> badge text for the cards on screen (empty until synced).
 * R3 perf: this query used to run sequentially after fetchListings on
 * every /mls + /rentals render — a second Supabase round trip on the
 * first-visitor path. Badge data changes only on the 6h sync, so the
 * result is cached 5 min per exact key set + date window (the default
 * first page is the same key set for every visitor). */
export async function openHouseBadges(listingKeys: string[]): Promise<Record<string, string>> {
  if (!listingKeys.length) return {};
  const today = todayToronto();
  const { sun } = weekendWindow();
  const horizon = sun > today ? sun : today;
  const keys = [...listingKeys].sort();
  const cached = unstable_cache(
    async () => {
      const { rows } = await fetchOpenHouses(today, horizon, keys);
      const byKey = new Map<string, OpenHouse[]>();
      for (const r of rows) byKey.set(r.listingKey, [...(byKey.get(r.listingKey) ?? []), r]);
      const out: Record<string, string> = {};
      for (const [k, list] of byKey) { const b = openHouseBadge(list, today); if (b) out[k] = b; }
      return out;
    },
    ['open-house-badges', today, horizon, keys.join(',')],
    { revalidate: 300 },
  );
  return cached();
}
