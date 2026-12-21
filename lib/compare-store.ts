// lib/compare-store.ts — ONE compare selection store (F02, Dec 3, 2026).
//
// Before this, three disconnected stores existed: the directory wrote
// {id,title} entries to 'fw-np-compare', ask/detail/tool surfaces wrote
// id strings to 'findle_compare' (deposit-search wrote {id,title}
// objects to the same key), and /compare read only ?ids=/?share= — so
// directory selections dead-ended at a bar with no Open link and a bare
// /compare said "Nothing to compare yet".
//
// Canonical store: 'findle_compare', a JSON array of {id, title}
// entries (title null when the adding surface did not know it), ids
// normalized to the canonical route id (c21-<uuid>) when the input
// carries a UUID; slugs stay slugs until the resolver looks them up.
// Every reader goes through loadCompareEntries(), which also reads the
// legacy 'fw-np-compare' key and the legacy string-array form of
// 'findle_compare', merges them (canonical first, deduped by project
// identity, cap 3), rewrites the canonical key, and removes the legacy
// key — a one-time migration, never a second live store.

import { COMPARE_MAX, parseProjectId } from './project-resolver';

export const COMPARE_STORE_KEY = 'findle_compare';
export const COMPARE_LEGACY_KEY = 'fw-np-compare';
/** Same-tab change signal (the `storage` event only fires in OTHER
 *  tabs): every write dispatches this so a persistent tray and the
 *  surface that just added a home stay in sync without a refresh. */
export const COMPARE_CHANGED_EVENT = 'findle:compare-changed';
export { COMPARE_MAX };

export interface CompareEntry {
  /** Canonical route id (c21-<uuid>) or slug, as normalized. */
  id: string;
  /** Project title when the adding surface knew it, else null. */
  title: string | null;
}

export interface CompareStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function defaultStorage(): CompareStorage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** Identity key for dedupe: bare UUID when known, else the id itself. */
export function compareEntryKey(id: string): string {
  const parsed = parseProjectId(id);
  return parsed.bareUuid ?? parsed.slug ?? id.trim().toLowerCase();
}

/** Normalize one raw id to its canonical form, or null when unusable. */
function normalizeEntryId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const parsed = parseProjectId(raw);
  if (parsed.kind === 'unknown' || parsed.kind === 'demo') return null;
  return parsed.canonicalRouteId ?? parsed.slug ?? null;
}

/**
 * Parse a stored value in any historical form: id strings, {id,title}
 * objects, or a mix. Invalid/demo entries are dropped, duplicates
 * collapse by project identity (a known title fills a missing one),
 * and the result is capped at COMPARE_MAX.
 */
export function parseCompareEntries(raw: unknown): CompareEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: CompareEntry[] = [];
  const byKey = new Map<string, CompareEntry>();
  for (const item of raw) {
    let idRaw: unknown;
    let title: string | null = null;
    if (typeof item === 'string') {
      idRaw = item;
    } else if (item && typeof item === 'object') {
      idRaw = (item as { id?: unknown }).id;
      const t = (item as { title?: unknown }).title;
      title = typeof t === 'string' && t.trim() ? t.trim() : null;
    } else {
      continue;
    }
    const id = normalizeEntryId(idRaw);
    if (!id) continue;
    const key = compareEntryKey(id);
    const existing = byKey.get(key);
    if (existing) {
      if (!existing.title && title) existing.title = title;
      continue;
    }
    if (out.length >= COMPARE_MAX) continue;
    const entry: CompareEntry = { id, title };
    byKey.set(key, entry);
    out.push(entry);
  }
  return out;
}

/**
 * Merge canonical + legacy entries: canonical order first, legacy
 * entries fill remaining slots, titles backfill. Pure.
 */
export function mergeCompareEntries(
  canonical: CompareEntry[],
  legacy: CompareEntry[],
): CompareEntry[] {
  return parseCompareEntries([...canonical, ...legacy]);
}

function readKey(
  storage: CompareStorage,
  key: string,
): { entries: CompareEntry[]; present: boolean; raw: string | null } {
  try {
    const raw = storage.getItem(key);
    if (raw === null) return { entries: [], present: false, raw: null };
    return { entries: parseCompareEntries(JSON.parse(raw)), present: true, raw };
  } catch {
    return { entries: [], present: false, raw: null };
  }
}

/** Persist without signalling. Migration-on-load uses this: a load must
 *  NEVER dispatch COMPARE_CHANGED_EVENT, because every tray/decision
 *  listener answers that event by loading again — load → write →
 *  dispatch → load recursed synchronously to a RangeError (Maximum
 *  call stack) for any visitor with a stored selection (QA Dec 18,
 *  bundle 8371: loadCompareEntries → writeCompareEntries → sync). */
function persistCompareEntries(clean: CompareEntry[], store: CompareStorage): void {
  try {
    if (clean.length) store.setItem(COMPARE_STORE_KEY, JSON.stringify(clean));
    else store.removeItem(COMPARE_STORE_KEY);
    store.removeItem(COMPARE_LEGACY_KEY);
  } catch {
    // Storage may be unavailable; in-memory state still works.
  }
}

/**
 * Load the selection, migrating legacy forms into the canonical key.
 * Storage failures degrade to an empty selection — compare state is a
 * convenience, never a hard dependency. The migration rewrite is
 * silent (no change event) and only happens when the stored form
 * actually changes, so loading an already-canonical selection is a
 * pure read.
 */
