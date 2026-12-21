'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, isAdmin } from '../../../lib/supabase';

// Admin — floor-plan watches (2026-11-26).
//
// Lists watches + queued alerts. The check form evaluates one watch
// against a (re-)uploaded builder sheet: same fingerprint + same values
// = suppressed duplicate (no alert); a real change queues ONE alert per
// changed field. Outbound delivery stays DISABLED in preview — alerts
// are status 'queued' only and nothing is sent from here.

interface Watch {
  id: string;
  email: string;
  project_id: string;
  floor_plan_name: string | null;
  scope: string;
  watch_types: string[];
  email_alerts: boolean;
  created_at: string;
}

interface Alert {
  id: string;
  watch_id: string;
  change_type: string;
  old_value: string | null;
  new_value: string | null;
  affected_layout: string | null;
  builder_confirmation_date: string | null;
  status: string;
  created_at: string;
}

export default function AdminPlanWatchesPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [watches, setWatches] = useState<Watch[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [watchId, setWatchId] = useState('');
  const [fingerprint, setFingerprint] = useState('');
  const [price, setPrice] = useState('');
  const [status, setStatus] = useState('');
  const [parking, setParking] = useState('');
  const [confirmDate, setConfirmDate] = useState('');

  const load = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { router.push('/admin/login?next=' + encodeURIComponent(window.location.pathname + window.location.search)); return; }
    const { data: { user } } = await supabase.auth.getUser();
    if (!isAdmin(user)) { setError('Admin role required.'); setLoading(false); return; }
    const res = await fetch('/api/admin/plan-watch', {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) { setError(body?.error || `Could not load watches (${res.status})`); setLoading(false); return; }
    setWatches(body.watches ?? []);
    setAlerts(body.alerts ?? []);
    setLoading(false);
  }, [router]);

  useEffect(() => { load(); }, [load]);

  async function runCheck(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMsg(null);
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { setError('Sign in again — your session expired.'); return; }
    const res = await fetch('/api/admin/plan-watch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({
        watchId,
        fingerprint: fingerprint || null,
        priceCents: price ? Math.round(Number(price) * 100) : null,
        status: status || null,
        parking: parking || null,
        builderConfirmationDate: confirmDate || null,
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) { setError(body?.error || `Check failed (${res.status})`); return; }
    setMsg(body.duplicate ? 'Same sheet version — no duplicate alert.' : `${(body.alerts ?? []).length} alert(s) queued (outbound delivery disabled in preview).`);
    await load();
  }

  if (loading) {
    return <main className="min-h-screen bg-[#060D36] flex items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-2 border-[#42E5F7]/30 border-t-[#42E5F7]" /></main>;
  }

  const inputCls = 'w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-4 py-3 text-[14px] text-[#FFFFFF] outline-none focus:border-[#42E5F7]';

  return (
    <main className="min-h-screen bg-[#060D36]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <h1 className="type-h1 text-[28px] sm:text-[34px] text-[#FFFFFF] mb-2">Floor-plan watches — admin</h1>
        <p className="type-spec text-[14px] text-[#9A9CA8] leading-relaxed mb-8">
          Alerts are queued only in preview — nothing is sent to buyers from here.
        </p>
        {error && <p role="alert" className="type-spec text-[14px] text-[#FFB4A2] mb-4">{error}</p>}
        {msg && <p className="type-spec text-[14px] text-[#42E5F7] mb-4">{msg}</p>}

        <section className="bg-[#0E144E] border border-[#263C6D] rounded-3xl p-6 mb-6">
          <h2 className="type-spec text-[16px] font-bold text-[#FFFFFF] mb-4">Check a watch against a sheet</h2>
          <form onSubmit={runCheck} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input value={watchId} onChange={(e) => setWatchId(e.target.value)} placeholder="Watch id" aria-label="Watch id" className={inputCls} />
            <input value={fingerprint} onChange={(e) => setFingerprint(e.target.value)} placeholder="Sheet fingerprint (hash or path+version)" aria-label="Sheet fingerprint" className={inputCls} />
            <input value={price} onChange={(e) => setPrice(e.target.value)} placeholder="New price ($, optional)" aria-label="New price" inputMode="numeric" className={inputCls} />
            <input value={status} onChange={(e) => setStatus(e.target.value)} placeholder="New status (available / sold, optional)" aria-label="New status" className={inputCls} />
            <input value={parking} onChange={(e) => setParking(e.target.value)} placeholder="Parking (included / purchasable, optional)" aria-label="Parking" className={inputCls} />
            <input value={confirmDate} onChange={(e) => setConfirmDate(e.target.value)} type="date" aria-label="Builder confirmation date" className={inputCls} />
            <button type="submit" className="min-h-[44px] rounded-full bg-[#42E5F7] px-6 py-3 text-[14px] font-bold text-[#060D36] sm:col-span-2">
              Run check
            </button>
          </form>
        </section>

        <section className="bg-[#0E144E] border border-[#263C6D] rounded-3xl p-6 mb-6">
          <h2 className="type-spec text-[16px] font-bold text-[#FFFFFF] mb-3">Watches ({watches.length})</h2>
          {watches.length === 0 ? (
            <p className="type-spec text-[14px] text-[#9A9CA8]">No watches yet.</p>
          ) : (
            <ul className="space-y-2">
              {watches.map((w) => (
                <li key={w.id} className="type-spec text-[14px] text-[#D9D9D9] bg-[#060D36] border border-[#263C6D] rounded-2xl px-4 py-3">
                  {w.floor_plan_name || 'Unit watch'} · {w.scope} · {w.watch_types.join(', ')} · {w.email_alerts ? 'subscribed' : 'unsubscribed'} · {w.id}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-[#0E144E] border border-[#263C6D] rounded-3xl p-6">
          <h2 className="type-spec text-[16px] font-bold text-[#FFFFFF] mb-3">Alerts ({alerts.length})</h2>
          {alerts.length === 0 ? (
            <p className="type-spec text-[14px] text-[#9A9CA8]">No alerts queued yet.</p>
          ) : (
            <ul className="space-y-2">
              {alerts.map((a) => (
                <li key={a.id} className="type-spec text-[14px] text-[#D9D9D9] bg-[#060D36] border border-[#263C6D] rounded-2xl px-4 py-3">
                  {a.change_type}: {a.old_value ?? '—'} → {a.new_value ?? '—'} · {a.status}
                  {a.builder_confirmation_date ? ` · builder-confirmed ${a.builder_confirmation_date}` : ''}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
