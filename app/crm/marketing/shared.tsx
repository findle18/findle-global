'use client';
// Shared marketing-suite primitives: sub-nav, generic table store with
// graceful fallback (if migration unapplied, local draft mode + banner),
// form controls. Dry-run locked everywhere.
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { supabase } from '../../../lib/supabase';
import { tint } from '../ui';
import { headingStyle, labelCls, labelStyle } from '../useCrmData';

export const MKT_NAV = [
  { href: '/crm/marketing', label: 'Home' },
  { href: '/crm/marketing/campaigns', label: 'Campaigns' },
  { href: '/crm/marketing/templates', label: 'Templates' },
  { href: '/crm/marketing/segments', label: 'Segments' },
  { href: '/crm/marketing/journeys', label: 'Journeys' },
  { href: '/crm/marketing/landing', label: 'Landing + forms' },
  { href: '/crm/marketing/events', label: 'Events' },
  { href: '/crm/marketing/surveys', label: 'Surveys' },
  { href: '/crm/marketing/analytics', label: 'Analytics' },
  { href: '/crm/marketing/consent', label: 'Consent centre' },
  { href: '/crm/marketing/automation', label: 'Automation' },
];

export function MktHeader({ title, sub }: { title: string; sub: string }) {
  const pathname = usePathname();
  return (
    <div className="space-y-3">
      <div>
        <p className={labelCls} style={labelStyle}>Marketing suite · approve-once automation · live sending gated off by default</p>
        <h1 className="text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#0b1533]" style={headingStyle}>{title}</h1>
        <p className="mt-1 text-sm text-[#5B6B8C] max-w-3xl">{sub}</p>
      </div>
      <nav className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1" aria-label="Marketing">
        {MKT_NAV.map((n, i) => {
          const active = n.href === '/crm/marketing' ? pathname === n.href : (pathname || '').startsWith(n.href);
          const t = tint(i);
          return (
            <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined}
              style={active ? { background: t.bg, color: t.text, border: `1px solid ${t.border}` } : undefined}
              className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-semibold ${active ? '' : 'bg-white text-[#060d36] border border-[rgba(6,13,54,0.1)] hover:bg-[#EEF4F8]'}`}>
              {n.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

export type MktRow = {
  id: string; owner_id: string | null; vertical: string; status: string;
  name: string | null; payload: Record<string, any>; created_at: string; updated_at?: string;
};

/** CRUD over a crm_mkt_* table via signed-in client (RLS enforced).
 *  Falls back to localStorage drafts if the table is unavailable. */
export function useMktTable(table: string) {
  const [rows, setRows] = useState<MktRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [fallback, setFallback] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const lsKey = `findle-mkt-${table}`;

  const load = useCallback(async () => {
    const { data, error } = await supabase.from(table).select('*').order('created_at', { ascending: false }).limit(500);
    if (error) {
      setFallback(true);
      try { setRows(JSON.parse(window.localStorage.getItem(lsKey) || '[]')); } catch { setRows([]); }
    } else {
      setFallback(false);
      setRows((data || []) as MktRow[]);
    }
    setLoading(false);
  }, [table, lsKey]);
  useEffect(() => { load(); }, [load]);

  const persistLocal = (next: MktRow[]) => { setRows(next); try { window.localStorage.setItem(lsKey, JSON.stringify(next)); } catch { /* ignore */ } };

  const create = useCallback(async (name: string, payload: Record<string, any>, status = 'draft', vertical = 'realty') => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!fallback) {
      const { data, error } = await supabase.from(table)
        .insert({ name, payload, status, vertical, owner_id: user?.id ?? null }).select('*').single();
      if (!error && data) { setRows((r) => [data as MktRow, ...r]); setMsg(`Saved: ${name}`); return data as MktRow; }
      setMsg(`Save failed: ${error?.message}. Kept as local draft.`);
      setFallback(true);
    }
    const row: MktRow = { id: `local-${Date.now()}`, owner_id: user?.id ?? null, vertical, status, name, payload, created_at: new Date().toISOString() };
    setMsg('Not saved — database unavailable. Nothing was stored; retry when connected.');
    return row; // unpersisted marker (local- id); not added to rows
  }, [table, fallback, rows, lsKey]);

  const update = useCallback(async (id: string, patch: Partial<MktRow>) => {
    const next = rows.map((r) => (r.id === id ? { ...r, ...patch, payload: { ...r.payload, ...(patch.payload || {}) } } : r));
    setRows(next);
    if (fallback || id.startsWith('local-')) { persistLocal(next); return; }
    const row = next.find((r) => r.id === id)!;
    const { error } = await supabase.from(table)
      .update({ name: row.name, status: row.status, vertical: row.vertical, payload: row.payload, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) { setRows(rows); setMsg(`Update failed — nothing changed: ${error.message}`); return false; }
    setMsg(`Saved: ${row.name || 'record'}`); return true;
  }, [table, fallback, rows, lsKey]);

  const remove = useCallback(async (id: string) => {
    const gone = rows.find((r) => r.id === id);
    const next = rows.filter((r) => r.id !== id);
    setRows(next);
    if (fallback || id.startsWith('local-')) { persistLocal(next); setMsg(`Deleted: ${gone?.name || 'record'}`); return true; }
    const { error } = await supabase.from(table).delete().eq('id', id);
    if (error) { setRows(rows); setMsg(`Delete failed — item kept: ${error.message}`); return false; }
    setMsg(`Deleted: ${gone?.name || 'record'}`); return true;
  }, [table, fallback, rows, lsKey]);

  return { rows, loading, fallback, msg, setMsg, create, update, remove, reload: load };
}

export const inputCls = 'w-full rounded-xl border border-[rgba(6,13,54,0.15)] px-3 py-2 text-sm outline-none focus:border-[#0e7490] bg-white';
// Sam Dec 17: buttons felt dead — 44px touch targets + press feedback
// on every marketing control, matching the rest of the CRM.
const press = 'inline-flex min-h-11 items-center justify-center gap-1.5 touch-manipulation transition active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34cee8] disabled:cursor-not-allowed disabled:active:scale-100';
export const btnCls = `${press} rounded-full bg-[#060d36] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0e1a52] disabled:opacity-50`;
export const btnGhost = `${press} rounded-full bg-white border border-[rgba(6,13,54,0.15)] px-3.5 py-1.5 text-sm font-semibold text-[#060d36] hover:bg-[#EEF4F8] disabled:opacity-50`;
export const btnGated = `${press} rounded-full bg-[#FBF3DC] border border-[#F0DFAC] px-3.5 py-1.5 text-sm font-semibold text-[#7A5B12] cursor-not-allowed`;
/** Desktop/Mobile preview toggle with a visible active state. */
export const toggleCls = (active: boolean) => active
  ? `${press} rounded-full bg-[#060d36] px-3.5 py-1.5 text-sm font-semibold text-white`
  : btnGhost;

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className={labelCls}>{label}</span><span className="mt-1 block">{children}</span></label>;
}
export function Gated({ children }: { children: React.ReactNode }) {
  return <span className="inline-flex items-center gap-1 rounded-full bg-[#FBF3DC] border border-[#F0DFAC] px-2.5 py-0.5 text-[12px] font-semibold text-[#7A5B12]">GATED · {children}</span>;
}
export function FallbackBanner({ show }: { show: boolean }) {
  if (!show) return null;
  return <p className="rounded-2xl border border-[#F0DFAC] bg-[#FBF3DC] px-4 py-3 text-sm text-[#7A5B12]">Local draft mode — the marketing migration is not applied on this database yet, so drafts save in this browser only. Nothing is sent.</p>;
}
export function Msg({ msg }: { msg: string | null }) {
  // Fixed toast: feedback must be visible wherever the tapped button is
  // (was an inline line at the top of the page — off-screen on mobile,
  // so Save/Delete looked dead). Sam Dec 17.
  if (!msg) return null;
  const bad = /fail|not saved|needs|first\.|not green|kept:/i.test(msg);
  return (
    <p role="status" aria-live="polite"
      className={`pointer-events-none fixed inset-x-4 bottom-24 lg:bottom-6 z-[70] mx-auto max-w-md rounded-2xl px-4 py-3 text-center text-sm font-semibold text-white shadow-2xl ${bad ? 'bg-[#b42318]' : 'bg-[#060d36]'}`}>
      {bad ? '⚠ ' : '✓ '}{msg}
    </p>
  );
}
