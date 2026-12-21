import Link from 'next/link';
import styles from './mls.module.css';
import { fmtPrice, MLS_DISCLAIMER, type MlsListing } from '../../lib/proptx';
import { SaveHeart, ListingPhoto } from './search';
import { MlsMap } from './map';
import { resolvePin } from '../../lib/mls-map-pins';
import { cardId, pinLabel } from '../../lib/map-bbox';
import { KEYWORD_IDS, MLS_MAX_SHOWN, keywordParam, loadMoreHref } from '../../lib/mls-filters';
import { MonthlyLine, MediaBadge, GoodDealBadge } from '../components/Phase2Bayut';
import SharedNav, { type SharedNavDoor } from '../components/SharedNav';
export function Header({active='resale'}:{active?:SharedNavDoor}={}){return <SharedNav active={active}/>}
export function Disclaimer(){return <p className={styles.disclaimer}>{MLS_DISCLAIMER}</p>}
export function ListingGrid({rows,sold=false,rental=false,badges={},deals={}}:{rows:MlsListing[],sold?:boolean,rental?:boolean,badges?:Record<string,string>,deals?:Record<string,string>}){return <div className={styles.grid}>{rows.map(l=>{const price=sold?l.ClosePrice:l.ListPrice;return <article className={styles.card} key={l.ListingKey} id={cardId(l.ListingKey)} data-listing-key={l.ListingKey}>
<div className={styles.photoWrap}><Link className={styles.photo} href={sold?'/mls/sold':`/mls/${encodeURIComponent(l.ListingKey)}`}><ListingPhoto src={l.Media?.[0]?.MediaURL} alt={l.UnparsedAddress??'MLS listing'}/>
<span className={styles.badge}>{sold?'SOLD':rental?'FOR LEASE':'FOR SALE'}</span>{badges[l.ListingKey]&&<span className={styles.ohBadge}>{badges[l.ListingKey]}</span>}
<span className={styles.priceHero}>{fmtPrice(price)}{rental&&<small>/mo</small>}</span>{(l.VirtualTourUrl)&&<span style={{position:'absolute',bottom:10,right:10}}><MediaBadge virtualTourUrl={l.VirtualTourUrl}/></span>}</Link><SaveHeart id={l.ListingKey}/></div>
<div className={styles.cardBody}>
<div className={styles.addr}>{l.UnparsedAddress??'Address on request'}</div>
<div className={styles.city}>{[l.CityRegion,l.City,l.StateOrProvince,l.PostalCode].filter(Boolean).join(', ')}</div>
<div className={styles.meta}>{l.BedroomsTotal?<span>{l.BedroomsTotal} bed</span>:null}{l.BathroomsTotalInteger?<span>{l.BathroomsTotalInteger} bath</span>:null}<span>{l.PropertySubType??l.PropertyType??'Home'}</span>{l.LivingArea?<span>{l.LivingArea.toLocaleString('en-CA')} sq ft</span>:null}{l.ParkingTotal?<span>{l.ParkingTotal} parking</span>:null}{!l.LivingArea&&l.LivingAreaRange?<span>{l.LivingAreaRange} sq ft</span>:null}{!l.LivingArea&&!l.LivingAreaRange?<span>Size not listed</span>:null}{rental&&l.Furnished?<span>{l.Furnished==='Partially'?'Partially furnished':l.Furnished}</span>:null}{l.DaysOnMarket!=null?<span>{l.DaysOnMarket} days on market</span>:null}{!sold&&l.OriginalListPrice&&l.ListPrice&&l.OriginalListPrice>l.ListPrice?<span className={styles.reduced}>Reduced from {fmtPrice(l.OriginalListPrice)}</span>:null}</div>
{sold&&<div className={styles.credit}>Listed {fmtPrice(l.ListPrice)}{l.CloseDate?` · Closed ${l.CloseDate}`:''}</div>}
{deals[l.ListingKey]&&<div style={{marginTop:6}}><GoodDealBadge label={deals[l.ListingKey]}/></div>}{!sold&&!rental&&<MonthlyLine price={l.ListPrice}/>}<div className={styles.credit}>Listed by {l.ListOfficeName??'listing brokerage'}{` · MLS® ${l.ListingId??l.ListingKey}`}</div>
{!sold&&<><Link className={styles.view} href={`/mls/${encodeURIComponent(l.ListingKey)}`}>{rental?'View rental':'View home'} →</Link>{' '}<Link className={styles.view} href={`/decision?${rental?'rent':'mls'}=${encodeURIComponent(l.ListingKey)}`}>＋ Compare vs precon / rent</Link></>}
</div></article>})}</div>}
export function MapPanel({rows=[],sold=false,rental=false,city,searchArea=false,sp}:{rows?:MlsListing[],sold?:boolean,rental?:boolean,city?:string,searchArea?:boolean,sp?:Record<string,string|undefined>}){
 // Sold (VOW) stays exact-only; active sale/rental gets labelled approximate
 // area pins until the exact address geocode lands, then exact replaces it.
 const pins=rows.flatMap(l=>{const p=sold?(l.Latitude&&l.Longitude?{lat:l.Latitude,lng:l.Longitude,precision:'exact' as const,tier:'exact' as const,basis:'address'}:null):resolvePin(l);if(!p)return[];
  const price=sold?l.ClosePrice:l.ListPrice;const approx=p.precision==='approximate';
  return [{key:l.ListingKey,lat:p.lat,lng:p.lng,precision:p.precision,tier:p.tier,label:pinLabel(price,{rental,approximate:approx,fallback:l.City??''}),href:sold?'/mls/sold':`/mls/${encodeURIComponent(l.ListingKey)}`,brokerage:l.ListOfficeName,title:`${l.UnparsedAddress??l.City??''}${approx?` (${p.tier}-area pin, ${p.basis} — exact location pending)`:''}`,price,address:l.UnparsedAddress,city:l.City,beds:l.BedroomsTotal,baths:l.BathroomsTotalInteger,type:l.PropertySubType??l.PropertyType,mls:l.ListingId??l.ListingKey,photo:l.Media?.[0]?.MediaURL,sqft:l.LivingArea,days:l.DaysOnMarket}];});
 const pinsUrl=sold?undefined:`/api/mls/pins?${new URLSearchParams({kind:rental?'rental':'sale',...Object.fromEntries(Object.entries(sp??{}).filter(([k,v])=>v&&['city','q','min','max','beds','baths','type','parking','sqft','basement','lot','bbox','dom','drop',...KEYWORD_IDS.map(keywordParam)].includes(k)))}).toString()}`;
 return <aside id="listing-map" className={styles.map} aria-label="Listing map"><MlsMap pins={pins} pinsUrl={pinsUrl} city={city??rows[0]?.City} searchArea={searchArea} kind={sold?'sold':rental?'rental':'sale'}/></aside>}
export function LoadMore({path,sp,shown,count,returned,noun='homes'}:{path:string,sp:Record<string,string|undefined>,shown:number,count:number,returned:number,noun?:string}){
 if(count<=returned&&returned<=18)return null;
 const capped=returned<count&&shown>=MLS_MAX_SHOWN;
 return <div className={styles.loadMore} id="load-more">
  <p>{`Showing ${returned.toLocaleString('en-CA')} of ${count.toLocaleString('en-CA')} ${noun}`}</p>
  {returned<count&&!capped&&<Link className={styles.loadMoreBtn} href={loadMoreHref(path,sp,shown)} scroll={false}>Load more {noun}</Link>}
  {capped&&<p className={styles.loadMoreNote}>Showing the first {MLS_MAX_SHOWN.toLocaleString('en-CA')} — narrow your filters or search the map area to see the rest.</p>}
  {returned>=count&&count>18&&<p className={styles.loadMoreNote}>All matching {noun} shown.</p>}
 </div>}