export function loadCompareEntries(storage?: CompareStorage | null): CompareEntry[] {
  const store = storage ?? defaultStorage();
  if (!store) return [];
  const canonical = readKey(store, COMPARE_STORE_KEY);
  const legacy = readKey(store, COMPARE_LEGACY_KEY);
  const merged = mergeCompareEntries(canonical.entries, legacy.entries);
  const serialized = merged.length ? JSON.stringify(merged) : null;
  if (legacy.present || (canonical.present && canonical.raw !== serialized)) {
    persistCompareEntries(merged, store);
  }
  return merged;
}

export function writeCompareEntries(
  entries: CompareEntry[],
  storage?: CompareStorage | null,
): CompareEntry[] {
  const clean = parseCompareEntries(entries);
  const store = storage ?? defaultStorage();
  if (store) persistCompareEntries(clean, store);
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(COMPARE_CHANGED_EVENT));
    }
  } catch {
    // A missing event bus never breaks the write itself.
  }
  return clean;
}

export function clearCompareEntries(storage?: CompareStorage | null): void {
  writeCompareEntries([], storage);
}

/** Toggle one project in/out. Adding past the cap is a no-op. Pure. */
export function toggleCompareEntry(
  entries: CompareEntry[],
  entry: { id: string; title?: string | null },
): CompareEntry[] {
  const id = normalizeEntryId(entry.id);
  if (!id) return parseCompareEntries(entries);
  const key = compareEntryKey(id);
  const current = parseCompareEntries(entries);
  if (current.some((e) => compareEntryKey(e.id) === key)) {
    return current.filter((e) => compareEntryKey(e.id) !== key);
  }
  if (current.length >= COMPARE_MAX) return current;
  return [...current, { id, title: entry.title?.trim() || null }];
}

/**
 * Add one project at the front (detail-page behaviour: the project you
 * just tapped leads the comparison), capped. Reports whether it was
 * already selected. Pure.
 *
 * NEVER evicts: when the tray already holds COMPARE_MAX other homes,
 * the selection is returned unchanged with `full: true` — the caller
 * must say so / offer an explicit replace. (The old slice(0, MAX)
 * silently dropped the last home, so adding a 4th project overwrote
 * an existing selection without the buyer choosing that.)
 */
export function addCompareEntryFront(
  entries: CompareEntry[],
  entry: { id: string; title?: string | null },
): { entries: CompareEntry[]; duplicate: boolean; full: boolean } {
  const id = normalizeEntryId(entry.id);
  const current = parseCompareEntries(entries);
  if (!id) return { entries: current, duplicate: false, full: false };
  const key = compareEntryKey(id);
  const existing = current.find((e) => compareEntryKey(e.id) === key);
  if (existing) {
    const rest = current.filter((e) => compareEntryKey(e.id) !== key);
    return {
      entries: [{ id, title: entry.title?.trim() || existing.title }, ...rest],
      duplicate: true,
      full: false,
    };
  }
  if (current.length >= COMPARE_MAX) {
    return { entries: current, duplicate: false, full: true };
  }
  return {
    entries: [{ id, title: entry.title?.trim() || null }, ...current],
    duplicate: false,
    full: false,
  };
}

/**
 * Merge incoming ids (e.g. a FindleGPT card's single-id
 * `/compare?ids=<one>` link) INTO the existing selection. Existing
 * homes always keep their slots; incoming homes only fill free slots
 * up to COMPARE_MAX. An add can therefore never overwrite or evict a
 * home the buyer already selected. Pure.
 */
export function mergeCompareSelection(
  existing: CompareEntry[],
  incoming: CompareEntry[],
): { entries: CompareEntry[]; added: CompareEntry[]; skipped: CompareEntry[] } {
  const current = parseCompareEntries(existing);
  const seen = new Set(current.map((e) => compareEntryKey(e.id)));
  const added: CompareEntry[] = [];
  const skipped: CompareEntry[] = [];
  for (const raw of incoming) {
    const id = normalizeEntryId(raw?.id);
    if (!id) continue;
    const entry: CompareEntry = { id, title: raw.title?.trim() || null };
    const key = compareEntryKey(entry.id);
    if (seen.has(key)) continue;
    if (current.length + added.length >= COMPARE_MAX) {
      skipped.push(entry);
      continue;
    }
    seen.add(key);
    added.push(entry);
  }
  return { entries: [...current, ...added], added, skipped };
}

/** Explicit in-compare replace: swap ONE named outgoing home for the
 *  incoming one, preserving order and the cap. Never a silent
 *  overwrite — a missing outgoing home, a duplicate incoming home, or
 *  an unusable id returns the selection unchanged with replaced:false
 *  so the caller can say so. Pure. */
export function replaceCompareEntry(
  entries: CompareEntry[],
  outgoingId: string,
  incoming: { id: string; title?: string | null },
): { entries: CompareEntry[]; replaced: boolean } {
  const current = parseCompareEntries(entries);
  const incomingId = normalizeEntryId(incoming.id);
  if (!incomingId) return { entries: current, replaced: false };
  const outKey = compareEntryKey(outgoingId);
  const inKey = compareEntryKey(incomingId);
  if (!current.some((e) => compareEntryKey(e.id) === outKey))
    return { entries: current, replaced: false };
  if (inKey !== outKey && current.some((e) => compareEntryKey(e.id) === inKey))
    return { entries: current, replaced: false };
  return {
    entries: current.map((e) =>
      compareEntryKey(e.id) === outKey
        ? { id: incomingId, title: incoming.title?.trim() || null }
        : e,
    ),
    replaced: true,
  };
}

/** Persistent-tray label, one copy source: "N home(s) selected". */
export function compareTrayLabel(count: number): string {
  return `${count} home${count === 1 ? '' : 's'} selected`;
}

export function compareIdsOf(entries: CompareEntry[]): string[] {
  return entries.map((e) => e.id);
}
