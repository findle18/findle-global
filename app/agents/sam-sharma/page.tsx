import type { Metadata } from 'next';
import Link from 'next/link';
import { fetchListings } from '../../../lib/proptx';
import styles from '../../mls/mls.module.css';
import { Header, Disclaimer, ListingGrid } from '../../mls/ui';
import { WhatsAppAlertOptIn } from '../../components/Phase2Bayut';
import ShareButton from '../../components/ShareButton';
import { samProfileShareText, SAM_SHARE } from '../../../lib/share-card';

// Phase 2 agent profile (preview). Agent/legal naming exception to
// the public "Sales" rule. No invented stats: response time and
// languages are omitted until verified on file — ask Sales instead.
export const revalidate = 300;

export const metadata: Metadata = {
  title: 'Sam Sharma — REALTOR®, Century 21 Property Zone Realty Inc. | Findle',
  description:
    'Sam Sharma, REALTOR® with Century 21 Property Zone Realty Inc. — active MLS® listings, pre-construction and resale help across the GTA on Findle.',
  alternates: { canonical: 'https://www.findle.global/agents/sam-sharma' },
  openGraph: {
    title: 'Sam Sharma — REALTOR®, Century 21 Property Zone Realty Inc.',
    description: samProfileShareText(),
    url: SAM_SHARE.profileUrl,
    images: [{ url: 'https://www.findle.global/sam-sharma.jpg' }],
  },
};

