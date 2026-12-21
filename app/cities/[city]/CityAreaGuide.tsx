import Link from 'next/link';
import type { CityPageData } from '../../../lib/city-page';
import { WhatsAppAlertOptIn } from '../../components/Phase2Bayut';

// Phase 2 area guide: schools / GO / commute / price snapshot.
// No invented stats — price figures are the live catalogue snapshot
// already computed for this page; schools/GO/commute are labelled
// proxies (map + resale links) until verified feeds are on file.
const money = (n: number) => `$${n.toLocaleString('en-CA')}`;

export default function CityAreaGuide({ data }: { data: CityPageData }) {
  const city = data.cityName;
  const card: React.CSSProperties = { background: '#fff', border: '1px solid #DCE8EE', borderRadius: 18, padding: 18 };
  return (
    <section aria-label={`${city} area guide`} style={{ maxWidth: 1180, margin: '0 auto', padding: '8px 16px 56px', color: '#0B1533' }}>
      <h2 style={{ fontSize: 28, letterSpacing: '-.02em', margin: '24px 0 6px' }}>{city} area guide</h2>
      <p style={{ color: '#52657D', lineHeight: 1.6, margin: '0 0 16px', maxWidth: 760 }}>
        Schools, GO/transit, commute and prices for {city} — labelled honestly. Price figures are
        today&apos;s live Findle catalogue snapshot, not a forecast or a trend claim.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 14 }}>
        <div style={card}>
          <h3 style={{ margin: '0 0 8px', fontSize: 17 }}>Price snapshot</h3>
          {data.medianPrice ? <p style={{ margin: 0, lineHeight: 1.65, color: '#33465F' }}>
            Median starting price <strong>{money(data.medianPrice)}</strong>
            {data.minPrice && data.maxPrice ? <> · range {money(data.minPrice)}–{money(data.maxPrice)}</> : null}
            {' '}across {data.trackerPricedCount} priced projects of {data.total} listed.
            Price trend history is not published yet — we show the current snapshot rather than inventing a trend.
          </p> : <p style={{ margin: 0, color: '#33465F', lineHeight: 1.65 }}>No exact starting prices published for {city} yet — confirm pricing with the builder.</p>}
        </div>
        <div style={card}>
          <h3 style={{ margin: '0 0 8px', fontSize: 17 }}>Schools (proxy)</h3>
          <p style={{ margin: 0, lineHeight: 1.65, color: '#33465F' }}>
            School ratings are not on file, so none are shown. Use the map on each home to check
            nearby schools, then confirm boundaries with the school board before you buy.
          </p>
          <p style={{ margin: '10px 0 0' }}><Link href={`/mls?city=${encodeURIComponent(city)}&view=map#listing-map`}>See {city} homes on the map →</Link></p>
        </div>
        <div style={card}>
          <h3 style={{ margin: '0 0 8px', fontSize: 17 }}>GO &amp; transit (proxy)</h3>
          <p style={{ margin: 0, lineHeight: 1.65, color: '#33465F' }}>
            Station distances vary by address and are labelled as approximate pins on the map
            (~postal-area / ~city-area) until an exact pin lands. Check the exact home before relying on a walk time.
          </p>
          <p style={{ margin: '10px 0 0' }}><Link href="/pre-construction-near-go-stations">Pre-construction near GO stations →</Link></p>
        </div>
        <div style={card}>
          <h3 style={{ margin: '0 0 8px', fontSize: 17 }}>Commute (proxy)</h3>
          <p style={{ margin: 0, lineHeight: 1.65, color: '#33465F' }}>
            No live traffic feed is connected, so no commute minutes are claimed. Open a home&apos;s
            location section for its pin tier, then ask Sales to sanity-check your route.
          </p>
          <p style={{ margin: '10px 0 0' }}><Link href={`/cities/${data.slug}`}>Browse {city} projects →</Link></p>
        </div>
      </div>
      <div style={{ marginTop: 16 }}>
        <WhatsAppAlertOptIn label={`${city} saved-search alerts on WhatsApp`} context={`new ${city} matches and price drops`} />
      </div>
    </section>
  );
}
