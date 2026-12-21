'use client';
// Leads index (CRM v2 rule 9, Dec 17 2026): server pagination —
// /api/crm/leads returns one 20-row DB page + exact total; search,
// filters and sorting run in the database. Filter change = page 1.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { cardCls, headingStyle, labelCls, labelStyle } from '../useCrmData';
import { Chip, Pager, ScorePill, StagePill, usePager } from '../ui';
import { crmStageOf } from '../../../lib/crm-phase2';
import { LEAD_FORM_FILTER_OPTIONS, type LeadFormFilter } from '../../../lib/crm-lead-form';
import { crmApi } from '../crmApi';

type Row = {
  id: string; name: string | null; emails: string[] | null; phones: string[] | null;
  areas: string[] | null; source: string | null; vertical: string | null; stage: string | null;
  computedScore: number; leadForm: string | null; doNotContact: boolean; consentBadge?: string;
};

export default function LeadsPage() {
  const [q, setQ] = useState('');
  const [vertical, setVertical] = useState('');
  const [leadForm, setLeadForm] = useState<LeadFormFilter>('');
  const [hotOnly, setHotOnly] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const pager = usePager(total, `${q}|${vertical}|${leadForm}|${hotOnly}`);
  const seq = useRef(0);

  const params = useCallback((extra: Record<string, string> = {}) => {
    const p = new URLSearchParams(extra);
    if (q.trim()) p.set('q', q.trim());
    if (vertical) p.set('vertical', vertical);
    if (leadForm) p.set('leadForm', leadForm);
    if (hotOnly) p.set('hot', '1');
    return p.toString();
  }, [q, vertical, leadForm, hotOnly]);

  useEffect(() => {
    const mine = ++seq.current;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const j = await crmApi(`/api/crm/leads?${params({ page: String(pager.page) })}`);
        if (seq.current !== mine) return;
        setRows(j.rows || []); setTotal(j.total ?? 0); setError(null);
      } catch (e: any) {
        if (seq.current === mine) setError(e.message || 'Could not load leads.');
      } finally {
        if (seq.current === mine) setLoading(false);
      }
    }, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [params, pager.page, q]);

  const exportCSV = async () => {
    setExporting(true);
    try {
      const j = await crmApi(`/api/crm/leads?${params({ export: '1' })}`);
      const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = [['Name', 'Email', 'Phone', 'Stage', 'Score', 'Areas', 'Source', 'Vertical'].join(',')];
      for (const c of (j.rows || []) as Row[]) lines.push([c.name, (c.emails || []).join('; '),
        (c.phones || []).join('; '), crmStageOf(c.stage), c.computedScore,
        (c.areas || []).join('; '), c.source, c.vertical].map(esc).join(','));
      const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
      const a = document.createElement('a'); a.href = url; a.download = 'findle-leads.csv'; a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) { setError(e.message || 'Export failed.'); }
    finally { setExporting(false); }
  };

  return (
    <div className="space-y-4">
      <div>
        <p className={labelCls} style={labelStyle}>Contacts</p>
        <h1 className="text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#0b1533]" style={headingStyle}>Leads</h1>
      </div>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Lead sections">
        <button role="tab" aria-selected={!hotOnly} onClick={() => setHotOnly(false)}
          className={`h-11 rounded-full px-4 text-sm font-semibold ${!hotOnly ? 'bg-[#e4f8fb] text-[#0b7f9a] border border-[#34cee8]' : 'bg-white border border-[#e4e7ee] text-[#5e6880]'}`}>All leads</button>
        <button role="tab" aria-selected={hotOnly} onClick={() => setHotOnly(true)}
          className={`h-11 rounded-full px-4 text-sm font-semibold ${hotOnly ? 'bg-[#e4f8fb] text-[#0b7f9a] border border-[#34cee8]' : 'bg-white border border-[#e4e7ee] text-[#5e6880]'}`}>Hot leads</button>
        <Link href="/crm/leads/new" className="inline-flex h-11 items-center rounded-full bg-[#0b0f2a] px-4 text-sm font-semibold text-white">+ Add a lead</Link>
        <Link href="/crm/marketing/segments" className="inline-flex h-11 items-center rounded-full bg-white border border-[#e4e7ee] px-4 text-sm font-semibold text-[#5e6880]">Import a list</Link>
        <button onClick={exportCSV} disabled={exporting} className="ml-auto h-11 rounded-full bg-[#34cee8] px-4 text-sm font-bold text-[#031020] disabled:opacity-50">{exporting ? 'Exporting…' : 'Export CSV'}</button>
      </div>
      <div className="flex flex-wrap gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, phone, area, source…"
          aria-label="Search contacts"
          className="flex-1 min-w-[240px] rounded-full border border-[rgba(6,13,54,0.15)] bg-white px-4 py-2.5 text-sm outline-none focus:border-[#0e7490]" />
        <select value={vertical} onChange={(e) => setVertical(e.target.value)} aria-label="Filter by vertical"
          className="rounded-full border border-[rgba(6,13,54,0.15)] bg-white px-3.5 py-2.5 text-sm">
          <option value="">All verticals</option>
          <option value="realty">Realty</option>
          <option value="finance">Finance</option>
          <option value="both">Both</option>
        </select>
        <select value={leadForm} onChange={(e) => setLeadForm(e.target.value as LeadFormFilter)}
          aria-label="Filter by lead form"
          className="rounded-full border border-[rgba(6,13,54,0.15)] bg-white px-3.5 py-2.5 text-sm max-w-full">
          {LEAD_FORM_FILTER_OPTIONS.map((o) => (
            <option key={o.value || 'all'} value={o.value}>{o.label}</option>
          ))}
        </select>
      </div>
      <p className="text-[13px] text-[#5B6B8C]">{loading ? 'Loading leads…' : `${total} real contacts (test leads excluded).`}</p>
      {error && <p className="text-red-700 text-sm" role="alert">{error}</p>}
      <div className={cardCls}>
        <ul className="divide-y divide-[rgba(6,13,54,0.06)]">
          {rows.map((c) => (
            <li key={c.id} className="py-2.5 flex items-center gap-3 text-sm">
              <ScorePill score={c.computedScore} />
              <Link href={`/crm/leads/${c.id}`} className="font-semibold text-[#060d36] hover:text-[#0e7490] flex-1 truncate">
                {c.name || 'Unnamed'}{c.doNotContact ? ' · do not contact' : ''}
              </Link>
              <span className="text-[#5B6B8C] hidden md:block truncate">{(c.areas || []).join(', ')}</span>
              {c.leadForm && <span className="hidden sm:inline-flex"><Chip label={c.leadForm} /></span>}
              {c.consentBadge && <span className="hidden sm:inline-flex"><Chip label={c.consentBadge} /></span>}
              <StagePill stage={crmStageOf(c.stage)} />
            </li>
          ))}
          {!loading && rows.length === 0 && <li className="py-3 text-sm text-[#5B6B8C]">No leads match.</li>}
        </ul>
        <Pager state={pager} total={total} />
      </div>
    </div>
  );
}
