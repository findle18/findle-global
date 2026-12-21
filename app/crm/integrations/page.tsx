'use client';
// Integrations hub (Dec 13, 2026): NovaCRM's 9 mapped to Findle + Google
// Gmail/Calendar + Zoom OAuth. Every button works or visibly shows why
// gated (missing env credentials / Meta stop / Twilio last).
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../../lib/supabase';
import { INTEGRATION_CARDS, redirectUri, type ProviderId } from '../../../lib/crm-integrations';
import { tint, Chip, useViewMore } from '../ui';

type GateState = Record<ProviderId, { configured: boolean; missing: string[]; connected: boolean }> | null;

const SETUP: Record<ProviderId, string[]> = {
  google: [
    'Google Cloud Console → new project "Findle CRM" → enable Gmail API + Google Calendar API.',
    'OAuth consent screen: External, app name Findle, support email connect@findle.global.',
    `Credentials → OAuth client ID (Web) → redirect URI: ${redirectUri('google')}`,
    'Set GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET in Vercel (Production + Preview), redeploy, then Connect here.',
  ],
  zoom: [
    'Zoom Marketplace → Develop → Build App → General App (OAuth).',
    `Redirect URL: ${redirectUri('zoom')}`,
    'Scopes: meeting:write, meeting:read, user:read.',
    'Set ZOOM_CLIENT_ID + ZOOM_CLIENT_SECRET in Vercel (Production + Preview), redeploy, then Connect here.',
  ],
};

export default function IntegrationsPage() {
  const [gates, setGates] = useState<GateState>(null);
  const [msg, setMsg] = useState('');
  const [openSetup, setOpenSetup] = useState<ProviderId | null>(null);
  const vm = useViewMore(INTEGRATION_CARDS.length);

  async function authHeaders() {
    const { data } = await supabase.auth.getSession();
    return { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token || ''}` };
  }
  async function load() {
    try {
      const res = await fetch('/api/crm/integrations', { headers: await authHeaders() });
      if (res.ok) setGates(await res.json());
    } catch { /* gated display below still honest */ }
  }
  useEffect(() => { load(); }, []);

  async function act(action: string, provider: ProviderId) {
    setMsg('');
    const res = await fetch('/api/crm/integrations', {
      method: 'POST', headers: await authHeaders(), body: JSON.stringify({ action, provider }),
    });
    const j = await res.json().catch(() => ({}));
    if (action === 'connect' && j.url) { window.location.href = j.url; return; }
    if (j.gated) { setMsg(`${provider === 'google' ? 'Google' : 'Zoom'} is gated — missing ${j.missing.join(', ')}. Follow the setup steps below; no fake connect.`); setOpenSetup(provider); return; }
    if (j.disconnected) { setMsg(`${provider} disconnected and tokens revoked/deleted.`); load(); return; }
    setMsg(j.error || 'Something went wrong — try again.');
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <h1 className="text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#0b1533]">Integrations</h1>
      <p className="mt-1 text-sm text-[#5B6B8C]">Google + Zoom connect here. Everything else NovaCRM offers, Findle already does natively — or it is gated by your call.</p>
      {msg && <div className="mt-4 rounded-xl border border-[#BDE8F0] bg-[#E6F7FA] px-4 py-3 text-sm text-[#0E5A6D]" role="status">{msg}</div>}

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {INTEGRATION_CARDS.slice(0, vm.shown).map((card) => {
          const t = tint(card.tintIndex);
          const gate = card.provider ? gates?.[card.provider] : null;
          const connected = !!gate?.connected;
          return (
            <section key={card.id} className="rounded-2xl border p-4" style={{ background: t.bg, borderColor: t.border }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold text-[#10233F]">{card.name}</h2>
                <Chip label={connected ? 'Connected' : card.statusLabel} index={card.tintIndex} />
              </div>
              <p className="mt-2 text-sm text-[#33456B]">{card.blurb}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {card.provider && !connected && (
                  <button onClick={() => act('connect', card.provider!)}
                    className="rounded-full bg-[#0891B2] px-4 py-2 text-sm font-semibold text-white">
                    Connect {card.provider === 'google' ? 'Google' : 'Zoom'}
                  </button>
                )}
                {card.provider && connected && (
                  <button onClick={() => act('disconnect', card.provider!)}
                    className="rounded-full border border-[#C0392B] bg-white px-4 py-2 text-sm font-semibold text-[#C0392B]">
                    Disconnect
                  </button>
                )}
                {card.provider && (
                  <button onClick={() => setOpenSetup(openSetup === card.provider ? null : card.provider!)}
                    className="rounded-full border bg-white px-4 py-2 text-sm font-semibold" style={{ borderColor: t.border, color: t.text }}>
                    Setup steps
                  </button>
                )}
                {card.href && (
                  <Link href={card.href} className="rounded-full border bg-white px-4 py-2 text-sm font-semibold" style={{ borderColor: t.border, color: t.text }}>
                    Open in CRM
                  </Link>
                )}
                {!card.provider && !card.href && (
                  <span className="rounded-full border border-dashed bg-white/60 px-4 py-2 text-sm text-[#5B6B8C]">{card.statusLabel}</span>
                )}
              </div>
              {card.provider && gate && !gate.configured && (
                <p className="mt-2 text-xs text-[#8A5A12]">Waiting on credentials: {gate.missing.join(', ')} — Connect explains exactly what to set.</p>
              )}
              {card.provider && openSetup === card.provider && (
                <ol className="mt-3 list-decimal space-y-1 rounded-xl bg-white/80 p-3 pl-7 text-sm text-[#33456B]">
                  {SETUP[card.provider].map((s) => <li key={s} className="break-words">{s}</li>)}
                </ol>
              )}
            </section>
          );
        })}
      </div>
      {vm.remaining > 0 && (
        <button onClick={vm.more} className="mt-4 text-sm font-semibold text-[#0891B2]">View more integrations</button>
      )}
      <p className="mt-6 text-xs text-[#5B6B8C]">Tokens are encrypted server-side and owner-only. Disconnect revokes at the provider and deletes stored tokens. No integration charges anything.</p>
    </div>
  );
}
