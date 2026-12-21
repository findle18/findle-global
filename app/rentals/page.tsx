import type { Metadata } from 'next';
import Link from 'next/link';
import { fetchListings } from '../../lib/proptx';
import styles from '../mls/mls.module.css';
import { Header, Disclaimer, ListingGrid, LoadMore, MapPanel } from '../mls/ui';
import { SearchPanel } from '../mls/filters';
import { parseBBox, viewHref, buildMapUrl } from '../../lib/map-bbox';
import { activeKeywords, cleanMlsSearchParams, coverageText, mlsSearchHref, normalizeLotFt, parseFurnished, parseRentalUnit, parseShown } from '../../lib/mls-filters';
import { redirect } from 'next/navigation';
import { openHouseBadges } from '../../lib/open-house';
export const metadata: Metadata = { title: 'Rental Homes | Findle', description: 'Active MLS® rental and lease homes on Findle under an approved IDX agreement.', robots: { index: false }, alternates: { canonical: 'https://www.findle.global/rentals' } };
const cities=['Brampton','Mississauga','Toronto','Caledon','Oakville','Milton','Vaughan','Whitby'];
export default async function RentalsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const rawSp = await searchParams;
  // Clean URL repair: form submissions carry empty/default params and a
  // q that repeats the city; redirect once to the canonical URL.
  const cleaned = cleanMlsSearchParams(rawSp);
  const rawQs = new URLSearchParams(Object.entries(rawSp).filter(([,v])=>v!=null) as [string,string][]).toString();
  const cleanQs = new URLSearchParams(cleaned).toString();
  if (rawQs !== cleanQs) redirect(mlsSearchHref('/rentals', rawSp));
  const sp: Record<string,string|undefined> = cleaned;
  const num=(v?:string)=>{const n=Number(v);return Number.isFinite(n)&&n>0?n:undefined};
  const bbox=parseBBox(sp.bbox);
  const shown=parseShown(sp.shown);
  const lotFt=normalizeLotFt(num(sp.lot));
  const spx={...sp,lot:lotFt?String(lotFt):undefined};
  const res=await fetchListings('idx',{bbox,rental:true,city:sp.city,q:sp.q,sort:sp.sort,parking:num(sp.parking),sqft:num(sp.sqft),basement:sp.basement,lot:lotFt,min:num(sp.min),max:num(sp.max),beds:num(sp.beds),baths:num(sp.baths),type:sp.type,dom:num(sp.dom),drop:sp.drop==='1',kw:activeKeywords(k=>sp[k]),unit:parseRentalUnit(sp.unit),furnished:parseFurnished(sp.furnished),pets:sp.pets==='1',utilities:sp.utilities==='1',openHouse:sp.oh==='weekend'?'weekend':undefined,top:shown});
  const badges=await openHouseBadges(res.listings.map(l=>l.ListingKey));
  const view=sp.view==='map'?'map':'list';
  return <main className={styles.page}><Header active="rent"/>
  <section className={styles.hero}><div className={styles.heroIn}>
    <div className={styles.eyebrow}>Findle Rentals · MLS® lease listings</div>
    <h1>Rent a home you love.</h1>
    <p>Active MLS® rental homes with real monthly rent, photos and listing brokerage. Separate from pre-construction and resale — just rentals.</p>
    <SearchPanel kind="rental" sp={spx}/>
    <div className={styles.statusBar}><Link href="/mls">Sale</Link><Link className={styles.on} href="/rentals">Lease</Link><Link href="/mls/sold">Sold</Link><Link href="/home-evaluation">Sell</Link><Link href="/directory">Pre-con</Link><Link href="/open-houses">Open Houses</Link><Link href="/sign-in">Saved / Watch</Link></div><div className={styles.chips}>{cities.map(c=><Link key={c} href={`/rentals?city=${encodeURIComponent(c)}`}>{c}</Link>)}</div>
  </div></section>
  <div className={styles.wrap}>
    <div className={styles.toolbar}><div><h2>{sp.city?`Rentals in ${sp.city}`:'Rental homes'}</h2><p>{res.error ? 'Rental listings temporarily unavailable — this is not a zero result. Please retry.' : coverageText(res.count,'active rentals',res.checkedAt)}</p></div>
    <div className={styles.viewToggle}><Link className={view==='list'?styles.on:''} href={viewHref('/rentals',spx,'list')}>List</Link><Link className={view==='map'?styles.on:''} href={viewHref('/rentals',spx,'map')+'#listing-map'}>Map</Link></div></div>
    
    {bbox&&<div className={styles.notice}>Showing rentals mapped inside the map area — exact, ~postal-area and ~city-area pins included (see map legend). <Link href={buildMapUrl('/rentals',spx,{bbox:null,shown:null})}>Clear map area</Link></div>}
    {res.error&&<div className={styles.notice}>We could not load rentals just now, so no count is shown. <Link href={mlsSearchHref('/rentals',sp)}>Retry this search</Link> or <Link href="/rentals">browse all rentals</Link>.</div>}
    {!res.error&&res.listings.length===0&&<div className={styles.notice}>No rentals match yet. Try widening city or rent — or <Link href="/list-rental">join the rental alert list</Link>.</div>}
    {res.filterWarning&&<div className={styles.notice}>{res.filterWarning}</div>}
    <div className={`${styles.layout} ${view==='map'?styles.mapFirst:''}`}><div><ListingGrid rows={res.listings} rental badges={badges}/><LoadMore path="/rentals" sp={spx} shown={shown} count={res.count} returned={res.listings.length} noun="rentals"/></div><MapPanel rows={res.listings} rental city={sp.city} searchArea sp={spx}/></div>
    <div className={styles.watch}><div><h3>Have a home to rent out?</h3><p>List it with Findle and reach qualified tenants across the GTA.</p></div><Link href="/list-rental">List a rental →</Link></div>
    <Disclaimer/>
  </div></main>;
}
