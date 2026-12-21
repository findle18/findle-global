'use client';
// Fill missing homepage counts client-side (Sam, Dec 19, 2026): the
// ISR-prerendered homepage can ship without numbers (count queries
// are skipped at build time). If any server-rendered count is
// missing, fetch /api/live-counts once and fill only the gaps.
// Server-rendered numbers are never overwritten, and a failed fetch
// leaves the honest label-only fallback in place.
import { useEffect, useState } from 'react';

export type LiveCounts = {
  precon: string | null;
  resale: string | null;
  rentals: string | null;
};

const fmt = (n: unknown) =>
  typeof n === 'number' && n > 0 ? n.toLocaleString('en-CA') : null;

// Principal Batch 1 (Dec 21, 2026): module-level in-flight promise so
// VisualDoorsHero + LiveStats share ONE /api/live-counts fetch.
let sharedFetch: Promise<unknown> | null = null;
function fetchLiveCounts(): Promise<unknown> {
  if (!sharedFetch) {
    sharedFetch = fetch('/api/live-counts')
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => { sharedFetch = null; return null; });
  }
  return sharedFetch;
}

export function useLiveCounts(initial: LiveCounts): LiveCounts {
  const [counts, setCounts] = useState<LiveCounts>(initial);
  const missing = !initial.precon || !initial.resale || !initial.rentals;

  useEffect(() => {
    if (!missing) return;
    let cancelled = false;
    fetchLiveCounts()
      .then((raw) => {
        const d = raw as { precon?: unknown; resale?: unknown; rentals?: unknown } | null;
        if (cancelled || !d) return;
        setCounts((prev) => ({
          precon: prev.precon ?? fmt(d.precon),
          resale: prev.resale ?? fmt(d.resale),
          rentals: prev.rentals ?? fmt(d.rentals),
        }));
      })
      .catch(() => { /* label-only fallback stays */ });
    return () => { cancelled = true; };
  }, [missing]);

  return counts;
}
