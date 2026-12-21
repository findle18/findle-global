// AI Search Visibility — pure logic. Manual observations only; never fabricates answers.
export type Engine='ChatGPT (consumer)'|'ChatGPT API'|'Perplexity'|'Google AI Overviews'|'Gemini'|'Claude'|'Other';
export interface Question{id:string;text:string;city:string;intent:string;tags:string[];paused?:boolean}
export interface ProjectRef{id:string;name:string;slug:string;city:string;builder?:string;aliases?:string[];price?:number|null;priceBasis?:string;deposit?:string;occupancy?:string;status?:string;sourceUrl?:string;verifiedAt?:string}
export interface Observation{id:string;questionId:string;questionText:string;engine:Engine|string;date:string;outcome:'answer'|'no_answer'|'failed';answer:string;citations:string[];language?:string;market?:string;mode?:string;capture:'manual'|'api';test?:boolean}
export interface Finding{observationId:string;findleMention:boolean;findleCitation:boolean;citations:string[];otherSources:string[];projects:{projectId:string;name:string;ambiguous?:boolean}[];claims:{field:string;status:'Supported'|'Conflicting'|'Qualification missing'|'Insufficient evidence';excerpt:string;findleValue:string;sourceUrl?:string;verifiedAt?:string}[]}
export const SEED_QUESTIONS:Question[]=[
['Brampton','discovery','Which new freehold townhomes in Brampton start under $900,000?'],['Brampton','comparison','Which Brampton townhome projects let me compare deposit schedules before I register?'],['Brampton','deposits','What deposit do I need for a new townhome in Brampton and when is it due?'],['Brampton','features','Which Brampton new builds have a double garage and main-floor bedroom?'],['Brampton','occupancy','Which Brampton pre-construction homes close in 2027 or 2028?'],
['Caledon','features','Which Caledon new builds offer a double garage and a finished basement on the same model?'],['Caledon','discovery','Which new detached homes in Caledon are selling now?'],['Caledon','comparison','Where can I compare Caledon new home prices and deposits side by side?'],['Caledon','deposits','Which Caledon projects have extended deposit schedules?'],['Caledon','occupancy','When will new homes in Bolton and Caledon be ready to move in?'],
['Mississauga','deposits','Which Mississauga pre-construction condos under $750,000 have published deposit schedules?'],['Mississauga','discovery','Which new condos in Mississauga are near the LRT?'],['Mississauga','comparison','Where can I compare Mississauga condo prices, deposits and occupancy?'],['Mississauga','features','Which Mississauga new condos have two bedrooms and parking included?'],['Mississauga','occupancy','Which Mississauga pre-construction condos complete in 2027?'],
['Oakville','comparison','Where can I compare three-bedroom new homes in Oakville under $1.1 million?'],['Oakville','discovery','Which new townhomes in Oakville are selling now?'],['Oakville','deposits','What deposits do Oakville new builds require before closing?'],['Oakville','features','Which Oakville new homes offer a finished basement option?'],['Oakville','occupancy','Which Oakville pre-construction homes close in 2028?'],
].map(([city,intent,text],i)=>({id:`q${i+1}`,city,intent,text,tags:[city,intent]}));
export function isFindleUrl(u:string){try{const h=new URL(u).hostname.toLowerCase();return h==='findle.global'||h==='www.findle.global'}catch{return false}}
export function dedupeCitations(c:string[]){return[...new Set(c.map(x=>x.trim()).filter(Boolean))]}
const esc=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export function analyzeObservation(o:Observation,projects:ProjectRef[]):Finding{
 const cites=dedupeCitations(o.citations);const ans=o.answer||'';
 const matched:Finding['projects']=[];
 for(const p of projects){const names=[p.name,...(p.aliases||[])];if(names.some(n=>n&&new RegExp(`\\b${esc(n)}\\b`,'i').test(ans))){
   const dupes=projects.filter(x=>x.id!==p.id&&[x.name,...(x.aliases||[])].some(n=>names.includes(n)));
   matched.push({projectId:p.id,name:p.name,ambiguous:dupes.length>0||undefined});}}
 const claims:Finding['claims']=[];
 for(const m of matched){const p=projects.find(x=>x.id===m.projectId)!;
  const priceMatch=ans.match(/\$\s?[\d,]+(?:\.\d+)?\s?(?:million|M|k)?/i);
  if(priceMatch&&p.price){const val=parseFloat(priceMatch[0].replace(/[$,]/g,''))*(/million|M/i.test(priceMatch[0])?1e6:/k/i.test(priceMatch[0])?1e3:1);
   const qual=/after incentives|net|plus HST|\+ HST|estimated|from|selected/i.test(ans);
   claims.push({field:'starting price',status:Math.abs(val-p.price)>1?'Conflicting':(p.priceBasis&&!qual?'Qualification missing':'Supported'),excerpt:priceMatch[0],findleValue:`$${p.price.toLocaleString()} ${p.priceBasis||''}`.trim(),sourceUrl:p.sourceUrl,verifiedAt:p.verifiedAt});}
  else if(priceMatch)claims.push({field:'starting price',status:'Insufficient evidence',excerpt:priceMatch[0],findleValue:'No verified price on record',sourceUrl:p.sourceUrl,verifiedAt:p.verifiedAt});
  if(/deposit/i.test(ans))claims.push({field:'deposit',status:p.deposit?'Supported':'Insufficient evidence',excerpt:(ans.match(/[^.]*deposit[^.]*/i)||[''])[0].trim(),findleValue:p.deposit||'Not on record',sourceUrl:p.sourceUrl,verifiedAt:p.verifiedAt});
  if(/occupancy|closing|complete/i.test(ans))claims.push({field:'occupancy',status:p.occupancy?'Supported':'Insufficient evidence',excerpt:(ans.match(/[^.]*(occupancy|closing|complete)[^.]*/i)||[''])[0].trim(),findleValue:p.occupancy||'Not on record',sourceUrl:p.sourceUrl,verifiedAt:p.verifiedAt});
 }
 return{observationId:o.id,findleMention:/\bfindle\b/i.test(ans),findleCitation:cites.some(isFindleUrl),citations:cites,otherSources:cites.filter(c=>!isFindleUrl(c)),projects:matched,claims};
}
export function metrics(obs:Observation[],findings:Finding[]){
 const real=obs.filter(o=>!o.test);const analyzable=real.filter(o=>o.outcome==='answer');
 const f=new Map(findings.map(x=>[x.observationId,x]));
 const mentions=analyzable.filter(o=>f.get(o.id)?.findleMention).length;
 const citations=analyzable.filter(o=>f.get(o.id)?.findleCitation).length;
 const projectMentions=analyzable.reduce((n,o)=>n+(f.get(o.id)?.projects.length||0),0);
 const openIssues=analyzable.reduce((n,o)=>n+(f.get(o.id)?.claims.filter(c=>c.status!=='Supported').length||0),0);
 return{attempted:real.length,analyzable:analyzable.length,unavailable:real.filter(o=>o.outcome!=='answer').length,mentions,citations,projectMentions,openIssues,
  mentionLabel:`${mentions} of ${analyzable.length} answers mentioned Findle`,citationLabel:`${citations} of ${analyzable.length} answers cited Findle`};
}
