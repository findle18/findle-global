'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import styles from './mls.module.css';
import { supabase } from '../../lib/supabase';
type S = { label: string; sub: string; href: string };
export function SearchBar({ kind = 'sale', defaultValue = '' }: { kind?: 'sale' | 'rental'; defaultValue?: string }) {
  const [q, setQ] = useState(defaultValue); const [items, setItems] = useState<S[]>([]); const [open, setOpen] = useState(false); const [loading, setLoading] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    // Latest-wins repair: abort + sequence-guard so a slow earlier
    // response can never overwrite suggestions for the current query.
    const mySeq = ++seq.current;
    if (q.trim().length < 2) { setItems([]); setLoading(false); return; }
    const ctrl = new AbortController();
    setLoading(true); timer.current = setTimeout(async () => {
      try {
        const r = await fetch(`/api/mls/suggest?kind=${kind}&q=${encodeURIComponent(q.trim().slice(0,120))}`, { signal: ctrl.signal });
        if (!r.ok) throw new Error('suggest failed');
        const d = await r.json();
        if (seq.current !== mySeq) return;
        setItems(Array.isArray(d.suggestions) ? d.suggestions : []); setOpen(true);
      } catch { if (seq.current === mySeq && !ctrl.signal.aborted) setItems([]); }
      finally { if (seq.current === mySeq) setLoading(false); }
    }, 220);
    return () => { ctrl.abort(); if (timer.current) clearTimeout(timer.current); };
  }, [q, kind]);
  return <div className={styles.searchWrap}>
    <span className={styles.searchIcon} aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg></span>
    <input name="q" value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => items.length && setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 180)}
      placeholder={kind === 'rental' ? 'Search address, city, postal code or MLS® #' : 'Search address, city, postal code or MLS® #'} autoComplete="off" aria-label="Search homes" />
    {loading && <span className={styles.searchSpin} aria-label="Searching" />}{q && !loading && <button type="button" className={styles.clearBtn} onClick={() => setQ('')} aria-label="Clear search"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>}
    {open && items.length > 0 && <div className={styles.suggest} role="listbox" aria-label="Search suggestions"><div className={styles.suggestHead}>Suggested homes and places</div>{items.map((s, i) => <Link key={i} href={s.href} role="option" aria-selected="false"><span className={styles.suggestPin} aria-hidden="true"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11z"/><circle cx="12" cy="10" r="2.6"/></svg></span><span className={styles.suggestText}><b>{s.label}</b><span>{s.sub}</span></span><span className={styles.suggestArrow} aria-hidden="true">→</span></Link>)}</div>}
  </div>;
}
export function SaveHeart({ id }: { id: string }) {
  const [saved, setSaved] = useState(false);
  useEffect(() => { try { setSaved(JSON.parse(localStorage.getItem('findle-saved-homes') ?? '[]').includes(id)); } catch {} }, [id]);
  return <button type="button" aria-label={saved ? 'Saved' : 'Save home'} className={`${styles.heart} ${saved ? styles.heartOn : ''}`}
    onClick={(e) => { e.preventDefault(); try { const a: string[] = JSON.parse(localStorage.getItem('findle-saved-homes') ?? '[]'); const n = saved ? a.filter((x) => x !== id) : [...a, id]; localStorage.setItem('findle-saved-homes', JSON.stringify(n)); setSaved(!saved); supabase.auth.getSession().then(async({data})=>{if(!data.session)return; if(saved)await supabase.from('customer_saved_listings').delete().eq('user_id',data.session.user.id).eq('listing_key',id); else await supabase.from('customer_saved_listings').upsert({user_id:data.session.user.id,listing_key:id},{onConflict:'user_id,listing_key',ignoreDuplicates:true});}); } catch {} }}><svg width="19" height="19" viewBox="0 0 24 24" fill={saved ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 21s-7.5-4.7-10-9.3C.4 8.6 2.2 5 5.7 5c2 0 3.4 1.1 4.3 2.4h4C15 6.1 16.4 5 18.3 5c3.5 0 5.3 3.6 3.7 6.7C19.5 16.3 12 21 12 21z" transform="scale(.92) translate(1 0)"/></svg></button>;
}
export function DrawMap({ children }: { children: React.ReactNode }) {
  const [draw, setDraw] = useState(false); const [rect, setRect] = useState<null | { x: number; y: number; w: number; h: number }>(null); const start = useRef<{ x: number; y: number } | null>(null);
  const pos = (e: React.PointerEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 }; };
  return <div className={styles.drawWrap}
    onPointerDown={(e) => { if (!draw) return; start.current = pos(e); setRect({ ...start.current, w: 0, h: 0 }); }}
    onPointerMove={(e) => { if (!draw || !start.current) return; const p = pos(e); setRect({ x: Math.min(start.current.x, p.x), y: Math.min(start.current.y, p.y), w: Math.abs(p.x - start.current.x), h: Math.abs(p.y - start.current.y) }); }}
    onPointerUp={() => { if (draw) setDraw(false); }}>
    {children}
    <div className={styles.mapTools}><span>Map</span><span>List</span><button type="button" className={draw ? styles.drawOn : ''} onClick={() => { setDraw(!draw); setRect(null); }}>{draw ? 'Drawing… drag area' : 'Draw area'}</button></div>
    {rect && rect.w > 3 && <div className={styles.drawRect} style={{ left: `${rect.x}%`, top: `${rect.y}%`, width: `${rect.w}%`, height: `${rect.h}%` }}><span>Search area set — pins inside are your shortlist</span></div>}
  </div>;
}

export function ListingPhoto({ src, alt }: { src?: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return <span className={styles.photoPlaceholder} role="img" aria-label={alt}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img decoding="async" src="/assets/findle-logo.webp" alt="" aria-hidden="true" />
      <span>Photo unavailable</span>
    </span>;
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img decoding="async" src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} />;
}
