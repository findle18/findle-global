'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import styles from '../../wahi-alternative/phase1.module.css';

type Item = { id: string; kind: string; title: string; subtitle: string; href: string;
  priceText: string | null; brokerage: string | null; unavailable: boolean; love: string[]; veto: string[] };
const KIND_LABEL: Record<string, string> = { mls_sale: 'MLS® for sale', mls_rental: 'MLS® rental', precon: 'Pre-construction' };

export default function SharedListPage() {
  const params = useParams();
  const token = String(params?.token ?? '');
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');
  const [name, setName] = useState('');
  const [myVotes, setMyVotes] = useState<Record<string, string>>({});

  function voterId() {
    let id = localStorage.getItem('findle-voter-id');
    if (!id) { id = crypto.randomUUID() + crypto.randomUUID(); localStorage.setItem('findle-voter-id', id); }
    return id;
  }
  async function load() {
    const r = await fetch(`/api/shared-lists/${encodeURIComponent(token)}`);
    const d = await r.json();
    if (!r.ok) { setErr(d.error || 'This shared list could not be loaded.'); return; }
    setData(d);
  }
  useEffect(() => { load(); setName(localStorage.getItem('findle-voter-name') || ''); }, []); // eslint-disable-line

  async function vote(item: Item, v: 'love' | 'veto') {
    const next = myVotes[item.id] === v ? 'none' : v;
    localStorage.setItem('findle-voter-name', name);
    const r = await fetch(`/api/shared-lists/${encodeURIComponent(token)}/vote`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId: item.id, vote: next, voterId: voterId(), voterName: name || 'Co-buyer' }),
    });
    const d = await r.json();
    if (!r.ok) { setErr(d.error || 'Vote failed.'); return; }
    setMyVotes((m) => ({ ...m, [item.id]: next === 'none' ? '' : next }));
    setData((prev: any) => ({ ...prev, items: prev.items.map((i: Item) =>
      i.id === item.id ? { ...i, love: d.love, veto: d.veto } : i) }));
  }

  return <main className={styles.page}>
    <p><Link href="/">← Findle</Link></p>
    {err && <div className={`${styles.msg} ${styles.err}`} role="alert">{err}</div>}
    {!data && !err && <p>Loading your shared list…</p>}
    {data && <>
      <div className={styles.eyebrow}>Shared shortlist{data.ownerName ? ` from ${data.ownerName}` : ''}</div>
      <h1 className={styles.h1}>{data.title}</h1>
      <p className={styles.lede}>Vote on each home together: <b>Love</b> the ones you want, <b>Veto</b> the ones you don&apos;t. Everyone with this link sees the same votes.</p>
      <div className={styles.formGrid}>
        <input className={styles.input} value={name} onChange={(e) => setName(e.target.value)}
          placeholder="Your name (shown with your votes)" aria-label="Your name" />
        <button className={styles.voteBtn} onClick={() => navigator.clipboard?.writeText(window.location.href)}>Copy invite link</button>
      </div>
      {data.items.map((item: Item) => <div className={styles.match} key={item.id}>
        <div className={styles.matchMain}>
          <span className={styles.kind}>{KIND_LABEL[item.kind] ?? item.kind}</span>
          <b>{item.unavailable ? item.title : <Link href={item.href}>{item.title}</Link>}</b>
          <div className={styles.sub}>{item.subtitle}</div>
          {item.unavailable
            ? <div className={styles.sub}>No longer an active listing — price hidden. <Link href="/mls">See active homes →</Link></div>
            : item.priceText && <div className={styles.price}>{item.priceText}</div>}
          {item.brokerage && <div className={styles.sub}>Listed by {item.brokerage}</div>}
          <div className={styles.voteRow}>
            <button className={`${styles.voteBtn} ${myVotes[item.id] === 'love' ? styles.voteOnLove : ''}`}
              onClick={() => vote(item, 'love')}>♥ Love{item.love.length ? ` (${item.love.length})` : ''}</button>
            <button className={`${styles.voteBtn} ${myVotes[item.id] === 'veto' ? styles.voteOnVeto : ''}`}
              onClick={() => vote(item, 'veto')}>✕ Veto{item.veto.length ? ` (${item.veto.length})` : ''}</button>
            <span className={styles.sub}>
              {item.love.length ? `Loved by ${item.love.join(', ')}. ` : ''}
              {item.veto.length ? `Vetoed by ${item.veto.join(', ')}.` : ''}
            </span>
          </div>
        </div>
      </div>)}
      <section className={styles.panel}>
        <h2>Keep searching together</h2>
        <p>Create a free Findle account to save homes, set MLS® alerts for new listings and price changes, and check your cash to close.</p>
        <div className={styles.ctaRow}>
          <Link className={styles.cta} href="/sign-in">Create free account</Link>
          <Link className={styles.ctaAlt} href="/wahi-alternative">Paste more saved addresses</Link>
          <a className={styles.ctaAlt} href="tel:+19058054955">Talk to Sales: 905-805-4955</a>
        </div>
      </section>
      {data.hasMls && <p className={styles.small}>{data.disclaimer}</p>}
    </>}
  </main>;
}
