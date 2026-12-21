// Market Pulse card (preview, Dec 13, 2026) — the dated city
// snapshot section on /cities/[city]. Server component; all figures
// arrive computed from the city's live rows (lib/market-pulse.ts).
// Futuristic White, city-leading H2 for SEO, answer-first summary,
// internal links to the selling view + launch alerts. No trend or
// forecast language anywhere — see lib/market-pulse.ts header.
import Link from 'next/link';
import type { MarketPulse } from '../../lib/market-pulse';
import styles from './MarketPulseCard.module.css';

export default function MarketPulseCard({
  pulse,
  cityName,
  slug,
  asOfLabel,
}: {
  pulse: MarketPulse;
  cityName: string;
  slug: string;
  asOfLabel: string;
}) {
  return (
    <section
      id="market-pulse"
      aria-label={`${cityName} Market Pulse`}
      className={styles.section}
    >
      <div className={styles.head}>
        <div>
          <div className={styles.kicker}>Market Pulse · {asOfLabel}</div>
          <h2>{pulse.headline}</h2>
        </div>
        <Link href={`/cities/${slug}?status=selling`} className={styles.headLink}>
          {cityName} projects selling now →
        </Link>
      </div>

      <p className={styles.summary}>{pulse.summary}</p>

      <dl className={styles.metrics}>
        {pulse.metrics.map((m) => (
          <div key={m.label} className={styles.metric}>
            <dt>{m.label}</dt>
            <dd>
              <span className={styles.value}>{m.value}</span>
              <small>{m.detail}</small>
            </dd>
          </div>
        ))}
      </dl>

      <div className={styles.columns}>
        <div className={styles.column}>
          <h3>What the listings show</h3>
          <ul>
            {pulse.signals.map((s) => (
              <li key={s.slice(0, 32)}>{s}</li>
            ))}
          </ul>
        </div>
        <div className={styles.column}>
          <h3>Not on file</h3>
          <ul>
            {pulse.unknowns.map((u) => (
              <li key={u.slice(0, 32)}>{u}</li>
            ))}
          </ul>
        </div>
      </div>

      <p className={styles.links}>
        <Link href="/alerts">Get new {cityName} launches by email</Link>
        {' · '}
        <Link href="/directory">Browse all projects</Link>
        {' · '}
        <Link href="/findle-score">How Findle Score works</Link>
      </p>
      <p className={styles.disclaimer}>{pulse.disclaimer}</p>
    </section>
  );
}
