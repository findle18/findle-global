'use client';

// Temporary HST rebate countdown banner (Sam, Dec 12, 2026) — sits
// above the pill header on the homepage only. Live ticking countdown
// to Mar 31, 2027 midnight (Toronto); auto-hides after the deadline.
// Futuristic White: white bar, ink text, cyan CTA. No commission.
import { useEffect, useState } from 'react';
import { hstCountdown, HST_DEADLINE_LABEL, type CountdownParts } from '../../lib/hst-countdown';
import { signupHref } from '../../lib/signup-funnel';
import styles from './HstCountdownBanner.module.css';

const UNITS: { key: keyof CountdownParts; label: string }[] = [
  { key: 'months', label: 'Months' },
  { key: 'days', label: 'Days' },
  { key: 'hours', label: 'Hrs' },
  { key: 'minutes', label: 'Min' },
  { key: 'seconds', label: 'Sec' },
];

export default function HstCountdownBanner() {
  const [parts, setParts] = useState<CountdownParts | null>(null);

  useEffect(() => {
    const tick = () => setParts(hstCountdown());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  if (parts?.expired) return null;

  return (
    <div className={styles.bar} role="region" aria-label="HST rebate countdown">
      <div className={styles.inner}>
        <p className={styles.copy}>
          <strong>Do you really want to lose $130,000?</strong>
          <span className={styles.sub}>
            If no, register — HST rebate ends {HST_DEADLINE_LABEL}. Eligibility applies.
          </span>
        </p>
        <div
          className={styles.timer}
          role="timer"
          aria-label={
            parts
              ? `${parts.months} months, ${parts.days} days, ${parts.hours} hours, ${parts.minutes} minutes left to register for the HST rebate`
              : 'Counting down to the HST rebate deadline'
          }
        >
          {UNITS.map(({ key, label }) => (
            <span key={key} className={styles.unit}>
              <span className={styles.num}>
                {parts ? String(parts[key]).padStart(2, '0') : '--'}
              </span>
              <span className={styles.lab}>{label}</span>
            </span>
          ))}
        </div>
        <a className={styles.cta} href={signupHref('/', 'hst-banner')}>Register free</a>
      </div>
    </div>
  );
}
