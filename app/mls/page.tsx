import type { Metadata } from 'next';
import Link from 'next/link';
import { fetchListings } from '../../lib/proptx';
import styles from './mls.module.css';
import { Header, Disclaimer, ListingGrid, LoadMore, MapPanel } from './ui';
import { SearchPanel } from './filters';
import { parseBBox, viewHref, buildMapUrl } from '../../lib/map-bbox';
import { activeKeywords, coverageText, normalizeLotFt, parseShown } from '../../lib/mls-filters';
import { deltaRefreshMinsFromEnv } from '../../lib/mls-coverage';
import { openHouseBadges } from '../../lib/open-house';
import { estimateFromComps } from '../../lib/purchase-test';
import { WhatsAppAlertOptIn } from '../components/Phase2Bayut';
import { goodDealLabel } from '../../lib/phase2-bayut';
export const metadata: Metadata = { title: 'MLS® Resale Homes | Findle', description: 'Active MLS® resale listings on Findle under an approved IDX agreement.', robots: { index: false }, alternates: { canonical: 'https://www.findle.global/mls' } };
const cities=['Brampton','Mississauga','Toronto','Caledon','Oakville','Milton','Vaughan','Whitby'];
export default async function MlsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const num=(v?:string)=>{const n=Number(v);return Number.isFinite(n)&&n>0?n:undefined};
  const view=sp.view==='map'?'map':'list';
  const bbox=parseBBox(sp.bbox);
  const shown=parseShown(sp.shown);
  const lotFt=normalizeLotFt(num(sp.lot));
  const spx={...sp,lot:lotFt?String(lotFt):undefined};
  const res=await fetchListings('idx',{bbox,city:sp.city,q:sp.q,sort:sp.sort,parking:num(sp.parking),sqft:num(sp.sqft),basement:sp.basement,lot:lotFt,min:num(sp.min),max:num(sp.max),beds:num(sp.beds),baths:num(sp.baths),type:sp.type,dom:num(sp.dom),drop:sp.drop==='1',kw:activeKeywords(k=>sp[k]),openHouse:sp.oh==='weekend'?'weekend':undefined,top:shown});
  const badges=await openHouseBadges(res.listings.map(l=>l.ListingKey));
  const compPool=res.listings.filter(x=>(x.ListPrice??0)>50000).map(x=>({key:x.ListingKey,price:x.ListPrice??0,beds:x.BedroomsTotal,baths:x.BathroomsTotalInteger,sqft:x.LivingArea,lat:x.GeoSource==='address'||!x.GeoSource?x.Latitude:undefined,lng:x.GeoSource==='address'||!x.GeoSource?x.Longitude:undefined,city:x.City,subType:x.PropertySubType,neighbourhood:x.CityRegion,postalCode:x.PostalCode}));
  const deals:Record<string,string>={};
  for(const l of res.listings){const d=goodDealLabel(estimateFromComps({key:l.ListingKey,price:l.ListPrice??0,beds:l.BedroomsTotal,baths:l.BathroomsTotalInteger,sqft:l.LivingArea,lat:l.GeoSource==='address'||!l.GeoSource?l.Latitude:undefined,lng:l.GeoSource==='address'||!l.GeoSource?l.Longitude:undefined,city:l.City,subType:l.PropertySubType,neighbourhood:l.CityRegion,postalCode:l.PostalCode},compPool));if(d)deals[l.ListingKey]=d;}
  return <main className={styles.page}><script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify({'@context':'https://schema.org','@type':'WebPage',name:'MLS® Resale Homes | Findle',url:'https://www.findle.global/mls',description:'Active MLS® resale listings on Findle under an approved IDX agreement.'})}} /><Header/>
  <section className={styles.hero}><div className={styles.heroIn}>
    <div className={styles.eyebrow}>Findle MLS® · Resale only</div>
    <h1>Resale homes. Real numbers.</h1>
    <p>Active MLS® resale homes only — photos, beds, baths, listing brokerage and cash-to-close. Pre-construction projects live in their own separate Findle section.</p>
    <SearchPanel kind="sale" sp={spx}/>
    <div className={styles.statusBar}><Link className={styles.on} href="/mls">Sale</Link><Link href="/rentals">Lease</Link><Link href="/mls/sold">Sold</Link><Link href="/home-evaluation">Sell</Link><Link href="/directory">Pre-con</Link><Link href="/open-houses">Open Houses</Link><Link href="/sign-in">Saved / Watch</Link></div><div className={styles.chips}>{cities.map(c=><Link key={c} href={`/mls?city=${encodeURIComponent(c)}`}>{c}</Link>)}</div>
  </div></section>
  <div className={styles.wrap}>
    <div className={styles.toolbar}><div><h2>{sp.city?`Homes in ${sp.city}`:'Resale homes for sale'}</h2><p>{coverageText(res.count,'active homes',res.checkedAt,new Date(),{refreshMins:deltaRefreshMinsFromEnv()})}</p></div>
    <div className={styles.viewToggle}><Link className={view==='list'?styles.on:''} href={viewHref('/mls',spx,'list')}>List</Link><Link className={view==='map'?styles.on:''} href={viewHref('/mls',spx,'map')+'#listing-map'}>Map</Link></div></div>
    
    <div className={styles.insightStrip}><div className={styles.insight}><b>Map + list</b><span>Scan prices by area, then open the home</span></div><div className={styles.insight}><b>Sold history</b><span>Members-only VOW sold prices</span></div><div className={styles.insight}><b>Watch alerts</b><span>New listings & price changes</span></div><div className={styles.insight}><b>Cash check</b><span>Deposit, closing & monthly payment</span></div></div>
        {bbox&&<div className={styles.notice}>Showing homes mapped inside the map area — exact, ~postal-area and ~city-area pins included (see map legend). <Link href={buildMapUrl('/mls',spx,{bbox:null,shown:null})}>Clear map area</Link></div>}
    {res.listings.length===0&&<div className={styles.notice}>No active listings match. Try widening city or price{bbox?' or clearing the map area':''}.</div>}
    {res.filterWarning&&<div className={styles.notice}>{res.filterWarning}</div>}
    <div className={`${styles.layout} ${view==='map'?styles.mapFirst:''}`}><div><ListingGrid rows={res.listings} badges={badges} deals={deals}/><LoadMore path="/mls" sp={spx} shown={shown} count={res.count} returned={res.listings.length}/></div><MapPanel rows={res.listings} city={sp.city} searchArea sp={spx}/></div>
    <div style={{marginTop:22}}><WhatsAppAlertOptIn label="Saved-search alerts on WhatsApp" context="new matches and price drops for this search"/></div>
    <div className={styles.watch}><div><h3>Watch this area</h3><p>Save a search for new resale listings and price drops in your city. Sold prices are members-only and never emailed — sign in to view sold history. Email alerts are on — create a free alert and we will email new matches and price drops, only with your consent. Unsubscribe anytime.</p></div><Link href="/sign-in">Create free alert</Link></div>
    <Disclaimer/>
  </div></main>;
}
