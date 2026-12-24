import type { Metadata } from 'next';
import Link from 'next/link';
import { fetchListings, fmtPrice } from '../../../lib/proptx';
import { cookies } from 'next/headers';
import { ListingGrid } from '../ui';
import styles from '../mls.module.css';
import { Header, Disclaimer } from '../ui';
import { GateExtras, ShowingForm } from '../detail-extras';
import { classifyListing, priceBasisLabel, financeHref } from '../../../lib/listing-detail';
import { MlsMap } from '../map';
import { resolvePin, tierLabel } from '../../../lib/mls-map-pins';
import { pinLabel } from '../../../lib/map-bbox';
import { TestPurchasePanel } from '../test-purchase';
import { NeighbourhoodGuide } from '../neighbourhood-guide';
import { estimateFromComps, distanceKm, sqftFromRange, type CompHome } from '../../../lib/purchase-test';
import { neighbourhoodPlaces, marketStats } from '../../../lib/neighbourhood';
import { getCityContent } from '../../../lib/city-content';
import { citySlug } from '../../../lib/city-page';
import { MonthlyBreakdownPanel, WhatsAppAlertOptIn, GoodDealBadge, MediaBadge } from '../../components/Phase2Bayut';
import { goodDealLabel } from '../../../lib/phase2-bayut';
import ShareButton from '../../components/ShareButton';
import { listingShareText } from '../../../lib/share-card';
export async function generateMetadata({ params }: { params: Promise<{ key: string }> }): Promise<Metadata> {
  const { key } = await params;
  return {
    title: 'MLS® Listing | Findle',
    robots: { index: false },
    alternates: { canonical: `https://www.findle.global/mls/${encodeURIComponent(decodeURIComponent(key))}` },
  };
}
export default async function MlsDetail({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const res = await fetchListings('idx', { key: decodeURIComponent(key), top: 1 });
  const l = res.listings[0];
  const rental = l?.ListingKind==='rental';
  const cats = l ? classifyListing({kind:l.ListingKind,propertyType:l.PropertyType,propertySubType:l.PropertySubType,remarks:l.PublicRemarks}) : [];
  const photos = l?.Media?.map(m=>m.MediaURL).filter(Boolean) as string[] | undefined;
  const jar = await cookies(); const signedIn = jar.getAll().some(c=>c.name.includes('-auth-token'));
  const gallery = photos?.length ? photos.slice(0, signedIn?12:3) : [];
  const pin0 = l ? resolvePin(l) : null;
  const bbox = pin0?.tier==='exact' ? {minLat:pin0.lat-0.045,maxLat:pin0.lat+0.045,minLng:pin0.lng-0.06,maxLng:pin0.lng+0.06} : undefined;
  const compPool = l && !rental ? (await fetchListings('idx',{city:l.City,region:l.CityRegion,type:l.PropertySubType,rental,top:180,bbox})).listings.filter(x=>x.ListingKey!==l.ListingKey) : [];
  const similar = l ? (rental ? (await fetchListings('idx',{city:l.City,type:l.PropertySubType,beds:l.BedroomsTotal,rental,top:6})).listings.filter(x=>x.ListingKey!==l.ListingKey).slice(0,4) : compPool.slice(0,4)) : [];
  const pin = l ? resolvePin(l) : null;
  const subject = l ? { key:l.ListingKey, address:l.UnparsedAddress??l.City??'', price:l.ListPrice??0, beds:l.BedroomsTotal, baths:l.BathroomsTotalInteger, sqft:sqftFromRange(l.LivingAreaRange,l.LivingArea), lat:pin?.tier==='exact'?pin.lat:undefined, lng:pin?.tier==='exact'?pin.lng:undefined, city:l.City, subType:l.PropertySubType, neighbourhood:l.CityRegion, postalCode:l.PostalCode, lotSqft:l.LotWidthFt&&l.LotDepthFt?l.LotWidthFt*l.LotDepthFt:undefined, parking:l.ParkingTotal, yearBuilt:l.YearBuilt } : null;
  const activeComps: CompHome[] = compPool.filter(x=>(x.ListPrice??0)>50000).map(x=>({key:x.ListingKey,price:x.ListPrice??0,beds:x.BedroomsTotal,baths:x.BathroomsTotalInteger,sqft:sqftFromRange(x.LivingAreaRange,x.LivingArea),lat:x.GeoSource==='address'||!x.GeoSource?x.Latitude:undefined,lng:x.GeoSource==='address'||!x.GeoSource?x.Longitude:undefined,address:x.UnparsedAddress,brokerage:x.ListOfficeName,mls:x.ListingId??x.ListingKey,dom:x.DaysOnMarket,city:x.City,subType:x.PropertySubType,neighbourhood:x.CityRegion,postalCode:x.PostalCode,lotSqft:x.LotWidthFt&&x.LotDepthFt?x.LotWidthFt*x.LotDepthFt:undefined,parking:x.ParkingTotal,yearBuilt:x.YearBuilt}));
  const estimate = subject && !rental ? estimateFromComps(subject, activeComps) : null;
  const places = l && !rental ? await neighbourhoodPlaces(pin?.lat, pin?.lng, pin?.tier==='exact') : null;
  const stats = marketStats(compPool.map(x=>({price:x.ListPrice,dom:x.DaysOnMarket,originalPrice:x.OriginalListPrice,entryTs:x.OriginalEntryTs})));
  const cityFacts = l?.City ? (getCityContent(l.City)?.facts ?? []) : [];
  return <main className={styles.page}><Header/><div className={styles.wrap}>
    <p><Link href={rental?"/rentals":"/mls"}>← {rental?"All rentals":"All resale homes"}</Link></p>
    {!l && <section className={styles.panel}><h1 style={{fontSize:36,letterSpacing:'-.03em'}}>Listing not available</h1><p style={{lineHeight:1.65,color:'#52657D'}}>It may have sold, expired, or been withdrawn from the MLS® feed. <Link href="/mls">Browse active resale homes →</Link></p></section>}
    {l && <><div className={styles.heroGallery}><div className={styles.heroBadges}>
    {l.DaysOnMarket!=null&&<span className={`${styles.heroBadge} ${l.DaysOnMarket<=7?styles.heroBadgeNew:''}`}>{l.DaysOnMarket===0?'Listed today':`${l.DaysOnMarket} days on market`}</span>}
    {l.OriginalListPrice&&l.ListPrice&&l.OriginalListPrice>l.ListPrice&&<span className={`${styles.heroBadge} ${styles.heroBadgeDrop}`}>Price reduced {fmtPrice(l.OriginalListPrice-l.ListPrice)}</span>}
    <span className={styles.heroBadge}>{l.PropertySubType??l.PropertyType}</span>{goodDealLabel(estimate)&&<GoodDealBadge label={goodDealLabel(estimate)}/>}{l.VirtualTourUrl&&<MediaBadge virtualTourUrl={l.VirtualTourUrl}/>}</div>
    <div className={styles.gallery}>{gallery[0]?<img decoding="async" className={styles.main} src={gallery[0]} alt={l.UnparsedAddress??'Listing photo'}/>:<img decoding="async" className={styles.main} src="/fallback-estate.jpg" alt="Listing photo coming soon"/>}{gallery.slice(1,3).map(u=><img decoding="async" key={u} src={u} alt=""/>)}</div>
    <div className={styles.heroPriceBar}><div className={styles.heroPrice}>{fmtPrice(l.ListPrice)}{rental?' / month':''}</div>
    <div className={styles.heroAddr}>{l.UnparsedAddress??'Address on request'}</div>
    <div className={styles.heroMeta}>{[l.City,l.StateOrProvince].filter(Boolean).join(', ')} · {l.BedroomsTotal??'—'} bd · {l.BathroomsTotalInteger??'—'} ba{l.LivingArea?` · ${l.LivingArea.toLocaleString('en-CA')} sq ft`:l.LivingAreaRange?` · ${l.LivingAreaRange} sq ft`:''}{l.ParkingTotal?` · ${l.ParkingTotal} parking`:''}</div></div></div>
    <div className={styles.detailGrid}><section className={styles.panel}><div className={styles.price} style={{fontSize:44}}>{fmtPrice(l.ListPrice)}{rental?' / month':''}</div><p className={styles.city}>{priceBasisLabel(cats,!!rental)} · {l.PropertySubType??l.PropertyType}{l.StandardStatus?` · ${l.StandardStatus}`:''}{l.Possession?` · Possession: ${l.Possession}`:''}</p>{cats.includes('condo')&&l.CondoFee?<p><b>Condo fee {fmtPrice(l.CondoFee)}/month</b>{l.CondoFeeIncludes?` — includes ${l.CondoFeeIncludes}`:' — inclusions not stated in feed'}</p>:null}{rental?<p><b>Rent basis:</b> monthly rent as listed. Utilities, parking and lease term: {l.CondoFeeIncludes?`includes ${l.CondoFeeIncludes}; other charges confirm with listing brokerage`:'not stated in feed — confirm before viewing'}.</p>:null}<p><Link href={`/sign-in?next=${encodeURIComponent(`/mls/${l.ListingKey}`)}`}>Save</Link> · <ShareButton compact label="↗ Share" title={`${l.UnparsedAddress??l.City??'Home'} — Findle`} text={listingShareText({address:l.UnparsedAddress,city:l.City,priceText:fmtPrice(l.ListPrice),rental:!!rental,mlsNumber:l.ListingId??l.ListingKey})} url={`https://www.findle.global/mls/${encodeURIComponent(l.ListingKey)}`} /> · <Link href={rental?'/rentals':'/mls'}>Compare similar</Link></p><h1 style={{margin:'8px 0 4px'}}>{l.UnparsedAddress??'Address on request'}</h1><p className={styles.city}>{[l.CityRegion,l.City,l.StateOrProvince,l.PostalCode].filter(Boolean).join(', ')}{l.CrossStreet?` · Near ${l.CrossStreet}`:''}</p>
    <div className={styles.facts}><div className={styles.fact}><b>{l.BedroomsTotal??'—'}</b><span>Bedrooms</span></div><div className={styles.fact}><b>{l.BathroomsTotalInteger??'—'}</b><span>Bathrooms</span></div><div className={styles.fact}><b>{l.LivingArea?l.LivingArea.toLocaleString('en-CA'):(l.LivingAreaRange??'—')}</b><span>Sq ft{l.LivingArea?'':' (range)'}</span></div><div className={styles.fact}><b>{l.ParkingTotal??'—'}</b><span>Parking</span></div></div>
    <div className={styles.facts}><div className={styles.fact}><b>{l.LotWidthFt?`${l.LotWidthFt} × ${l.LotDepthFt??'—'} ft`:'—'}</b><span>Lot size</span></div><div className={styles.fact}><b style={{fontSize:16}}>{l.Basement??'—'}</b><span>Basement</span></div><div className={styles.fact}><b>{l.TaxAnnual&&l.TaxAnnual>100?fmtPrice(l.TaxAnnual):'—'}</b><span>Taxes / yr</span></div><div className={styles.fact}><b>{l.CondoFee?fmtPrice(l.CondoFee):'—'}</b><span>Condo fee</span></div><div className={styles.fact}><b>{l.DaysOnMarket??'—'}</b><span>Days on market</span></div></div>
    <p><b>{l.PropertySubType??l.PropertyType}</b>{l.YearBuilt?` · Built ${l.YearBuilt}`:''}{l.StandardStatus?` · ${l.StandardStatus}`:''}</p>
    <GateExtras next={`/mls/${encodeURIComponent(l.ListingKey)}`}>{l.PublicRemarks&&<><h2>About this home</h2><p style={{lineHeight:1.7,color:'#33465F'}}>{l.PublicRemarks}</p></>}
    <h2>Listing history</h2><div className={styles.timeline}><div><b>{fmtPrice(l.ListPrice)}{rental?' / month':''} — asking now</b><span>{l.StandardStatus??'Active'}{l.DaysOnMarket!=null?` · ${l.DaysOnMarket} days on market`:''}</span></div>{l.OriginalListPrice&&l.OriginalListPrice!==l.ListPrice?<div><b>{fmtPrice(l.OriginalListPrice)} — original list</b><span>Price changed since first listed</span></div>:null}<div><b>Sold history for this area</b><span><Link href="/mls/sold">Registered users: see what nearby homes sold for →</Link></span></div></div>
    {gallery.length>3&&<div className={styles.thumbStrip}>{gallery.slice(3).map(u=><img decoding="async" key={u} src={u} alt="" loading="lazy"/>)}</div>}
    </GateExtras>{(()=>{const yn=(v?:boolean)=>v?'Yes':undefined;const secs:[string,[string,string|number|undefined][]][]=[
['Interior',[['Bedrooms above grade',l.BedsAbove],['Bedrooms below grade',l.BedsBelow],['Rooms above grade',l.RoomsAbove],['Rooms below grade',l.RoomsBelow],['Kitchens',l.KitchensTotal],['Den / family room',yn(l.Den)],['Ensuite laundry',yn(l.EnsuiteLaundry)],['Laundry',l.Laundry],['Fireplace',l.Fireplace],['Interior features',l.InteriorFeatures],['Furnished',l.Furnished]]],
['Building & exterior',[['Style',l.Style],['Construction',l.Construction],['Approx. age',l.ApproxAge],['Heating',l.Heating],['Cooling',l.Cooling],['Basement',l.Basement],['Garage',l.GarageType],['Covered spaces',l.CoveredSpaces],['Parking features',l.ParkingFeatures],['Pool',l.Pool],['Exposure',l.Exposure],['Balcony',l.Balcony]]],
['Condo & fees',[['Building',l.BuildingName],['Unit',l.UnitNumber],['Condo fee / month',l.CondoFee?fmtPrice(l.CondoFee):undefined],['Fee includes',l.CondoFeeIncludes],['Amenities',l.Amenities],['Taxes / year',l.TaxAnnual&&l.TaxAnnual>100?fmtPrice(l.TaxAnnual):undefined],['Tax year',l.TaxYear]]],
['Sale details',[['Possession',l.Possession],['Occupant',l.Occupant],['Days on market',l.DaysOnMarket],['MLS® number',l.ListingId??l.ListingKey],['Co-listing brokerage',l.CoListOffice]]]];
return secs.map(([t,rows])=>{const r=rows.filter(([,v])=>v!==undefined&&v!==''&&v!=='None');return r.length?<div key={t}><h2>{t}</h2><div className={styles.specGrid}>{r.map(([k,v])=><div className={styles.spec} key={k}><span>{k}</span><b>{v}</b></div>)}</div></div>:null})})()}
{l.VirtualTourUrl&&<p><a className={styles.view} href={l.VirtualTourUrl} target="_blank" rel="noopener noreferrer">Virtual tour →</a></p>}
<p className={styles.credit}>Listed by {l.ListOfficeName??'listing brokerage'}{l.ListAgentFullName?` (${l.ListAgentFullName})`:''}{` · MLS® ${l.ListingId??l.ListingKey}`}{l.ModificationTimestamp?` · Updated ${new Date(l.ModificationTimestamp).toLocaleDateString('en-CA')}`:''}</p></section>
    <aside className={styles.panel}><ShowingForm listingKey={l.ListingKey} address={l.UnparsedAddress??l.City??''} rental={rental}/><h2 style={{marginTop:24}}>See it in person</h2><p>{rental?'Book a viewing or ask Sales about lease terms, utilities and move-in date.':'Book a showing or ask Sales about price, deposits and closing costs.'}</p><a className={styles.cta} href="https://wa.me/19058054955">WhatsApp Sam</a><a className={`${styles.cta} ${styles.ctaDark}`} href="tel:+19058054955">Call 905-805-4955</a><Link className={styles.cta} href={financeHref({price:l.ListPrice,label:l.UnparsedAddress??l.City,listingKey:l.ListingKey,rental:!!rental})}>{rental?'Check rent + expenses':'Check cash to close'}</Link></aside></div></>}
    {l&&<section className={styles.panel} style={{marginTop:22}}><h2>Location</h2>
    {pin?<><p style={{color:'#52657D',lineHeight:1.6}}>{tierLabel(pin.tier)} {pin.tier!=='exact'?`Shown at ${pin.basis} until the exact address pin lands — confirm the address with the listing brokerage before visiting.`:''} Listed by {l.ListOfficeName??'listing brokerage'} · MLS® {l.ListingId??l.ListingKey}</p>
    <div className={styles.detailMap}><MlsMap pins={[{key:l.ListingKey,lat:pin.lat,lng:pin.lng,precision:pin.precision,tier:pin.tier,label:pinLabel(l.ListPrice,{rental:!!rental,approximate:pin.precision==='approximate',fallback:l.City??''}),href:`/mls/${encodeURIComponent(l.ListingKey)}`,title:l.UnparsedAddress??l.City??'',brokerage:l.ListOfficeName,price:l.ListPrice,address:l.UnparsedAddress,city:l.City,beds:l.BedroomsTotal,baths:l.BathroomsTotalInteger,type:l.PropertySubType??l.PropertyType,mls:l.ListingId??l.ListingKey,photo:l.Media?.[0]?.MediaURL,sqft:l.LivingArea,days:l.DaysOnMarket}]} city={l.City} kind={rental?'rental':'sale'} initialCenter={[pin.lng,pin.lat]} initialZoom={pin.tier==='exact'?14:pin.tier==='postal'?13:11}/></div></>
    :<p style={{color:'#52657D',lineHeight:1.6}}>Exact location pin pending for this home — ask Sales or the listing brokerage for the address before visiting.</p>}
    </section>}
    {l&&!rental&&subject&&estimate&&<TestPurchasePanel subject={subject} estimate={estimate} activeComps={activeComps} financeHref={financeHref({price:l.ListPrice,label:l.UnparsedAddress??l.City,listingKey:l.ListingKey,rental:false})} taxAnnual={l.TaxAnnual} condoFee={l.CondoFee}/>}
    {l&&!rental&&places&&<NeighbourhoodGuide city={l.City} citySlug={l.City?citySlug(l.City):undefined} region={l.CityRegion} places={places} stats={stats} cityFacts={cityFacts} commuteKm={pin?.tier==='exact'?distanceKm(pin.lat,pin.lng,43.6452,-79.3806):undefined}/>}
    {l&&!rental&&<div style={{marginTop:22,display:'grid',gap:16}}><MonthlyBreakdownPanel price={l.ListPrice} condoFee={l.CondoFee} taxAnnual={l.TaxAnnual}/><WhatsAppAlertOptIn label="Price-drop alert for this home" context="a WhatsApp alert if this home's price drops"/></div>}
    {similar.length>0&&<section style={{marginTop:26}}><h2>Similar homes</h2><ListingGrid rows={similar} rental={rental}/></section>}
    {l&&<nav className={styles.stickyBar} aria-label="Listing actions"><a className={styles.stickyCall} href="tel:+19058054955">Call Sales</a><a className={styles.stickyWa} href="https://wa.me/19058054955">WhatsApp</a><a className={styles.stickyBook} href="#showing">{rental?'Book viewing':'Book showing'}</a></nav>}
    <Disclaimer/></div></main>;
}
