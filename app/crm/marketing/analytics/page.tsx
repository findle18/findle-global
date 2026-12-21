'use client';
// Analytics: honest funnel across campaigns/journeys/landing/events/
// surveys. Opens/clicks are zero until real tracking exists — never
// invented. Deliverability shown only where verifiable.
import React, { useMemo, useState } from 'react';
import { useCrmData, cardCls } from '../../useCrmData';
import { Chip, SectionTitle, Capped, KpiCard } from '../../ui';
import { MktHeader, useMktTable, FallbackBanner, Field, inputCls } from '../shared';
import { funnel, hasMarketingConsent } from '../../../../lib/crm-marketing';
import { deliveryAnalytics } from '../../../../lib/crm-marketing-automation';

export default function AnalyticsPage() {
  const d = useCrmData();
  const campaigns = useMktTable('crm_mkt_campaigns');
  const queue = useMktTable('crm_mkt_queue');
  const runs = useMktTable('crm_mkt_journey_runs');
  const subs = useMktTable('crm_mkt_form_submissions');
  const rsvps = useMktTable('crm_mkt_rsvps');
  const surveyResponses = useMktTable('crm_mkt_survey_responses');
  const segments = useMktTable('crm_mkt_segments');
  const delivery = useMktTable('crm_mkt_delivery_events');
  const [groupBy, setGroupBy] = useState<'source' | 'project' | 'agent' | 'segment'>('source');

  const queuedRecipients = queue.rows.reduce((s, r) => s + (Number(r.payload.recipients) || 0), 0);
  const conversions = subs.rows.length + rsvps.rows.filter((r) => r.status === 'confirmed' || r.status === 'checked_in').length;
  const live = deliveryAnalytics(delivery.rows.map((r) => ({ kind: r.payload.kind || r.status, email: r.payload.email, campaignId: r.payload.campaignId, providerId: r.payload.providerId })));
  const stages = funnel({ queued: queuedRecipients + live.queued, sent: live.sent, opens: live.uniqueOpens, clicks: live.uniqueClicks, conversions: conversions + live.converted });
  const consented = d.realContacts.filter((c) => hasMarketingConsent(d.byContact.co.get(c.id) || [])).length;

  const grouped = useMemo(() => {
    const map = new Map<string, number>();
    const add = (k: string) => map.set(k || '(unknown)', (map.get(k || '(unknown)') || 0) + 1);
    if (groupBy === 'source') { subs.rows.forEach((r) => add(r.payload.source)); rsvps.rows.forEach((r) => add(r.payload.source)); }
    if (groupBy === 'project') { subs.rows.forEach((r) => add(r.payload.pageSlug)); }
    if (groupBy === 'agent') { d.realContacts.forEach((c) => add(c.owner_id ? (d.members.find((m) => m.user_id === c.owner_id)?.email || c.owner_id) : 'Unassigned')); }
    if (groupBy === 'segment') { segments.rows.forEach((r) => map.set(r.name || 'Segment', Number(r.payload.counts?.sendable) || 0)); }
    return [...map.entries()].map(([key, value]) => ({ key, value })).sort((a, b) => b.value - a.value);
  }, [groupBy, subs.rows, rsvps.rows, d.realContacts, d.members, segments.rows]);

  return (
    <div className="space-y-5">
      <MktHeader title="Analytics" sub="One honest funnel, now wired to real delivery events (Resend webhook + signed open/click tracking). Opens are directional — Apple Mail Privacy Protection pre-fetches pixels. Zeros are real until live sending is enabled." />
      <FallbackBanner show={campaigns.fallback} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard index={0} label="Campaigns" value={campaigns.rows.length} sub={`${campaigns.rows.filter((c) => c.status === 'pending_approval').length} pending approval`} href="/crm/marketing/campaigns" />
        <KpiCard index={1} label="Marketing-consented" value={consented} sub={`of ${d.realContacts.length} contacts`} href="/crm/marketing/consent" />
        <KpiCard index={2} label="Conversions" value={conversions} sub="Form submissions + confirmed RSVPs" />
        <KpiCard index={3} label="Journey dry-runs" value={runs.rows.length} sub="Simulations logged" href="/crm/marketing/journeys" />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <section className={cardCls} aria-label="Funnel">
          <SectionTitle index={0}>Campaign funnel</SectionTitle>
          <ul className="mt-3 space-y-2">
            {stages.map((s, i) => (
              <li key={s.stage} className="flex items-center gap-3 text-sm">
                <span className="w-36 shrink-0 font-semibold text-[#060d36]">{s.stage}</span>
                <span className="h-3 rounded-full bg-[#E6F7FA] border border-[#BDE8F0]" style={{ width: `${Math.max(4, Math.min(100, queuedRecipients ? (s.value / queuedRecipients) * 100 : 4))}%` }} />
                <span>{s.value}{s.rate != null ? ` (${s.rate}%)` : ''}</span>
                {i > 0 && s.value === 0 && <Chip label="no live tracking yet" index={4} />}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-[#5B6B8C]">Leads/bookings/applications: {subs.rows.length} form leads (CRM sync dry-run), {rsvps.rows.length} RSVPs, finance applications tracked in Findle Finance — not double-counted here.</p>
        </section>

        <section className={cardCls} aria-label="Breakdown">
          <div className="flex flex-wrap items-center gap-2">
            <SectionTitle index={1}>Breakdown</SectionTitle>
            <span className="ml-auto w-44"><Field label="Group by"><select className={inputCls} value={groupBy} onChange={(e) => setGroupBy(e.target.value as typeof groupBy)}>
              <option value="source">Source</option><option value="project">Project / page</option><option value="agent">Agent owner</option><option value="segment">Segment (sendable)</option>
            </select></Field></span>
          </div>
          {grouped.length === 0
            ? <p className="mt-3 text-sm text-[#5B6B8C]">No data yet for this breakdown — honest zero.</p>
            : <Capped items={grouped} noun="rows" listClassName="mt-3 space-y-2" render={(g) => (
              <li key={g.key} className="flex justify-between rounded-xl bg-[#F7FAFC] px-3 py-2 text-sm">
                <span className="truncate">{g.key}</span><strong className="text-[#060d36]">{g.value}</strong>
              </li>)} />}
        </section>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <section className={cardCls} aria-label="Module activity">
          <SectionTitle index={2}>Module activity</SectionTitle>
          <ul className="mt-3 space-y-2 text-sm">
            {[
              ['Landing form submissions', subs.rows.length],
              ['Event RSVPs', rsvps.rows.length],
              ['Survey responses', surveyResponses.rows.length],
              ['Dry-run queue items', queue.rows.length],
              ['Saved segments', segments.rows.length],
            ].map(([label, value]) => (
              <li key={label as string} className="flex justify-between rounded-xl bg-[#F7FAFC] px-3 py-2">
                <span>{label}</span><strong className="text-[#060d36]">{value}</strong>
              </li>
            ))}
          </ul>
        </section>
        <section className={cardCls} aria-label="Deliverability">
          <SectionTitle index={3}>Deliverability</SectionTitle>
          <ul className="mt-3 space-y-2 text-sm">
            {[
              ['SPF (send.findle.global)', 'verified Dec 11, 2026 via public DNS — Resend return-path'],
              ['DKIM (resend._domainkey)', 'verified Dec 11, 2026 via public DNS'],
              ['DMARC (_dmarc)', 'p=none, reports to connect@findle.global — tighten after warm-up'],
              ['Bounce / complaint', `${live.bounced} bounced · ${live.complained} complaints · ${live.unsubscribed} unsubscribes (auto-suppressed)`],
            ].map(([k, v]) => (
              <li key={k} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#F7FAFC] px-3 py-2">
                <strong className="text-[#060d36]">{k}</strong><span className="text-[#5B6B8C]">{v}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-[#5B6B8C]">Sending domain findle.global was verified in Resend (Nov 26, 2026) and DNS re-checked Dec 11, 2026. Live marketing sends still need Sam&apos;s env-gate go — see Automation.</p>
        </section>
      </div>
    </div>
  );
}
