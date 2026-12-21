'use client';
// Automation control room (Dec 11, 2026): approve-once then auto-run.
// Shows every gate honestly — env gates default OFF, kill switch,
// CASL address, channel blockers — plus queue, enrolments, triggers
// and delivery events. Buttons work or are visibly gated.
import React, { useEffect, useMemo, useState } from 'react';
import { useCrmData, cardCls } from '../../useCrmData';
import { Chip, SectionTitle, Capped, KpiCard } from '../../ui';
import { MktHeader, useMktTable, FallbackBanner, Msg, Field, inputCls, btnCls, btnGhost, Gated } from '../shared';
import { channelBlockers, resolveConfig, deliveryAnalytics, TRIGGER_SOURCES } from '../../../../lib/crm-marketing-automation';

export default function AutomationPage() {
  const d = useCrmData();
  const settings = useMktTable('crm_mkt_settings');
  const queue = useMktTable('crm_mkt_queue');
  const enrolments = useMktTable('crm_mkt_journey_enrolments');
  const triggers = useMktTable('crm_mkt_trigger_log');
  const events = useMktTable('crm_mkt_delivery_events');
  const journeys = useMktTable('crm_mkt_journeys');
  const [tickMsg, setTickMsg] = useState<string | null>(null);

  const active = settings.rows.find((r) => r.status === 'active');
  const cfg = useMemo(() => resolveConfig({}, active?.payload || null), [active]);
  // Env gates are server-side only. Ask the automation endpoint (GET,
  // team-authenticated) for the real gate state — booleans + blocker
  // text only, never secret values. Until it answers, show OFF.
  const [server, setServer] = useState<{ gates: Record<string, boolean>; blockers: Record<string, string[]> } | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const { supabase } = await import('../../../../lib/supabase');
        const { data } = await supabase.auth.getSession();
        const r = await fetch('/api/crm/marketing/automation', {
          headers: { Authorization: `Bearer ${data.session?.access_token || ''}` },
        });
        if (r.ok && live) setServer(await r.json());
      } catch { /* keep OFF display */ }
    })();
    return () => { live = false; };
  }, []);
  const blockersFor = (ch: 'email' | 'whatsapp' | 'sms') =>
    server?.blockers?.[ch] ?? channelBlockers(cfg, ch);
  const emailBlockers = blockersFor('email');
  const emailLive = !!server?.gates?.automation && !!server?.gates?.email && emailBlockers.length === 0;
  const stats = useMemo(() => deliveryAnalytics(events.rows.map((r) => ({
    kind: r.payload.kind || r.status, email: r.payload.email, campaignId: r.payload.campaignId, providerId: r.payload.providerId,
  }))), [events.rows]);

  async function saveSettings(patch: Record<string, any>) {
    if (active) await settings.update(active.id, { payload: { ...active.payload, ...patch } });
    else await settings.create('automation', { killSwitch: false, senderName: 'Findle', senderEmail: 'connect@findle.global', caslMailingAddress: '', ratePerMinute: 30, dailyCap: 500, doubleOptIn: true, ...patch }, 'active');
  }
  async function runTick() {
    setTickMsg(emailLive ? 'Running worker tick (LIVE email)…' : 'Running worker tick (dry-run while gates are off)…');
    try {
      const { supabase } = await import('../../../../lib/supabase');
      const { data } = await supabase.auth.getSession();
      const r = await fetch('/api/crm/marketing/automation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token || ''}` },
        body: JSON.stringify({ action: 'tick' }),
      });
      const j = await r.json().catch(() => ({}));
      setTickMsg(r.ok ? `Tick done: ${JSON.stringify(j.summary)}` : (j.error || 'Tick failed.'));
      queue.reload(); enrolments.reload(); events.reload();
    } catch { setTickMsg('Tick failed — check connection.'); }
  }

  const gateRow = (label: string, blockers: string[]) => (
    <li className="flex flex-wrap items-center gap-2 rounded-xl bg-[#F7FAFC] px-3 py-2 text-sm">
      <strong className="text-[#060d36]">{label}</strong>
      {blockers.length === 0 ? <Chip label="LIVE" index={2} /> : <Gated>OFF</Gated>}
      <span className="text-[#5B6B8C]">{blockers.length ? blockers.join(' · ') : 'All gates clear'}</span>
    </li>
  );

  return (
    <div className="space-y-5">
      <MktHeader title="Automation" sub={emailLive ? "Fully automated marketing, safely: approve once and the engine runs it — queue, retries, suppression and consent re-checked at send time. Email is LIVE." : "Fully automated marketing, safely: approve a campaign or journey once and the engine runs it — queue, retries, suppression and consent re-checked at send time. Live sending stays off until Sam flips the env gates."} />
      <FallbackBanner show={settings.fallback} />
      <Msg msg={settings.msg || tickMsg} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard index={0} label="Queued" value={queue.rows.filter((r) => r.status === 'queued').length} sub="Waiting for worker tick" />
        <KpiCard index={1} label="Sent (real)" value={stats.sent} sub={emailLive ? "Live email sends (deduped)" : "Zero until live email is enabled"} />
        <KpiCard index={2} label="Active enrolments" value={enrolments.rows.filter((r) => ['active', 'waiting'].includes(r.status)).length} sub="Contacts inside journeys" />
        <KpiCard index={3} label="Triggers received" value={triggers.rows.length} sub="Lead / save / alert / RSVP / survey…" />
      </div>

      <section className={cardCls} aria-label="Channel gates">
        <div className="flex flex-wrap items-center gap-2">
          <SectionTitle index={0}>Channel gates — what is automated, what is blocked</SectionTitle>
          <label className="ml-auto flex items-center gap-2 text-sm font-semibold text-[#7A5B12]">
            <input type="checkbox" checked={!!cfg.killSwitch} onChange={(e) => saveSettings({ killSwitch: e.target.checked })} />
            Kill switch {cfg.killSwitch ? 'ON — everything halted' : 'off'}
          </label>
        </div>
        <ul className="mt-3 space-y-2">
          {gateRow('Email (Resend, connect@findle.global)', emailBlockers)}
          {gateRow('WhatsApp (+1 437-432-0003)', blockersFor('whatsapp'))}
          {gateRow('SMS', blockersFor('sms'))}
        </ul>
        <p className="mt-2 text-xs text-[#5B6B8C]">{server ? `Server gates: automation ${server.gates.automation ? 'ON' : 'off'} · email ${server.gates.email ? 'ON' : 'off'} · WhatsApp ${server.gates.whatsapp ? 'ON' : 'off'} · SMS ${server.gates.sms ? 'ON' : 'off'}.` : 'Checking server gates…'} Env gates are server-side — this page cannot turn live sending on. That is deliberate: go-live is Sam&apos;s env change plus the runbook checklist.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className={btnCls} onClick={runTick}>{emailLive ? "Run worker tick now (LIVE)" : "Run worker tick now (dry-run while gated)"}</button>
          <span className={btnGhost} aria-disabled="true">{emailLive ? "Cron: every minute via MKT_CRON_SECRET" : "Cron: every minute via MKT_CRON_SECRET — added at go-live"}</span>
        </div>
      </section>

      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <section className={cardCls} aria-label="Sender and CASL settings">
          <SectionTitle index={1}>Sender + CASL settings</SectionTitle>
          <div className="mt-3 grid gap-3">
            <Field label="Sender name"><input className={inputCls} defaultValue={cfg.senderName} onBlur={(e) => saveSettings({ senderName: e.target.value })} /></Field>
            <Field label="Sender email"><input className={inputCls} defaultValue={cfg.senderEmail} onBlur={(e) => saveSettings({ senderEmail: e.target.value })} /></Field>
            <Field label="CASL mailing address (Sam must confirm — blocks live email while empty)">
              <input className={inputCls} defaultValue={cfg.caslMailingAddress} placeholder="Not confirmed yet" onBlur={(e) => saveSettings({ caslMailingAddress: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Rate / minute"><input type="number" className={inputCls} defaultValue={cfg.ratePerMinute} onBlur={(e) => saveSettings({ ratePerMinute: Number(e.target.value) || 30 })} /></Field>
              <Field label="Daily cap"><input type="number" className={inputCls} defaultValue={cfg.dailyCap} onBlur={(e) => saveSettings({ dailyCap: Number(e.target.value) || 500 })} /></Field>
            </div>
            <label className="flex items-center gap-2 text-sm font-semibold text-[#060d36]">
              <input type="checkbox" checked={!!cfg.doubleOptIn} onChange={(e) => saveSettings({ doubleOptIn: e.target.checked })} />
              Double opt-in for new marketing consent (recommended)
            </label>
            <p className="text-xs text-[#5B6B8C]">Every email carries sender identity, mailing address, one-click unsubscribe and a preferences link. Bounces and complaints auto-suppress via the Resend webhook.</p>
          </div>
        </section>

        <section className={cardCls} aria-label="Triggers">
          <SectionTitle index={2}>Journey triggers</SectionTitle>
          <Capped items={Object.entries(TRIGGER_SOURCES)} noun="triggers" listClassName="mt-3 space-y-2"
            render={([k, v]) => (
              <li key={k} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#F7FAFC] px-3 py-2 text-sm">
                <Chip label={k.replace(/_/g, ' ')} /><span className="text-[#5B6B8C]">{v}</span>
                <span className="ml-auto text-[#5B6B8C]">{journeys.rows.filter((j) => j.payload.trigger === k).length} journey(s)</span>
              </li>)} />
        </section>
      </div>

      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <section className={cardCls} aria-label="Send queue">
          <SectionTitle index={3}>Send queue</SectionTitle>
          {queue.rows.length === 0 ? <p className="mt-2 text-sm text-[#5B6B8C]">Queue empty. Approved campaigns and journey steps land here; the worker claims atomically, retries with backoff, and re-checks consent + suppression before any send.</p>
            : <Capped items={queue.rows} noun="queued" listClassName="mt-3 space-y-2" render={(r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#F7FAFC] px-3 py-2 text-sm">
                <strong className="text-[#060d36]">{r.name || r.payload.channel}</strong><Chip label={r.status} />
                <span className="text-[#5B6B8C]">{r.payload.channel} · {r.payload.mode || 'dry_run'} · {r.payload.email || ''}{r.payload.skipReason ? ` · ${r.payload.skipReason}` : ''}</span>
              </li>)} />}
        </section>
        <section className={cardCls} aria-label="Delivery events">
          <SectionTitle index={4}>Delivery events (live wiring)</SectionTitle>
          <p className="mt-1 text-sm text-[#5B6B8C]">Sent {stats.sent} · delivered {stats.delivered} · opens {stats.uniqueOpens} (directional — Apple MPP) · clicks {stats.uniqueClicks} · bounces {stats.bounced} · complaints {stats.complained} · unsubscribes {stats.unsubscribed}. Counts deduped by message.</p>
          {events.rows.length === 0 ? <p className="mt-2 text-sm text-[#5B6B8C]">No delivery events yet.</p>
            : <Capped items={events.rows} noun="events" listClassName="mt-3 space-y-2" render={(r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#F7FAFC] px-3 py-2 text-sm">
                <Chip label={r.payload.kind || r.status} /><span className="text-[#5B6B8C]">{r.payload.email || ''} · {new Date(r.created_at).toLocaleString('en-CA')}</span>
              </li>)} />}
        </section>
      </div>
      <p className="text-xs text-[#5B6B8C]">Signed in as team member · {d.realContacts.length} CRM contacts · suppression (incl. do-not-contact) enforced at queue time and again at send time.</p>
    </div>
  );
}
