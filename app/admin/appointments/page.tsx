// Findle Experts — /admin/appointments, CRM item 4 (2026-11-26).
// Admin-only (proxy.ts gates /admin/* on a session cookie; this page
// also checks app_metadata.role === 'admin' like the other admin
// pages). Every agent's appointments on one page: per-agent upcoming
// + completion rate, then the full list (filterable by agent).
// Numbers come from GET /api/admin/appointments. Mobile-first:
// stacked cards, big numbers, no tables, no horizontal overflow at
// 390px — the same layout as /admin/reporting.
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, isAdmin } from '../../../lib/supabase';
import type { AppointmentView } from '../../../lib/appointments';
import type { AdminAppointmentAgent } from '../../api/admin/appointments/route';
import { AppointmentCard, CYAN } from '../../components/appointments/AppointmentPanels';

type AppointmentsData = {
  scope: 'admin';
  appointments: AppointmentView[];
  agents: AdminAppointmentAgent[];
  generatedAt: string;
};

export default function AdminAppointmentsPage() {
  const router = useRouter();
  const [data, setData] = useState<AppointmentsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [agentFilter, setAgentFilter] = useState('all');

  const load = useCallback(async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error('Not signed in.');
    const res = await fetch('/api/admin/appointments', {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    const json = (await res.json()) as AppointmentsData & { error?: string };
    if (!res.ok) throw new Error(json.error || 'Could not load appointments.');
    setData(json);
  }, []);

  useEffect(() => {
    async function init() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user || !isAdmin(user)) {
          router.push('/admin/login?next=' + encodeURIComponent(window.location.pathname + window.location.search));
          return;
        }
        await load();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load appointments.');
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [load, router]);

  if (loading || !data) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8 text-white">
        <h1 className="text-[26px] font-bold">Appointments</h1>
        <p className="mt-2 text-white/70">{error || 'Loading the appointments…'}</p>
      </main>
    );
  }

  const now = new Date();
  const visible =
    agentFilter === 'all'
      ? data.appointments
      : data.appointments.filter((a) => a.agent_profile_id === agentFilter);
  const upcoming = visible.filter((a) => a.status === 'scheduled' && new Date(a.scheduled_at).getTime() >= now.getTime());
  const needsNewTime = visible.filter(
    (a) => a.status === 'scheduled' && new Date(a.scheduled_at).getTime() < now.getTime(),
  );
  const done = visible.filter((a) => a.status !== 'scheduled');

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 text-white">
      <div className="space-y-8">
        <div>
          <h1 className="text-[26px] font-bold">Appointments</h1>
          <p className="mt-1 text-[14px] text-white/70">Every agent&apos;s meetings, on one page.</p>
        </div>
        {error ? (
          <p className="rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p>
        ) : null}

        {/* ── Per agent ─────────────────────────────────────────────── */}
        <section aria-label="Per agent">
          <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8B93B8]">Per agent</h2>
          {data.agents.length === 0 ? (
            <div className="bg-[#0E144E] border border-[#263C6D] rounded-2xl px-5 py-6 mt-3 text-[15px] text-[#D9D9D9]">
              No agents yet. Founding pilot agents are still to be named.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 mt-3">
              {data.agents.map((a) => (
                <button
                  key={a.agent_profile_id}
                  type="button"
                  onClick={() => setAgentFilter(agentFilter === a.agent_profile_id ? 'all' : a.agent_profile_id)}
                  className={`text-left rounded-2xl border p-5 ${
                    agentFilter === a.agent_profile_id
                      ? 'border-[#42E5F7] bg-[#0E144E]'
                      : 'border-[#263C6D] bg-[#0E144E]'
                  }`}
                >
                  <div className="text-[15px] font-semibold">{a.display_name}</div>
                  <div className="mt-2 text-[28px] leading-none font-bold" style={{ color: CYAN }}>
                    {a.upcoming}
                  </div>
                  <div className="text-[12px] text-[#9A9CA8] mt-1">Upcoming</div>
                  <div className="text-[12px] text-[#9A9CA8] mt-2">
                    {a.completed} of {a.total} done · {a.completionPct}%
                  </div>
                </button>
              ))}
            </div>
          )}
          {agentFilter !== 'all' ? (
            <button
              type="button"
              onClick={() => setAgentFilter('all')}
              className="mt-3 text-[13px] text-[#42E5F7] underline"
            >
              Show all agents →
            </button>
          ) : null}
        </section>

        {/* ── Lists ─────────────────────────────────────────────────── */}
        <section aria-label="Upcoming">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-[18px] font-bold">Upcoming</h2>
            <span className="text-[28px] leading-none font-bold text-[#42E5F7]">{upcoming.length}</span>
          </div>
          {upcoming.length === 0 ? (
            <p className="mt-3 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5 text-[15px] text-white/85">
              Nothing booked ahead{agentFilter === 'all' ? '.' : ' for this agent.'}
            </p>
          ) : (
            <ul className="mt-3 space-y-3">
              {upcoming.map((a) => (
                <AppointmentCard key={a.id} appt={a} showAgent />
              ))}
            </ul>
          )}
        </section>

        {needsNewTime.length > 0 ? (
          <section aria-label="Needs a new time">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-[18px] font-bold">Needs a new time</h2>
              <span className="text-[28px] leading-none font-bold text-[#F27D7D]">{needsNewTime.length}</span>
            </div>
            <p className="mt-1 text-[13px] text-white/60">The time passed without a result.</p>
            <ul className="mt-3 space-y-3">
              {needsNewTime.map((a) => (
                <AppointmentCard key={a.id} appt={a} showAgent />
              ))}
            </ul>
          </section>
        ) : null}

        {done.length > 0 ? (
          <section aria-label="Done">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-[18px] font-bold">Done</h2>
              <span className="text-[28px] leading-none font-bold text-white/70">{done.length}</span>
            </div>
            <ul className="mt-3 space-y-3">
              {done.map((a) => (
                <AppointmentCard key={a.id} appt={a} showAgent />
              ))}
            </ul>
          </section>
        ) : null}

        <div className="text-[12px] text-[#9A9CA8]">
          Completion rate counts completed appointments over all non-cancelled ones. No calendar
          sync yet — these are workspace bookings only. <a href="/admin/reporting" className="text-[#42E5F7] underline">Back to reporting →</a>
        </div>
      </div>
    </main>
  );
}
