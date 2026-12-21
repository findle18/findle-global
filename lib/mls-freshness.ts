// MLS freshness after the changed-rows-only sync (Dec 16, 2026 preview).
//
// The sync no longer rewrites unchanged rows every 6h (that saturated
// Supabase Disk IO), so a row's synced_at now means "when this row last
// changed", not "when the feed was last checked". Freshness therefore
// comes from mls_sync_state.last_full_at per kind: a full sync reconciles
// deletes (sold/expired/terminated/display-off rows are removed), so if
// the last full run for a kind finished within the 48h window, every row
// left in the table was seen in the feed within that window.
//
// Fallback: if the state row is missing, stale, or unreadable, callers
// get the old per-row synced_at cutoff — the exact pre-change behaviour.
// Nothing is shown on state alone beyond 48h, and no MLS data goes to AI.
export type SyncKind = 'sale' | 'rental' | 'vow';

export const FRESH_WINDOW_MS = 48 * 3600e3;

export function isSyncFresh(lastFullAt: string | null | undefined, now: number = Date.now()): boolean {
  if (!lastFullAt) return false;
  const t = new Date(lastFullAt).getTime();
  return Number.isFinite(t) && now - t < FRESH_WINDOW_MS;
}

// Structural minimum of a Supabase client; `any` return avoids TS2589
// deep-instantiation against the generated client generics.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any };

// One tiny state query per kind per minute per server instance, shared by
// list/pins/suggest/alerts instead of a query per request.
const cache = new Map<SyncKind, { fresh: boolean; at: number }>();
const CACHE_MS = 60e3;

export async function syncFresh(db: Db, kinds: SyncKind[]): Promise<boolean> {
  const now = Date.now();
  const missing = kinds.filter((k) => {
    const c = cache.get(k);
    return !c || now - c.at >= CACHE_MS;
  });
  if (missing.length) {
    try {
      const { data, error } = await db
        .from('mls_sync_state')
        .select('kind,last_full_at')
        .in('kind', missing);
      if (error) throw error;
      const rows = (data ?? []) as { kind: string; last_full_at?: string | null }[];
      for (const k of missing) {
        const row = rows.find((r) => r.kind === k);
        cache.set(k, { fresh: isSyncFresh(row?.last_full_at, now), at: now });
      }
    } catch {
      // State unreadable: report not-fresh so callers use the per-row
      // synced_at cutoff (pre-change behaviour). Do not cache failures.
      return false;
    }
  }
  return kinds.every((k) => cache.get(k)?.fresh === true);
}

/**
 * Per-row synced_at cutoff to apply, or null when sync state proves the
 * feed was fully reconciled within the window and no per-row cutoff is
 * needed (unchanged rows legitimately carry an old synced_at).
 */
export async function freshnessCutoff(db: Db, kinds: SyncKind[]): Promise<string | null> {
  if (await syncFresh(db, kinds)) return null;
  return new Date(Date.now() - FRESH_WINDOW_MS).toISOString();
}

/** Test hook: clear the in-memory state cache. */
export function _resetFreshnessCache(): void {
  cache.clear();
}
