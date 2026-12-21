'use client';
import React,{useEffect,useMemo,useState}from'react';
import{SEED_QUESTIONS,analyzeObservation,metrics,type Observation,type Question,type ProjectRef}from'../../../lib/ai-visibility';
import{supabase}from'../../../lib/supabase';
type Task={id:string;reason:string;edit:string;owner:string;status:string;recheck:string;url:string};
async function authHeaders(){const{data}=await supabase.auth.getSession();return{'Content-Type':'application/json',Authorization:`Bearer ${data.session?.access_token||''}`}}
async function apiPost(body:any){const r=await fetch('/api/crm/ai-visibility',{method:'POST',headers:await authHeaders(),body:JSON.stringify(body)});if(!r.ok)throw new Error((await r.json().catch(()=>({}))).error||'Save failed');return r.json()}
export default function Page(){
 const[qs,setQs]=useState<Question[]>(SEED_QUESTIONS);const[obs,setObs]=useState<Observation[]>([]);const[tasks,setTasks]=useState<Task[]>([]);
 const[projects,setProjects]=useState<ProjectRef[]>([]);const[sel,setSel]=useState('q1');const[tab,setTab]=useState('Overview');const[showAll,setShowAll]=useState(false);
 const[engine,setEngine]=useState('Perplexity');const[answer,setAnswer]=useState('');const[cites,setCites]=useState('');const[date,setDate]=useState(new Date().toISOString().slice(0,10));const[outcome,setOutcome]=useState<'answer'|'no_answer'>('answer');
 const[cityF,setCityF]=useState('All');const[builderSlug,setBuilderSlug]=useState('');
 const load=async()=>{try{const r=await fetch('/api/crm/ai-visibility',{headers:await authHeaders()});if(r.ok){const d=await r.json();if(d.questions?.length){setQs(d.questions);setSel(d.questions[0].id)}setObs(d.observations||[]);setTasks(d.tasks||[])}}catch{}};
 useEffect(()=>{load();
  supabase.from('c21_portal_listings').select('*').limit(1000).then(({data})=>{if(data)setProjects((data as any[]).map(r=>({id:String(r.id),name:r.name||r.title||r.project_name||'',slug:r.slug||'',city:r.city||'',builder:r.builder||r.developer||'',price:parseInt(String(r.price_text||'').replace(/[^0-9]/g,''))||null,priceBasis:r.price_basis||'',deposit:r.deposit_text||r.deposit||'',occupancy:r.occupancy||r.completion||'',status:r.status||'',sourceUrl:r.source_url||'',verifiedAt:r.updated_at||''})).filter(p=>p.name))});
 },[]);
 const findings=useMemo(()=>obs.map(o=>analyzeObservation(o,projects)),[obs,projects]);
 const m=metrics(obs,findings);const q=qs.find(x=>x.id===sel)||qs[0];
 const qObs=obs.filter(o=>o.questionId===sel);
 const save=async()=>{if(outcome==='answer'&&!answer.trim()){alert('Paste the complete answer, or choose No AI answer displayed.');return}
  try{await apiPost({action:'observation',observation:{questionId:q.id,questionText:q.text,engine,date,outcome,answer:outcome==='answer'?answer:'',citations:cites.split('\n').map(s=>s.trim()).filter(Boolean),language:'en',market:'Ontario, Canada'}});await load();setAnswer('');setCites('');setTab('Question detail')}catch(e:any){alert(e.message)}};
 const card='rounded-2xl bg-white p-4 shadow-sm border border-cyan-100';const btn='rounded-full bg-[#060d36] text-white px-4 py-2 text-sm font-semibold';const inp='w-full rounded-xl border border-slate-200 p-2.5 text-sm';
 const visibleQs=(cityF==='All'?qs:qs.filter(x=>x.city===cityF)).slice(0,showAll?99:5);
 const builderObs=obs.filter((o,i)=>findings[i]?.projects.some(p=>projects.find(x=>x.id===p.projectId)?.slug===builderSlug));
 return(<main className="mx-auto max-w-6xl px-4 py-6 space-y-4">
  <h1 className="text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#0b1533]">AI Search Visibility</h1>
  <p className="text-sm text-slate-600">Ontario pre-construction buyer questions · manual evidence only · labelled manually captured · sample = monitored questions, not market share.</p>
  <div className="flex gap-2 flex-wrap">{['Overview','Question detail','Action queue','Builder report'].map(t=><button key={t} onClick={()=>setTab(t)} className={btn+(tab===t?'':' opacity-60')}>{t}</button>)}</div>
  {tab==='Overview'&&<><div className="grid grid-cols-2 md:grid-cols-4 gap-3">
   {[['Mention rate',m.mentionLabel],['Citation rate',m.citationLabel],['Project mentions',String(m.projectMentions)],['Open accuracy issues',String(m.openIssues)],['Attempted',String(m.attempted)],['Analyzable answers',String(m.analyzable)],['No answer / failed',String(m.unavailable)],['Last observation',obs[0]?.date||'None yet']].map(([k,v])=><button key={k} onClick={()=>setTab('Question detail')} className={card+' text-left'}><div className="text-xs text-slate-500">{k}</div><div className="font-semibold text-[#060d36]">{v}</div></button>)}
  </div>
  <div className={card}><div className="flex gap-2 flex-wrap mb-3">{['All','Brampton','Caledon','Mississauga','Oakville'].map(c=><button key={c} onClick={()=>setCityF(c)} className="rounded-full bg-cyan-50 px-3 py-1 text-sm">{c}</button>)}</div>
  {visibleQs.map(x=><div key={x.id} className="flex justify-between gap-2 py-2 border-b border-slate-100"><button className="text-left text-sm" onClick={()=>{setSel(x.id);setTab('Question detail')}}>{x.text} <span className="text-slate-400">· {x.city} · {x.intent}{x.paused?' · paused':''}</span></button>
   <span className="flex gap-1 shrink-0"><button className="text-xs underline" onClick={()=>{const t=prompt('Edit question (history preserved)',x.text);if(t){setQs(qs.map(y=>y.id===x.id?{...y,text:t}:y));apiPost({action:'question-update',id:x.id,text:t,paused:!!x.paused}).catch((e:any)=>{alert('Save failed: '+e.message);load()})}}}>Edit</button>
   <button className="text-xs underline" onClick={()=>{setQs(qs.map(y=>y.id===x.id?{...y,paused:!y.paused}:y));apiPost({action:'question-update',id:x.id,text:x.text,paused:!x.paused}).catch((e:any)=>{alert('Save failed: '+e.message);load()})}}>{x.paused?'Resume':'Pause'}</button>
   <button className="text-xs underline" onClick={async()=>{await apiPost({action:'question-duplicate',id:x.id}).catch((e:any)=>{alert('Save failed: '+e.message);load()});load()}}>Duplicate</button></span></div>)}
  <button className="text-sm text-cyan-700 underline mt-2" onClick={()=>setShowAll(!showAll)}>{showAll?'Show less':'View more'}</button>
  {obs.length===0&&<p className="text-sm text-slate-500 mt-3">No observations yet — honest empty state. Record your first real observation in Question detail.</p>}</div></>}
  {tab==='Question detail'&&<div className="space-y-4"><div className={card}>
   <label className="text-xs">Question</label><select className={inp} value={sel} onChange={e=>setSel(e.target.value)}>{qs.map(x=><option key={x.id} value={x.id}>{x.city}: {x.text}</option>)}</select>
   <h2 className="font-semibold mt-3">Record new observation (manual)</h2>
   <div className="grid md:grid-cols-3 gap-2 mt-2"><select className={inp} value={engine} onChange={e=>setEngine(e.target.value)}>{['ChatGPT (consumer)','ChatGPT API','Perplexity','Google AI Overviews','Gemini','Claude','Other'].map(e=><option key={e}>{e}</option>)}</select>
   <input type="date" className={inp} value={date} onChange={e=>setDate(e.target.value)}/>
   <select className={inp} value={outcome} onChange={e=>setOutcome(e.target.value as any)}><option value="answer">Answer displayed</option><option value="no_answer">No AI answer displayed</option></select></div>
   <textarea className={inp+' mt-2'} rows={6} placeholder="Paste complete answer exactly as shown" value={answer} onChange={e=>setAnswer(e.target.value)}/>
   <textarea className={inp+' mt-2'} rows={3} placeholder="Cited URLs, one per line (leave blank if answer had no citations)" value={cites} onChange={e=>setCites(e.target.value)}/>
   <button className={btn+' mt-3'} onClick={save}>Save observation</button></div>
   {qObs.slice(0,showAll?99:5).map(o=>{const f=analyzeObservation(o,projects);return<div key={o.id} className={card}>
    <div className="text-sm font-semibold">{o.engine} · {o.date} · manually captured · {o.outcome==='no_answer'?'No AI answer displayed':'Answer'}</div>
    <div className="text-xs text-slate-500">Asked: {o.questionText}</div>
    <p className="text-sm whitespace-pre-wrap mt-2">{o.answer||'—'}</p>
    <div className="text-sm mt-2">Findle mention: {f.findleMention?'Yes':'No'} · Findle citation: {f.findleCitation?'Yes':'No'} · Projects: {f.projects.map(p=>p.name+(p.ambiguous?' (review match)':'')).join(', ')||'None'}</div>
    <div className="text-xs break-all">Citations: {f.citations.join(' · ')||'None cited'}</div>
    {f.claims.map((c,i)=><div key={i} className="text-sm mt-1">{c.field}: <b>{c.status}</b> — AI: “{c.excerpt}” · Findle: {c.findleValue}{c.verifiedAt?` · verified ${String(c.verifiedAt).slice(0,10)}`:''}
     <button className="underline text-cyan-700 ml-2" onClick={async()=>{await apiPost({action:'task-create',task:{reason:`${c.field} ${c.status}: ${c.excerpt}`,edit:'Review pricing/qualification block and source date on the project page.',owner:'Sam',url:f.citations[0]||''}}).catch((e:any)=>alert(e.message));load()}}>Create task</button></div>)}
   </div>})}
   {qObs.length>5&&<button className="underline text-sm" onClick={()=>setShowAll(!showAll)}>View more</button>}
  </div>}
  {tab==='Action queue'&&<div className={card}>{tasks.length===0?<p className="text-sm">No tasks yet. Create one from a flagged claim.</p>:tasks.slice(0,showAll?99:5).map(t=><div key={t.id} className="py-2 border-b text-sm"><b>{t.reason}</b><br/>{t.edit}<br/>Owner {t.owner} · {t.status} · {t.url}
   <button className="underline ml-2" onClick={async()=>{const ns=t.status==='open'?'resolved':'open';setTasks(tasks.map(x=>x.id===t.id?{...x,status:ns}:x));apiPost({action:'task-status',id:t.id,status:ns}).catch((e:any)=>{alert('Save failed: '+e.message);load()})}}>{t.status==='open'?'Resolve + recheck':'Reopen'}</button></div>)}
   {tasks.length>5&&<button className="underline text-sm" onClick={()=>setShowAll(!showAll)}>View more</button>}</div>}
  {tab==='Builder report'&&<div className={card+' print:shadow-none'}><h2 className="font-bold">Builder report (admin-only, print-friendly)</h2>
   <p className="text-sm text-slate-600">No verified builder accounts found — review before sharing. Mention ≠ Findle citation.</p>
   <input className={inp+' mt-2'} placeholder="Project slug" value={builderSlug} onChange={e=>setBuilderSlug(e.target.value)}/>
   <p className="text-sm mt-3">{builderSlug?`${builderObs.length} observation(s) surfaced this project.`:'Enter a slug to generate.'}</p>
   {builderObs.slice(0,5).map(o=><div key={o.id} className="text-sm py-1 border-b">{o.date} · {o.engine} · {o.questionText}</div>)}
   <button className={btn+' mt-3 print:hidden'} onClick={()=>window.print()}>Print report</button></div>}
 </main>);
}
