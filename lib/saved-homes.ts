// lib/saved-homes.ts — ONE shared saved-home representation (Phase C, §14 L05).
//
// Phase A hydrated ids-only guest saves in My Move, but the three
// surfaces still kept their own shapes: directory favourites are bare
// id strings in `findle_favorites`, AI saves are objects in
// `mymove_saved`, and the account copy lives in `saved_homes` via
// /api/save-home (which canonicalizes UUID forms server-side).
//
// This module is the client-side half of that contract:
//
//   - Canonical identity: a `c21-<uuid>` save and a bare-UUID save of
//     the same project are ONE home (dedupe/merge/remove all compare
//     by the canonical key, never by the raw string).
//   - One record shape everywhere: name, city, image/fallback, status,
//     price basis and a working detail link on every saved item.
//   - A raw id is NEVER the client-facing title: a home whose project
//     is gone renders an honest unavailable state, never `c21-<uuid>`.
//   - Guest saves are device-local: both local keys are kept in sync
//     on every add/remove, so saving on one surface and opening My
//     Move shows the same named project, and removing updates save
//     state across surfaces. Nothing here promises cross-device sync
//     before sign-in — My Move labels guest saves "Saved on this
//     device only".
//
// Storage is injected as a minimal `{getItem,setItem}` so tests can
// pass an in-memory store; components pass `localStorage`.

import { parseProjectId } from './project-resolver';
import { projectUrl } from './project-url';

export const FAVORITES_KEY = 'findle_favorites';
export const SAVED_KEY = 'mymove_saved';
/** Same-tab change signal (storage events only fire in other tabs). */
export const SAVED_CHANGED_EVENT = 'findle:saved-changed';

function notifySavedChanged(): void {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(SAVED_CHANGED_EVENT));
    }
  } catch {}
}

export type MinimalStorage = Pick<Storage, 'getItem' | 'setItem'>;

export interface SavedHomeRecord {
  id: string;
  listing_id: string;
  listing_title: string | null;
  source: string;
  created_at: string;
  /** Hydrated from c21_portal_listings — null when the project is gone. */
  slug?: string | null;
  image_url?: string | null;
  city?: string | null;
  /** Raw selling_status as published. */
  status?: string | null;
  price_text?: string | null;
  /** Human price-basis label, e.g. "Net of HST rebate". Null when unstated. */
  price_basis_label?: string | null;
  /** True when the stored id resolves to no live project row. */
  unavailable?: boolean;
  /** True for a labelled demo sample (never a live project). */
  is_demo?: boolean;
}

/**
 * Canonical key for one saved home: the bare UUID when the id carries
 * one (so `c21-<uuid>` and `<uuid>` are the same home), `slug:<slug>`
 * for slug saves, `demo:<id>` for demo samples, else the raw id.
 */
export function canonicalSavedKey(id: string | null | undefined): string {
  const parsed = parseProjectId(id);
  if (parsed.bareUuid) return `uuid:${parsed.bareUuid}`;
  if (parsed.kind === 'demo') return `demo:${parsed.raw.toLowerCase()}`;
  if (parsed.kind === 'slug' && parsed.slug) return `slug:${parsed.slug}`;
  return `raw:${String(id ?? '').trim()}`;
}

/** Dedupe by canonical identity, keeping the first (richest) record. */
export function dedupeSavedHomes<T extends { listing_id: string }>(homes: T[]): T[] {
  const seen = new Map<string, T>();
  for (const h of homes) {
    const key = canonicalSavedKey(h.listing_id);
    if (!seen.has(key)) seen.set(key, h);
  }
  return [...seen.values()];
}

/**
 * Merge the account copy (server) with this device's guest saves.
 * Server rows win for identity; a guest-only save survives sign-in
 * (it is pushed to the account by My Move); a guest title fills a
 * server row that has none. No home is lost and none is duplicated.
 */
export function mergeSavedHomes<T extends SavedHomeRecord>(server: T[], guest: T[]): T[] {
  const byKey = new Map<string, T>();
  for (const s of server) byKey.set(canonicalSavedKey(s.listing_id), s);
  for (const g of guest) {
    const key = canonicalSavedKey(g.listing_id);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, g);
    } else if (!existing.listing_title && g.listing_title) {
      byKey.set(key, { ...existing, listing_title: g.listing_title });
    }
  }
  return [...byKey.values()];
}

