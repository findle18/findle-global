'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabase';
import styles from '../mls/mls.module.css';
import { Header, Disclaimer } from '../mls/ui';
type Row=Record<string,unknown>;
export default function Portal(){
  const [state,setState]=useState<'loading'|'out'|'in'>('loading');
  const [saved,setSaved]=useState<Row[]>([]);const [searches,setSearches]=useState<Row[]>([]);const [alerts,setAlerts]=useState<Row[]>([]);
  const [share,setShare]=useState(false);const [msg,setMsg]=useState('');
  useEffect(()=>{(async()=>{
    const {data}=await supabase.auth.getSession();if(!data.session){setState('out');return}setState('in');
    const uid=data.session.user.id;
    try{const local:string[]=JSON.parse(localStorage.getItem('findle-saved-homes')??'[]');
      if(local.length)await supabase.from('customer_saved_listings').upsert(local.map(k=>({user_id:uid,listing_key:k})),{onConflict:'user_id,listing_key',ignoreDuplicates:true});
    }catch{}
    const [a,b,c,d]=await Promise.all([
      supabase.from('customer_saved_listings').select('*').eq('user_id',uid).order('created_at',{ascending:false}),
      supabase.from('saved_searches').select('*').eq('user_id',uid).order('created_at',{ascending:false}).limit(20),
      supabase.from('mls_saved_search_alerts').select('*').eq('user_id',uid).order('created_at',{ascending:false}).limit(20),
      supabase.from('customer_portal_preferences').select('*').eq('user_id',uid).maybeSingle(),
    ]);
    setSaved(a.data??[]);setSearches(b.data??[]);setAlerts((c.data as Row[])??[]);setShare(!!d.data?.share_with_agent);
  })()},[]);
  async function toggleShare(v:boolean){
    const {data}=await supabase.auth.getSession();if(!data.session)return;
    const {error}=await supabase.from('customer_portal_preferences').upsert({user_id:data.session.user.id,share_with_agent:v,consent_at:v?new Date().toISOString():null,updated_at:new Date().toISOString()});
    if(error){setMsg('Could not save. Try again.');return}setShare(v);setMsg(v?'Sharing on — your assigned agent can see saved homes.':'Sharing off — only you can see saved homes.');
  }
  async function remove(key:string){
    const {data}=await supabase.auth.getSession();if(!data.session)return;
    await supabase.from('customer_saved_listings').delete().eq('user_id',data.session.user.id).eq('listing_key',key);
    setSaved(s=>s.filter(r=>r.listing_key!==key));
  }
  return <main className={styles.page}><Header/><div className={styles.wrap}>
    <div className={styles.toolbar}><div><h2>Your Findle portal</h2><p>Saved homes, searches, alerts and shared lists in one place.</p></div>
    <div className={styles.tabs}><Link href="/mls">For Sale</Link><Link href="/rentals">Rent</Link><Link href="/mls/sold">Sold</Link></div></div>
    {state==='loading'&&<div className={styles.lock}><h2>Loading your portal…</h2></div>}
    {state==='out'&&<div className={styles.lock}><h2>Sign in to your portal</h2><p>Save homes, keep searches and alerts, share lists with family, and choose whether your assigned agent can see your saved homes.</p><Link className={styles.cta} href="/sign-in?next=/my-portal">Sign in / create free account</Link></div>}
    {state==='in'&&<>
      <section className={styles.panel} style={{marginBottom:18}}><h2>Privacy &amp; agent sharing</h2>
      <p style={{lineHeight:1.65,color:'#52657D'}}>Your saved homes are private by default. Turn sharing on only if you want your assigned Findle agent to see them in their CRM to help you. Sold/VOW data is never shared this way, and listing data is never sent to AI systems. You can turn this off anytime.</p>
      <label style={{display:'flex',gap:12,alignItems:'center',fontWeight:750}}><input type="checkbox" checked={share} onChange={e=>toggleShare(e.target.checked)} style={{width:22,height:22}}/> Share my saved homes with my assigned agent</label>
      {msg&&<p>{msg}</p>}</section>
      <section className={styles.panel} style={{marginBottom:18}}><h2>Saved homes ({saved.length})</h2>
      {saved.length?saved.map(r=><p key={String(r.id)} style={{display:'flex',justifyContent:'space-between',gap:12}}><Link href={`/mls/${encodeURIComponent(String(r.listing_key))}`}>MLS® {String(r.listing_key)} · {String(r.listing_kind)}</Link><button onClick={()=>remove(String(r.listing_key))}>Remove</button></p>):<p>No saved homes yet. Tap the heart on any resale or rental home.</p>}</section>
      <section className={styles.panel} style={{marginBottom:18}}><h2>Saved searches &amp; alerts</h2>
      {searches.length?searches.map(r=><p key={String(r.id)}>{String(r.name??'Saved search')}</p>):<p>No saved searches yet.</p>}
      {alerts.length?<p>{alerts.length} MLS® alert search{alerts.length>1?'es':''} on file.</p>:null}
      <p><Link href="/alerts">Manage alerts →</Link> · <Link href="/wahi-alternative">Shared lists &amp; paste saved homes →</Link></p></section>
    </>}
    <Disclaimer/></div></main>;
}
