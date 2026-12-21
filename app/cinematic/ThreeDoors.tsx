'use client';

// Three doors. One Findle. (Sam, Dec 14, 2026)
// Buy / Rent / Finance doors on the homepage hero. Inside Buy,
// Pre-construction (858+ projects, guided search) and Resale MLS®
// (/mls, IDX/VOW) stay fully separate — separate tabs, separate
// searches, separate results, never mixed (Sam, Dec 14).
// Rent: live MLS® lease listings at /rentals (IDX, Dec 14).
// Finance links the live hub.
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import GuidedIntake from '../components/GuidedIntake';
import './three-doors.css';

type Door = 'buy' | 'rent' | 'finance';
type BuyMode = 'pre' | 'resale';

const DOORS: { id: Door; label: string; sub: string }[] = [
  { id: 'buy', label: 'Buy', sub: 'New builds + resale' },
  { id: 'rent', label: 'Rent', sub: 'Rental homes' },
  { id: 'finance', label: 'Finance', sub: 'Check your cash' },
];

export default function ThreeDoorHero({ countText }: { countText: string | null }) {
  const router = useRouter();
  const [door, setDoor] = useState<Door>('buy');
  const [buyMode, setBuyMode] = useState<BuyMode>('pre');
  const [q, setQ] = useState('');

  const mode = door === 'buy' ? buyMode : door;
  const [filters, setFilters] = useState<Record<string,{max:string;beds:string;type:string}>>({resale:{max:'',beds:'',type:''},rent:{max:'',beds:'',type:''}});
  const f = filters[mode==='rent'?'rent':'resale'];
  const setF = (k:'max'|'beds'|'type',v:string)=>setFilters(prev=>({...prev,[mode==='rent'?'rent':'resale']:{...prev[mode==='rent'?'rent':'resale'],[k]:v}}));
  const [sugg, setSugg] = useState<{label:string;sub:string;href:string}[]>([]);
  const [openSugg, setOpenSugg] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>|null>(null);
  useEffect(()=>{ if(timer.current)clearTimeout(timer.current); if((mode!=='resale'&&mode!=='rent')||q.trim().length<2){setSugg([]);return}
    timer.current=setTimeout(async()=>{try{const r=await fetch(`/api/mls/suggest?kind=${mode==='rent'?'rental':'sale'}&q=${encodeURIComponent(q)}`);const d=await r.json();setSugg(d.suggestions??[]);setOpenSugg(true)}catch{setSugg([])}},220);
  },[q,mode]);
  const copy = {
    resale: {
      placeholder: 'City, neighbourhood or address',
      go: 'Search resale',
      hint: 'Resale MLS® only — for-sale listings public · sold history with free VOW sign-in. Pre-construction stays separate.',
    },
    rent: {
      placeholder: 'City or neighbourhood',
      go: 'Explore rentals',
      hint: 'Live MLS® rentals — real monthly rent, photos and brokerage on every home.',
    },
    finance: {
      placeholder: 'Home price, e.g. 850000',
      go: 'Check cash',
      hint: 'Deposits, down payment, closing costs and monthly payment — before you commit.',
    },
  } as const;

  const CITIES = ['Brampton','Mississauga','Toronto','Caledon','Oakville','Milton','Vaughan','Whitby'];
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const v = q.trim();
    if (mode === 'finance') { router.push('/finance'); return; }
    const p = new URLSearchParams();
    if (v) p.set(CITIES.some(c=>c.toLowerCase()===v.toLowerCase()) ? 'city' : 'q', v);
    if (f.max) p.set('max', f.max);
    if (f.beds) p.set('beds', f.beds);
    if (f.type) p.set('type', f.type);
    const base = mode === 'rent' ? '/rentals' : '/mls';
    router.push(p.toString() ? `${base}?${p}` : base);
  };

  return (
    <div className="td-hero">
      <p className="gf-hero-eyebrow">Discover Tomorrow Today</p>
      <h1 className="gf-hero-title">
        Three doors. <em>One Findle.</em>
      </h1>
      <p className="gf-hero-supporting">Buy, rent, or finance your next home.</p>

      <div className="td-panel">
        <div className="td-toggle" role="tablist" aria-label="Buy, rent or finance">
          {DOORS.map((d) => (
            <button
              key={d.id}
              type="button"
              role="tab"
              aria-selected={door === d.id}
              className={door === d.id ? 'td-tab td-tab-active' : 'td-tab'}
              onClick={() => setDoor(d.id)}
            >
              {d.label}
              <small>{d.sub}</small>
            </button>
          ))}
        </div>

        {door === 'buy' ? (
          <div className="td-subtabs" role="tablist" aria-label="Pre-construction or resale">
            <button
              type="button"
              role="tab"
              aria-selected={buyMode === 'pre'}
              className={buyMode === 'pre' ? 'td-sub td-sub-active' : 'td-sub'}
              onClick={() => setBuyMode('pre')}
            >
              Pre-construction{countText ? ` · ${countText}+` : ''}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={buyMode === 'resale'}
              className={buyMode === 'resale' ? 'td-sub td-sub-active' : 'td-sub'}
              onClick={() => setBuyMode('resale')}
            >
              Resale MLS®
            </button>
          </div>
        ) : null}

        {mode === 'pre' ? (
          <>
            <GuidedIntake hideHeading />
            <p className="td-hint">
              Pre-construction and resale stay separate — separate searches, separate results.
            </p>
          </>
        ) : (
          <form className="td-search" onSubmit={submit} role="search">
            <span className="td-search-icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg></span>
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)} onFocus={()=>sugg.length&&setOpenSugg(true)} onBlur={()=>setTimeout(()=>setOpenSugg(false),180)}
              placeholder={copy[mode].placeholder}
              aria-label={copy[mode].placeholder}
              autoComplete="off"
              inputMode={mode === 'finance' ? 'numeric' : undefined}
            />
            {q && <button type="button" className="td-clear" aria-label="Clear search" onClick={()=>setQ('')}><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>}
            <button type="submit">{copy[mode].go} →</button>
            {openSugg && sugg.length>0 && <div className="td-suggest" role="listbox" aria-label="Search suggestions"><div className="td-suggest-head">Suggested homes and places</div>{sugg.map((x,i)=><a key={i} href={x.href}><span className="td-suggest-pin" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11z"/><circle cx="12" cy="10" r="2.6"/></svg></span><span className="td-suggest-text"><b>{x.label}</b><small>{x.sub}</small></span><span aria-hidden="true">→</span></a>)}</div>}
            {(mode==='resale'||mode==='rent') && <>
              <div className="td-quick" aria-label="Popular cities">{CITIES.map(c=><button key={c} type="button" className={q===c?'td-chip-on':undefined} aria-pressed={q===c} onClick={()=>setQ(q===c?'':c)}>{c}</button>)}</div>
              <div className="td-filters">
                <label><span>{mode==='rent'?'Max rent':'Budget'}</span><select value={f.max} onChange={e=>setF('max',e.target.value)} aria-label={mode==='rent'?'Maximum rent':'Budget'}><option value="">Any price</option>{(mode==='rent'?[2000,2500,3000,3500,4000]:[700000,900000,1100000,1400000,1800000]).map(v=><option key={v} value={v}>Up to ${mode==='rent'?v.toLocaleString('en-CA'):(v/1000000>=1?`${v/1000000}M`:`${v/1000}K`)}{mode==='rent'?'/mo':''}</option>)}</select></label>
                <label><span>Beds</span><select value={f.beds} onChange={e=>setF('beds',e.target.value)} aria-label="Bedrooms"><option value="">Any beds</option>{[2,3,4,5].map(v=><option key={v} value={v}>{v}+</option>)}</select></label>
                <label><span>Type</span><select value={f.type} onChange={e=>setF('type',e.target.value)} aria-label="Home type"><option value="">All types</option><option>Detached</option><option>Semi-Detached</option><option>Townhouse</option><option>Condo</option>{mode==='rent'&&<option>Basement</option>}</select></label>
              </div>
            </>}
            <p className="td-hint">{copy[mode].hint}</p>
          </form>
        )}
      </div>
    </div>
  );
}

