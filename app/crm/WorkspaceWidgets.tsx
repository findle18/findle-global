'use client';
// Workspace widgets (Dec 15, 2026): in-app notifications bell, sync
// status card, duplicate detection + merge preview (execution gated).
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabase';
import { cardCls, labelCls, labelStyle } from './useCrmData';
import { Chip, ViewMore, useViewMore } from './ui';

// Speed Dec 16: bell + SyncStatusCard + scoring each fetched the same
// workspace payload on one page load. Share GETs for 60s (in-flight dedupe).
const wsCache = new Map<string, { at: number; p: Promise<any> }>();
export function workspaceGetCached(view?: string) {
  const key = view || 'full';
  const hit = wsCache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.p;
  const p = workspaceApi('GET', undefined, view);
  wsCache.set(key, { at: Date.now(), p });
  p.catch(() => wsCache.delete(key));
  return p;
}

export async function workspaceApi(method: string, body?: any, view?: string) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Sign in again.');
  const res = await fetch(`/api/crm/workspace${view ? `?view=${view}` : ''}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || 'Request failed');
  return j;
}

export function NotificationsBell() {
  const [items, setItems] = useState<any[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const load = useCallback(async () => {
    try {
      // Was: sync POST (up to ~200 sequential queries server-side) on
      // EVERY CRM load. Notifications don't change minute to minute.
      try {
        const last = Number(sessionStorage.getItem('crm-notif-sync-at') || 0);
        if (Date.now() - last > 15 * 60_000) {
          sessionStorage.setItem('crm-notif-sync-at', String(Date.now()));
          await workspaceApi('POST', { action: 'sync_notifications' }).catch(() => {});
          wsCache.delete('shell');
        }
      } catch { /* storage unavailable: skip sync, still show bell */ }
      const j = await workspaceGetCached('shell');
      setItems(j.notifications || []); setUnread(j.unread || 0);
    } catch { /* bell stays quiet if API unavailable */ }
  }, []);
  useEffect(() => { load(); }, [load]);
  const markAll = async () => {
    try { await workspaceApi('POST', { action: 'notification_read' }); setUnread(0);
      setItems((xs) => xs.map((x) => ({ ...x, unread: false }))); } catch { /* keep */ }
  };
  return (
    <span className="relative shrink-0">
      <button onClick={() => setOpen((o) => !o)} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
        className="inline-flex min-h-11 items-center rounded-full border border-[rgba(6,13,54,0.15)] bg-white px-3.5 py-2 text-sm font-semibold text-[#060d36] touch-manipulation transition active:scale-[0.97]">
        Alerts{unread > 0 && <span className="ml-1.5 rounded-full bg-red-600 text-white px-2 py-0.5 text-[11px] font-bold">{unread}</span>}
      </button>
      {open && (
        <span className="absolute right-0 top-full mt-2 block w-[min(340px,86vw)] rounded-3xl border border-[rgba(6,13,54,0.1)] bg-white shadow-xl p-4 z-50">
          <span className="flex items-center justify-between gap-2">
            <b className="text-sm text-[#060d36]">In-app notifications</b>
            {unread > 0 && <button onClick={markAll} className="text-xs font-semibold text-[#0e7490] underline">Mark all read</button>}
          </span>
          {items.length === 0
            ? <span className="block mt-2 text-sm text-[#5B6B8C]">No notifications yet. Assignments and due tasks land here — no email or WhatsApp is sent.</span>
            : <ul className="mt-2 divide-y divide-[rgba(6,13,54,0.06)] max-h-[50vh] overflow-y-auto">
                {items.slice(0, 10).map((n) => (
                  <li key={n.id} className="py-2 text-sm">
                    <Link href={n.href || '/crm'} onClick={() => setOpen(false)}
                      className={n.unread ? 'font-semibold text-[#060d36]' : 'text-[#344054]'}>{n.title}</Link>
                    <span className="block text-[12px] text-[#5B6B8C]">{new Date(n.at).toLocaleString('en-CA', { timeZone: 'America/Toronto' })}</span>
                  </li>))}
              </ul>}
        </span>
      )}
    </span>
  );
}

export function SyncStatusCard({ compact = false }: { compact?: boolean }) {
  const [sync, setSync] = useState<any>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    workspaceGetCached('shell').then((j) => setSync(j.sync)).catch((e) => setErr(e.message));
  }, []);
  return (
    <section className={cardCls} aria-label="Sync status">
      <p className={labelCls} style={labelStyle}>Sync status · intake freshness</p>
      {err && <p className="mt-2 text-sm text-red-700">{err}</p>}
      {!sync && !err && <p className="mt-2 text-sm text-[#5B6B8C]">Checking…</p>}
      {sync && (
        <>
          <ul className="mt-2 space-y-1.5 text-sm">
            {sync.items.map((i: any) => (
              <li key={i.label} className="flex flex-wrap items-center justify-between gap-2">
                <span>{i.label}</span>
                <span className="flex items-center gap-2">
                  <span className="text-[#5B6B8C]">{i.at ? `${i.ago} · ${new Date(i.at).toLocaleString('en-CA', { timeZone: 'America/Toronto' })}` : 'No records yet'}</span>
                  <Chip label={i.state === 'fresh' ? 'Fresh' : i.state === 'stale' ? 'Stale — check' : 'None'} />
                </span>
              </li>))}
          </ul>
          {!compact && <p className="mt-2 text-[13px] text-[#5B6B8C]">{sync.note} Checked {new Date(sync.checkedAt).toLocaleTimeString('en-CA', { timeZone: 'America/Toronto' })}.</p>}
        </>
      )}
    </section>
  );
}

export function DuplicatesPanel({ role }: { role: string }) {
  const [groups, setGroups] = useState<any[] | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [keep, setKeep] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState<Record<string, boolean>>({});
  const view = useViewMore(groups?.length || 0);
  const [started, setStarted] = useState(false);
  const loadDuplicates = () => {
    setStarted(true);
    workspaceApi('GET').then((j) => setGroups(j.duplicates || [])).catch((e) => setErr(e.message));
  };
  const preview = async (g: any) => {
    try {
      const j = await workspaceApi('POST', {
        action: 'merge_preview', rows: g.rows,
        keepId: keep[g.key] || g.rows[0].id, confirm: !!confirm[g.key],
      });
      const p = j.preview;
      setMsg(`Merge preview: keep ${p.wouldKeep.name || 'record'} (${p.wouldKeep.email || p.wouldKeep.phone || ''}), `
        + `would archive ${p.wouldArchive.length} duplicate(s). ${p.note}`);
    } catch (e: any) { setMsg(e.message); }
  };
  return (
    <section className={cardCls} aria-label="Possible duplicates">
      <p className={labelCls} style={labelStyle}>Possible duplicates · same email / phone / name</p>
      {err && <p className="mt-2 text-sm text-red-700">{err}</p>}
      {!started && <button onClick={loadDuplicates} className="mt-2 rounded-full bg-[#060d36] px-4 py-2 text-sm font-semibold text-white">Check for duplicates</button>}
      {started && groups === null && !err && <p className="mt-2 text-sm text-[#5B6B8C]">Checking…</p>}
      {groups !== null && groups.length === 0 && <p className="mt-2 text-sm text-[#5B6B8C]">No duplicates found in your visible records.</p>}
      {msg && <p className="mt-2 rounded-2xl bg-[#EEF7FA] border border-[#BFE3EE] px-4 py-3 text-sm" role="status">{msg}</p>}
      <ul className="mt-2 divide-y divide-[rgba(6,13,54,0.06)]">
        {(groups || []).slice(0, view.shown).map((g) => (
          <li key={g.key} className="py-3 text-sm">
            <p className="flex flex-wrap gap-1.5 items-center"><Chip label={`Same ${g.match}`} />
              <span className="text-[#5B6B8C]">{g.rows.length} records</span></p>
            <ul className="mt-1.5 space-y-1">
              {g.rows.map((r: any) => (
                <li key={`${r.kind}-${r.id}`} className="flex flex-wrap items-center gap-2">
                  {role === 'owner' && (
                    <label className="flex items-center gap-1 text-[13px]">
                      <input type="radio" name={`keep-${g.key}`} checked={(keep[g.key] || g.rows[0].id) === r.id}
                        onChange={() => setKeep((k) => ({ ...k, [g.key]: r.id }))} /> Keep
                    </label>)}
                  <span className="font-medium text-[#060d36]">{r.name || 'Unnamed'}</span>
                  <span className="text-[#5B6B8C]">{r.kind} · {r.email || ''} {r.phone || ''} · {r.stage || ''}</span>
                  {r.kind === 'contact' && <Link href={`/crm/leads/${r.id}`} className="font-semibold text-[#0e7490] underline">Open</Link>}
                </li>))}
            </ul>
            {role === 'owner' ? (
              <span className="mt-2 flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-1.5 text-[13px]">
                  <input type="checkbox" checked={!!confirm[g.key]}
                    onChange={(e) => setConfirm((c) => ({ ...c, [g.key]: e.target.checked }))} />
                  I checked — these are the same person
                </label>
                <button onClick={() => preview(g)} disabled={!confirm[g.key]}
                  className="rounded-full bg-[#060d36] text-white px-4 py-2 text-sm font-semibold disabled:opacity-50">
                  Preview merge (gated)</button>
                <span className="text-[13px] text-[#5B6B8C]">Merge execution is gated — preview only, nothing is merged or deleted.</span>
              </span>
            ) : <p className="mt-1 text-[13px] text-[#5B6B8C]">Merge is owner-only. Flag duplicates to Sam.</p>}
          </li>))}
      </ul>
      <ViewMore state={view} total={groups?.length || 0} noun="duplicate groups" />
    </section>
  );
}
