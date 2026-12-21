'use client';
// Shared CRM colour + list-cap primitives (Sam, Dec 3 2026): light
// soothing accent tints on the Futuristic White base, and no data list
// shows more than 5 rows initially — a "View more" link expands by 5.
// Counts/totals always reflect the full data; only display is capped.
import React, { useEffect, useState } from 'react';
import Link from 'next/link';

export const PAGE_ROWS = 20; // brief: 20 rows per page
// Next-gen sharp Findle tokens (Sam Dec 16): every control is a 44px
// pill with press feedback + visible focus — no dead-feeling buttons.
export const pressCls = 'transition active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34cee8] focus-visible:ring-offset-1 cursor-pointer disabled:cursor-not-allowed disabled:active:scale-100';
export const btnNavy = `inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#0b0f2a] px-5 text-sm font-semibold text-white shadow-[0_10px_24px_-12px_rgba(11,15,42,0.7)] hover:bg-[#141a3d] ${pressCls}`;
export const btnCyan = `inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#34cee8] px-5 text-sm font-bold text-[#031020] shadow-[0_10px_24px_-12px_rgba(18,169,200,0.8)] hover:bg-[#5adcf2] ${pressCls}`;
export const btnWhite = `inline-flex h-11 items-center justify-center gap-2 rounded-full border border-[#e4e7ee] bg-white px-4 text-sm font-semibold text-[#0b1330] hover:border-[#34cee8] hover:text-[#0b7f9a] ${pressCls}`;
export const inputCls = 'h-11 rounded-full border border-[#e4e7ee] bg-white px-4 text-sm text-[#0b1330] outline-none placeholder:text-[#8a93a8] focus:border-[#34cee8] focus:ring-2 focus:ring-[#e4f8fb]';
export function PageHeader({label,title,sub,action}:{label:string;title:string;sub?:string;action?:React.ReactNode}){
 return <div className="flex flex-wrap items-end justify-between gap-3 pt-2">
  <div className="min-w-0">
   <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#0b7f9a]">{label}</p>
   <h1 className="mt-1 text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#0b1533]">{title}</h1>
   {sub&&<p className="mt-1.5 text-sm text-[#5e6880]">{sub}</p>}
  </div>{action}
 </div>;
}
export function Segmented<T extends string>({options,value,onChange,label}:{options:{value:T;label:string}[];value:T;onChange:(v:T)=>void;label:string}){
 return <div role="tablist" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-full border border-[#e4e7ee] bg-white p-1 shadow-[0_8px_24px_-16px_rgba(11,19,48,0.35)]">
  {options.map(o=><button key={o.value} role="tab" aria-selected={value===o.value} onClick={()=>onChange(o.value)}
   className={`h-10 shrink-0 rounded-full px-4 text-sm font-semibold ${pressCls} ${value===o.value?'bg-[#0b0f2a] text-white shadow':'text-[#5e6880] hover:text-[#0b1330]'}`}>{o.label}</button>)}
 </div>;
}

export type Tint = { bg: string; border: string; text: string; dot: string };
export const TINTS: Tint[] = [
  { bg: '#E6F7FA', border: '#BDE8F0', text: '#0E5A6D', dot: '#22B8CF' }, // soft cyan
  { bg: '#E7F6EE', border: '#BFE8D2', text: '#14663F', dot: '#2FBF71' }, // mint
  { bg: '#EFEAFB', border: '#D9CEF5', text: '#4B348A', dot: '#8B6FE8' }, // lavender
  { bg: '#FDEEE6', border: '#F8D9C4', text: '#8A4A1F', dot: '#F2994A' }, // peach
  { bg: '#FBF3DC', border: '#F0DFAC', text: '#7A5B12', dot: '#E3B505' }, // pale gold
  { bg: '#FCEAF1', border: '#F6CFE0', text: '#8A2A52', dot: '#EC6FA5' }, // blush
  { bg: '#E8F0FE', border: '#C7D9FB', text: '#274B8F', dot: '#5B8DEF' }, // powder blue
  { bg: '#E6F4F1', border: '#BFE3DA', text: '#0F5F52', dot: '#1FA08C' }, // teal
];
export const tint = (i: number): Tint => TINTS[((i % TINTS.length) + TINTS.length) % TINTS.length];

const STAGE_TINT: Record<string, number> = {
  New: 6, Contacted: 0, Qualified: 7, Presentation: 2, Worksheet: 4,
  'Signed (APS)': 1, Closed: 5,
  available: 1, held: 4, worksheet_in: 2, allocated: 0, sold: 5,
  pending: 4, approved_not_published: 1, rejected: 5,
  paid: 1, due: 4, overdue: 3, scheduled: 6,
  Hot: 3, Warm: 4, Cool: 6,
};
export const tintFor = (key: string | null | undefined): Tint =>
  tint(STAGE_TINT[key || ''] ?? [...(key || '')].reduce((s, ch) => s + ch.charCodeAt(0), 0));

export function Chip({ label, tintKey, index }: { label: string; tintKey?: string; index?: number }) {
  const t = index != null ? tint(index) : tintFor(tintKey || label);
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold"
      style={{ background: t.bg, color: t.text, border: `1px solid ${t.border}` }}>
      <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: t.dot }} />
      {label}
    </span>
  );
}

