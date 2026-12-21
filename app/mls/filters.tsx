import Link from 'next/link';
import styles from './mls.module.css';
import { SearchBar } from './search';
import { FURNISHED_VALUES, KEYWORDS, KEYWORD_IDS, RENTAL_UNITS, RENTAL_UNIT_IDS, activeKeywords, furnishedLabel, keywordParam, parseFurnished, parseRentalUnit } from '../../lib/mls-filters';

// 31 synced cities (lib/mls-coverage.ts MLS_SYNC_CITIES). The 15 added
// Dec 16 2026 only return rows once the raised-quota sync has run; until
// then they honestly show 0 rather than being hidden.
const CITIES = ['Brampton','Mississauga','Toronto','Caledon','Oakville','Milton','Vaughan','Markham','Richmond Hill','Burlington','Whitby','Pickering','Halton Hills','Ajax','Oshawa','Hamilton','Newmarket','Aurora','King','East Gwillimbury','Georgina','Whitchurch-Stouffville','Clarington','Uxbridge','Scugog','Bradford West Gwillimbury','Innisfil','Guelph','Cambridge','Kitchener','Waterloo'];
type SP = Record<string,string|undefined>;
const money=(v:string)=>'$'+Number(v).toLocaleString('en-CA');

export function SearchPanel({kind,sp}:{kind:'sale'|'rental'|'sold';sp:SP}){
  const base=kind==='sale'?'/mls':kind==='rental'?'/rentals':'/mls/sold';
  const rental=kind==='rental';
  const sold=kind==='sold';
  const priceOpts=rental?[1500,2000,2500,3000,3500,4000,5000]:[500000,700000,900000,1100000,1400000,1800000,2500000];
  const kws=sold?[]:activeKeywords(k=>sp[k]);
  const labels:Record<string,(v:string)=>string>={q:v=>`“${v}”`,city:v=>v,min:v=>`Min ${money(v)}`,max:v=>`Max ${money(v)}${rental?'/mo':''}`,beds:v=>`${v}+ beds`,baths:v=>`${v}+ baths`,type:v=>v,parking:v=>`${v}+ parking`,sqft:v=>`${Number(v).toLocaleString('en-CA')}+ sq ft or size not listed`,basement:v=>v==='finished'?'Finished basement':'Basement',lot:v=>`${v}+ ft lot width`,dom:v=>`On market ≤ ${v} days`,drop:()=>'Price reduced',unit:v=>RENTAL_UNITS[parseRentalUnit(v)??'condo'].label,furnished:v=>furnishedLabel(parseFurnished(v)??'Furnished'),pets:()=>'Pets mentioned as allowed',utilities:()=>'Utilities included (mentioned)',oh:()=>'Open house this weekend',bbox:()=>'Map area',sort:v=>({new:'Newest','price-asc':'Price low to high','price-desc':'Price high to low',beds:'Most beds',dom:'Fewest days on market'} as Record<string,string>)[v]??v};
  const active=Object.keys(labels).filter(k=>sp[k]&&!(k==='sort'&&sp[k]==='new')&&!(sold&&(k==='lot'||k==='dom'||k==='drop')));
  const activeCount=active.length+kws.length;
  // Removing a filter also resets Load More depth (shown) — new result set.
  const without=(key:string)=>{const p=new URLSearchParams();for(const [k,v] of Object.entries(sp))if(v&&k!==key&&k!=='shown')p.set(k,v);const s=p.toString();return base+(s?`?${s}`:'')};
  const moreOpen=!!(sp.min||sp.parking||sp.sqft||sp.basement||sp.lot||sp.dom||sp.drop||sp.unit||sp.furnished||sp.pets||sp.utilities||sp.oh||kws.length);
  return <div className={styles.searchPanel}>
    <form method="get" role="search" aria-label={rental?'Search rentals':sold?'Search sold homes':'Search resale homes'}>
      {sp.view&&<input type="hidden" name="view" value={sp.view}/>}
      {sp.bbox&&!sold&&<input type="hidden" name="bbox" value={sp.bbox}/>}
      <div className={styles.searchMain}>
        {sold
          ? <div className={styles.searchWrap}><span className={styles.searchIcon} aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg></span><input name="q" defaultValue={sp.q??''} placeholder="Address, city, postal code or MLS® #" aria-label="Search sold homes"/></div>
          : <SearchBar kind={kind} defaultValue={sp.q??sp.city??''}/>}
        <button type="submit" className={styles.searchGo}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg><span>Search</span></button>
      </div>
      <div className={styles.filterRow}><div className={styles.filterChips} aria-label="Filters">
        <label><span>City</span><select name="city" defaultValue={sp.city??''}><option value="">All cities</option>{CITIES.map(c=><option key={c}>{c}</option>)}</select></label>
        <label><span>{rental?'Max rent':'Budget'}</span><select name="max" defaultValue={sp.max??''}><option value="">Any price</option>{priceOpts.map(v=><option key={v} value={v}>Up to {money(String(v))}{rental?'/mo':''}</option>)}</select></label>
        <label><span>Home type</span><select name="type" defaultValue={sp.type??''}><option value="">All types</option><option>Detached</option><option>Semi-Detached</option><option>Townhouse</option><option>Condo</option>{rental&&<option>Basement</option>}</select></label>
        <label><span>Bedrooms</span><select name="beds" defaultValue={sp.beds??''}><option value="">Any beds</option>{[1,2,3,4,5].map(v=><option key={v} value={v}>{v}+ beds</option>)}</select></label>
        <label><span>Bathrooms</span><select name="baths" defaultValue={sp.baths??''}><option value="">Any baths</option>{[1,2,3,4].map(v=><option key={v} value={v}>{v}+ baths</option>)}</select></label>
        <label><span>Sort</span><select name="sort" defaultValue={sp.sort??'new'}><option value="new">{sold?'Recently sold':'Newest first'}</option><option value="price-asc">Price low to high</option><option value="price-desc">Price high to low</option><option value="beds">Most beds</option>{!sold&&<option value="dom">Fewest days on market</option>}</select></label>
      </div>
      <details className={styles.moreFilters} open={moreOpen}>
        <summary>More filters{activeCount?` · ${activeCount} active`:''}<span aria-hidden="true">▾</span></summary>
        <div className={styles.moreGrid}>
          <label><span>Min {rental?'rent':'price'}</span><input name="min" inputMode="numeric" placeholder={rental?'e.g. 1800':'e.g. 700000'} defaultValue={sp.min??''}/></label>
          <label><span>Parking</span><select name="parking" defaultValue={sp.parking??''}><option value="">Any parking</option><option value="1">1+ spaces</option><option value="2">2+ spaces</option><option value="3">3+ spaces</option><option value="4">4+ spaces</option></select></label>
          <label><span>Living area</span><select name="sqft" defaultValue={sp.sqft??''}><option value="">Any size</option><option value="800">800+ sq ft</option><option value="1200">1,200+ sq ft</option><option value="1800">1,800+ sq ft</option><option value="2500">2,500+ sq ft</option></select></label>
          <label><span>Basement</span><select name="basement" defaultValue={sp.basement??''}><option value="">Any basement</option><option value="any">Has basement</option><option value="finished">Finished</option></select></label>
          {!sold&&<label><span>Lot width</span><select name="lot" defaultValue={sp.lot??''}><option value="">Any lot width</option><option value="30">30+ ft wide</option><option value="40">40+ ft wide</option><option value="50">50+ ft wide</option></select></label>}
          {!sold&&<label><span>Days on market</span><select name="dom" defaultValue={sp.dom??''}><option value="">Any time</option><option value="7">Listed ≤ 7 days</option><option value="14">Listed ≤ 14 days</option><option value="30">Listed ≤ 30 days</option><option value="60">Listed ≤ 60 days</option></select></label>}
          {rental&&<label><span>Unit type</span><select name="unit" defaultValue={sp.unit??''}><option value="">Any unit type</option>{RENTAL_UNIT_IDS.map(id=><option key={id} value={id}>{RENTAL_UNITS[id].label}</option>)}</select></label>}
          {rental&&<label><span>Furnished</span><select name="furnished" defaultValue={sp.furnished??''}><option value="">Any</option>{FURNISHED_VALUES.map(v=><option key={v} value={v}>{furnishedLabel(v)}</option>)}</select></label>}
          {rental&&<fieldset className={styles.kwField}><legend>Mentioned in the listing</legend><div className={styles.kwGrid}>
            <label><input type="checkbox" name="pets" value="1" defaultChecked={sp.pets==='1'}/>Pets allowed</label>
            <label><input type="checkbox" name="utilities" value="1" defaultChecked={sp.utilities==='1'}/>Utilities included</label>
          </div></fieldset>}
          {!sold&&<fieldset className={styles.kwField}><legend>Open house</legend><div className={styles.kwGrid}>
            <label><input type="checkbox" name="oh" value="weekend" defaultChecked={sp.oh==='weekend'}/>Open house this weekend</label>
          </div></fieldset>}
          {!sold&&<fieldset className={styles.kwField}><legend>Features mentioned in the listing</legend><div className={styles.kwGrid}>
            {KEYWORD_IDS.map(id=><label key={id}><input type="checkbox" name={keywordParam(id)} value="1" defaultChecked={kws.includes(id)}/>{KEYWORDS[id].label}</label>)}
            <label><input type="checkbox" name="drop" value="1" defaultChecked={sp.drop==='1'}/>Price reduced</label>
          </div></fieldset>}
          <button type="submit" className={styles.applyBtn}>Apply filters</button>
        </div>
        <p className={styles.filterNote}>{sold?'Basement filter uses listing data where the brokerage provided it. Homes with no listed size stay in size searches and are labelled “Size not listed”.':rental?'Unit type matches the listing type or explicit wording in the remarks (for example “basement apartment”) — many rentals never state a unit type, so they match no unit filter. Pets and utilities have no structured field in the MLS® feed; those filters match listings that mention them, and no mention means not stated, not “no”. Furnished comes from the listing itself.':'Lot width, basement, days on market, price-reduced and feature filters use listing data where the brokerage provided it; features match the listing remarks. Homes with no listed size stay in size searches and are labelled “Size not listed”.'}</p>
      </details></div>
    </form>
    {activeCount>0&&<div className={styles.activeFilters} aria-label="Active filters"><b>{activeCount} filter{activeCount>1?'s':''} on</b>{active.map(k=><Link key={k} href={without(k)} aria-label={`Remove ${labels[k](sp[k]!)} filter`}>{labels[k](sp[k]!)}<span aria-hidden="true">×</span></Link>)}{kws.map(id=><Link key={id} href={without(keywordParam(id))} aria-label={`Remove ${KEYWORDS[id].label} filter`}>{KEYWORDS[id].label}<span aria-hidden="true">×</span></Link>)}<Link className={styles.clearAll} href={base}>Clear all</Link></div>}
  </div>;
}
