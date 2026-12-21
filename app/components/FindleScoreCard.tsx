// Findle Score card (preview, Dec 12, 2026) — server-rendered,
// Futuristic White. Shows the deterministic documentation score with
// its full breakdown and confidence. The disclaimer travels with the
// score everywhere it renders: documentation completeness only,
// never price value / builder quality / return.
import Link from 'next/link';
import type { FindleScore } from '../../lib/findle-score';
import styles from './FindleScoreCard.module.css';

export default function FindleScoreCard({
  result,
  title,
  compact = false,
}: {
  result: FindleScore;
  title?: string;
  compact?: boolean;
}) {
  return (
    <section className={styles.card} aria-label="Findle Score">
      <div className={styles.head}>
        <div className={styles.ring} aria-hidden="true">
          <span className={styles.score}>{result.score}</span>
          <span className={styles.of}>/ 100</span>
        </div>
        <div className={styles.headText}>
          <p className={styles.eyebrow}>Findle Score{title ? ` — ${title}` : ''}</p>
          <h2 className={styles.label}>{result.label}</h2>
          <p className={styles.confidence}>
            Confidence: <strong>{result.confidence}</strong> · {result.coreFieldsKnown} of{' '}
            {result.coreFieldsTotal} core fields on file
          </p>
        </div>
      </div>

      <ul className={styles.factors}>
        {result.factors.map((f) => (
          <li key={f.key} className={styles.factor}>
            <div className={styles.factorTop}>
              <span>{f.label}</span>
              <span className={styles.points}>
                {f.points} / {f.max}
              </span>
            </div>
            <div
              className={styles.bar}
              role="progressbar"
              aria-valuenow={f.points}
              aria-valuemin={0}
              aria-valuemax={f.max}
              aria-label={`${f.label}: ${f.points} of ${f.max}`}
            >
              <span style={{ width: `${Math.round((f.points / f.max) * 100)}%` }} />
            </div>
            {!compact && <p className={styles.evidence}>{f.evidence}</p>}
            {!compact && f.missing && (
              <p className={styles.missing}>Not on file: {f.missing}</p>
            )}
          </li>
        ))}
      </ul>

      <p className={styles.disclaimer}>
        {result.disclaimer}{' '}
        <Link href="/findle-score">How the score works</Link>
      </p>
    </section>
  );
}
