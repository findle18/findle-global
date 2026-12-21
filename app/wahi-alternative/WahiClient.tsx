'use client';
import { useState } from 'react';
import Link from 'next/link';
import styles from './phase1.module.css';

type Match = { kind: string; refKey: string; title: string; subtitle: string; href: string; priceText: string | null; brokerage: string | null };
type Result = { input: string; matches: Match[] };
const KIND_LABEL: Record<string, string> = { mls_sale: 'MLS® for sale', mls_rental: 'MLS® rental', precon: 'Pre-construction' };

export default function WahiClient() {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Result[] | null>(null);
  const [picked, setPicked] = useState<Record<string, Match>>({});
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const [shareUrl, setShareUrl] = useState('');
  const [listTitle, setListTitle] = useState('Our shortlist');
  const [yourName, setYourName] = useState('');
  // alert form
  const [email, setEmail] = useState(''); const [consent, setConsent] = useState(false);
  const [aKind, setAKind] = useState('sale'); const [aCity, setACity] = useState('');
  const [aMax, setAMax] = useState(''); const [aBeds, setABeds] = useState(''); const [aFreq, setAFreq] = useState('daily');
  const [alertMsg, setAlertMsg] = useState(''); const [alertErr, setAlertErr] = useState('');

  async function match() {
    setBusy(true); setErr(''); setMsg(''); setShareUrl('');
    try {
      const r = await fetch('/api/address-match', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Matching failed.');
      setResults(d.results);
      const auto: Record<string, Match> = {};
      for (const res of d.results) if (res.matches[0]) auto[`${res.matches[0].kind}:${res.matches[0].refKey}`] = res.matches[0];
      setPicked(auto);
      setMsg(`Matched ${d.matched} of ${d.results.length} pasted addresses. Tick the homes to share, then create your invite link.`);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  async function createList() {
    const items = Object.values(picked).map((m) => ({ kind: m.kind, refKey: m.refKey }));
    if (!items.length) { setErr('Tick at least one matched home first.'); return; }
    setBusy(true); setErr('');
    try {
      const r = await fetch('/api/shared-lists', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: listTitle, ownerName: yourName, items }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Could not create the list.');
      setShareUrl(`${window.location.origin}${d.url}`);
      setMsg('Shared list created. Send the invite link to your co-buyer — they can love or veto each home, no account needed to vote.');
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  async function createAlert() {
    setAlertErr(''); setAlertMsg(''); setBusy(true);
    try {
      const r = await fetch('/api/mls-alerts', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, consent, filters: { kind: aKind, city: aCity || null,
          maxPrice: aMax ? Number(aMax) : null, minBeds: aBeds ? Number(aBeds) : null, frequency: aFreq } }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Could not save the alert.');
      setAlertMsg(d.message);
    } catch (e: any) { setAlertErr(e.message); } finally { setBusy(false); }
  }

  return <>
    <section className={styles.panel} id="paste">
      <h2>1. Paste your saved addresses</h2>
      <p>Copy the addresses from wherever you saved them — one per line. Findle matches each one against active MLS® resale homes, MLS® rentals and pre-construction projects. No account needed to match.</p>
      <label className={styles.sub} htmlFor="addrs">Saved addresses (one per line, up to 30)</label>
      <textarea id="addrs" className={styles.textarea} value={text} onChange={(e) => setText(e.target.value)}
        placeholder={'123 Main Street, Brampton, ON\n45 Queen St W, Toronto\n…'} />
      <div className={styles.ctaRow}><button className={styles.btn} disabled={busy || !text.trim()} onClick={match}>
        {busy ? 'Matching…' : 'Match my saved homes'}</button></div>
      {err && <div className={`${styles.msg} ${styles.err}`} role="alert">{err}</div>}
      {msg && <div className={styles.msg}>{msg}</div>}
      {results?.map((res, i) => <div key={i}>
        <p className={styles.sub}><b>You pasted:</b> {res.input}</p>
        {res.matches.length === 0 && <p className={styles.sub}>No active match found — it may have sold, been leased, or the address may differ. Try <Link href="/mls">searching resale</Link> or <Link href="/rentals">rentals</Link>.</p>}
        {res.matches.map((m) => {
          const key = `${m.kind}:${m.refKey}`;
          return <div className={styles.match} key={key}>
            <input type="checkbox" aria-label={`Share ${m.title}`} checked={!!picked[key]}
              onChange={(e) => setPicked((p) => { const n = { ...p }; if (e.target.checked) n[key] = m; else delete n[key]; return n; })} />
            <div className={styles.matchMain}>
              <span className={styles.kind}>{KIND_LABEL[m.kind] ?? m.kind}</span>
              <b><Link href={m.href}>{m.title}</Link></b>
              <div className={styles.sub}>{m.subtitle}</div>
              {m.priceText && <div className={styles.price}>{m.priceText}</div>}
              {m.brokerage && <div className={styles.sub}>Listed by {m.brokerage}</div>}
            </div>
          </div>;
        })}
      </div>)}
      {results && <>
        <h2 style={{ marginTop: 24 }}>2. Share with your co-buyer</h2>
        <p>Create one invite link. Your partner, spouse or co-buyer opens it and taps <b>Love</b> or <b>Veto</b> on each home — you both see the votes on the same list.</p>
        <div className={styles.formGrid}>
          <input className={styles.input} value={listTitle} onChange={(e) => setListTitle(e.target.value)} placeholder="List name" aria-label="List name" />
          <input className={styles.input} value={yourName} onChange={(e) => setYourName(e.target.value)} placeholder="Your name (optional)" aria-label="Your name" />
        </div>
        <button className={`${styles.btn} ${styles.btnGreen}`} disabled={busy} onClick={createList}>
          Create shared list + invite link</button>
        {shareUrl && <div className={styles.msg}>Invite link: <a href={shareUrl}>{shareUrl}</a>
          {' '}<button className={styles.voteBtn} onClick={() => navigator.clipboard?.writeText(shareUrl)}>Copy link</button></div>}
      </>}
    </section>

    <section className={styles.panel} id="alerts">
      <h2>3. MLS® saved-search alerts</h2>
      <p>Tell us the search once. Choose a daily digest or instant alerts for new listings and price drops. If a home leaves the market we send a sign-in link only — sold prices are members-only and never emailed. Free, unsubscribe any time.</p>
      <div className={styles.formGrid}>
        <input className={styles.input} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com" aria-label="Email" />
        <select className={styles.select} value={aKind} onChange={(e) => setAKind(e.target.value)} aria-label="Sale or rental">
          <option value="sale">For sale</option><option value="rental">For rent</option></select>
        <input className={styles.input} value={aCity} onChange={(e) => setACity(e.target.value)} placeholder="City (e.g. Brampton)" aria-label="City" />
        <input className={styles.input} inputMode="numeric" value={aMax} onChange={(e) => setAMax(e.target.value.replace(/[^0-9]/g, ''))} placeholder="Max price $" aria-label="Maximum price" />
        <select className={styles.select} value={aBeds} onChange={(e) => setABeds(e.target.value)} aria-label="Minimum bedrooms">
          <option value="">Any beds</option><option value="2">2+ beds</option><option value="3">3+ beds</option><option value="4">4+ beds</option></select>
        <select className={styles.select} value={aFreq} onChange={(e) => setAFreq(e.target.value)} aria-label="Alert frequency">
          <option value="daily">Daily digest</option><option value="instant">Instant alerts</option></select>
      </div>
      <label className={styles.check}><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>Email me MLS® saved-search alerts (new listings and price drops matching these filters, at the frequency I chose; if a home leaves the market, a sign-in link only — sold prices are never emailed). I can unsubscribe at any time.</span></label>
      <button className={`${styles.btn} ${styles.btnGreen}`} disabled={busy} onClick={createAlert}>Create free alert</button>
      {alertErr && <div className={`${styles.msg} ${styles.err}`} role="alert">{alertErr}</div>}
      {alertMsg && <div className={styles.msg}>{alertMsg}</div>}
    </section>
  </>;
}
