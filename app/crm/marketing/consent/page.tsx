'use client';
// Consent/suppression centre: CASL ledger (basis/source/timestamp),
// unsubscribe handling, suppression list (absolute), audit log.
import React, { useMemo, useState } from 'react';
import { useCrmData, cardCls } from '../../useCrmData';
import { Chip, SectionTitle, Capped, KpiCard } from '../../ui';
import { MktHeader, useMktTable, FallbackBanner, Msg, Field, inputCls, btnCls, btnGhost } from '../shared';
import { hasMarketingConsent, consentBasis, isSuppressed, DO_NOT_CONTACT_NAMES } from '../../../../lib/crm-marketing';
import { CONSENT_CAPTURE_AUDIT } from '../../../../lib/crm-marketing-automation';

export default function ConsentPage() {
  const d = useCrmData();
  const suppressions = useMktTable('crm_mkt_suppressions');
  const ledger = useMktTable('crm_mkt_consent_ledger');
  const audit = useMktTable('crm_mkt_audit_log');
  const [form, setForm] = useState({ name: '', email: '', phone: '', reason: '' });
  const [unsubEmail, setUnsubEmail] = useState('');

  const supList = suppressions.rows.map((r) => ({ email: r.payload.email, phone: r.payload.phone, name: r.name }));
  const stats = useMemo(() => {
    let consented = 0, suppressed = 0, withdrawn = 0;
    for (const c of d.realContacts) {
      const cons = d.byContact.co.get(c.id) || [];
      if (isSuppressed(c, supList)) suppressed += 1;
      else if (hasMarketingConsent(cons)) consented += 1;
      if (cons.some((x) => x.withdrawn_at)) withdrawn += 1;
    }
    return { consented, suppressed, withdrawn, total: d.realContacts.length };
  }, [d.realContacts, d.byContact, suppressions.rows]);

  async function logAudit(action: string, detail: string) {
    await audit.create(action, { action, detail, at: new Date().toISOString() }, 'recorded');
  }
  async function addSuppression() {
    if (!form.email.trim() && !form.phone.trim() && !form.name.trim()) { suppressions.setMsg('Add an email, phone or name to suppress.'); return; }
    await suppressions.create(form.name || form.email, { email: form.email.toLowerCase() || null, phone: form.phone || null, reason: form.reason || 'Manual suppression', source: 'consent-centre' }, 'active');
    await logAudit('suppression_added', `${form.name} ${form.email} ${form.phone} — ${form.reason}`);
    setForm({ name: '', email: '', phone: '', reason: '' });
  }
  async function unsubscribe() {
    const email = unsubEmail.trim().toLowerCase();
    if (!email) return;
    await suppressions.create(email, { email, reason: 'Unsubscribed', source: 'unsubscribe' }, 'active');
    await ledger.create(email, { email, basis: 'withdrawn', source: 'unsubscribe', withdrawnAt: new Date().toISOString() }, 'withdrawn');
    await logAudit('unsubscribe', email);
    suppressions.setMsg(`${email} unsubscribed and suppressed — excluded from every segment, campaign and journey.`);
    setUnsubEmail('');
  }

  return (
    <div className="space-y-5">
      <MktHeader title="Consent centre" sub="CASL discipline in one place: who consented, on what basis, who is suppressed, and an audit trail. Suppression is absolute — including the standing do-not-contact names." />
      <FallbackBanner show={suppressions.fallback} />
      <Msg msg={suppressions.msg} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard index={0} label="Contacts" value={stats.total} sub="Real, test excluded" />
        <KpiCard index={1} label="Marketing-consented" value={stats.consented} sub="Sendable" />
        <KpiCard index={3} label="Suppressed" value={stats.suppressed} sub="Never emailed" />
        <KpiCard index={4} label="Withdrawn" value={stats.withdrawn} sub="Consent withdrawn" />
      </div>
      <p className="rounded-2xl border border-[#F6CFE0] bg-[#FCEAF1] px-4 py-3 text-sm text-[#8A2A52]">
        Standing do-not-contact (absolute, every module): {DO_NOT_CONTACT_NAMES.join(' · ')}. They are seeded in the suppression list and hard-coded in the segment engine.
      </p>

      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <section className={cardCls} aria-label="Suppression list">
          <SectionTitle index={3}>Suppression list</SectionTitle>
          {suppressions.rows.length === 0 ? <p className="mt-2 text-sm text-[#5B6B8C]">No suppression rows loaded.</p>
            : <Capped items={suppressions.rows} noun="suppressions" listClassName="mt-3 space-y-2" render={(r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#F7FAFC] px-3 py-2 text-sm">
                <strong className="text-[#060d36]">{r.name || r.payload.email}</strong>
                <span className="text-[#5B6B8C]">{r.payload.email || r.payload.phone || ''} · {r.payload.reason || ''}</span>
                <span className="ml-auto">
                  <button className={btnGhost} onClick={async () => { await suppressions.remove(r.id); await logAudit('suppression_removed', r.name || r.payload.email || r.id); }}>Remove</button>
                </span>
              </li>)} />}
          <div className="mt-4 grid gap-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Name"><input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
              <Field label="Email"><input className={inputCls} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
              <Field label="Phone"><input className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
              <Field label="Reason"><input className={inputCls} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></Field>
            </div>
            <button className={btnCls} onClick={addSuppression}>Add suppression</button>
          </div>
          <div className="mt-5 border-t border-[rgba(6,13,54,0.08)] pt-4 grid gap-3">
            <SectionTitle index={5}>Process an unsubscribe</SectionTitle>
            <Field label="Email to unsubscribe"><input className={inputCls} value={unsubEmail} onChange={(e) => setUnsubEmail(e.target.value)} /></Field>
            <button className={btnCls} onClick={unsubscribe}>Unsubscribe + suppress</button>
          </div>
        </section>

        <div className="space-y-4">
          <section className={cardCls} aria-label="CASL ledger">
            <SectionTitle index={1}>CASL ledger</SectionTitle>
            <p className="mt-1 text-sm text-[#5B6B8C]">Marketing-consent records captured by Findle forms, plus existing CRM consent rows.</p>
            {ledger.rows.length === 0 && d.consents.length === 0
              ? <p className="mt-2 text-sm text-[#5B6B8C]">No consent records yet — that is why sendable counts are low. Capture consent via landing forms and surveys.</p>
              : <Capped items={[...ledger.rows.map((r) => ({ id: r.id, who: r.name || r.payload.email, basis: r.payload.basis || 'express', source: r.payload.source || '', at: r.payload.grantedAt || r.payload.withdrawnAt || r.created_at, status: r.status })),
                  ...d.consents.map((c) => ({ id: c.id, who: d.contacts.find((x) => x.id === c.contact_id)?.name || c.contact_id || 'contact', basis: consentBasis([c]), source: `${c.channel || ''} ${c.method || ''}`.trim(), at: c.withdrawn_at || c.granted_at || '', status: c.withdrawn_at ? 'withdrawn' : 'active' }))]}
                noun="records" listClassName="mt-3 space-y-2" render={(r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#F7FAFC] px-3 py-2 text-sm">
                    <strong className="text-[#060d36]">{r.who}</strong><Chip label={r.basis} /><Chip label={r.status} />
                    <span className="text-[#5B6B8C]">{r.source} · {r.at ? new Date(r.at).toLocaleString('en-CA') : ''}</span>
                  </li>)} />}
          </section>
          <section className={cardCls} aria-label="Audit log">
            <SectionTitle index={2}>Audit log</SectionTitle>
            {audit.rows.length === 0 ? <p className="mt-2 text-sm text-[#5B6B8C]">No audit entries yet. Suppression and unsubscribe actions are logged here.</p>
              : <Capped items={audit.rows} noun="entries" listClassName="mt-3 space-y-2" render={(r) => (
                <li key={r.id} className="rounded-xl bg-[#F7FAFC] px-3 py-2 text-sm">
                  <strong className="text-[#060d36]">{r.payload.action || r.name}</strong>{' '}
                  <span className="text-[#5B6B8C]">{r.payload.detail || ''} · {r.payload.at ? new Date(r.payload.at).toLocaleString('en-CA') : ''}</span>
                </li>)} />}
          </section>
        </div>
      </div>

      <section className={cardCls} aria-label="Consent capture audit">
        <SectionTitle index={0}>Consent capture — every public form</SectionTitle>
        <p className="mt-1 text-sm text-[#5B6B8C]">Service consent is required and server-enforced everywhere; marketing consent is a separate unchecked opt-in with timestamp + source. New marketing consent is double opt-in (pending until confirmed — not sendable). One-click unsubscribe and the preference centre (/email-preferences) ship with the automation engine.</p>
        <Capped items={CONSENT_CAPTURE_AUDIT} noun="surfaces" listClassName="mt-3 space-y-2" render={(r) => (
          <li key={r.surface} className="rounded-xl bg-[#F7FAFC] px-3 py-2 text-sm">
            <strong className="text-[#060d36]">{r.surface}</strong>
            <span className="block text-[#5B6B8C]">Service: {r.service} · Marketing: {r.marketing} · Stored: {r.stored}{r.gap ? ` · Gap: ${r.gap}` : ''}</span>
          </li>)} />
      </section>
    </div>
  );
}
