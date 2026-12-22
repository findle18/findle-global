import Link from 'next/link';
import type { CityPageData } from '../../../lib/city-page';
import { depositStatedTotal } from '../../../lib/city-page';
import type { LocalSeoLanding } from '../../../lib/local-seo';
import { loadActiveSpecials } from '../../../lib/specials';
import {
  TOP10_CITY_SLUGS,
  depositScheduleSummary,
  depositTotalPercent,
  fetchCityPoints,
  nearestCities,
  occupancyTimeline,
  specialsForCity,
} from '../../../lib/city-hub-depth';

// SEO round 4 Phase 5 — deeper hubs for the top 10 cities only.
// Server-rendered sections built only from database data: deposit
// structures, current public Specials (broker-private excluded by
// lib/specials design), occupancy timeline, 5 Q&As from the page's
// own figures (no FAQPage schema), and internal links to every
// filter landing + the 4 nearest same-province cities.
const money = (n: number) => `$${n.toLocaleString('en-CA')}`;
const card: React.CSSProperties = {
  background: '#fff', border: '1px solid #DCE8EE', borderRadius: 18, padding: 18, marginTop: 16,
};
const h2: React.CSSProperties = { fontSize: 24, letterSpacing: '-.02em', margin: '0 0 8px' };
const body: React.CSSProperties = { color: '#33465F', lineHeight: 1.65, margin: 0 };
const muted: React.CSSProperties = { color: '#52657D', lineHeight: 1.6, margin: '0 0 12px' };

