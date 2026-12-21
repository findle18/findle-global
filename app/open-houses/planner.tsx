'use client';
// Weekend route planner + WhatsApp reminder DRAFT (preview only).
// Nothing here sends: the draft is text for Sam to review and send
// himself. Automated WhatsApp reminders need Sam's separate go.
import { useMemo, useState } from 'react';
import styles from '../mls/mls.module.css';
import { openHouseWhen, planWeekendRoute, whatsappReminderDraft, type OpenHouse } from '../../lib/open-house';

export type PlannerStop = {
  openHouse: OpenHouse;
  address: string;
  city?: string;
  price?: string;
  brokerage?: string;
  photo?: string;
  href: string;
};

export function WeekendPlanner({ stops }: { stops: PlannerStop[] }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const chosen = useMemo(
    () => planWeekendRoute(stops.filter((s) => picked.includes(s.openHouse.openHouseKey))),
    [stops, picked],
  );
  const draft = whatsappReminderDraft(chosen);
  const toggle = (key: string) =>
    setPicked((p) => (p.includes(key) ? p.filter((k) => k !== key) : [...p, key]));
  return <>
    <div className={styles.ohList}>
      {stops.map((s) => <article className={styles.ohStop} key={s.openHouse.openHouseKey}>
        {s.photo ? <img decoding="async" src={s.photo} alt="" loading="lazy" /> : null}
        <div>
          <h3><a href={s.href}>{s.address}{s.city ? `, ${s.city}` : ''}</a></h3>
          <p><span className={styles.ohWhen}>{openHouseWhen(s.openHouse)}</span>
            {s.price ? ` · ${s.price}` : ''}{s.brokerage ? ` · Listed by ${s.brokerage}` : ''}</p>
          <label className={styles.ohPick}>
            <input type="checkbox" checked={picked.includes(s.openHouse.openHouseKey)}
              onChange={() => toggle(s.openHouse.openHouseKey)} />
            Add to my weekend route
          </label>
        </div>
      </article>)}
    </div>
    <section className={styles.planner} aria-label="Weekend route planner">
      <h2>Your weekend route</h2>
      {chosen.length === 0
        ? <p>Tick homes above and they are ordered here by open-house time. Travel time is not estimated — check the map before you leave.</p>
        : <ol>{chosen.map((s) => <li key={s.openHouse.openHouseKey}>
            {s.address}{s.city ? `, ${s.city}` : ''} — {openHouseWhen(s.openHouse)}</li>)}</ol>}
      {chosen.length > 0 && <>
        <p><b>WhatsApp reminder draft.</b> Preview only — nothing is sent from here. Copy it, review it, and send it yourself.</p>
        <textarea readOnly value={draft} aria-label="WhatsApp reminder draft" />
        <button type="button" className={styles.applyBtn} onClick={async () => {
          try { await navigator.clipboard.writeText(draft); setCopied(true); } catch { setCopied(false); }
        }}>{copied ? 'Copied' : 'Copy draft'}</button>
      </>}
    </section>
  </>;
}
