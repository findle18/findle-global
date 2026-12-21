'use client';
// Template library: 15 real-estate templates. Findle branding; SSR and
// Finance templates kept clearly separated. Merge fields with safe
// fallbacks; desktop/mobile preview; save custom copies.
import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { cardCls } from '../../useCrmData';
import { Chip, SectionTitle, Capped } from '../../ui';
import { MktHeader, useMktTable, FallbackBanner, Msg, Field, inputCls, btnCls, btnGhost, toggleCls } from '../shared';
import { TEMPLATE_LIBRARY, renderMerge, MERGE_FIELDS, type MktTemplate } from '../../../../lib/crm-marketing';

export default function TemplatesPage() {
  const custom = useMktTable('crm_mkt_templates');
  const [sel, setSel] = useState<MktTemplate>(TEMPLATE_LIBRARY[0]);
  const [width, setWidth] = useState<'desktop' | 'mobile'>('desktop');
  const [vars, setVars] = useState({ first_name: 'Alex', city: 'Brampton', project: 'Example Project', agent: 'Sam Sharma' });
  const [edit, setEdit] = useState({ subject: '', preheader: '', body: '' });
  const [busy, setBusy] = useState<string | null>(null);
  const previewRef = useRef<HTMLElement | null>(null);
  const savedRef = useRef<HTMLDivElement | null>(null);

  // Preview must visibly respond: select + scroll the preview into view
  // (on mobile it sits below the library — a tap looked like nothing).
  function pick(t: MktTemplate) {
    setSel(t); setEdit({ subject: t.subject, preheader: t.preheader, body: t.body });
    custom.setMsg(`Previewing: ${t.name}`);
    requestAnimationFrame(() => previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }
  async function saveCopy() {
    if (busy) return; setBusy('save');
    const row = await custom.create(`${sel.name} (custom)`, { ...sel, subject: edit.subject || sel.subject, preheader: edit.preheader || sel.preheader, body: edit.body || sel.body }, 'active', sel.brand === 'Finance' ? 'finance' : 'realty');
    setBusy(null);
    if (!row.id.startsWith('local-')) requestAnimationFrame(() => savedRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }
  async function deleteCustom(id: string, name: string) {
    if (busy || !window.confirm(`Delete saved template “${name}”?`)) return;
    setBusy(id); await custom.remove(id); setBusy(null);
  }
  function stashForCampaign() {
    try { window.sessionStorage.setItem('findle-crm-template-draft', JSON.stringify({ name: sel.name, subject: edit.subject || sel.subject, preheader: edit.preheader || sel.preheader, body: edit.body || sel.body })); } catch { /* link still opens Campaigns */ }
  }

  return (
    <div className="space-y-5">
      <MktHeader title="Templates" sub="Real-estate-native library. Findle templates carry Findle branding only; SSR (Sam Sharma Realty) and Finance (Nidhi) templates are labelled and kept separate. No commission or co-op wording in any template." />
      <FallbackBanner show={custom.fallback} />
      <Msg msg={custom.msg} />
      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <section className={cardCls} aria-label="Template library">
          <SectionTitle index={0}>Library ({TEMPLATE_LIBRARY.length})</SectionTitle>
          <Capped items={TEMPLATE_LIBRARY} noun="templates" listClassName="mt-3 space-y-2" render={(t, i) => (
            <li key={t.id}>
              <button onClick={() => pick(t)} aria-pressed={sel.id === t.id}
                className={`w-full text-left rounded-xl px-3 py-2.5 text-sm ${sel.id === t.id ? 'bg-[#E6F7FA]' : 'bg-[#F7FAFC] hover:bg-[#EEF4F8]'}`}>
                <span className="flex flex-wrap items-center gap-2">
                  <strong className="text-[#060d36]">{t.name}</strong>
                  <Chip label={t.category} index={i} /><Chip label={t.brand} index={t.brand === 'Findle' ? 0 : t.brand === 'SSR' ? 1 : 5} />
                </span>
                <span className="text-[#5B6B8C]">{t.subject}</span>
              </button>
            </li>)} />
          {custom.rows.length > 0 && <div ref={savedRef}>
            <SectionTitle index={2} className="mt-5">Saved custom templates</SectionTitle>
            <Capped items={custom.rows} noun="templates" listClassName="mt-3 space-y-2" render={(r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#F7FAFC] px-3 py-2 text-sm">
                <strong className="text-[#060d36]">{r.name}</strong><Chip label={r.payload.brand || 'Findle'} />
                <span className="ml-auto flex gap-2">
                  <button className={btnGhost} onClick={() => pick({ id: r.id, name: r.name || '', category: r.payload.category || 'Custom', brand: r.payload.brand || 'Findle', subject: r.payload.subject || '', preheader: r.payload.preheader || '', body: r.payload.body || '', cta: r.payload.cta || '' })}>Preview</button>
                  <button className={btnGhost} disabled={busy === r.id} onClick={() => deleteCustom(r.id, r.name || 'template')}>{busy === r.id ? 'Deleting…' : 'Delete'}</button>
                </span>
              </li>)} />
          </div>}
        </section>

        <div className="space-y-4">
          <section ref={previewRef} className={`${cardCls} scroll-mt-28`} aria-label="Template preview">
            <div className="flex flex-wrap items-center gap-2">
              <SectionTitle index={1}>{sel.name}</SectionTitle><Chip label={sel.brand} />
              <span className="ml-auto flex gap-2">
                <button className={toggleCls(width === 'desktop')} onClick={() => setWidth('desktop')} aria-pressed={width === 'desktop'}>Desktop</button>
                <button className={toggleCls(width === 'mobile')} onClick={() => setWidth('mobile')} aria-pressed={width === 'mobile'}>Mobile</button>
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {(Object.keys(vars) as (keyof typeof vars)[]).map((k) => (
                <Field key={k} label={`{{${k}}}`}><input className={inputCls} value={vars[k]} onChange={(e) => setVars({ ...vars, [k]: e.target.value })} /></Field>
              ))}
            </div>
            <p className="mt-2 text-xs text-[#5B6B8C]">Merge fields: {MERGE_FIELDS.map((f) => `{{${f}}}`).join(' ')} — empty values fall back safely (e.g. “there”, “your area”).</p>
            <p className="mt-2 text-xs font-semibold text-[#5B6B8C]">Preview width: {width === 'mobile' ? 'Mobile · 320px' : 'Desktop · full width'}</p>
            <div className="mt-2 mx-auto rounded-2xl border border-[rgba(6,13,54,0.1)] p-4 transition-all" style={{ maxWidth: width === 'mobile' ? 320 : '100%' }}>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#0e7490]">{sel.brand === 'Findle' ? 'Findle' : sel.brand === 'SSR' ? 'Sam Sharma Realty · Century 21 Property Zone Realty Inc.' : 'Nidhi Sharma Mortgages · Mortgage Alliance #10530'}</p>
              <p className="mt-1 font-semibold text-[#060d36]">{renderMerge(edit.subject || sel.subject, vars)}</p>
              <p className="text-sm text-[#5B6B8C]">{renderMerge(edit.preheader || sel.preheader, vars)}</p>
              <hr className="my-3 border-[rgba(6,13,54,0.08)]" />
              <p className="whitespace-pre-wrap text-sm">{renderMerge(edit.body || sel.body, vars)}</p>
              <Link href="/directory" title="Example CTA link — opens the project directory"
                className="mt-4 inline-flex min-h-11 items-center rounded-full bg-[#060d36] px-4 py-2 text-sm font-semibold text-white transition active:scale-[0.97]">{sel.cta}</Link>
              <span className="ml-2 text-xs text-[#5B6B8C]">(example link)</span>
              <p className="mt-4 text-xs text-[#5B6B8C]">Mailing address + unsubscribe are added from the campaign CASL footer at queue time.</p>
            </div>
          </section>

          <section className={cardCls} aria-label="Customize and save">
            <SectionTitle index={2}>Customize + save a copy</SectionTitle>
            <div className="mt-3 grid gap-3">
              <Field label="Subject"><input className={inputCls} value={edit.subject} onChange={(e) => setEdit({ ...edit, subject: e.target.value })} placeholder={sel.subject} /></Field>
              <Field label="Preheader"><input className={inputCls} value={edit.preheader} onChange={(e) => setEdit({ ...edit, preheader: e.target.value })} placeholder={sel.preheader} /></Field>
              <Field label="Body"><textarea className={inputCls} rows={6} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} placeholder={sel.body} /></Field>
              <div className="flex flex-wrap gap-2">
                <button className={btnCls} disabled={busy === 'save'} onClick={saveCopy}>{busy === 'save' ? 'Saving…' : 'Save custom copy'}</button>
                <Link className={btnGhost} href="/crm/marketing/campaigns" onClick={stashForCampaign}>Use in a campaign →</Link>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
