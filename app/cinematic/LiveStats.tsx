'use client';
// Homepage count cards (Sam, Dec 19, 2026): pre-con real-count card
// always present beside resale/rentals, same size/style. Exact
// counts from the same sources as /directory and the MLS totals;
// missing server-rendered counts fill in from /api/live-counts, and
// if still unavailable the card shows its label without a number —
// never an invented total.
import { useLiveCounts } from '../../lib/use-live-counts';

export default function LiveStats({
  countText,
  resaleText,
  rentalText,
}: {
  countText: string | null;
  resaleText: string | null;
  rentalText: string | null;
}) {
  const live = useLiveCounts({ precon: countText, resale: resaleText, rentals: rentalText });
  return (
    <section className="sh-stats" aria-label="Findle live snapshot">
      <a href="/directory">
        <strong>{live.precon ?? 'Pre-con'}</strong>
        <small>Pre-construction projects across Canada</small>
      </a>
      {/* Batch 1 CLS: always render all 3 cards (label-only fallback)
          so late count fill never reflows the grid. */}
      <a href="/mls"><strong>{live.resale ?? 'Resale'}</strong><small>Ontario resale MLS® homes</small></a>
      <a href="/rentals"><strong>{live.rentals ?? 'Rentals'}</strong><small>Ontario rental homes</small></a>
      <p>Four doors, kept separate. Prices and incentives subject to change — confirm with the builder.</p>
    </section>
  );
}
