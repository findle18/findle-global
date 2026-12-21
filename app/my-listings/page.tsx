import type { Metadata } from 'next';
import Link from 'next/link';
import { fetchListings } from '../../lib/proptx';
import styles from '../mls/mls.module.css';
import own from './my-listings.module.css';
import { Header, Disclaimer, ListingGrid } from '../mls/ui';

// My Listings (Sam, Dec 16, 2026 preview): Sam Sharma's own active MLS®
// listings first, then active listings from his brokerage, Century 21
// Property Zone Realty Inc. Same synced PropTx IDX data as /mls — the
// table holds display-permitted active listings only, so display-off,
// sold and expired listings never appear. Nothing here is labelled
// "exclusive" and no commission/co-op figures are shown anywhere.
const BROKERAGE = 'Century 21 Property Zone Realty Inc.';
const AGENT = 'Sam Sharma';

// ISR 5 min: build-time MLS queries are skipped (lib/proptx), so the
// first runtime revalidation fills the page with live brokerage listings.
export const revalidate = 300;

export const metadata: Metadata = {
  title: 'My Listings — Sam Sharma, Century 21 Property Zone Realty Inc. | Findle',
  description:
    'Active MLS® listings by Sam Sharma, including listings from his brokerage, Century 21 Property Zone Realty Inc., on Findle.',
  alternates: { canonical: 'https://www.findle.global/my-listings' },
  // IDX pages stay out of the index, same as /mls (SEO Phase 1).
  robots: { index: false, follow: true },
};

export default async function MyListingsPage() {
  const [mine, sale, lease] = await Promise.all([
    fetchListings('idx', { agent: AGENT, anyKind: true, top: 180 }),
    // 36 = exactly what each section renders; a heavier top-60 media
    // payload timed out for the anon role Dec 17 and rendered as 0.
    fetchListings('idx', { office: BROKERAGE, top: 36 }),
    fetchListings('idx', { office: BROKERAGE, rental: true, top: 36 }),
  ]);
  // Sam's own listings lead the page; keep them out of the brokerage
  // sections below so nothing shows twice.
  const mineKeys = new Set(mine.listings.map((l) => l.ListingKey));
  const mineSale = mine.listings.filter((l) => l.ListingKind !== 'rental');
  const mineLease = mine.listings.filter((l) => l.ListingKind === 'rental');
  const brokerageSale = sale.listings.filter((l) => !mineKeys.has(l.ListingKey));
  const brokerageLease = lease.listings.filter((l) => !mineKeys.has(l.ListingKey));
  const brokerageCount = sale.count + lease.count - mine.count;
  const checked = [mine.checkedAt, sale.checkedAt, lease.checkedAt].filter(Boolean).sort().pop();

  return (
    <main className={styles.page}>
      <Header />
      <section className={own.hero}>
        <div className={own.heroIn}>
          <div className={own.eyebrow}>Findle · MLS®</div>
          <h1>My Listings</h1>
          <p className={own.sub}>
            Listed by Sam Sharma, including listings from my brokerage — Century 21 Property
            Zone Realty Inc.
          </p>
          <p className={own.counts}>
            {sale.error || lease.error
              ? 'Brokerage listings are temporarily unavailable — please refresh in a moment.'
              : brokerageCount > 0
                ? `${sale.count.toLocaleString('en-CA')} homes for sale · ${lease.count.toLocaleString('en-CA')} for lease from my brokerage`
                : 'Active brokerage listings appear here as they hit the MLS® feed.'}
            {checked ? ` · Feed checked ${new Date(checked).toLocaleString('en-CA', { timeZone: 'America/Toronto', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : ''}
          </p>
          <div className={own.actions}>
            <a className={own.call} href="tel:+19058054955">Call Sales · 905-805-4955</a>
            <Link className={own.browse} href="/mls">Browse all resale homes</Link>
          </div>
        </div>
      </section>

      <div className={styles.wrap}>
        <section aria-label="Listings by Sam Sharma">
          <div className={styles.toolbar}>
            <div>
              <h2>Listed by Sam Sharma</h2>
              <p>
                {mine.count > 0
                  ? `${mine.count.toLocaleString('en-CA')} active ${mine.count === 1 ? 'listing' : 'listings'}`
                  : 'Sam Sharma, REALTOR® · Century 21 Property Zone Realty Inc., Brokerage'}
              </p>
            </div>
          </div>
          {mine.count === 0 && (
            <div className={styles.notice}>
              No active listings under Sam Sharma&rsquo;s name in the MLS® feed right now — his
              new listings appear here first. Below are the current listings from his brokerage.
            </div>
          )}
          {mineSale.length > 0 && <ListingGrid rows={mineSale} />}
          {mineLease.length > 0 && (
            <>
              <h3 className={own.subhead}>For lease</h3>
              <ListingGrid rows={mineLease} rental />
            </>
          )}
        </section>

        <section aria-label="Brokerage listings for sale" className={own.section}>
          <div className={styles.toolbar}>
            <div>
              <h2>From my brokerage — for sale</h2>
              <p>
                {sale.error
                  ? 'Temporarily unavailable — please refresh in a moment.'
                  : `${sale.count.toLocaleString('en-CA')} active ${sale.count === 1 ? 'home' : 'homes'} listed by Century 21 Property Zone Realty Inc.`}
              </p>
            </div>
          </div>
          {brokerageSale.length === 0 ? (
            <div className={styles.notice}>
              {sale.error
                ? 'Brokerage homes for sale could not be loaded right now — please refresh in a moment.'
                : 'No active brokerage homes for sale in the feed right now.'}
            </div>
          ) : (
            <ListingGrid rows={brokerageSale.slice(0, 36)} />
          )}
          {sale.count > sale.listings.length && (
            <p className={own.more}>
              Showing the newest {sale.listings.length.toLocaleString('en-CA')} of{' '}
              {sale.count.toLocaleString('en-CA')} — <Link href="/mls">search all resale homes</Link>{' '}
              to narrow by city or price.
            </p>
          )}
        </section>

        <section aria-label="Brokerage listings for lease" className={own.section}>
          <div className={styles.toolbar}>
            <div>
              <h2>From my brokerage — for lease</h2>
              <p>
                {lease.error
                  ? 'Temporarily unavailable — please refresh in a moment.'
                  : `${lease.count.toLocaleString('en-CA')} active ${lease.count === 1 ? 'home' : 'homes'} listed by Century 21 Property Zone Realty Inc.`}
              </p>
            </div>
          </div>
          {brokerageLease.length === 0 ? (
            <div className={styles.notice}>
              {lease.error
                ? 'Brokerage homes for lease could not be loaded right now — please refresh in a moment.'
                : 'No active brokerage homes for lease in the feed right now.'}
            </div>
          ) : (
            <ListingGrid rows={brokerageLease.slice(0, 36)} rental />
          )}
          {lease.count > lease.listings.length && (
            <p className={own.more}>
              Showing the newest {lease.listings.length.toLocaleString('en-CA')} of{' '}
              {lease.count.toLocaleString('en-CA')} — <Link href="/rentals">search all rentals</Link>{' '}
              to narrow by city or price.
            </p>
          )}
        </section>

        <Disclaimer />
      </div>
    </main>
  );
}
