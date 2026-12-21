'use client';
// Campaigns: create/edit/duplicate/archive, A/B subject, schedule =
// dry-run queue only, send-test gated, pre-send checklist, approval gate.
import React, { useEffect, useMemo, useState } from 'react';
import { useCrmData, cardCls } from '../../useCrmData';
import { Chip, SectionTitle, Capped } from '../../ui';
import { MktHeader, useMktTable, FallbackBanner, Msg, Field, inputCls, btnCls, btnGhost, btnGated, Gated, toggleCls } from '../shared';
import { TEMPLATE_LIBRARY, preSendChecklist, segmentCounts, renderMerge, type CampaignDraft } from '../../../../lib/crm-marketing';

const blank: CampaignDraft & { templateId: string; scheduleAt: string } = {
  name: '', subject: '', preheader: '', subjectB: '', body: '',
  senderName: 'Findle', senderEmail: 'connect@findle.global', replyTo: '',
  ctaUrl: 'https://www.findle.global', utmSource: 'findle-crm', utmMedium: 'email', utmCampaign: '',
  caslAddress: '', unsubscribeUrl: 'https://www.findle.global/unsubscribe', segmentId: null,
  templateId: '', scheduleAt: '',
};

export default function CampaignsPage() {
  const d = useCrmData();
  const campaigns = useMktTable('crm_mkt_campaigns');
  const segments = useMktTable('crm_mkt_segments');
  const approvals = useMktTable('crm_mkt_approvals');
  const queue = useMktTable('crm_mkt_queue');
  const suppressions = useMktTable('crm_mkt_suppressions');
  const [form, setForm] = useState(blank);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [previewWidth, setPreviewWidth] = useState<'desktop' | 'mobile'>('desktop');
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const counts = useMemo(() => {
    const seg = segments.rows.find((r) => r.id === form.segmentId);
    const rules = seg?.payload.rules || { consent: 'marketing' };
    return segmentCounts(d.realContacts, rules, {
      consentsByContact: d.byContact.co,
      suppressions: suppressions.rows.map((r) => ({ email: r.payload.email, phone: r.payload.phone, name: r.name })),
      scoreOf: d.scoreOf,
    });
  }, [d.realContacts, d.byContact, d.scoreOf, segments.rows, form.segmentId, suppressions.rows]);

  const check = preSendChecklist(form, counts);

  // "Use in a campaign" from Templates lands here with the copy filled in.
  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem('findle-crm-template-draft');
      if (!raw) return;
      window.sessionStorage.removeItem('findle-crm-template-draft');
      const t = JSON.parse(raw);
      setForm((f) => ({ ...f, name: f.name || t.name || '', subject: t.subject || '', preheader: t.preheader || '', body: t.body || '' }));
      campaigns.setMsg(`Template loaded: ${t.name || 'custom'} — name it, check the list, then Save draft. Nothing sent.`);
    } catch { /* no stashed template */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function applyTemplate(id: string) {
    const t = TEMPLATE_LIBRARY.find((x) => x.id === id);
    setForm((f) => ({ ...f, templateId: id, ...(t ? { subject: t.subject, preheader: t.preheader, body: t.body, name: f.name || t.name } : {}) }));
  }
  async function save(status = 'draft') {
    if (!form.name.trim()) { campaigns.setMsg('Campaign needs a name.'); return; }
    const payload = { ...form, counts: { sendable: counts.sendable, matched: counts.matched, suppressed: counts.suppressed } };
    if (editingId) { await campaigns.update(editingId, { name: form.name, status, payload }); }
    else { const row = await campaigns.create(form.name, payload, status); if (!row.id.startsWith('local-')) setEditingId(row.id); }
  }
  async function queueForApproval() {
    if (!check.ready) { campaigns.setMsg('Pre-send checklist is not green — fix the items below first.'); return; }
    await save('pending_approval');
    await approvals.create(form.name, { kind: 'campaign', subject: form.subject, recipients: counts.sendable }, 'pending');
    await queue.create(form.name, { kind: 'campaign', recipients: counts.sendable, when: form.scheduleAt || 'on approval (dry-run)' }, 'dry_run_queued');
    campaigns.setMsg(`Queued for approval (dry-run). ${counts.sendable} marketing-consented recipients. Nothing sent.`);
  }

  return (
    <div className="space-y-5">
      <MktHeader title="Campaigns" sub="Build the email, pass the pre-send checklist, approve once — the automation engine then queues, rate-limits, retries and re-checks consent + suppression at send time. Live sending stays gated off until Sam opens the env gates." />
      <FallbackBanner show={campaigns.fallback} />
      <Msg msg={campaigns.msg} />

      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <section className={cardCls} aria-label="Campaign editor">
          <SectionTitle index={0}>{editingId ? 'Edit campaign' : 'New campaign'}</SectionTitle>
          <div className="mt-3 grid gap-3">
            <Field label="Campaign name"><input className={inputCls} value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. March Brampton launches" /></Field>
            <Field label="Start from template">
              <select className={inputCls} value={form.templateId} onChange={(e) => applyTemplate(e.target.value)}>
                <option value="">Blank</option>
                {TEMPLATE_LIBRARY.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.brand})</option>)}
              </select>
            </Field>
            <Field label="Audience segment">
              <select className={inputCls} value={form.segmentId || ''} onChange={(e) => set('segmentId', e.target.value)}>
                <option value="">All marketing-consented contacts</option>
                {segments.rows.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <p className="text-sm text-[#5B6B8C]">Audience: <strong className="text-[#060d36]">{counts.sendable} sendable</strong> of {counts.matched} matched · {counts.suppressed} suppressed · {counts.total} contacts total. Legacy contacts without marketing consent are excluded.</p>
            <Field label="Subject"><input className={inputCls} value={form.subject} onChange={(e) => set('subject', e.target.value)} /></Field>
            <Field label="A/B subject (optional)"><input className={inputCls} value={form.subjectB} onChange={(e) => set('subjectB', e.target.value)} placeholder="Variant B — split decided at approval" /></Field>
            <Field label="Preheader"><input className={inputCls} value={form.preheader} onChange={(e) => set('preheader', e.target.value)} /></Field>
            <Field label="Body (merge fields: {{first_name}}, {{city}}, {{project}}, {{agent}})"><textarea className={inputCls} rows={8} value={form.body} onChange={(e) => set('body', e.target.value)} /></Field>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Sender name"><input className={inputCls} value={form.senderName} onChange={(e) => set('senderName', e.target.value)} /></Field>
              <Field label="Sender email"><input className={inputCls} value={form.senderEmail} onChange={(e) => set('senderEmail', e.target.value)} /></Field>
              <Field label="CTA URL"><input className={inputCls} value={form.ctaUrl} onChange={(e) => set('ctaUrl', e.target.value)} /></Field>
              <Field label="Schedule (dry-run queue)"><input type="datetime-local" className={inputCls} value={form.scheduleAt} onChange={(e) => set('scheduleAt', e.target.value)} /></Field>
              <Field label="UTM source / medium / campaign">
                <span className="flex gap-2">
                  <input className={inputCls} value={form.utmSource} onChange={(e) => set('utmSource', e.target.value)} aria-label="UTM source" />
                  <input className={inputCls} value={form.utmMedium} onChange={(e) => set('utmMedium', e.target.value)} aria-label="UTM medium" />
                  <input className={inputCls} value={form.utmCampaign} onChange={(e) => set('utmCampaign', e.target.value)} aria-label="UTM campaign" placeholder="campaign" />
                </span>
              </Field>
              <Field label="CASL mailing address"><input className={inputCls} value={form.caslAddress} onChange={(e) => set('caslAddress', e.target.value)} placeholder="Required in every footer" /></Field>
              <Field label="Unsubscribe URL"><input className={inputCls} value={form.unsubscribeUrl} onChange={(e) => set('unsubscribeUrl', e.target.value)} /></Field>
            </div>
            <div className="flex flex-wrap gap-2">
              <button className={btnCls} onClick={() => save('draft')}>Save draft</button>
              <button className={btnCls} onClick={queueForApproval}>Queue for approval (dry-run)</button>
              <button className={btnGated} disabled title="Send-test unlocks with the email env gate at go-live">Send test — gated until go-live</button>
              {editingId && <button className={btnGhost} onClick={() => { setEditingId(null); setForm(blank); }}>New campaign</button>}
            </div>
            <Gated>Live send — approve once, then auto-run when env gates open</Gated>
          </div>
        </section>

        <div className="space-y-4">
          <section className={cardCls} aria-label="Preview">
            <div className="flex items-center gap-2">
              <SectionTitle index={1}>Preview</SectionTitle>
              <span className="ml-auto flex gap-2">
                <button className={toggleCls(previewWidth === 'desktop')} onClick={() => setPreviewWidth('desktop')} aria-pressed={previewWidth === 'desktop'}>Desktop</button>
                <button className={toggleCls(previewWidth === 'mobile')} onClick={() => setPreviewWidth('mobile')} aria-pressed={previewWidth === 'mobile'}>Mobile</button>
              </span>
            </div>
            <p className="mt-2 text-xs font-semibold text-[#5B6B8C]">Preview width: {previewWidth === 'mobile' ? 'Mobile · 320px' : 'Desktop · full width'}</p>
            <div className="mt-2 mx-auto rounded-2xl border border-[rgba(6,13,54,0.1)] bg-white p-4 transition-all" style={{ maxWidth: previewWidth === 'mobile' ? 320 : '100%' }}>
              <p className="text-xs text-[#5B6B8C]">{form.senderName} &lt;{form.senderEmail}&gt;</p>
              <p className="font-semibold text-[#060d36]">{renderMerge(form.subject || '(subject)', {})}</p>
              <p className="text-sm text-[#5B6B8C]">{renderMerge(form.preheader || '', {})}</p>
              <hr className="my-3 border-[rgba(6,13,54,0.08)]" />
              <p className="whitespace-pre-wrap text-sm text-[#101828]">{renderMerge(form.body || '(body)', {})}</p>
              <p className="mt-4 text-xs text-[#5B6B8C]">{form.caslAddress || '(CASL mailing address)'} · <span className="underline">Unsubscribe</span></p>
            </div>
          </section>

          <section className={cardCls} aria-label="Pre-send checklist">
            <SectionTitle index={check.ready ? 1 : 3}>Pre-send checklist {check.ready ? '— ready to queue' : ''}</SectionTitle>
            <ul className="mt-3 space-y-2 text-sm">
              {check.items.map((i) => (
                <li key={i.key} className="flex gap-2">
                  <span aria-hidden>{i.ok ? '✓' : '✗'}</span>
                  <span><strong className="text-[#060d36]">{i.label}</strong> <span className="text-[#5B6B8C]">— {i.detail}</span></span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      <section className={cardCls} aria-label="All campaigns">
        <SectionTitle index={2}>All campaigns</SectionTitle>
        {campaigns.rows.length === 0
          ? <p className="mt-2 text-sm text-[#5B6B8C]">No campaigns yet.</p>
          : <Capped items={campaigns.rows} noun="campaigns" listClassName="mt-3 space-y-2" render={(r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#F7FAFC] px-3 py-2 text-sm">
              <span className="font-semibold text-[#060d36]">{r.name}</span><Chip label={r.status} />
              <span className="text-[#5B6B8C]">{r.payload.subject || ''} · {r.payload.counts?.sendable ?? 0} sendable</span>
              <span className="ml-auto flex gap-2">
                <button className={btnGhost} onClick={() => { setEditingId(r.id); setForm({ ...blank, ...r.payload }); campaigns.setMsg(`Editing: ${r.name}`); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit</button>
                <button className={btnGhost} onClick={() => campaigns.create(`${r.name} (copy)`, { ...r.payload }, 'draft')}>Duplicate</button>
                <button className={btnGhost} onClick={() => campaigns.update(r.id, { status: r.status === 'archived' ? 'draft' : 'archived' })}>{r.status === 'archived' ? 'Unarchive' : 'Archive'}</button>
                {r.status !== 'approved'
                  ? <button className={btnGhost} onClick={() => campaigns.update(r.id, { status: 'approved', payload: { ...r.payload, mode: 'live', approvedAt: new Date().toISOString() } })}>Approve once → auto-run</button>
                  : <span className="text-xs font-semibold text-[#0e7490]">Approved — engine runs it when gates open</span>}
              </span>
            </li>)} />}
      </section>
    </div>
  );
}