export function KpiCard({ label, value, index, sub, href, onClick }: {
  label: string; value: React.ReactNode; index: number; sub?: string;
  href?: string; onClick?: () => void;
}) {
  const t = tint(index);
  const cls = 'block w-full text-left rounded-[22px] border p-5 shadow-[0_1px_1px_rgba(6,13,54,0.04),0_12px_32px_-16px_rgba(6,13,54,0.18)]';
  const style = { background: `linear-gradient(160deg, #FFFFFF 0%, ${t.bg} 130%)`, borderColor: t.border };
  const inner = (<>
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: t.text }}>
        <span className="inline-block h-2 w-2 rounded-full" style={{ background: t.dot }} />{label}
        {(href || onClick) && <span aria-hidden className="ml-auto shrink-0 text-[14px] normal-case tracking-normal">→</span>}
      </p>
      <p className="mt-1 text-2xl font-semibold text-[#0b1533]">{value}</p>
      {sub && <p className="text-sm text-[#5B6B8C]">{sub}</p>}
  </>);
  if (href) return <Link href={href} className={cls + ' hover:brightness-[0.99]'} style={style}>{inner}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={cls} style={style}>{inner}</button>;
  return <div className={cls} style={style}>{inner}</div>;
}

export function SectionTitle({ children, index = 0, className = '' }: {
  children: React.ReactNode; index?: number; className?: string;
}) {
  const t = tint(index);
  return (
    <h2 className={`flex items-center gap-2 text-lg font-semibold text-[#060d36] ${className}`}>
      <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: t.dot }} />
      {children}
    </h2>
  );
}

/** Display cap: 5 rows initially, View more expands by 5. Resets when
 *  resetKey changes (filters/search), never hides the full count. */
export function useViewMore(total: number, resetKey?: unknown) {
  const [shown, setShown] = useState(PAGE_ROWS);
  useEffect(() => { setShown(PAGE_ROWS); }, [resetKey]);
  const visible = Math.min(shown, total);
  return {
    shown: visible,
    remaining: Math.max(0, total - visible),
    more: () => setShown((s) => s + PAGE_ROWS),
    less: () => setShown(PAGE_ROWS),
    expanded: visible > PAGE_ROWS,
  };
}
export type ViewMoreState = ReturnType<typeof useViewMore>;

export function ViewMore({ state, total, noun = 'rows' }: {
  state: ViewMoreState; total: number; noun?: string;
}) {
  if (total <= PAGE_ROWS) return null;
  return (
    <div className="mt-2 flex items-center gap-3 text-sm">
      <span className="text-[#5B6B8C]">Showing 1-{state.shown} of {total} {noun}</span>
      {state.remaining > 0 && (
        <button type="button" onClick={state.more}
          className="font-semibold text-[#0E7490] underline-offset-2 hover:underline py-1.5 px-1 -my-1.5">
          View more ({state.remaining} remaining)
        </button>
      )}
      {state.expanded && (
        <button type="button" onClick={state.less}
          className="font-semibold text-[#5B6B8C] underline-offset-2 hover:underline py-1.5 px-1 -my-1.5">
          Show less
        </button>
      )}
    </div>
  );
}

/** Generic capped list: renders at most 5 items initially with View more.
 *  Use where a hook cannot sit above an early return. */
export function Capped<T>({ items, noun = 'rows', listClassName, render }: {
  items: T[]; noun?: string; listClassName?: string;
  render: (item: T, index: number) => React.ReactNode;
}) {
  const view = useViewMore(items.length);
  return (
    <>
      <ul className={listClassName}>{items.slice(0, view.shown).map(render)}</ul>
      <ViewMore state={view} total={items.length} noun={noun} />
    </>
  );
}

