'use client';
// Segments: rule builder over real CRM contacts with live, consent-true
// counts. Suppression absolute. Import mapping is dry-run only.
import React, { useMemo, useState } from 'react';
import { useCrmData, cardCls } from '../../useCrmData';
import { Chip, SectionTitle, Capped, KpiCard } from '../../ui';
import { MktHeader, useMktTable, FallbackBanner, Msg, Field, inputCls, btnCls, btnGhost, Gated } from '../shared';
import { segmentCounts, type SegmentRules } from '../../../../lib/crm-marketing';

export default function SegmentsPage() {
  const d = useCrmData();
  const segments = useMktTable('crm_mkt_segments');
  const suppressions = useMktTable('crm_mkt_suppressions');
  const [name, setName] = useState('');
  const [r, setR] = useState<SegmentRules>({ consent: 'marketing' });
  const [csv, setCsv] = useState('');
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const set = (k: keyof SegmentRules, v: unknown) => setR((x) => ({ ...x, [k]: v === '' ? undefined : v }));

  const ctx = useMemo(() => ({
    consentsByContact: d.byContact.co,
    suppressions: suppressions.rows.map((x) => ({ email: x.payload.email, phone: x.payload.phone, name: x.name })),
    scoreOf: d.scoreOf,
    lastActivityByContact: new Map(d.activities.filter((a) => a.contact_id).map((a) => [a.contact_id!, a.occurred_at])),
  }), [d.byContact, d.scoreOf, d.activities, suppressions.rows]);

  const counts = useMemo(() => segmentCounts(d.realContacts, r, ctx), [d.realContacts, r, ctx]);
  const cities = useMemo(() => [...new Set(d.realContacts.flatMap((c) => c.areas || []))].sort().slice(0, 60), [d.realContacts]);
  const sources = useMemo(() => [...new Set(d.realContacts.map((c) => c.source).filter(Boolean) as string[])].sort(), [d.realContacts]);
  const stages = useMemo(() => [...new Set(d.realContacts.map((c) => c.stage).filter(Boolean) as string[])].sort(), [d.realContacts]);

  const csvHeaders = csv.split('\n')[0]?.split(',').map((h) => h.trim()).filter(Boolean) || [];
  const csvRows = Math.max(0, csv.split('\n').filter((l) => l.trim()).length - 1);

  return (
    <div className="space-y-5">
      <MktHeader title="Segments" sub="Build an audience from real CRM data. Counts are live and consent-true: contacts without marketing consent never count as sendable, and suppressed contacts are always excluded." />
      <FallbackBanner show={segments.fallback} />
      <Msg msg={segments.msg} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard index={0} label="Contacts" value={d.loading ? '…' : counts.total} sub="Real, test excluded" />
        <KpiCard index={2} label="Matched" value={counts.matched} sub="After rules + suppression" />
        <KpiCard index={1} label="Sendable" value={counts.sendable} sub="Marketing-consented" />
        <KpiCard index={3} label="Suppressed" value={counts.suppressed} sub="Absolute exclusion" />
      </div>
      {counts.sendable === 0 && !d.loading && (
        <p className="rounded-2xl border border-[#F0DFAC] bg-[#FBF3DC] px-4 py-3 text-sm text-[#7A5B12]">
          Honest count: 0 sendable under these rules. Most legacy contacts have no marketing-consent record, so they are excluded until consent is captured (landing forms, surveys, re-permission). Nothing can be emailed to them under CASL.
        </p>
      )}

      <section className={cardCls} aria-label="Segment builder">
        <SectionTitle index={0}>Rule builder</SectionTitle>
        <div className="mt-3 grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <Field label="Consent status"><select className={inputCls} value={r.consent || 'any'} onChange={(e) => set('consent', e.target.value)}>
            <option value="marketing">Marketing-consented only</option><option value="any">Any (counts still show sendable)</option><option value="none">No marketing consent (re-permission list)</option></select></Field>
          <Field label="Consent basis"><select className={inputCls} value={r.basis || ''} onChange={(e) => set('basis', e.target.value)}>
            <option value="">Any basis</option><option value="express">Express</option><option value="implied">Implied</option><option value="recorded">Recorded</option><option value="none">None</option></select></Field>
          <Field label="City / area"><select className={inputCls} value={r.city || ''} onChange={(e) => set('city', e.target.value)}>
            <option value="">Any city</option>{cities.map((c) => <option key={c} value={c}>{c}</option>)}</select></Field>
          <Field label="Project interest (text)"><input className={inputCls} value={r.project || ''} onChange={(e) => set('project', e.target.value)} placeholder="Project or campaign name" /></Field>
          <Field label="Budget min ($)"><input type="number" className={inputCls} value={r.budgetMin ?? ''} onChange={(e) => set('budgetMin', e.target.value ? Number(e.target.value) : '')} /></Field>
          <Field label="Budget max ($)"><input type="number" className={inputCls} value={r.budgetMax ?? ''} onChange={(e) => set('budgetMax', e.target.value ? Number(e.target.value) : '')} /></Field>
          <Field label="Beds"><select className={inputCls} value={r.beds || ''} onChange={(e) => set('beds', e.target.value)}>
            <option value="">Any</option>{['1', '2', '3', '4', '5'].map((b) => <option key={b} value={b}>{b} bed</option>)}</select></Field>
          <Field label="Home type"><input className={inputCls} value={r.homeType || ''} onChange={(e) => set('homeType', e.target.value)} placeholder="townhouse, detached, condo…" /></Field>
          <Field label="Stage"><select className={inputCls} value={r.stage || ''} onChange={(e) => set('stage', e.target.value)}>
            <option value="">Any stage</option>{stages.map((s) => <option key={s} value={s}>{s}</option>)}</select></Field>
          <Field label="Source"><select className={inputCls} value={r.source || ''} onChange={(e) => set('source', e.target.value)}>
            <option value="">Any source</option>{sources.map((s) => <option key={s} value={s}>{s}</option>)}</select></Field>
          <Field label="Agent owner"><select className={inputCls} value={r.ownerId || ''} onChange={(e) => set('ownerId', e.target.value)}>
            <option value="">Any owner</option>{d.members.map((m) => <option key={m.id} value={m.user_id}>{m.email} ({m.role})</option>)}</select></Field>
          <Field label="Engagement"><select className={inputCls} value={r.engagement || ''} onChange={(e) => set('engagement', e.target.value)}>
            <option value="">Any</option><option value="hot">Hot</option><option value="warm">Warm</option><option value="cool">Cool</option></select></Field>
          <Field label="Last contact within (days)"><input type="number" className={inputCls} value={r.lastContactDays ?? ''} onChange={(e) => set('lastContactDays', e.target.value ? Number(e.target.value) : '')} /></Field>
          <Field label="Finance interest"><select className={inputCls} value={r.financeInterest ? 'yes' : ''} onChange={(e) => set('financeInterest', e.target.value ? true : '')}>
            <option value="">Any</option><option value="yes">Mortgage / finance interest</option></select></Field>
          <Field label="Vertical"><select className={inputCls} value={r.vertical || ''} onChange={(e) => set('vertical', e.target.value)}>
            <option value="">Any</option><option value="realty">Realty</option><option value="finance">Finance (Nidhi)</option></select></Field>
        </div>
        <div className="mt-4 flex flex-wrap gap-2 items-end">
          <Field label="Segment name"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Brampton consented buyers" /></Field>
          <button className={btnCls} onClick={() => name.trim() ? segments.create(name.trim(), { rules: r, counts }, 'active', r.vertical || 'realty') : segments.setMsg('Name the segment first.')}>Save segment</button>
          <button className={btnGhost} onClick={() => setR({ consent: 'marketing' })}>Reset rules</button>
        </div>
      </section>

      <section className={cardCls} aria-label="Saved segments">
        <SectionTitle index={1}>Saved segments</SectionTitle>
        {segments.rows.length === 0
          ? <p className="mt-2 text-sm text-[#5B6B8C]">No saved segments yet.</p>
          : <Capped items={segments.rows} noun="segments" listClassName="mt-3 space-y-2" render={(s) => {
            const live = segmentCounts(d.realContacts, s.payload.rules || {}, ctx);
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#F7FAFC] px-3 py-2 text-sm">
                <strong className="text-[#060d36]">{s.name}</strong><Chip label={s.vertical} />
                <span className="text-[#5B6B8C]">{live.matched} matched · {live.sendable} sendable (live)</span>
                <span className="ml-auto flex gap-2">
                  <button className={btnGhost} onClick={() => { setR(s.payload.rules || {}); setName(s.name || ''); }}>Load rules</button>
                  <button className={btnGhost} onClick={() => segments.create(`${s.name} (copy)`, s.payload, 'active', s.vertical)}>Duplicate</button>
                  <button className={btnGhost} onClick={() => segments.remove(s.id)}>Delete</button>
                </span>
              </li>);
          }} />}
      </section>

      <section className={cardCls} aria-label="Import mapping dry-run">
        <SectionTitle index={3}>Import mapping (dry-run only)</SectionTitle>
        <p className="mt-1 text-sm text-[#5B6B8C]">Paste CSV headers + rows to preview field mapping. <Gated>Import write — dry-run only, purchased lists never allowed</Gated></p>
        <textarea className={`${inputCls} mt-3`} rows={4} value={csv} onChange={(e) => setCsv(e.target.value)} placeholder={'email,first_name,city,consent_basis\n…'} />
        {csvHeaders.length > 0 && (
          <div className="mt-3 space-y-2 text-sm">
            <p>{csvRows} data rows detected. Map each column:</p>
            {csvHeaders.map((h) => (
              <span key={h} className="flex items-center gap-2"><code className="w-40 truncate">{h}</code> →
                <select className={inputCls} value={mapping[h] || ''} onChange={(e) => setMapping({ ...mapping, [h]: e.target.value })}>
                  <option value="">Ignore</option>{['email', 'name', 'phone', 'city', 'budget', 'source', 'consent_basis', 'consent_at'].map((f) => <option key={f} value={f}>{f}</option>)}
                </select></span>
            ))}
            <p className="text-[#5B6B8C]">Dry-run result: rows without an email + consent basis would be rejected; suppressed emails would be dropped. No rows are written.</p>
          </div>
        )}
      </section>
    </div>
  );
}
