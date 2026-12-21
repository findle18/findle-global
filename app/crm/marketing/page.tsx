'use client';
// Marketing hub: honest counts from real CRM data, approval inbox,
// dry-run queue. Nothing sends from here.
import React, { useMemo } from 'react';
import Link from 'next/link';
import { useCrmData, cardCls } from '../useCrmData';
import { Chip, KpiCard, SectionTitle, Capped } from '../ui';
import { MktHeader, useMktTable, FallbackBanner, Gated, btnGhost } from './shared';
import { hasMarketingConsent, isSuppressed, MKT_MARKER } from '../../../lib/crm-marketing';

const MODULES = [
  { href: '/crm/marketing/campaigns', label: 'Campaigns', sub: 'Create, A/B subject, pre-send checklist, approval gate' },
  { href: '/crm/marketing/templates', label: 'Templates', sub: '15 real-estate templates, merge fields, mobile preview' },
  { href: '/crm/marketing/segments', label: 'Segments', sub: 'Consent-true audiences with live counts' },
  { href: '/crm/marketing/journeys', label: 'Journeys', sub: 'Triggers, waits, dry-run simulator, kill switch' },
  { href: '/crm/marketing/landing', label: 'Landing + forms', sub: 'Noindex drafts, separate service/marketing consent' },
  { href: '/crm/marketing/events', label: 'Events + RSVP', sub: 'Launches, open houses, webinars, check-in' },
  { href: '/crm/marketing/surveys', label: 'Surveys', sub: 'Rating, choice and text — tied to contacts' },
  { href: '/crm/marketing/analytics', label: 'Analytics', sub: 'Honest funnel — zeros until real tracking exists' },
  { href: '/crm/marketing/consent', label: 'Consent centre', sub: 'CASL ledger, suppression, audit log' },
  { href: '/crm/marketing/automation', label: 'Automation', sub: 'Approve-once engine: queue, journey runner, gates, kill switch' },
];

export default function MarketingHub() {
  const d = useCrmData();
  const campaigns = useMktTable('crm_mkt_campaigns');
  const approvals = useMktTable('crm_mkt_approvals');
  const queue = useMktTable('crm_mkt_queue');
  const suppressions = useMktTable('crm_mkt_suppressions');

  const stats = useMemo(() => {
    const sup = suppressions.rows.map((r) => ({ email: r.payload.email, phone: r.payload.phone, name: r.name }));
    let consented = 0, suppressed = 0;
    for (const c of d.realContacts) {
      if (isSuppressed(c, sup)) { suppressed += 1; continue; }
      if (hasMarketingConsent(d.byContact.co.get(c.id) || [])) consented += 1;
    }
    return { total: d.realContacts.length, consented, suppressed };
  }, [d.realContacts, d.byContact, suppressions.rows]);

  const pending = approvals.rows.filter((r) => r.status === 'pending');

  return (
    <div className="space-y-5" data-marker={MKT_MARKER}>
      <MktHeader title="Marketing" sub="Constant Contact-style marketing, native to Findle CRM and real estate. Dry-run locked: campaigns queue for approval, SMS/WhatsApp stay gated, and only marketing-consented contacts are ever sendable." />
      <FallbackBanner show={campaigns.fallback} />
      {d.error && <p className="text-sm text-red-700">{d.error}</p>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard index={0} label="CRM contacts" value={d.loading ? '…' : stats.total} sub="Real contacts (test excluded)" href="/crm/leads" />
        <KpiCard index={1} label="Marketing-consented" value={d.loading ? '…' : stats.consented} sub="Sendable under CASL — legacy contacts without consent are excluded" href="/crm/marketing/consent" />
        <KpiCard index={3} label="Suppressed" value={stats.suppressed} sub="Incl. do-not-contact — absolute exclusion" href="/crm/marketing/consent" />
        <KpiCard index={4} label="Pending approvals" value={pending.length} sub="Nothing sends without approval" />
      </div>

      <section className={cardCls} aria-label="Modules">
        <SectionTitle index={0}>Modules</SectionTitle>
        <div className="mt-3 grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {MODULES.map((m, i) => (
            <Link key={m.href} href={m.href} className="rounded-2xl border border-[rgba(6,13,54,0.08)] p-4 hover:bg-[#F7FAFC]">
              <Chip label={m.label} index={i} />
              <p className="mt-2 text-sm text-[#5B6B8C]">{m.sub}</p>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid lg:grid-cols-2 gap-4">
        <section className={cardCls} aria-label="Approval inbox">
          <SectionTitle index={4}>Approval inbox</SectionTitle>
          {pending.length === 0
            ? <p className="mt-2 text-sm text-[#5B6B8C]">No pending approvals. Queue a campaign or journey step and it lands here for a human decision.</p>
            : <Capped items={pending} noun="approvals" listClassName="mt-3 space-y-2" render={(r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#F7FAFC] px-3 py-2 text-sm">
                <span className="font-semibold text-[#060d36]">{r.name || r.payload.kind || 'Approval'}</span>
                <Chip label={r.payload.kind || 'item'} />
                <span className="ml-auto flex gap-2">
                  <button className={btnGhost} onClick={() => approvals.update(r.id, { status: 'approved_dry_run' })}>Approve (dry-run)</button>
                  <button className={btnGhost} onClick={() => approvals.update(r.id, { status: 'rejected' })}>Reject</button>
                </span>
              </li>)} />}
          <p className="mt-2 text-xs text-[#5B6B8C]">Approving records the decision and keeps the item in the dry-run queue — live sending needs Sam&apos;s separate go per channel.</p>
        </section>

        <section className={cardCls} aria-label="Dry-run queue">
          <SectionTitle index={2}>Dry-run queue</SectionTitle>
          {queue.rows.length === 0
            ? <p className="mt-2 text-sm text-[#5B6B8C]">Queue is empty. Scheduled campaigns and journey steps appear here as would-sends — never as live sends.</p>
            : <Capped items={queue.rows} noun="queued" listClassName="mt-3 space-y-2" render={(r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#F7FAFC] px-3 py-2 text-sm">
                <span className="font-semibold text-[#060d36]">{r.name || 'Queued item'}</span>
                <Chip label={r.status} /><span className="text-[#5B6B8C]">{r.payload.recipients ?? 0} recipients · {r.payload.when || 'unscheduled'}</span>
              </li>)} />}
          <div className="mt-3 flex flex-wrap gap-2">
            <Gated>SMS — Twilio last</Gated><Gated>WhatsApp — supervised draft, 24h window</Gated><Gated>Meta — automation stopped</Gated>
          </div>
        </section>
      </div>

      <section className={cardCls} aria-label="Recent campaigns">
        <SectionTitle index={1}>Recent campaigns</SectionTitle>
        {campaigns.rows.length === 0
          ? <p className="mt-2 text-sm text-[#5B6B8C]">No campaigns yet. <Link className="font-semibold text-[#0e7490] underline" href="/crm/marketing/campaigns">Create the first one</Link> — it stays a draft until approved.</p>
          : <Capped items={campaigns.rows} noun="campaigns" listClassName="mt-3 space-y-2" render={(r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#F7FAFC] px-3 py-2 text-sm">
              <Link href="/crm/marketing/campaigns" className="font-semibold text-[#060d36] hover:underline">{r.name || 'Untitled'}</Link>
              <Chip label={r.status} /><span className="text-[#5B6B8C]">{r.payload.subject || ''}</span>
            </li>)} />}
      </section>
    </div>
  );
}
