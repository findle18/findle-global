import type { Metadata } from 'next';
import Link from 'next/link';
import { fetchListings, fmtPrice } from '../../lib/proptx';
import { fetchOpenHouses, todayToronto, weekendWindow } from '../../lib/open-house';
import styles from '../mls/mls.module.css';
import { Header, Disclaimer } from '../mls/ui';
import { WeekendPlanner, type PlannerStop } from './planner';

export const metadata: Metadata = {
  title: 'Open Houses This Weekend | Findle',
  description: 'MLS® open houses this weekend on Findle, with a route planner ordered by open-house time.',
  robots: { index: false },
  alternates: { canonical: 'https://www.findle.global/open-houses' },
};
const cities = ['Brampton', 'Mississauga', 'Toronto', 'Caledon', 'Oakville', 'Milton', 'Vaughan', 'Whitby'];

export default async function OpenHousesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { sat, sun } = weekendWindow();
  const today = todayToronto();
  const from = sat >= today ? sat : today;
  const oh = await fetchOpenHouses(from, sun);
  const res = oh.available && oh.rows.length
    ? await fetchListings('idx', { openHouse: 'weekend', city: sp.city, top: 120 })
    : null;
  const byKey = new Map((res?.listings ?? []).map((l) => [l.ListingKey, l]));
  const stops: PlannerStop[] = oh.rows.flatMap((o) => {
    const l = byKey.get(o.listingKey);
    if (!l) return []; // open house for a home outside Findle's synced set: not shown, never guessed
    return [{
      openHouse: o,
      address: l.UnparsedAddress ?? 'Address on request',
      city: l.City,
      price: l.ListingKind === 'rental' ? `${fmtPrice(l.ListPrice)}/mo` : fmtPrice(l.ListPrice),
      brokerage: l.ListOfficeName,
      photo: l.Media?.[0]?.MediaURL,
      href: `/mls/${encodeURIComponent(l.ListingKey)}`,
    }];
  });
  const dayLabel = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  return <main className={styles.page}><Header />
    <section className={styles.hero}><div className={styles.heroIn}>
      <div className={styles.eyebrow}>Findle Open Houses · MLS®</div>
      <h1>Open houses this weekend.</h1>
      <p>{dayLabel(sat)} and {dayLabel(sun)}. Pick your stops and Findle orders them by open-house time. Resale and rentals stay in their own sections; this page only lists homes with a stated open house.</p>
      <div className={styles.statusBar}><Link href="/mls">For Sale</Link><Link href="/rentals">Rent</Link><Link className={styles.on} href="/open-houses">Open Houses</Link><Link href="/mls/sold">Sold</Link></div>
      <div className={styles.chips}>{cities.map((c) => <Link key={c} href={`/open-houses?city=${encodeURIComponent(c)}`}>{c}</Link>)}</div>
    </div></section>
    <div className={styles.wrap}>
      <div className={styles.toolbar}><div>
        <h2>{sp.city ? `Open houses in ${sp.city}` : 'This weekend'}</h2>
        <p>{oh.available ? `${stops.length.toLocaleString('en-CA')} open houses with times from the listing brokerage` : 'Open house times are not in Findle\u2019s synced feed yet'}</p>
      </div></div>
      {!oh.available && <div className={styles.notice}>
        <b>Not live yet — and we will not guess times.</b> Open-house dates exist in the MLS® feed, but Findle&rsquo;s sync does not capture them yet, so there are no verified times to show. Once the open-house sync is switched on, this page lists every weekend open house with its stated time, and homes get an open-house badge in search. Until then, <Link href="/mls">browse resale homes</Link> or <Link href="/sign-in">create a free alert</Link> and Sam can confirm open-house times for homes you like.
      </div>}
      {oh.available && stops.length === 0 && <div className={styles.notice}>
        No open houses with stated times match{sp.city ? ` in ${sp.city}` : ''} this weekend. Try another city, or <Link href="/mls?oh=weekend">see the open-house filter in resale search</Link>.
      </div>}
      {stops.length > 0 && <WeekendPlanner stops={stops.slice(0, 90)} />}
      {stops.length > 90 && <p>Showing first 90 of {stops.length.toLocaleString('en-CA')} — pick a city above to narrow your route.</p>}
      <Disclaimer />
    </div></main>;
}
