import type { Metadata } from 'next';
import Link from 'next/link';
import WahiClient from './WahiClient';
import styles from './phase1.module.css';
import { Header, Disclaimer } from '../mls/ui';
import { getListingCount } from '../../lib/counts';

export const revalidate = 3600;
export const metadata: Metadata = {
  title: 'Wahi Alternative for GTA Home Search | Findle',
  description: 'Looking for a Wahi alternative? Paste your saved addresses into Findle to match MLS® resale homes, rentals and pre-construction projects, share one list with your co-buyer to love or veto, and get saved-search alerts. Free account.',
  alternates: { canonical: 'https://www.findle.global/wahi-alternative' },
  openGraph: {
    title: 'Wahi Alternative for GTA Home Search | Findle',
    description: 'Paste saved addresses, match resale + rentals + pre-construction, share a co-buyer list with love/veto votes, and get MLS® alerts.',
    url: 'https://www.findle.global/wahi-alternative',
  },
};

export default async function WahiAlternativePage() {
  const count = await getListingCount();
  const faq = {
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: [
      { '@type': 'Question', name: 'Can I bring my saved homes from another app to Findle?',
        acceptedAnswer: { '@type': 'Answer', text: 'Yes. Paste your saved addresses, one per line, and Findle matches each against active MLS® resale homes, MLS® rentals and pre-construction projects. You can then share the matched homes with a co-buyer using one invite link.' } },
      { '@type': 'Question', name: 'How do co-buyer votes work on Findle?',
        acceptedAnswer: { '@type': 'Answer', text: 'Create a shared list and send the invite link. Each person who opens it can tap Love or Veto on every home, and everyone sees the same votes on the same list.' } },
      { '@type': 'Question', name: 'Does Findle send MLS® saved-search alerts?',
        acceptedAnswer: { '@type': 'Answer', text: 'Yes. Set a city, price and bedroom filter, give your email with consent, and Findle emails you when a matching home is newly listed, changes price, or changes status. You can unsubscribe at any time.' } },
    ],
  };
  return <main className={styles.page}>
    <Header />
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faq) }} />
    <section className={styles.hero}>
      <div className={styles.eyebrow}>Findle · Resale · Rentals · Pre-construction</div>
      <h1 className={styles.h1}>Looking for a Wahi alternative? Bring your saved homes with you.</h1>
      <p className={styles.lede}>
        Paste the addresses you saved anywhere else. Findle matches them against active MLS® resale
        homes, MLS® rentals{count ? <> and {count.toLocaleString('en-CA')}+ pre-construction projects</> : ' and pre-construction projects'} —
        then you share one list with your co-buyer, vote love or veto together, and get alerts when
        matching homes change. Separate sections, never mixed up: resale is resale, rentals are
        rentals, pre-construction is pre-construction.
      </p>
      <div className={styles.ctaRow}>
        <a className={styles.cta} href="#paste">Paste my saved addresses</a>
        <Link className={styles.ctaAlt} href="/sign-in">Create free account</Link>
        <Link className={styles.ctaAlt} href="/mls">Browse MLS® resale</Link>
      </div>
    </section>

    <div className={styles.grid}>
      <div className={styles.card}><h3>Your saved homes, matched</h3>
        <p>One paste checks resale, rentals and pre-construction at once. If a home already sold or leased, we say so plainly instead of showing a stale price.</p></div>
      <div className={styles.card}><h3>Decide together</h3>
        <p>One invite link for your spouse, partner or co-buyer. Love it or veto it — both of you see every vote on the same shortlist.</p></div>
      <div className={styles.card}><h3>Alerts that matter</h3>
        <p>New listing, price change, status change — emailed for your exact city, price and bedroom filters, with your consent, unsubscribe any time.</p></div>
      <div className={styles.card}><h3>Cash-to-close, checked</h3>
        <p>Deposit, closing costs and monthly payment tools sit beside the listings, so the shortlist is grounded in real numbers.</p></div>
    </div>

    <WahiClient />

    <section className={styles.panel}>
      <h2>What you get on Findle</h2>
      <table className={styles.table}><tbody>
        <tr><th>MLS® resale homes</th><td>Active listings with photos, beds, baths and the listing brokerage on every home. <Link href="/mls">Browse resale →</Link></td></tr>
        <tr><th>MLS® rentals</th><td>Lease listings in their own section with real monthly rent. <Link href="/rentals">Browse rentals →</Link></td></tr>
        <tr><th>Pre-construction</th><td>{count ? `${count.toLocaleString('en-CA')}+ projects` : 'Projects'} across Ontario with deposits and incentives, kept separate from resale. <Link href="/directory">Browse projects →</Link></td></tr>
        <tr><th>Shared lists + votes</th><td>Invite-link shortlists your co-buyer can love or veto, home by home.</td></tr>
        <tr><th>Saved-search alerts</th><td>New, price-change and status-change emails for your filters.</td></tr>
        <tr><th>Finance check</th><td>Down payment, land transfer tax and cash-to-close tools. <Link href="/finance">Check your numbers →</Link></td></tr>
      </tbody></table>
      <div className={styles.ctaRow}>
        <Link className={styles.cta} href="/sign-in">Create free Findle account</Link>
        <a className={styles.ctaAlt} href="tel:+19058054955">Talk to Sales: 905-805-4955</a>
      </div>
      <p className={styles.small}>
        Wahi is a trademark of its respective owner. Findle is not affiliated with, endorsed by, or
        sponsored by Wahi; the name is used here only to help people comparing home-search options
        find this page. Listing data shown on Findle comes from Findle&apos;s own approved MLS®
        IDX/VOW agreements and its pre-construction catalogue.
      </p>
    </section>
    <Disclaimer />
  </main>;
}
