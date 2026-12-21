'use client';
// Landing pages + forms: builder/list, project/city/event/finance types,
// draft/preview state (noindex), separate service vs marketing consent,
// source/UTM capture, honeypot + rate limit on the server route.
import React, { useState } from 'react';
import { cardCls } from '../../useCrmData';
import { Chip, SectionTitle, Capped } from '../../ui';
import { MktHeader, useMktTable, FallbackBanner, Msg, Field, inputCls, btnCls, btnGhost, Gated } from '../shared';

const TYPES = ['project', 'city', 'event', 'finance', 'general'] as const;

export default function LandingPage() {
  const pages = useMktTable('crm_mkt_landing_pages');
  const subs = useMktTable('crm_mkt_form_submissions');
  const [form, setForm] = useState({ title: '', slug: '', type: 'project', headline: '', subhead: '', project: '', city: '', cta: 'Get details' });
  const [testResult, setTestResult] = useState<string | null>(null);
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const slug = (form.slug || form.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  async function save(status: string) {
    if (!form.title.trim() || !slug) { pages.setMsg('Landing page needs a title (slug derives from it).'); return; }
    await pages.create(form.title, { ...form, slug, noindex: status !== 'published', consentWordingVersion: 'mkt-2026-12-11-v1' }, status, form.type === 'finance' ? 'finance' : 'realty');
  }
  async function syntheticTest() {
    // Synthetic-only probe of the server consent gate; cleaned by status
    // filter in the submissions list and never a real lead.
    const res = await fetch('/api/crm/marketing', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'form', name: 'Synthetic Test', email: 'synthetic@example.invalid', serviceConsent: false, pageSlug: slug || 'test' }),
    });
    const j = await res.json().catch(() => ({}));
    setTestResult(res.status === 400
      ? `Server correctly rejected no-service-consent submission (${j.error}). No lead created.`
      : `Unexpected response ${res.status}: ${JSON.stringify(j)}`);
  }

  return (
    <div className="space-y-5">
      <MktHeader title="Landing pages + forms" sub="Draft and preview pages are noindex. Every form separates service consent (required, server-enforced) from optional marketing consent, captures source/UTM, and is honeypot + rate-limit protected." />
      <FallbackBanner show={pages.fallback} />
      <Msg msg={pages.msg} />
      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <section className={cardCls} aria-label="Landing builder">
          <SectionTitle index={0}>Builder</SectionTitle>
          <div className="mt-3 grid gap-3">
            <Field label="Title"><input className={inputCls} value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Brampton VIP launch list" /></Field>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Slug"><input className={inputCls} value={form.slug} onChange={(e) => set('slug', e.target.value)} placeholder={slug || 'auto-from-title'} /></Field>
              <Field label="Type"><select className={inputCls} value={form.type} onChange={(e) => set('type', e.target.value)}>
                {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></Field>
              <Field label="Project"><input className={inputCls} value={form.project} onChange={(e) => set('project', e.target.value)} /></Field>
              <Field label="City"><input className={inputCls} value={form.city} onChange={(e) => set('city', e.target.value)} /></Field>
            </div>
            <Field label="Headline"><input className={inputCls} value={form.headline} onChange={(e) => set('headline', e.target.value)} /></Field>
            <Field label="Subhead"><textarea className={inputCls} rows={3} value={form.subhead} onChange={(e) => set('subhead', e.target.value)} /></Field>
            <Field label="CTA label"><input className={inputCls} value={form.cta} onChange={(e) => set('cta', e.target.value)} /></Field>
            <div className="flex flex-wrap gap-2">
              <button className={btnCls} onClick={() => save('draft')}>Save draft (noindex)</button>
              <button className={btnGhost} onClick={() => save('preview')}>Save preview (noindex)</button>
              <button className={btnGhost} onClick={syntheticTest}>Test consent gate (synthetic)</button>
            </div>
            <Gated>Publish — needs Sam&apos;s go; drafts stay noindex</Gated>
            {testResult && <p className="text-sm text-[#0e7490]" role="status">{testResult}</p>}
          </div>
        </section>

        <section className={cardCls} aria-label="Landing preview">
          <SectionTitle index={1}>Preview — /m/{slug || '…'}</SectionTitle>
          <div className="mt-3 rounded-2xl border border-[rgba(6,13,54,0.1)] bg-gradient-to-b from-white to-[#E6F7FA] p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#0e7490]">Findle{form.city ? ` · ${form.city}` : ''}{form.project ? ` · ${form.project}` : ''}</p>
            <h2 className="mt-1 text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#0b1533]">{form.headline || form.title || 'Your headline'}</h2>
            <p className="mt-1 text-sm text-[#5B6B8C]">{form.subhead || 'Verified pricing, plans and deposit details — straight answers, no hype.'}</p>
            <div className="mt-4 grid gap-2 text-sm">
              <input className={inputCls} placeholder="Name" disabled />
              <input className={inputCls} placeholder="Email" disabled />
              <label className="flex gap-2"><input type="checkbox" disabled /> I agree to be contacted about this request (service consent — required).</label>
              <label className="flex gap-2"><input type="checkbox" disabled /> Also send me Findle launches and market updates (marketing — optional, unsubscribe anytime).</label>
              <span className="inline-block w-fit rounded-full bg-[#060d36] px-4 py-2 font-semibold text-white">{form.cta}</span>
            </div>
          </div>
          <p className="mt-2 text-xs text-[#5B6B8C]">Thank-you state shows after submit; submission records source + UTM and queues CRM lead sync as dry-run pending approval.</p>
        </section>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <section className={cardCls} aria-label="Landing pages list">
          <SectionTitle index={2}>Pages</SectionTitle>
          {pages.rows.length === 0 ? <p className="mt-2 text-sm text-[#5B6B8C]">No landing pages yet.</p>
            : <Capped items={pages.rows} noun="pages" listClassName="mt-3 space-y-2" render={(p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#F7FAFC] px-3 py-2 text-sm">
                <strong className="text-[#060d36]">{p.name}</strong><Chip label={p.payload.type || 'general'} /><Chip label={p.status} />
                <span className="text-[#5B6B8C]">/m/{p.payload.slug} · noindex</span>
                <span className="ml-auto flex gap-2">
                  <a className={btnGhost} href={`/m/${p.payload.slug}`} target="_blank" rel="noreferrer">Open preview</a>
                  <button className={btnGhost} onClick={() => pages.update(p.id, { status: p.status === 'archived' ? 'draft' : 'archived' })}>{p.status === 'archived' ? 'Restore' : 'Archive'}</button>
                </span>
              </li>)} />}
        </section>
        <section className={cardCls} aria-label="Form submissions">
          <SectionTitle index={3}>Form submissions</SectionTitle>
          {subs.rows.length === 0 ? <p className="mt-2 text-sm text-[#5B6B8C]">No submissions yet. Submissions appear here with consent state and UTM source.</p>
            : <Capped items={subs.rows} noun="submissions" listClassName="mt-3 space-y-2" render={(s) => (
              <li key={s.id} className="rounded-xl bg-[#F7FAFC] px-3 py-2 text-sm">
                <strong className="text-[#060d36]">{s.name || s.payload.email}</strong>{' '}
                <Chip label={s.payload.marketingConsent ? 'marketing consent ✓' : 'service only'} />
                <span className="text-[#5B6B8C]"> {s.payload.pageSlug || ''} · {s.payload.source || ''} · CRM sync: {s.payload.crmLeadSync || 'dry-run'}</span>
              </li>)} />}
        </section>
      </div>
    </div>
  );
}
