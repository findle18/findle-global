
import Link from 'next/link';
import { exactPrice, depositTotal, money, HST_MAIN } from '../../lib/signup-phase4';
type Row={id:string;slug?:string|null;title:string;city?:string|null;price_text?:string|null;selling_status?:string|null;deposit_list?:string[]|null;property_type?:string|null;beds_text?:string|null;created_at?:string|null};
const active=(r:Row)=>!/sold|cancel|complete/i.test(r.selling_status||'');
export function BuilderPhase4({name,projects}:{name:string;projects:Row[]}){
 const rows=projects.filter(active);const byCity=new Map<string,Row[]>();for(const r of rows){const c=r.city||'City not published';byCity.set(c,[...(byCity.get(c)||[]),r]);}
 const prices=rows.map(r=>exactPrice(r.price_text)).filter((n):n is number=>n!==null);
 const deps=rows.map(r=>depositTotal(r.deposit_list)).filter((n):n is number=>n!==null);
 return <section aria-label={`${name} active projects`} style={{maxWidth:1180,margin:'24px auto',padding:'0 16px',color:'#0B1533'}}>
 <div style={{background:'#fff',border:'1px solid #DCE8EE',borderRadius:18,padding:20}}>
 <h2 style={{fontSize:24,margin:'0 0 8px'}}>{name} projects on Findle</h2>
 <p style={{lineHeight:1.65}}>{rows.length} active {name} project{rows.length===1?'':'s'} listed{byCity.size?` across ${[...byCity.keys()].join(', ')}`:''}. {prices.length?`Published starting prices on file range from ${money(Math.min(...prices))} to ${money(Math.max(...prices))}.`:'No exact starting price is published on file.'} {deps.length?`Stated deposit totals on file range from ${money(Math.min(...deps))} to ${money(Math.max(...deps))}; each project page shows its own schedule.`:'Deposit totals are not published on file for these projects.'}</p>
 {[...byCity.entries()].sort((a,b)=>b[1].length-a[1].length).map(([city,rs])=><div key={city}><h3>{city} ({rs.length})</h3><ul>{rs.map(r=><li key={r.id}>{r.slug?<Link href={`/projects/${r.slug}`}>{r.title}</Link>:r.title}{exactPrice(r.price_text)?` — from ${money(exactPrice(r.price_text)!)}`:''}</li>)}</ul></div>)}
 </div></section>;
}
export function CityPhase4({city,slug,listings,total,selling,medianPrice,minPrice,maxPrice,homeTypes,depositInfoCount}:{city:string;slug:string;listings:Row[];total:number;selling:number;medianPrice:number|null;minPrice:number|null;maxPrice:number|null;homeTypes:{label:string;count:number}[];depositInfoCount:number}){
 const deps=listings.map(r=>depositTotal(r.deposit_list)).filter((n):n is number=>n!==null);
 const latest=listings.map(r=>r.created_at).filter(Boolean).sort().at(-1);
 const updated=latest?new Date(latest).toLocaleDateString('en-CA',{year:'numeric',month:'long',day:'numeric'}):null;
 const priced=listings.filter(r=>exactPrice(r.price_text)!==null).sort((a,b)=>exactPrice(a.price_text)!-exactPrice(b.price_text)!).slice(0,10);
 const qas=[
 [`How many pre-construction projects are in ${city}?`,`Findle lists ${total} projects in ${city}, with ${selling} selling now. Counts come from the live catalogue on this page and change when projects are added, sold out or cancelled, so check the project page for current status before relying on availability.`],
 [`What do new homes cost in ${city}?`,medianPrice?`The median published starting price is ${money(medianPrice)}${minPrice&&maxPrice?`, with published starting prices from ${money(minPrice)} to ${money(maxPrice)}`:''}. Starting prices usually cover the smallest layout and may exclude HST or include rebate conditions, which each project page labels where known.`:`Exact starting prices are not published for enough ${city} projects to state a median honestly. Ask Sales for the current builder price list, and confirm whether HST is included, excluded or shown after a rebate.`],
 [`What deposit should buyers expect in ${city}?`,deps.length?`${depositInfoCount} of ${total} projects publish deposit information. Stated totals on file range from ${money(Math.min(...deps))} to ${money(Math.max(...deps))}. Schedules differ by builder and home type, so the signed agreement and builder schedule control the amount and dates.`:`Deposit totals are not published on file for ${city} projects yet. Ask for the builder deposit schedule before signing, including amounts, dates, and whether payments are due by cheque, draft or wire.`],
 [`What home types are available in ${city}?`,homeTypes.length?`Projects naming a home type on Findle include ${homeTypes.map(t=>`${t.count} ${t.label.toLowerCase()}`).join(', ')}. Some projects do not name a type in their listing, so they are not counted in those groups; open a project to see its plans and layouts.`:`Home types are not named consistently in ${city} listings yet. Use the directory filters and project pages to compare condos, townhomes and detached homes, then confirm the exact layout with the builder.`],
 [`Does the Ontario HST deadline affect ${city} buyers?`,`Ontario enhanced HST relief applies to eligible agreements signed from April 1, 2026 to March 31, 2027, subject to eligibility and how the builder handles the rebate. Read Findle's HST deadline guide and confirm your own position with the builder and a tax professional before signing.`],
 ];
 return <section aria-label={`${city} prices and buyer questions`} style={{maxWidth:1180,margin:'0 auto',padding:'8px 16px',color:'#0B1533'}}>
 <div style={{background:'#fff',border:'1px solid #DCE8EE',borderRadius:18,padding:20}}>
 <h2 style={{fontSize:24,margin:'0 0 8px'}}>{city} prices, home types and deposits</h2>
 {updated&&<p>Last updated from catalogue records: {updated}.</p>}
 {priced.length>0&&<div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse'}}><thead><tr><th align="left">Project</th><th align="left">Published starting price</th><th align="left">Status</th></tr></thead><tbody>{priced.map(r=><tr key={r.id} style={{borderTop:'1px solid #E7EEF3'}}><td>{r.slug?<Link href={`/projects/${r.slug}`}>{r.title}</Link>:r.title}</td><td>{money(exactPrice(r.price_text)!)}</td><td>{r.selling_status||'Not published'}</td></tr>)}</tbody></table></div>}
 <p>{homeTypes.length?`Home types named: ${homeTypes.map(t=>`${t.label} (${t.count})`).join(', ')}.`:'Home-type mix not published.'} {deps.length?`Deposit totals on file: ${money(Math.min(...deps))}–${money(Math.max(...deps))}.`:'Deposit range not published.'}</p>
 <p><Link href={HST_MAIN}>Ontario HST rebate deadline: March 31, 2027</Link></p>
 <h3>Questions buyers ask about {city}</h3>{qas.map(([q,a])=><div key={q}><h4>{q}</h4><p style={{lineHeight:1.65}}>{a}</p></div>)}
 </div></section>;
}