export default async function SamSharmaProfile() {
  const mine = await fetchListings('idx', { agent: 'Sam Sharma', anyKind: true, top: 36 });
  const sale = mine.listings.filter((l) => l.ListingKind !== 'rental');
  const lease = mine.listings.filter((l) => l.ListingKind === 'rental');
  return (
    <main className={styles.page}>
      <Header />
      <div className={styles.wrap}>
        <section style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'center', background: 'linear-gradient(135deg,#060D36 0%,#0B2A5B 55%,#0E7490 130%)', border: '1px solid #0B2A5B', borderRadius: 22, padding: 22, marginTop: 18 }}>
          <img decoding="async" src="/sam-sharma.jpg" alt="Sam Sharma" width={120} height={120}
            style={{ width: 120, height: 120, objectFit: 'cover', borderRadius: '50%', border: '3px solid #42E5F7' }} />
          <div style={{ flex: '1 1 260px', minWidth: 0 }}>
            <h1 style={{ margin: '0 0 4px', fontSize: 32, letterSpacing: '-.03em', color: '#fff' }}>Sam Sharma</h1>
            <p style={{ margin: 0, color: '#E0F2FE', lineHeight: 1.6 }}>
              REALTOR® · Century 21 Property Zone Realty Inc. · Founder, Findle<br />
              Luxury pre-construction, investor deals and builder partnerships across the GTA.
            </p>
            <p style={{ margin: '10px 0 0', color: '#C7D2FE', fontSize: 14, lineHeight: 1.6 }}>
              Response time and languages: ask Sales and we will confirm directly — no unverified
              stats are published here.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
              <a href="tel:+19058054955" style={{ background: '#0B1533', color: '#fff', borderRadius: 999, padding: '12px 20px', fontWeight: 700, textDecoration: 'none' }}>Call Sales</a>
              <a href="https://wa.me/19058054955" style={{ background: '#128C4B', color: '#fff', borderRadius: 999, padding: '12px 20px', fontWeight: 700, textDecoration: 'none' }}>WhatsApp Sales</a>
              <Link href="/my-listings" style={{ border: '1px solid #DCE8EE', color: '#0B1533', borderRadius: 999, padding: '12px 20px', fontWeight: 700, textDecoration: 'none' }}>My Listings</Link>
              <ShareButton label="↗ Share profile" title="Sam Sharma on Findle" text={samProfileShareText()} url={SAM_SHARE.profileUrl} />
            </div>
          </div>
        </section>

        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 10, marginTop: 16 }}>
          {[
            { v: String(sale.length), l: 'Active for sale' },
            { v: String(lease.length), l: 'Active for rent' },
            { v: '—', l: 'Reviews (verified only)' },
            { v: 'GTA', l: 'Brampton · Mississauga · Caledon · Vaughan' },
          ].map((s) => (
            <div key={s.l} style={{ background: '#fff', border: '1px solid #DCE8EE', borderRadius: 16, padding: '14px 16px', textAlign: 'center' }}>
              <b style={{ display: 'block', fontSize: 22, color: '#0B1533' }}>{s.v}</b>
              <span style={{ fontSize: 12, color: '#52657D', fontWeight: 600 }}>{s.l}</span>
            </div>
          ))}
        </section>
        <section style={{ background: '#fff', border: '1px solid #DCE8EE', borderRadius: 16, padding: 18, marginTop: 16, color: '#40536B', lineHeight: 1.7, fontSize: 14 }}>
          <h2 style={{ fontSize: 18, color: '#0B1533', margin: '0 0 8px' }}>Agent facts</h2>
          <p style={{ margin: 0 }}><b>Expertise:</b> Luxury pre-construction, investor deals, builder partnerships, resale, commercial<br />
          <b>Service areas:</b> Brampton, Mississauga, Caledon, Vaughan, GTA<br />
          <b>Brokerage:</b> Century 21 Property Zone Realty Inc.<br />
          <b>Speaks / response time:</b> ask Sales to confirm — measured, never claimed.<br />
          <b>Stories &amp; videos:</b> <Link href="/agents/samsharma">latest posts and videos →</Link> · <Link href="/agents/leaderboard">City leaderboard →</Link></p>
        </section>
        <nav style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 18 }}>
          <a href="#for-sale" style={{ background: '#060D36', color: '#fff', borderRadius: 999, padding: '10px 18px', fontWeight: 700, textDecoration: 'none', fontSize: 13 }}>For Sale</a>
          <a href="#for-rent" style={{ background: '#fff', border: '1px solid #DCE8EE', color: '#0B1533', borderRadius: 999, padding: '10px 18px', fontWeight: 700, textDecoration: 'none', fontSize: 13 }}>For Rent</a>
          <Link href="/directory" style={{ background: '#fff', border: '1px solid #DCE8EE', color: '#0B1533', borderRadius: 999, padding: '10px 18px', fontWeight: 700, textDecoration: 'none', fontSize: 13 }}>Pre-Con picks</Link>
        </nav>
        <section style={{ marginTop: 26 }}>
          <h2 id="for-sale" style={{ fontSize: 24, letterSpacing: '-.02em', color: '#0B1533' }}>Active listings — For Sale</h2>
          {sale.length > 0 ? <ListingGrid rows={sale} /> :
            <p style={{ color: '#52657D', lineHeight: 1.65 }}>No active sale listings under this name in the MLS® feed right now — see <Link href="/my-listings">My Listings</Link> for brokerage listings, or browse <Link href="/mls">all resale homes</Link>.</p>}
          {lease.length > 0 && <>
            <h2 style={{ fontSize: 24, letterSpacing: '-.02em', color: '#0B1533', marginTop: 26 }} id="for-rent">Active rentals — For Rent</h2>
            <ListingGrid rows={lease} rental />
          </>}
        </section>

        <div style={{ marginTop: 22 }}>
          <WhatsAppAlertOptIn label="New-listing alerts on WhatsApp" context="a WhatsApp alert for new listings from Sales" />
        </div>
        <p style={{ color: '#63758D', fontSize: 13, lineHeight: 1.6, marginTop: 18 }}>
          Sam Sharma, REALTOR®, Century 21 Property Zone Realty Inc. Listing data is provided under
          an approved IDX agreement; each card shows its listing brokerage and MLS® number.
        </p>
        <Disclaimer />
      </div>
    </main>
  );
}
