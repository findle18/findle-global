// Detailed neighbourhood guide (Dec 17, 2026), server-rendered.
// Nearby places: OpenStreetMap (attributed). Market stats: Findle's
// synced IDX. Demographics: curated city facts only where Findle has a
// sourced entry; otherwise an honest gap + Statistics Canada link.
// Sold activity stays behind the VOW gate — linked, never shown here.
import Link from 'next/link';
import type { MarketStats, NeighbourhoodPlaces, NearbyPlace } from '../../lib/neighbourhood';
import styles from './mls.module.css';

const fmt = (n?: number) => (n ? `$${Math.round(n).toLocaleString('en-CA')}` : '—');
const note: React.CSSProperties = { color: '#52657D', lineHeight: 1.6, fontSize: 14 };

function PlaceList({ title, rows }: { title: string; rows: NearbyPlace[] }) {
  return (
    <div>
      <h3 style={{ margin: '14px 0 6px' }}>{title}</h3>
      {rows.length ? (
        <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7, color: '#33465F' }}>
          {rows.map((r) => <li key={`${r.name}-${r.distanceKm}`}>{r.name} — {r.distanceKm < 1 ? `${Math.round(r.distanceKm * 1000)} m` : `${r.distanceKm.toFixed(1)} km`}</li>)}
        </ul>
      ) : <p style={note}>None mapped within range in OpenStreetMap — verify locally.</p>}
    </div>
  );
}

export function NeighbourhoodGuide({ city, citySlug, region, places, stats, cityFacts, commuteKm }: {
  city?: string; citySlug?: string; region?: string;
  places: NeighbourhoodPlaces; stats: MarketStats;
  cityFacts: { label: string; value: string; source: string }[];
  commuteKm?: number;
}) {
  const scoreBox = (label: string, v?: number) => (
    <div style={{ background: '#F6F8F9', borderRadius: 16, padding: '14px 16px', minWidth: 120, flex: '1 1 120px' }}>
      <div style={{ fontSize: 30, fontWeight: 900, color: '#0B1533' }}>{v ?? '—'}</div>
      <div style={{ fontSize: 13, fontWeight: 800, color: '#52657D' }}>{label} (Findle proxy)</div>
    </div>
  );
  return (
    <section className={styles.panel} style={{ marginTop: 22 }} aria-label="Neighbourhood guide">
      <p style={{ color: '#0A8EA3', fontWeight: 900, letterSpacing: '.08em', margin: '0 0 4px' }}>NEIGHBOURHOOD GUIDE</p>
      <h2 style={{ marginTop: 0 }}>{region ? `${region}, ` : ''}{city ?? 'This area'} — in detail</h2>

      <details open>
        <summary style={{ fontWeight: 900, fontSize: 18, cursor: 'pointer', padding: '10px 0' }}>Walk, transit &amp; bike</summary>
        {places.available && places.proxies ? (
          <>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              {scoreBox('Walk', places.proxies.walk)}
              {scoreBox('Transit', places.proxies.transit)}
              {scoreBox('Bike', places.proxies.bike)}
            </div>
            <p style={note}>{places.proxies.basis} Counts: {places.counts.grocery1km} grocery, {places.counts.parks1km} parks, {places.counts.schools1km} schools within 1 km; {places.counts.transit800m} bus stops within 800 m.
              {commuteKm != null ? ` Straight-line distance to downtown Toronto: ${commuteKm.toFixed(0)} km (not drive time — check traffic at your commute hour).` : ''}</p>
          </>
        ) : <p style={note}>Scores withheld: {places.reason}</p>}
      </details>

      <details>
        <summary style={{ fontWeight: 900, fontSize: 18, cursor: 'pointer', padding: '10px 0' }}>Schools, parks, grocery &amp; transit nearby</summary>
        {places.available ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: '0 24px' }}>
            <PlaceList title="Schools (within 2 km)" rows={places.schools} />
            <PlaceList title="Parks (within 2 km)" rows={places.parks} />
            <PlaceList title="Grocery (within 2 km)" rows={places.grocery} />
            <PlaceList title="Bus stops (within 800 m)" rows={places.transit} />
            <PlaceList title="Stations (within 3 km)" rows={places.stations} />
          </div>
        ) : <p style={note}>Nearby places withheld: {places.reason}</p>}
        <p style={note}>Source: OpenStreetMap contributors (ODbL), checked {new Date().toLocaleDateString('en-CA')}. School boundaries and ratings are not shown — confirm catchment with the school board; Findle does not invent ratings.</p>
      </details>

      <details open>
        <summary style={{ fontWeight: 900, fontSize: 18, cursor: 'pointer', padding: '10px 0' }}>Local market right now</summary>
        <div className={styles.facts}>
          <div className={styles.fact}><b>{stats.activeCount}</b><span>Active listings (this type, {city})</span></div>
          <div className={styles.fact}><b style={{ fontSize: 18 }}>{fmt(stats.medianAsking)}</b><span>Median asking</span></div>
          <div className={styles.fact}><b>{stats.medianDom ?? '—'}</b><span>Median days on market</span></div>
          <div className={styles.fact}><b>{stats.priceReducedShare != null ? `${stats.priceReducedShare}%` : '—'}</b><span>Price-reduced share</span></div>
          <div className={styles.fact}><b>{stats.new7d ?? '—'}</b><span>New in last 7 days</span></div>
        </div>
        <p style={note}>{stats.checkedLabel} Price trend needs sold history over time — registered clients can view it under VOW rules: <Link href="/mls/sold">sold history (registered) →</Link></p>
      </details>

      <details>
        <summary style={{ fontWeight: 900, fontSize: 18, cursor: 'pointer', padding: '10px 0' }}>People &amp; city context</summary>
        {cityFacts.length ? (
          <ul style={{ lineHeight: 1.7, color: '#33465F', paddingLeft: 18 }}>
            {cityFacts.map((f) => <li key={f.label}><b>{f.label}:</b> {f.value} <span style={{ color: '#7A8CA3' }}>({f.source})</span></li>)}
          </ul>
        ) : (
          <p style={note}>Findle has no sourced demographic entry for {city ?? 'this city'} yet, so none is shown rather than guessing. Official source: <a href="https://www12.statcan.gc.ca/census-recensement/index-eng.cfm" target="_blank" rel="noopener noreferrer">Statistics Canada Census Profile</a>.</p>
        )}
        {citySlug && <p style={note}>Full city guide — projects, prices and what&apos;s selling: <Link href={`/cities/${citySlug}`}>{city} pre-construction guide →</Link></p>}
      </details>
    </section>
  );
}
