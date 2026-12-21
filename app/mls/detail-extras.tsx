'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabase';
import styles from './mls.module.css';
export function GateExtras({children,next}:{children:React.ReactNode;next:string}){
  const [inS,setInS]=useState<boolean|null>(null);
  useEffect(()=>{supabase.auth.getSession().then(({data})=>setInS(!!data.session))},[]);
  if(inS) return <>{children}</>;
  return <div className={styles.gateBox}><h2>More photos, history & alerts</h2>
    <p>Free account unlocks the full gallery, listing history, saved-home alerts and your portal. Price, address, brokerage and MLS® stay public above.</p>
    <Link className={styles.cta} href={`/sign-in?mode=signup&next=${encodeURIComponent(next)}`}>Create free account</Link>
    <Link className={`${styles.cta} ${styles.ctaDark}`} href={`/sign-in?next=${encodeURIComponent(next)}`}>Sign in</Link></div>;
}
export function ShowingForm({listingKey,address,rental}:{listingKey:string;address:string;rental?:boolean}){
  const [name,setName]=useState('');const [email,setEmail]=useState('');const [phone,setPhone]=useState('');
  const [times,setTimes]=useState<string[]>([]);const [consent,setConsent]=useState(false);const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);
  useEffect(()=>{supabase.auth.getSession().then(({data})=>{const u=data.session?.user;if(u){setEmail(u.email??'');setName(String(u.user_metadata?.full_name??''));setPhone(String(u.user_metadata?.phone??''))}})},[]);
  const opts=['Tomorrow morning','Tomorrow afternoon','Tomorrow evening','This weekend morning','This weekend afternoon','Weekday evening'];
  async function submit(e:React.FormEvent){e.preventDefault();setBusy(true);setMsg('');
    const {data}=await supabase.auth.getSession();
    const r=await fetch('/api/showing-request',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,email,phone,times,consent,listingKey,address,userId:data.session?.user?.id})});
    const d=await r.json();setMsg(d.message??d.error??'Something went wrong.');setBusy(false);}
  return <form id="showing" className={styles.showingForm} onSubmit={submit}>
    <h2>{rental?'Book a viewing':'Book a showing'}</h2>
    <p>Pick preferred times. Sam confirms availability with the listing brokerage — nothing is booked until he contacts you.</p>
    <div className={styles.timeChips}>{opts.map(o=><button type="button" key={o} aria-pressed={times.includes(o)} className={times.includes(o)?styles.timeOn:''} onClick={()=>setTimes(t=>t.includes(o)?t.filter(x=>x!==o):t.length<3?[...t,o]:t)}>{o}</button>)}</div>
    <input name="name" autoComplete="name" required placeholder="Your name" value={name} onChange={e=>setName(e.target.value)}/>
    <input name="email" type="email" autoComplete="email" inputMode="email" required placeholder="Email" value={email} onChange={e=>setEmail(e.target.value)}/>
    <input name="phone" type="tel" autoComplete="tel" inputMode="tel" placeholder="Phone (optional)" value={phone} onChange={e=>setPhone(e.target.value)}/>
    <label className={styles.consent}><input type="checkbox" required checked={consent} onChange={e=>setConsent(e.target.checked)}/> Sam / my assigned agent may contact me about this showing.</label>
    {msg&&<p role="status">{msg}</p>}
    <button className={styles.cta} disabled={busy} type="submit">{busy?'Sending…':'Request showing'}</button>
  </form>;
}
