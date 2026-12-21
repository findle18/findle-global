import { NextResponse } from 'next/server';
import { fetchListings } from '../../../../lib/proptx';
import { activeKeywords } from '../../../../lib/mls-filters';
import { resolvePin } from '../../../../lib/mls-map-pins';
import { pinLabel } from '../../../../lib/map-bbox';
export async function GET(req:Request){
  const u=new URL(req.url);const n=(k:string)=>{const v=Number(u.searchParams.get(k));return Number.isFinite(v)&&v>0?v:undefined};
  const rental=u.searchParams.get('kind')==='rental';
  const res=await fetchListings('idx',{rental,city:u.searchParams.get('city')??undefined,q:u.searchParams.get('q')??undefined,min:n('min'),max:n('max'),beds:n('beds'),baths:n('baths'),type:u.searchParams.get('type')??undefined,parking:n('parking'),sqft:n('sqft'),basement:u.searchParams.get('basement')??undefined,lot:n('lot'),sort:u.searchParams.get('sort')??undefined,dom:n('dom'),drop:u.searchParams.get('drop')==='1',kw:activeKeywords(k=>u.searchParams.get(k)),top:60});
  // R2: same resolvePin tiers as pins API / list map — no invented jitter,
  // null geo_source is never exact, unresolvable rows are omitted + counted.
  const features=res.listings.flatMap((l)=>{
    const p=resolvePin(l); if(!p) return [];
    const approx=p.precision==='approximate';
    return [{type:'Feature',geometry:{type:'Point',coordinates:[p.lng,p.lat]},
      properties:{key:l.ListingKey,price:l.ListPrice??0,label:pinLabel(l.ListPrice,{rental,approximate:approx,fallback:l.City??''}),address:l.UnparsedAddress??'Address on request',city:l.City??'',beds:l.BedroomsTotal??0,baths:l.BathroomsTotalInteger??0,type:l.PropertySubType??'',brokerage:l.ListOfficeName??'',mls:l.ListingId??l.ListingKey,photo:l.Media?.[0]?.MediaURL??'',sqft:l.LivingArea??0,days:l.DaysOnMarket??-1,exact:approx?0:1,tier:p.tier,basis:p.basis}}];
  });
  // Dec 16, 2026 4:17 PM: fetchListings swallows a DB-throttle error
  // as empty (res.error), and this route returned that empty
  // FeatureCollection as a cacheable 200 — CDN held features=0 for
  // 2-7 min after the DB recovered, tripping the map health check
  // and blanking the homepage map. Empty is never HTTP-cached;
  // errors are 503 (body shape unchanged for HomeMap/health check).
  const failed=Boolean(res.error);
  if(failed||features.length===0)return NextResponse.json({type:'FeatureCollection',features,count:res.count,mapped:features.length},{status:failed?503:200,headers:{'Cache-Control':'no-store'}});
  return NextResponse.json({type:'FeatureCollection',features,count:res.count,mapped:features.length},{headers:{'Cache-Control':'public, s-maxage=120, stale-while-revalidate=300'}});
}