// Brief stage colours (exact tokens)
export const STAGE_TOKENS: Record<string,Tint> = {
 New:{bg:'#eef2fe',border:'#d9e2fb',dot:'#5b7fe0',text:'#1e3a8a'},
 Contacted:{bg:'#e6f8fc',border:'#c4ecf5',dot:'#06b6d4',text:'#0e7490'},
 Qualified:{bg:'#e9f8ef',border:'#c9ebd6',dot:'#10b981',text:'#166534'},
 Showing:{bg:'#eaf7ef',border:'#cae9d6',dot:'#0f9f6e',text:'#065f46'},
 Offer:{bg:'#f3effe',border:'#e0d6fb',dot:'#8b5cf6',text:'#6d28d9'},
 Firm:{bg:'#eef4ff',border:'#d3e0fa',dot:'#3b82f6',text:'#1d4ed8'},
 Closed:{bg:'#fff0f3',border:'#f9d0da',dot:'#e11d48',text:'#be123c'},
 Nurture:{bg:'#fff1f7',border:'#f8d0e3',dot:'#ec4899',text:'#be185d'},
 Lost:{bg:'#f5f2fd',border:'#e2dbf7',dot:'#8b5cf6',text:'#6d28d9'},
};
export function StagePill({stage}:{stage:string}){const t=STAGE_TOKENS[stage]||tintFor(stage);return <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold" style={{background:t.bg,color:t.text,border:`1px solid ${t.border}`}}><span className="h-1.5 w-1.5 rounded-full" style={{background:t.dot}}/>{stage}</span>}
export function ScorePill({score}:{score:number}){const hot=score>=60;return <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold" style={hot?{background:'#fff3ec',color:'#c2410c',border:'1px solid #fdd5bd'}:{background:'#eef3fd',color:'#1e3a8a',border:'1px solid #cfdcf8'}}><span className="h-1.5 w-1.5 rounded-full" style={{background:hot?'#ea580c':'#3b82f6'}}/>{score} {hot?'Hot':'Cool'}</span>}
/** 20-per-page pager: Showing 21-40 of 742, Prev, pages, Next. */
export function usePager(total:number, resetKey?:unknown){
 const [page,setPage]=useState(1);
 useEffect(()=>{setPage(1)},[resetKey]);
 const pages=Math.max(1,Math.ceil(total/PAGE_ROWS));
 const cur=Math.min(page,pages);
 return {page:cur,pages,setPage,from:total?(cur-1)*PAGE_ROWS:0,to:Math.min(total,cur*PAGE_ROWS)};
}
export function Pager({state,total}:{state:ReturnType<typeof usePager>;total:number}){
 if(total<=PAGE_ROWS) return total?<p className="mt-3 text-[13px] text-[#5e6880]">Showing 1-{total} of {total}</p>:null;
 const nums=[...new Set([1,state.page-1,state.page,state.page+1,state.pages])].filter(n=>n>=1&&n<=state.pages).sort((a,b)=>a-b);
 return <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
  <span className="text-[#5e6880] mr-1">Showing {state.from+1}-{state.to} of {total}</span>
  <button disabled={state.page<=1} onClick={()=>state.setPage(state.page-1)} className={`rounded-full border border-[#e4e7ee] bg-white px-3.5 h-11 font-semibold disabled:opacity-40 ${pressCls}`}>Previous</button>
  {nums.map((n,i)=><React.Fragment key={n}>{i>0&&nums[i-1]<n-1&&<span>…</span>}<button onClick={()=>state.setPage(n)} aria-current={n===state.page?'page':undefined} className={`h-11 min-w-11 rounded-full px-3 font-semibold ${n===state.page?'bg-[#0b0f2a] text-white':'border border-[#e4e7ee] bg-white'}`}>{n}</button></React.Fragment>)}
  <button disabled={state.page>=state.pages} onClick={()=>state.setPage(state.page+1)} className={`rounded-full border border-[#e4e7ee] bg-white px-3.5 h-11 font-semibold disabled:opacity-40 ${pressCls}`}>Next</button>
 </div>;
}

/** Compact 20-per-page pager for pipeline columns / chat lists. */
export function MiniPager({state,total}:{state:ReturnType<typeof usePager>;total:number}){
 if(total<=PAGE_ROWS) return null;
 return <div className="mt-3 flex items-center justify-between gap-2 text-[12px] text-[#5e6880]">
  <button disabled={state.page<=1} onClick={()=>state.setPage(state.page-1)} className={`h-10 rounded-full border border-[#e4e7ee] bg-white px-3 font-semibold disabled:opacity-40 ${pressCls}`}>‹ Prev</button>
  <span>Showing {state.from+1}-{state.to} of {total}</span>
  <button disabled={state.page>=state.pages} onClick={()=>state.setPage(state.page+1)} className={`h-10 rounded-full border border-[#e4e7ee] bg-white px-3 font-semibold disabled:opacity-40 ${pressCls}`}>Next ›</button>
 </div>;
}
