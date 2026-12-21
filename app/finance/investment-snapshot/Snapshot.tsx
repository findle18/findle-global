'use client';
import { useMemo,useState } from 'react';
import { investmentSnapshot } from '../../../lib/investment-snapshot';
const fmt=(c:number|null)=>c===null?'—':(c<0?'-$':'$')+Math.abs(Math.round(c/100)).toLocaleString('en-CA');
function Field({label,value,set,suffix}:{label:string,value:string,set:(v:string)=>void,suffix?:string}){
 return <label className="block text-sm font-semibold text-[#101828]">{label}<span className="mt-1 flex items-center gap-2"><input inputMode="decimal" value={value} onChange={e=>set(e.target.value)} className="w-full rounded-xl border border-[#D0D5DD] px-3 py-2.5 font-normal"/>{suffix&&<span className="text-[#667085]">{suffix}</span>}</span></label>;}
export default function Snapshot(){
 const [price,setPrice]=useState('800000'),[down,setDown]=useState('20'),[rate,setRate]=useState('4.79'),[amort,setAmort]=useState('25'),[rent,setRent]=useState(''),[condo,setCondo]=useState('400'),[tax,setTax]=useState('350'),[ins,setIns]=useState('50'),[vac,setVac]=useState('5'),[mgmt,setMgmt]=useState('0');
 const n=(s:string)=>{const v=parseFloat(s.replace(/[^0-9.]/g,''));return Number.isFinite(v)?v:0;};
 const r=useMemo(()=>investmentSnapshot({priceCents:price?Math.round(n(price)*100):null,downPct:n(down),ratePct:n(rate),amortYears:n(amort)||25,monthlyRentCents:rent?Math.round(n(rent)*100):null,monthlyCondoCents:Math.round(n(condo)*100),monthlyTaxCents:Math.round(n(tax)*100),monthlyInsuranceCents:Math.round(n(ins)*100),vacancyPct:n(vac),managementPct:n(mgmt)}),[price,down,rate,amort,rent,condo,tax,ins,vac,mgmt]);
 return <div className="grid gap-6 md:grid-cols-2">
  <section className="rounded-3xl border border-[#EAECF0] bg-white p-5 shadow-sm"><h2 className="mb-1 text-lg font-bold">Your assumptions</h2><p className="mb-4 text-sm text-[#667085]">Example price/rate shown — change every number. Rent is left blank: Findle does not invent it.</p>
  <div className="grid grid-cols-2 gap-4">
   <Field label="Purchase price" value={price} set={setPrice} suffix="$"/><Field label="Down payment" value={down} set={setDown} suffix="%"/>
   <Field label="Rate (example)" value={rate} set={setRate} suffix="%"/><Field label="Amortization" value={amort} set={setAmort} suffix="yrs"/>
   <Field label="Monthly rent (your assumption)" value={rent} set={setRent} suffix="$"/><Field label="Condo fee / month" value={condo} set={setCondo} suffix="$"/>
   <Field label="Property tax / month" value={tax} set={setTax} suffix="$"/><Field label="Insurance / month" value={ins} set={setIns} suffix="$"/>
   <Field label="Vacancy allowance" value={vac} set={setVac} suffix="%"/><Field label="Management fee" value={mgmt} set={setMgmt} suffix="%"/>
  </div></section>
  <section className="rounded-3xl bg-[#0B1533] p-5 text-white"><h2 className="mb-4 text-lg font-bold">Snapshot</h2>
  {r.unknowns.length?<p className="text-[15px] leading-relaxed">Enter your {r.unknowns.join(' and ')} to see the scenario. No figure is shown until then.</p>:
  <dl className="space-y-3 text-[15px]">
   {[['Mortgage amount',fmt(r.mortgageCents)],['Monthly mortgage payment',fmt(r.monthlyMortgageCents)],['Effective rent (after vacancy)',fmt(r.effectiveRentCents)],['Total monthly costs',fmt(r.monthlyCostsCents)],['Monthly cash flow (scenario)',fmt(r.monthlyCashFlowCents)],['Gross rental yield (scenario)',r.grossYieldPct===null?'—':r.grossYieldPct+'%'],['Down payment cash',fmt(r.cashInvestedCents)]].map(([k,v])=><div key={k} className="flex justify-between gap-4 border-b border-white/10 pb-2"><dt className="text-white/70">{k}</dt><dd className="font-bold">{v}</dd></div>)}
  </dl>}
  <p className="mt-5 text-[13px] leading-relaxed text-white/70">{r.disclaimer}</p></section>
 </div>;}