export function ThreeDoorCards({ countText }: { countText: string | null }) {
  return (
    <section className="td-doors" aria-label="Three doors — buy, rent, finance">
      <div className="cin-wrap td-doors-grid">
        <article className="td-door">
          <span className="td-tag">Door 1 · Buy</span>
          <h2>Buy a home</h2>
          <a className="td-choice" href="/directory">
            <span>
              Pre-construction
              <small>Builder projects, prices &amp; deposits</small>
            </span>
            <b>{countText ? `${countText}+` : 'Browse'}</b>
          </a>
          <a className="td-choice" href="/mls">
            <span>
              Resale MLS®
              <small>For sale + sold history, map search</small>
            </span>
            <b>Map</b>
          </a>
          <p>Choose your path first. Pre-construction and resale are never mixed.</p>
        </article>

        <article className="td-door">
          <span className="td-tag">Door 2 · Rent</span>
          <h2>Rent a home</h2>
          <div className="td-big">
            Find your <span>next rental</span>
          </div>
          <p>
            Live MLS® rental homes across the GTA — monthly rent, photos and
            listing brokerage on every card.
          </p>
          <ul className="td-chips">
            <li>Rental search</li>
            <li>Saved areas</li>
            <li>New-listing alerts</li>
          </ul>
          <a className="td-cta td-cta-rent" href="/rentals">
            Explore rentals →
          </a>
        </article>

        <article className="td-door">
          <span className="td-tag">Door 3 · Finance</span>
          <h2>Finance it</h2>
          <div className="td-big">
            Know your <span>cash needed</span>
          </div>
          <p>
            Deposits, down payment, closing costs and monthly payment — check the
            numbers before you commit.
          </p>
          <ul className="td-chips">
            <li>Cash-to-close</li>
            <li>Monthly payment</li>
            <li>Readiness check</li>
          </ul>
          <a className="td-cta td-cta-finance" href="/finance">
            Check your numbers →
          </a>
        </article>
      </div>
      <p className="td-strip">
        <strong>Buy. Rent. Finance. One free account.</strong>{' '}
        Alerts, saved homes and finance tools in one place.{' '}
        <a href="/sign-in">Create free account →</a>
      </p>
    </section>
  );
}
