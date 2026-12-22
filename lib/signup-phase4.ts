
// Signup Phase 4 (Dec 22, 2026): Google titles + factual summaries.
// Titles use only facts on file. No invented price/deposit/date.
export const PHASE4_HOME_TITLE='Findle Global: Pre-Construction Homes in Canada';
export const PHASE4_BUILDER_TITLES:Record<string,string>={'fusion-homes':'Fusion Homes: New Homes in Guelph & Kitchener | Findle','countrywide-homes':'CountryWide Homes: Vaughan & GTA Projects | Findle'};
export const PHASE4_CITY_TITLES:Record<string,string>={mississauga:'Pre-Construction Homes & Condos in Mississauga | Findle'};
export function phase4ProjectTitle(input:{title:string;city?:string|null;developer?:string|null;slug?:string;hasPrice:boolean;hasDeposit:boolean;hasFloorPlans:boolean}):string{
 if(input.slug==='westfield-the-grand-semis-brampton') return 'Westfield Grand Semis, Brampton by Great Gulf | Findle';
 const name=(input.title||'Project').trim(), city=(input.city||'').trim(), builder=(input.developer||'').trim();
 let title:string;
 if(input.hasPrice&&input.hasDeposit){const parts=input.hasFloorPlans?'Prices, Plans & Deposits':'Prices & Deposits';title=city?`${name}, ${city}: ${parts} | Findle`:`${name}: ${parts} | Findle`;}
 else title=city&&builder?`${name}, ${city} by ${builder} | Findle`:city?`${name}, ${city} | Findle`:builder?`${name} by ${builder} | Findle`:`${name} | Findle`;
 if(title.length<=60)return title;
 // Aim <=60 without cutting mid-word where possible: drop builder, then shorten name at word boundary.
 const shorter=city?`${name}, ${city} | Findle`:`${name} | Findle`;
 if(shorter.length<=60)return shorter;
 const suffix=city?`, ${city} | Findle`:' | Findle';const room=60-suffix.length;const cut=name.slice(0,room);const word=cut.includes(' ')?cut.slice(0,cut.lastIndexOf(' ')):cut;return `${word.trim()}${suffix}`;
}
export function exactPrice(text?:string|null):number|null{const m=(text||'').match(/\$\s*([0-9][0-9,]{4,})/);if(!m)return null;const n=Number(m[1].replaceAll(',',''));return n>=50000?n:null;}
export function depositTotal(lines?:string[]|null):number|null{let best:number|null=null;for(const l of lines||[]){if(/total/i.test(l)){const m=l.match(/\$\s*([0-9][0-9,]{3,})/);if(m){const n=Number(m[1].replaceAll(',',''));if(n>=1000&&(best===null||n>best))best=n;}}}return best;}
export const money=(n:number)=>`$${n.toLocaleString('en-CA')}`;
export const PHASE4_CITIES=new Set(['brampton','mississauga','milton','vaughan','markham']);
export const HST_MAIN='/blogs/ontario-hst-rebate-deadline-2027';
