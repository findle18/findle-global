import Link from 'next/link';
import type { TruthSheet } from '../../lib/truth-sheet';
import styles from '../decision/decision.module.css';

// Precon Truth Sheet card — server-rendered on every project page and
// reused in full on /truth/[slug]. Fields are quoted from the record
// on file or labelled Unknown; nothing is estimated.
export default function TruthSheetCard({
  title,
  slug,
  sheet,
  full = false,
}: {
  title: string;
  slug: string;
  sheet: TruthSheet;
  full?: boolean;
}) {
  return (
    <section className={styles.panel} aria-label={`Precon Truth Sheet for ${title}`}>
      <div className={styles.eyebrow}>Precon Truth Sheet</div>
      <h2>
        {title}: {sheet.knownCount} of {sheet.fields.length} key facts on file
      </h2>
      <p>
        Only what the record actually states — builder, deposits, levy cap, assignment, HST,
        occupancy and source. Everything else is labelled <strong>Unknown</strong>, never guessed.
        Confirm every line with the builder before you sign.
      </p>
      <table className={styles.truthTable}>
        <tbody>
          {sheet.fields.map((f) => (
            <tr key={f.key}>
              <th scope="row">{f.label}</th>
              <td>
                {f.state === 'on_file' ? (
                  <>
                    <span className={styles.onfile}>On file:</span> {f.value}
                  </>
                ) : (
                  <span className={styles.unknown}>Unknown — not on file</span>
                )}
                {full && <p className={styles.small}>{f.note}</p>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!full && sheet.unknownLabels.length > 0 && (
        <p className={styles.small}>
          Still unknown: {sheet.unknownLabels.join(' · ')}. Each one can change your cash needed —
          get answers in writing.
        </p>
      )}
      <div className={styles.ctaRow}>
        {!full && (
          <Link className={styles.btn} href={`/truth/${slug}`}>
            Open the full Truth Sheet
          </Link>
        )}
        <Link className={styles.btnAlt} href={`/decision?precon=${encodeURIComponent(slug)}`}>
          Compare this project vs resale / rent
        </Link>
        {full && (
          <Link className={styles.btnAlt} href={`/projects/${slug}`}>
            Back to the project page
          </Link>
        )}
      </div>
    </section>
  );
}
