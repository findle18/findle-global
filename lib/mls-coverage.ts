// MLS inventory coverage plan (preview, Dec 16 2026) — single source the UI
// and tests read; scripts/mls-sync/mls_sync.py carries the same quotas and a
// test asserts the two stay in step.
//
// Evidence (PropTx IDX $count queries, Dec 16 2026 ~1:20 AM EST, same
// filters the sync uses: Active, InternetEntireListingDisplayYN, Residential,
// sale ListPrice >= 50,000 / rental For Lease $500–$20,000):
// - 31-city feed totals: 22,079 sale / 16,522 rental.
// - At the quotas below only Toronto binds (freshest-first): sale 5,000 of
//   7,544 and rental 4,000 of 8,013. Every other city quota sits above its
//   Dec 16 feed count, so expected inventory is ~19,535 sale + ~12,509
//   rentals (vs 9,167 + 5,230 live at the old 16-city quotas).
// - Quotas carry headroom above Dec 16 counts so normal market growth does
//   not silently re-cap a city; Toronto is staged (full Toronto alone would
//   add ~6,500 more rows and ~65 fetch pages per full run).
//
// Honesty: these are plan numbers, never shown as live counts. The coverage
// counter always renders the real DB count + real last-checked time.

export const MLS_SYNC_CITIES = [
  'Toronto', 'Mississauga', 'Brampton', 'Vaughan', 'Markham', 'Oakville',
  'Richmond Hill', 'Hamilton', 'Burlington', 'Oshawa', 'Caledon', 'Milton',
  'Whitby', 'Pickering', 'Ajax', 'Halton Hills',
  // Added Dec 16 2026 preview (were not synced at all):
  'Georgina', 'Clarington', 'Innisfil', 'Guelph', 'Kitchener',
  'Whitchurch-Stouffville', 'Cambridge', 'Waterloo', 'Aurora', 'Newmarket',
  'King', 'East Gwillimbury', 'Bradford West Gwillimbury', 'Scugog', 'Uxbridge',
] as const;

export const MLS_SALE_QUOTAS: Record<string, number> = {
  Toronto: 5000, Mississauga: 2200, Brampton: 1600, Vaughan: 1300,
  Markham: 1000, Oakville: 950, 'Richmond Hill': 950, Hamilton: 2000,
  Burlington: 700, Oshawa: 700, Caledon: 450, Milton: 450, Whitby: 450,
  Pickering: 450, Ajax: 300, 'Halton Hills': 250, Georgina: 500,
  Clarington: 500, Innisfil: 450, Guelph: 550, Kitchener: 600,
  'Whitchurch-Stouffville': 350, Cambridge: 350, Waterloo: 300, Aurora: 300,
  Newmarket: 300, King: 250, 'East Gwillimbury': 250,
  'Bradford West Gwillimbury': 200, Scugog: 150, Uxbridge: 150,
};

export const MLS_RENTAL_QUOTAS: Record<string, number> = {
  Toronto: 4000, Mississauga: 1600, Brampton: 1300, Vaughan: 900,
  Markham: 750, Oakville: 600, 'Richmond Hill': 600, Hamilton: 950,
  Oshawa: 550, Milton: 350, Pickering: 250, Whitby: 250, Ajax: 200,
  Burlington: 200, Caledon: 150, 'Halton Hills': 100, Kitchener: 500,
  Newmarket: 250, Guelph: 200, Innisfil: 200, Waterloo: 200,
  Clarington: 200, Georgina: 150, Cambridge: 150, Aurora: 150,
  'East Gwillimbury': 100, 'Whitchurch-Stouffville': 100,
  'Bradford West Gwillimbury': 100, King: 50, Uxbridge: 50, Scugog: 50,
};

/** Delta refresh cadence once Sam turns the 15-min cron on. The UI only
 *  claims it when NEXT_PUBLIC_MLS_DELTA_REFRESH_MINS is set (go-live step),
 *  so preview/prod copy never promises a refresh that is not running. */
export const MLS_DELTA_REFRESH_MINS = 15;

export function deltaRefreshMinsFromEnv(
  v: string | undefined = process.env.NEXT_PUBLIC_MLS_DELTA_REFRESH_MINS,
): number | undefined {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
}