export default async function CityHubDepth({
  data,
  landings,
}: {
  data: CityPageData;
  landings: LocalSeoLanding[];
}) {
  if (!TOP10_CITY_SLUGS.has(data.slug)) return null;
  const city = data.cityName;

  const depositRows = data.listings.filter((r) => (r.deposit_list || []).length > 0);
  const timeline = occupancyTimeline(data.listings);
  let specials: Awaited<ReturnType<typeof loadActiveSpecials>> = [];
  try {
    specials = specialsForCity(await loadActiveSpecials(), data.slug);
  } catch {
    specials = [];
  }
  const nearest = nearestCities(await fetchCityPoints(), data.slug, 4);

  const selling = data.statusCounts.SELLING;
  const typeMix = data.homeTypes.length
    ? data.homeTypes.map((t) => `${t.count} ${t.label.toLowerCase()}`).join(', ')
    : null;
  const qas: { q: string; a: string }[] = [
    {
      q: `How many pre-construction projects are listed in ${city}?`,
      a: `Findle lists ${data.total} pre-construction projects in ${city}, ${selling} of them selling now.`,
    },
    {
      q: `What is the median starting price in ${city}?`,
      a: data.medianPrice !== null
        ? `The median published starting price is ${money(data.medianPrice)}, across ${data.trackerPricedCount} of ${data.total} projects that publish an exact starting price.`
        : `No exact starting prices are published for ${city} projects yet, so no median can be stated — confirm pricing with the builder.`,
    },
    {
      q: `What is the cheapest new project in ${city}?`,
      a: data.lowestPrice !== null && data.lowestPriceTitle
        ? `${data.lowestPriceTitle} has the lowest published starting price in ${city}, from ${money(data.lowestPrice)}. Starting prices are for the smallest layout unless the project page says otherwise.`
        : `No exact starting price is published for any ${city} project yet — pricing is confirmed with the builder.`,
    },
    {
      q: `How many ${city} projects publish a deposit structure?`,
      a: `${data.depositInfoCount} of ${data.total} projects publish deposit information, and ${data.depositStatedTotalCount} state a deposit total. The table below lists every published schedule; where no total percentage is stated, it says Not published rather than guessing.`,
    },
    {
      q: `What types of new homes are available in ${city}?`,
      a: typeMix
        ? `By the home types projects name in their own listings: ${typeMix}. Projects that name no type are not counted in any group.`
        : `Projects in ${city} do not name a home type in their listings yet, so no mix can be stated honestly.`,
    },
  ];

  return (
    <section
      aria-label={`${city} deposits, incentives and occupancy`}
      style={{ maxWidth: 1180, margin: '0 auto', padding: '8px 16px 8px', color: '#0B1533' }}
    >
      <div style={card}>
        <h2 style={h2}>Deposit structures in {city}</h2>
        {depositRows.length === 0 ? (
          <p style={body}>
            No {city} project publishes a deposit schedule yet. Deposit terms are confirmed with
            the builder before you sign — ask Sales for the current schedule on any project.
          </p>
        ) : (
          <>
            <p style={muted}>
              {depositRows.length} of {data.total} projects publish a deposit schedule. Totals are
              shown only where the builder states them.
            </p>
            <div style={{ overflowX: 'auto', maxHeight: 520, overflowY: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, minWidth: 640 }}>
                <thead>
                  <tr style={{ textAlign: 'left', color: '#52657D' }}>
                    <th style={{ padding: '8px 10px 8px 0' }}>Project</th>
                    <th style={{ padding: '8px 10px' }}>Total deposit</th>
                    <th style={{ padding: '8px 0 8px 10px' }}>Schedule summary</th>
                  </tr>
                </thead>
                <tbody>
                  {depositRows.map((r) => {
                    const pct = depositTotalPercent(r.deposit_list);
                    const total = depositStatedTotal(r.deposit_list);
                    return (
                      <tr key={r.id} style={{ borderTop: '1px solid #E7EEF3', verticalAlign: 'top' }}>
                        <td style={{ padding: '8px 10px 8px 0', fontWeight: 600 }}>
                          {r.slug ? <Link href={`/projects/${r.slug}`}>{r.title}</Link> : r.title}
                        </td>
                        <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                          {pct ?? (total !== null ? money(total) : 'Not published')}
                        </td>
                        <td style={{ padding: '8px 0 8px 10px', color: '#33465F', lineHeight: 1.55 }}>
                          {depositScheduleSummary(r.deposit_list)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <div style={card}>
        <h2 style={h2}>Current incentives in {city}</h2>
        {specials.length === 0 ? (
          <p style={body}>
            No active Findle Specials in {city} right now. Builder incentives change often — see{' '}
            <Link href="/specials">all current Specials</Link> or ask Sales what is running on a
            specific project.
          </p>
        ) : (
          <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7, color: '#33465F' }}>
            {specials.map((s) => (
              <li key={s.id}>
                <Link href={s.href}>{s.projectName}</Link> by {s.builder} — {s.headline}. {s.terms}{' '}
                <span style={{ color: '#52657D' }}>
                  (builder source {s.sourceDate}
                  {s.countdown ? `; ${s.countdown.toLowerCase()}` : '; limited time — confirm with builder'})
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div style={card}>
        <h2 style={h2}>Occupancy timeline in {city}</h2>
        {timeline.published === 0 ? (
          <p style={body}>
            No {city} project publishes an occupancy year yet, so no timeline can be stated.
            Occupancy dates are tentative until the builder confirms them in writing.
          </p>
        ) : (
          <>
            <p style={muted}>
              Published occupancy years for {timeline.published} of {data.total} projects;{' '}
              {timeline.notPublished} do not publish a year. Dates are builder estimates and can move.
            </p>
            <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7, color: '#33465F' }}>
              {timeline.byYear.map((y) => (
                <li key={y.year}>
                  <strong>{y.year}</strong> — {y.count} {y.count === 1 ? 'project' : 'projects'}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <div style={card}>
        <h2 style={h2}>Questions buyers ask about {city}</h2>
        {qas.map((item) => (
          <div key={item.q} style={{ marginTop: 12 }}>
            <h3 style={{ margin: '0 0 4px', fontSize: 16 }}>{item.q}</h3>
            <p style={body}>{item.a}</p>
          </div>
        ))}
      </div>

      <div style={card}>
        <h2 style={h2}>Explore {city} by filter</h2>
        {landings.length === 0 ? (
          <p style={body}>No filter pages for {city} yet — browse all {data.total} projects above.</p>
        ) : (
          <p style={{ ...body, lineHeight: 2 }}>
            {landings.map((l, i) => (
              <span key={l.href}>
                {i > 0 ? ' · ' : ''}
                <Link href={l.href}>{l.anchor}</Link>
              </span>
            ))}
          </p>
        )}
        {nearest.length > 0 && (
          <>
            <h3 style={{ margin: '18px 0 6px', fontSize: 16 }}>Nearest cities in {data.province}</h3>
            <p style={{ ...body, lineHeight: 2 }}>
              {nearest.map((n, i) => (
                <span key={n.slug}>
                  {i > 0 ? ' · ' : ''}
                  <Link href={`/cities/${n.slug}`}>Pre-construction in {n.name}</Link>
                </span>
              ))}
            </p>
          </>
        )}
      </div>
    </section>
  );
}
