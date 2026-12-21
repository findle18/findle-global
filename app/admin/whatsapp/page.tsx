'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, isAdmin } from '../../../lib/supabase';

// Findle Admin — WhatsApp inbox (2026-11-23).
// Read-only conversation view for the Findle business number
// (+1 437-432-0003). Rows come from public.whatsapp_messages, written by
// /api/whatsapp/webhook (service role) and read here with the authed
// admin client — RLS policy admin_read_whatsapp_messages restricts
// SELECT to app_metadata admins. Sending stays on the supervised flow
// (draft -> Sam approval -> API send), so there is deliberately no
// compose box in v1.

type WaMessage = {
  id: string;
  wa_message_id: string | null;
  direction: 'in' | 'out';
  wa_id: string;
  contact_name: string | null;
  lead_id: string | null;
  body: string | null;
  message_type: string | null;
  status: string | null;
  wa_timestamp: string | null;
  created_at: string;
};

type Thread = {
  waId: string;
  name: string | null;
  leadId: string | null;
  messages: WaMessage[];
  lastAt: string;
  lastPreview: string;
  lastDirection: 'in' | 'out';
};

function fmtTime(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleString('en-CA', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function fmtPhone(waId: string): string {
  const digits = waId.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) {
    return `+1 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  return `+${digits}`;
}

function statusTicks(m: WaMessage): string {
  if (m.direction === 'in') return '';
  switch (m.status) {
    case 'read':
    case 'played':
      return ' · read';
    case 'delivered':
      return ' · delivered';
    case 'failed':
      return ' · FAILED';
    case 'sent':
      return ' · sent';
    default:
      return '';
  }
}

export default function AdminWhatsAppPage() {
  const router = useRouter();
  const [messages, setMessages] = useState<WaMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  // In-page admin gate (navigation plan, 2026-11-28, step 6): this was
  // the only admin page without one — non-admins saw an empty inbox
  // (RLS-only) instead of a denial. Matches the other admin pages.
  useEffect(() => {
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || !isAdmin(user)) {
        router.push('/admin/login?next=' + encodeURIComponent('/admin/whatsapp'));
      }
    })();
  }, [router]);

  const fetchMessages = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error } = await supabase
      .from('whatsapp_messages')
      .select(
        'id, wa_message_id, direction, wa_id, contact_name, lead_id, body, message_type, status, wa_timestamp, created_at'
      )
      .order('wa_timestamp', { ascending: false, nullsFirst: false })
      .limit(1000);
    if (error) {
      setError(error.message);
      setMessages([]);
    } else {
      setMessages((data as WaMessage[]) || []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchMessages();
  }, [fetchMessages]);

  // Deep-link support (Nov 24, 2026): /admin/whatsapp?wa=<wa_id> opens that
  // thread directly — used by the CRM lead detail's WhatsApp button. Read
  // from window.location (no Suspense boundary needed); once messages load,
  // `active` resolves to this thread.
  useEffect(() => {
    try {
      const wa = new URLSearchParams(window.location.search).get('wa');
      if (wa) setSelected(wa);
    } catch {
      // Ignore — default thread selection applies.
    }
  }, []);

  const threads = useMemo<Thread[]>(() => {
    const byWa = new Map<string, WaMessage[]>();
    for (const m of messages) {
      const list = byWa.get(m.wa_id) || [];
      list.push(m);
      byWa.set(m.wa_id, list);
    }
    const out: Thread[] = [];
    for (const [waId, list] of byWa) {
      const sorted = [...list].sort((a, b) =>
        (a.wa_timestamp || a.created_at).localeCompare(
          b.wa_timestamp || b.created_at
        )
      );
      const last = sorted[sorted.length - 1];
      const named = [...sorted].reverse().find((m) => m.contact_name);
      const lead = sorted.find((m) => m.lead_id);
      out.push({
        waId,
        name: named?.contact_name || null,
        leadId: lead?.lead_id || null,
        messages: sorted,
        lastAt: last.wa_timestamp || last.created_at,
        lastPreview:
          last.body || (last.direction === 'out' ? '(status update)' : ''),
        lastDirection: last.direction,
      });
    }
    return out.sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  }, [messages]);

  const active = threads.find((t) => t.waId === selected) || threads[0] || null;

  return (
    <div className="min-h-screen bg-[#060D36] text-[#FFFFFF]">
      <header className="bg-[#151C67] text-white px-4 py-5">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] tracking-widest uppercase text-[#42E5F7] font-semibold">
              Findle · Admin
            </p>
            <h1 className="text-2xl font-bold">WhatsApp — Inbox</h1>
            <p className="text-[13px] text-white/70 mt-0.5">
              Findle number +1 437-432-0003 · read-only · sending stays on the
              approved draft flow
            </p>
          </div>
          <div className="flex gap-2">
            <a
              href="/crm"
              className="px-3 py-2 rounded-full bg-white/10 hover:bg-white/20 text-[13px] font-semibold"
            >
              CRM
            </a>
            <button
              onClick={() => fetchMessages()}
              className="px-3 py-2 rounded-full bg-white/10 hover:bg-white/20 text-[13px] font-semibold cursor-pointer"
            >
              Refresh
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6">
        {loading ? (
          <p className="text-white/70 text-sm">Loading conversations…</p>
        ) : error ? (
          <p className="text-sm text-red-300">
            Could not load messages: {error}
          </p>
        ) : threads.length === 0 ? (
          <div className="rounded-2xl bg-white/5 p-6 text-sm text-white/80 space-y-2">
            <p className="font-semibold text-white">No conversations yet.</p>
            <p>
              When someone messages the Findle number, or a delivery status
              comes back for a message we sent, it will appear here grouped by
              contact.
            </p>
          </div>
        ) : (
          <div className="grid md:grid-cols-[320px_1fr] gap-4">
            <div className="space-y-2">
              {threads.map((t) => (
                <button
                  key={t.waId}
                  onClick={() => setSelected(t.waId)}
                  className={`w-full text-left rounded-2xl p-4 cursor-pointer ${
                    active && active.waId === t.waId
                      ? 'bg-[#151C67]'
                      : 'bg-white/5 hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold text-[15px] truncate">
                      {t.name || fmtPhone(t.waId)}
                    </span>
                    <span className="text-[11px] text-white/50 shrink-0">
                      {fmtTime(t.lastAt)}
                    </span>
                  </div>
                  <div className="text-[12px] text-white/50">
                    {fmtPhone(t.waId)}
                    {t.leadId ? ' · CRM lead' : ''}
                  </div>
                  <div className="text-[13px] text-white/75 truncate mt-1">
                    {t.lastDirection === 'out' ? 'You: ' : ''}
                    {t.lastPreview}
                  </div>
                </button>
              ))}
            </div>

            {active && (
              <div className="rounded-2xl bg-white/5 p-4">
                <div className="border-b border-white/10 pb-3 mb-3">
                  <div className="font-semibold">
                    {active.name || fmtPhone(active.waId)}
                  </div>
                  <div className="text-[12px] text-white/50">
                    {fmtPhone(active.waId)}
                    {active.leadId ? ' · matched to a CRM lead' : ''}
                  </div>
                </div>
                <div className="space-y-2 max-h-[65vh] overflow-y-auto pr-1">
                  {active.messages.map((m) => (
                    <div
                      key={m.id}
                      className={`flex ${
                        m.direction === 'out' ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      <div
                        className={`max-w-[80%] rounded-2xl px-3 py-2 text-[14px] ${
                          m.direction === 'out'
                            ? 'bg-[#1FA855] text-white'
                            : 'bg-white/10 text-white'
                        }`}
                      >
                        <div className="whitespace-pre-wrap break-words">
                          {m.body || '(no text — status record)'}
                        </div>
                        <div
                          className={`text-[11px] mt-1 ${
                            m.status === 'failed'
                              ? 'text-red-200 font-semibold'
                              : 'text-white/60'
                          }`}
                        >
                          {fmtTime(m.wa_timestamp || m.created_at)}
                          {statusTicks(m)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
