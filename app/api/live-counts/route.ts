// Live inventory counts for homepage pills / ticker / count cards
// (Sam, Dec 19, 2026). The homepage is ISR-prerendered, and count
// queries are skipped at build time, so a fresh deploy (or a lagging
// ISR regeneration) can serve pages without numbers. The client
// fills any missing count from here seconds after load. Same sources
// as the server render: getListingCount() (the /directory total) and
// PropTx IDX sale/rental totals. Null = unavailable; the UI then
// shows the label without a number — never an invented total.
import { NextResponse } from 'next/server';
import { getListingCount } from '../../../lib/counts';
import { fetchListings } from '../../../lib/proptx';

export const dynamic = 'force-dynamic';

export async function GET() {
  const [precon, resale, rentals] = await Promise.all([
    getListingCount().catch(() => null),
    fetchListings('idx', { top: 1 }).catch(() => null),
    fetchListings('idx', { top: 1, rental: true }).catch(() => null),
  ]);
  return NextResponse.json(
    {
      precon: precon && precon > 0 ? precon : null,
      resale: resale?.count && resale.count > 0 ? resale.count : null,
      rentals: rentals?.count && rentals.count > 0 ? rentals.count : null,
    },
    {
      headers: {
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
      },
    },
  );
}
