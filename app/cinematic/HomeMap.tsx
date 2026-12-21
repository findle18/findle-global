'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import './home-map.css';
import { ensureMapLibreWorker, MAP_STYLE_FALLBACKS } from '@/lib/map-fallback';
type F={geometry:{coordinates:[number,number]};properties:{key:string;price:number;label:string;address:string;city:string;beds:number;baths:number;type:string;brokerage:string;mls:string;photo:string;sqft?:number;days?:number;exact:number}};
export default function HomeMap(){
  const ref=useRef<HTMLDivElement>(null);const mapRef=useRef<unknown>(null);
  const [kind,setKind]=useState<'sale'|'rental'>('sale');const [city,setCity]=useState('');const [beds,setBeds]=useState('');const [max,setMax]=useState('');
  const [rows,setRows]=useState<F[]>([]);const rowsRef=useRef<F[]>([]);rowsRef.current=rows;const [count,setCount]=useState(0);const [sel,setSel]=useState('');const [draw,setDraw]=useState(false);const [radius,setRadius]=useState('5');const [note,setNote]=useState('');
  useEffect(()=>{const p=new URLSearchParams({kind});if(city)p.set('city',city);if(beds)p.set('beds',beds);if(max)p.set('max',max);
    fetch(`/api/mls/map?${p}`).then(r=>r.json()).then(d=>{setRows(d.features??[]);setCount(d.count??0);
      const map=mapRef.current as {getSource:(id:string)=>{setData:(d:unknown)=>void}|undefined}|null;
      map?.getSource('homes')?.setData(d);
    }).catch(()=>{});
  },[kind,city,beds,max]);
  useEffect(()=>{const map=mapRef.current as {getLayer:(id:string)=>unknown;setPaintProperty:(l:string,p:string,v:unknown)=>void}|null;
    if(!map?.getLayer?.('pins'))return;const c=kind==='rental'?'#0A8EA3':'#0B1533';
    try{map.setPaintProperty('clusters','circle-color',c);
    map.setPaintProperty('pins','circle-stroke-color',['case',['==',['get','exact'],1],c,'#B45309']);}catch{}},[kind,rows]);
  useEffect(()=>{let dead=false;
    (async()=>{const ml=await import('maplibre-gl');await import('maplibre-gl/dist/maplibre-gl.css' as never).catch(()=>{});
      if(dead||!ref.current)return;
      ensureMapLibreWorker(ml);
      let styleIdx=0;
      const map=new ml.Map({container:ref.current,style:MAP_STYLE_FALLBACKS[0] as never,center:[-79.55,43.72],zoom:9});
      mapRef.current=map;map.addControl(new ml.NavigationControl({showCompass:false}),'top-right');
      // Provider fallback chain: positron -> bright -> liberty -> OSM raster.
      map.on('error',()=>{if(!map.loaded()&&styleIdx<MAP_STYLE_FALLBACKS.length-1){styleIdx++;try{map.setStyle(MAP_STYLE_FALLBACKS[styleIdx] as never)}catch{}}});
      const ensureLayers=()=>{if(map.getSource('homes'))return;map.resize();map.addSource('homes',{type:'geojson',data:{type:'FeatureCollection',features:[]},cluster:true,clusterRadius:56,clusterMaxZoom:14});
        map.addLayer({id:'clusters',type:'circle',source:'homes',filter:['has','point_count'],paint:{'circle-color':'#0B1533','circle-radius':['step',['get','point_count'],20,10,26,30,34],'circle-stroke-color':'#42E5F7','circle-stroke-width':3}});
        map.addLayer({id:'cluster-count',type:'symbol',source:'homes',filter:['has','point_count'],layout:{'text-field':['get','point_count_abbreviated'],'text-size':14},paint:{'text-color':'#fff'}});
        map.addLayer({id:'pins',type:'circle',source:'homes',filter:['!',['has','point_count']],paint:{'circle-color':'#fff','circle-radius':19,'circle-stroke-color':['case',['==',['get','exact'],1],'#0B1533','#B45309'],'circle-stroke-width':3}});
        map.addLayer({id:'pin-labels',type:'symbol',source:'homes',filter:['!',['has','point_count']],layout:{'text-field':['get','label'],'text-size':11,'text-allow-overlap':false,'text-ignore-placement':false,'text-padding':5},paint:{'text-color':'#0B1533','text-halo-color':'#fff','text-halo-width':1}});
        map.on('click','clusters',async e=>{const f=map.queryRenderedFeatures(e.point,{layers:['clusters']})[0];const id=f?.properties?.cluster_id;const src=map.getSource('homes') as unknown as {getClusterExpansionZoom:(id:number)=>Promise<number>};const z=await src.getClusterExpansionZoom(id);map.easeTo({center:(f.geometry as unknown as {coordinates:[number,number]}).coordinates,zoom:z});});
        map.on('click','pins',e=>{const k=e.features?.[0]?.properties?.key;if(k)setSel(String(k));});
        // initial data
        fetch('/api/mls/map?kind=sale').then(r=>r.json()).then(d=>{(map.getSource('homes') as unknown as {setData:(d:unknown)=>void})?.setData(d)}).catch(()=>{});
      };
      map.on('load',ensureLayers);map.on('style.load',ensureLayers);})();
    return ()=>{dead=true;(mapRef.current as {remove:()=>void}|null)?.remove()};
  },[]);
  useEffect(()=>{const el=ref.current;if(!el)return;let start:{x:number;y:number}|null=null;
    const down=(e:PointerEvent)=>{if(draw)start={x:e.clientX,y:e.clientY}};
    const up=(e:PointerEvent)=>{if(draw&&start){const w=Math.abs(e.clientX-start.x);if(w>30){const map=mapRef.current as {project:(c:[number,number])=>{x:number;y:number}}|null;const r=el.getBoundingClientRect();
      const x1=Math.min(start.x,e.clientX)-r.left,x2=Math.max(start.x,e.clientX)-r.left,y1=Math.min(start.y,e.clientY)-r.top,y2=Math.max(start.y,e.clientY)-r.top;
      const inside=map?rowsRef.current.filter(f=>{const pt=map.project(f.geometry.coordinates);return pt.x>=x1&&pt.x<=x2&&pt.y>=y1&&pt.y<=y2}).length:0;
      setNote(`${inside} mapped home${inside===1?'':'s'} in your drawn area — use filters to narrow further; list unchanged.`)}else setNote('Drag a wider area on the map.');setDraw(false);start=null}};
    el.addEventListener('pointerdown',down);el.addEventListener('pointerup',up);
    return ()=>{el.removeEventListener('pointerdown',down);el.removeEventListener('pointerup',up)}},[draw]);
  return <section className="hm" aria-label="Map search resale and rental homes"><div className="cin-wrap">
    <div className="hm-head"><div><p className="hm-eyebrow">Map search · MLS®</p><h2>Search homes on the map.</h2><p>{rows.length.toLocaleString('en-CA')} featured on map · {count.toLocaleString('en-CA')} {kind==='sale'?'resale homes':'rentals'} total · ~ pins at city level where exact location is not in the feed.</p></div>
    <div className="hm-tabs" role="tablist" aria-label="Sale or lease"><button role="tab" aria-selected={kind==='sale'} className={kind==='sale'?'on':''} onClick={()=>setKind('sale')}>Sale</button><button role="tab" aria-selected={kind==='rental'} className={kind==='rental'?'on':''} onClick={()=>setKind('rental')}>Lease</button><Link href="/directory">Pre-construction</Link><Link href="/mls/sold">Sold · sign in</Link></div></div>
    <div className="hm-filters">
      <select aria-label="City" value={city} onChange={e=>setCity(e.target.value)}><option value="">All cities</option>{['Brampton','Mississauga','Toronto','Caledon','Oakville','Milton','Vaughan','Whitby'].map(c=><option key={c}>{c}</option>)}</select>
      <select aria-label="Bedrooms" value={beds} onChange={e=>setBeds(e.target.value)}><option value="">Any beds</option>{[2,3,4,5].map(v=><option key={v} value={v}>{v}+ beds</option>)}</select>
      <select aria-label="Max price" value={max} onChange={e=>setMax(e.target.value)}><option value="">Any price</option>{(kind==='rental'?[2000,2500,3000,4000]:[700000,900000,1100000,1500000]).map(v=><option key={v} value={v}>Up to ${v.toLocaleString('en-CA')}{kind==='rental'?'/mo':''}</option>)}</select>
      <button type="button" onClick={()=>{setDraw(!draw);setNote(draw?'':'Draw mode: drag on the map to set your area.')}}>{draw?'Drawing…':'Draw area'}</button>
      <select aria-label="Near me radius" value={radius} onChange={e=>setRadius(e.target.value)}>{[2,5,10].map(v=><option key={v} value={v}>{v} km</option>)}</select><button type="button" onClick={()=>{if(!navigator.geolocation){setNote('Location is not available on this device.');return}navigator.geolocation.getCurrentPosition(pos=>{const map=mapRef.current as {flyTo:(o:unknown)=>void}|null;map?.flyTo({center:[pos.coords.longitude,pos.coords.latitude],zoom:radius==='2'?13:radius==='10'?11:12});setNote(`Near you within about ${radius} km (city-level pins, approximate) —  — your location stayed on your phone and was not sent to Findle.`);},()=>setNote('Location permission was not granted.'))}}>Near me</button>
      <Link href={kind==='sale'?'/mls':'/rentals'}>All filters →</Link>
    </div>
    {note&&<p className="hm-note" role="status">{note}</p>}
    <div className="hm-legend" aria-label="Map legend">
      <span><i style={{background:'#0B1533'}}/>Sale</span>
      <span><i style={{background:'#0A8EA3'}}/>Lease</span>
      <Link href="/directory"><i style={{background:'#6D28D9'}}/>Pre-construction</Link>
      <Link href="/mls/sold"><i style={{background:'#64748B'}}/>Sold · sign in</Link>
      <span className="hm-legend-note">Showing {kind==='rental'?'Lease':'Sale'} · ~ = approximate city-level pin (exact location not in feed) · numbered circle = homes grouped, tap to zoom · tap a price pin for details</span>
    </div><div className="hm-grid"><div className="hm-mapwrap"><div ref={ref} className="hm-map" aria-label="Interactive map of homes"/>
    {(()=>{const f=rows.find(r=>r.properties.key===sel);if(!f)return null;const p=f.properties;return <div className="hm-info" role="dialog" aria-label="Selected home">
      <button type="button" aria-label="Close" onClick={()=>setSel('')}>×</button>
      <b>${p.price.toLocaleString('en-CA')}{kind==='rental'?'/mo':''}</b>
      <small>{p.address} · {p.city}</small>
      <small>{[p.beds?`${p.beds} bed`:null,p.baths?`${p.baths} bath`:null,p.type||null,p.sqft?`${p.sqft.toLocaleString('en-CA')} sq ft`:null,p.days!=null&&p.days>=0?`${p.days} days on market`:null].filter(Boolean).join(' · ')}</small>
      <small>{p.exact?'Exact address pin.':'Approximate city-level pin (~) — not the home’s exact spot.'}</small>
      <small>Listed by {p.brokerage} · MLS® {p.mls}</small>
      <Link href={`/mls/${encodeURIComponent(p.key)}`}>{kind==='rental'?'View rental →':'View home →'}</Link>
    </div>})()}
    </div>
    <div className="hm-list">{rows.slice(0,12).map(f=>{const p=f.properties;return <Link key={p.key} href={`/mls/${encodeURIComponent(p.key)}`} className={`hm-card ${sel===p.key?'sel':''}`} onMouseEnter={()=>setSel(p.key)}>
      {p.photo?<img decoding="async" src={p.photo} alt="" loading="lazy"/>:<span className="hm-noimg"/>}
      <span><b>${p.price.toLocaleString('en-CA')}{kind==='rental'?'/mo':''}</b><small>{p.address} · {p.city}</small><small>{p.beds} bed · {p.baths} bath · {p.type}</small><small>Listed by {p.brokerage} · MLS® {p.mls}</small></span></Link>})}
      {!rows.length&&<p className="hm-empty">Loading homes…</p>}</div></div>
  </div></section>;
}