/** Remove by canonical identity — a `c21-` save and a bare-UUID save remove together. */
export function removeSavedHome<T extends { listing_id: string }>(homes: T[], id: string): T[] {
  const key = canonicalSavedKey(id);
  return homes.filter((h) => canonicalSavedKey(h.listing_id) !== key);
}

/**
 * Client-facing title for a saved home. A raw id is NEVER returned as
 * the title: a home with no stored title and no live project renders
 * "Saved home no longer listed" with `unavailable: true`, and the
 * caller shows the removal/recovery options instead of an id string.
 */
export function savedHomeDisplay(home: SavedHomeRecord): { title: string; unavailable: boolean } {
  if (home.listing_title && home.listing_title.trim()) {
    return { title: home.listing_title.trim(), unavailable: Boolean(home.unavailable) };
  }
  if (home.unavailable) return { title: 'Saved home no longer listed', unavailable: true };
  return { title: 'Saved home', unavailable: false };
}

/** Working detail URL for a saved home, or null (demo samples have no project page). */
export function savedHomeDetailUrl(home: SavedHomeRecord): string | null {
  if (home.is_demo) return null;
  if (home.slug) return projectUrl({ slug: home.slug, id: home.listing_id });
  const parsed = parseProjectId(home.listing_id);
  if (parsed.bareUuid) return projectUrl({ slug: null, id: `c21-${parsed.bareUuid}` });
  if (parsed.kind === 'slug' && parsed.slug) return `/projects/${parsed.slug}`;
  return null;
}

// ---------------------------------------------------------------------------
// Local stores (both keys, kept in sync)
// ---------------------------------------------------------------------------

export function readFavoriteIds(store: MinimalStorage): string[] {
  try {
    const ids: unknown = JSON.parse(store.getItem(FAVORITES_KEY) || '[]');
    return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function readSavedRecords(store: MinimalStorage): SavedHomeRecord[] {
  try {
    const rows: unknown = JSON.parse(store.getItem(SAVED_KEY) || '[]');
    return Array.isArray(rows) ? (rows as SavedHomeRecord[]) : [];
  } catch {
    return [];
  }
}

function writeFavoriteIds(store: MinimalStorage, ids: string[]): void {
  try {
    store.setItem(FAVORITES_KEY, JSON.stringify(ids));
  } catch {}
}

function writeSavedRecords(store: MinimalStorage, homes: SavedHomeRecord[]): void {
  try {
    store.setItem(SAVED_KEY, JSON.stringify(homes));
  } catch {}
}

/**
 * All ids currently saved on this device, from BOTH keys, canonicalized.
 * A surface reads this (not one key) to decide its saved state, so a
 * directory save shows as saved in Ask Findle and vice versa.
 */
export function readSavedIds(store: MinimalStorage): Set<string> {
  const ids = new Set<string>();
  for (const id of readFavoriteIds(store)) ids.add(canonicalSavedKey(id));
  for (const h of readSavedRecords(store)) ids.add(canonicalSavedKey(h.listing_id));
  return ids;
}

/**
 * Save one home across both local stores (dedupe by canonical identity).
 * Returns the updated record list.
 */
export function addSavedAcrossStores(store: MinimalStorage, record: SavedHomeRecord): SavedHomeRecord[] {
  const records = dedupeSavedHomes([...readSavedRecords(store), record]);
  writeSavedRecords(store, records);
  writeFavoriteIds(store, records.map((r) => r.listing_id));
  notifySavedChanged();
  return records;
}

/** Remove one home from both local stores (canonical identity). */
export function removeSavedAcrossStores(store: MinimalStorage, id: string): SavedHomeRecord[] {
  const records = removeSavedHome(readSavedRecords(store), id);
  writeSavedRecords(store, records);
  writeFavoriteIds(store, records.map((r) => r.listing_id));
  notifySavedChanged();
  return records;
}
