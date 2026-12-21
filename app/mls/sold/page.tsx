'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../../lib/supabase';
import type { MlsListing } from '../../../lib/proptx';
import styles from '../mls.module.css';
import { Header, Disclaimer, ListingGrid, MapPanel } from '../ui';
import { SearchPanel } from '../filters';
export default function SoldPage() {
  const [state,setState]=useState<'loading'|'signedout'|'terms'|'ready'>('loading');
  const [rows,setRows]=useState<MlsListing[]>([]);const [sp,setSp]=useState<Record<string,string>>({});const [msg,setMsg]=useState('');const [configured,setConfigured]=useState(true);const [name,setName]=useState('');const [hasName,setHasName]=useState(false);
  useEffect(()=>{setSp(Object.fromEntries(new URLSearchParams(window.location.search)));supabase.auth.getSession().then(({data})=>{setHasName(!!data.session?.user?.user_metadata?.full_name);setState(data.session?'terms':'signedout')})},[]);
  async function load(){const{data}=await supabase.auth.getSession();if(!data.session){setState('signedout');return}
    if(!hasName){if(name.trim().length<2){setMsg('Enter your full name to complete VOW registration.');return} await supabase.auth.updateUser({data:{full_name:name.trim()}});setHasName(true)}
    const qs=new URLSearchParams(window.location.search).toString();const r=await fetch('/api/mls/sold'+(qs?'?'+qs:''),{headers:{Authorization:`Bearer ${data.session.access_token}`,'x-vow-terms':'accepted'}});const d=await r.json();
    if(!r.ok){setMsg(d.error??'Could not load sold data.');return} setConfigured(!!d.configured);if(!d.configured)setMsg('No sold listings synced yet for this view.');setRows(d.listings??[]);setState('ready')}
  return <main className={styles.page}><Header/>
  <section className={styles.hero}><div className={styles.heroIn}><div className={styles.eyebrow}>Findle VOW · Registered users</div><h1>What homes really sold for.</h1><p>Sold prices and history for registered Findle users who accept the VOW terms. Private by design — never public.</p>
  <div className={styles.statusBar}><Link href="/mls">Sale</Link><Link href="/rentals">Lease</Link><Link className={styles.on} href="/mls/sold">Sold</Link><Link href="/home-evaluation">Sell</Link><Link href="/directory">Pre-con</Link><Link href="/sign-in">Saved / Watch</Link></div></div></section>
  <div className={styles.wrap}>
  {state==='loading'&&<div className={styles.lock}><div className={styles.lockIcon} aria-hidden="true"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#0A8EA3" strokeWidth="2"><rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg></div><h2>Checking your account…</h2></div>}
  {state==='signedout'&&<div className={styles.lock}><div className={styles.lockIcon} aria-hidden="true"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#0A8EA3" strokeWidth="2"><rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg></div><h2>Sold data is members-only</h2><p>Registration is free: name, email and password, verify your email, then accept the VOW terms to see sold prices, list-vs-sold and closing dates. Sold data is never public and never emailed.</p><Link className={styles.cta} href="/sign-in">Sign in / create free account</Link></div>}
  {state==='terms'&&<div className={styles.lock}><div className={styles.lockIcon}>✓</div><h2>One tap to sold prices</h2><p>By continuing you accept the <Link href="/terms">VOW terms</Link>: personal, non-commercial use only, no redistribution, bona fide interest in buying/selling/leasing, and a lawful broker-consumer relationship with Sam Sharma, REALTOR®, Century 21 Property Zone Realty Inc., Brokerage for this data access (not a representation agreement).</p>{!hasName&&<input value={name} onChange={e=>setName(e.target.value)} placeholder="Your full name" style={{display:'block',width:'100%',maxWidth:360,margin:'12px auto',padding:'12px 16px',borderRadius:12,border:'1px solid #D0D5DD',fontSize:16}}/>}{msg&&<p>{msg}</p>}<button className={styles.accept} onClick={load}>I accept — show sold listings</button></div>}
  {state==='ready'&&<><SearchPanel kind="sold" sp={sp}/><div className={styles.toolbar}><div><h2>Recently sold</h2><p>{msg||`${rows.length} sold listings`}</p></div><div className={styles.tabs}><Link href="/mls">For sale</Link><Link className={styles.on} href="/mls/sold">Sold</Link></div></div>
  <div className={styles.layout}><div>{configured&&rows.length?<ListingGrid rows={rows} sold/>:<div className={styles.notice}>No sold listings match yet.</div>}</div><MapPanel rows={rows} sold/></div></>}
  <Disclaimer/></div></main>;
}
