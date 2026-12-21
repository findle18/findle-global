// Findle Experts — /agents/workspace/appointments, CRM item 4 (2026-11-26).
// The agent's own appointments, booked in the workspace. No external
// calendar sync in this item. Data comes from GET /api/agent/appointments;
// booking and status changes go through POST on the same route.
// Three lists, plain-English headings, big numbers: "Today",
// "Upcoming", "Needs a new time" (past-due scheduled appointments).
// Booking from a lead's pipeline row links here with ?lead=<id> and
// preselects that lead (useSearchParams lives in its own component
// inside a <Suspense> boundary, Next 16 docs: use-search-params).
// Overlap is a warning, never a block: the API still books the
// appointment and the warning is shown in plain English.
'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { agentAccessToken, loadAgentGate, type AgentGate } from '../gate';
import { APPOINTMENT_TYPES, bucketAppointments, type AppointmentView } from '../../../../lib/appointments';
import { torontoToday } from '../../../../lib/deals';
import type { AgentLeadRow } from '../../../../lib/agent-side';
import { AppointmentSection } from '../../../components/appointments/AppointmentPanels';

const inputCls =
  'w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px] outline-none focus:border-[#42E5F7]';
const labelCls = 'block text-[11px] uppercase tracking-wide text-[#9A9CA8] mb-1';
const btnCls = 'rounded-xl bg-[#42E5F7] px-4 py-2.5 text-[14px] font-bold text-[#060D36]';

function LeadPreselect({ onLead }: { onLead: (leadId: string) => void }) {
  const searchParams = useSearchParams();
  const lead = searchParams.get('lead');
  useEffect(() => {
    if (lead) onLead(lead);
  }, [lead, onLead]);
  return null;
}

type AppointmentsData = {
  agent_profile_id: string;
  appointments: AppointmentView[];
  counts: { today: number; upcoming: number; needsNewTime: number; done: number };
};

function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function AgentAppointmentsPage() {
  const router = useRouter();
  const [gate, setGate] = useState<AgentGate | null>(null);
  const [data, setData] = useState<AppointmentsData | null>(null);
  const [leads, setLeads] = useState<AgentLeadRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [formLeadId, setFormLeadId] = useState('');
  const [formWhen, setFormWhen] = useState('');
  const [formDuration, setFormDuration] = useState('30');
  const [formType, setFormType] = useState('call');
  const [formLocation, setFormLocation] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [rebookingId, setRebookingId] = useState<string | null>(null);
  const [booking, setBooking] = useState(false);

  const load = useCallback(async () => {
    const token = await agentAccessToken();
    if (!token) return;
    const [aRes, lRes] = await Promise.all([
      fetch('/api/agent/appointments', { headers: { Authorization: `Bearer ${token}` } }),
      fetch('/api/agents/leads', { headers: { Authorization: `Bearer ${token}` } }),
    ]);
    if (aRes.ok) setData((await aRes.json()) as AppointmentsData);
    if (lRes.ok) setLeads(((await lRes.json()) as { leads: AgentLeadRow[] }).leads);
  }, []);

  useEffect(() => {
    async function init() {
      const g = await loadAgentGate();
      setGate(g);
      if (g.kind === 'signin') {
        router.push('/agents/login?next=/agents/workspace/appointments');
        return;
      }
      if (g.kind === 'ok') await load();
    }
    init()
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load appointments.'))
      .finally(() => setLoading(false));
  }, [load, router]);

  const preselectLead = useCallback((leadId: string) => {
    setFormLeadId(leadId);
    setShowForm(true);
  }, []);

  async function api(payload: Record<string, unknown>) {
    const token = await agentAccessToken();
    if (!token) throw new Error('Not signed in.');
    const res = await fetch('/api/agent/appointments', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = (await res.json()) as { error?: string; overlapWarning?: { message: string } };
    if (!res.ok) throw new Error(json.error || 'Request failed.');
    return json;
  }

  async function book(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setError('');
    setBooking(true);
    try {
      const scheduledAt = new Date(formWhen).toISOString();
      if (rebookingId) {
        await api({ action: 'update', appointmentId: rebookingId, scheduledAt });
        setNotice('New time booked.');
      } else {
        const json = await api({
          action: 'create',
          leadId: formLeadId,
          scheduledAt,
          durationMinutes: Number(formDuration) || 30,
          type: formType,
          locationText: formLocation || null,
          notes: formNotes || null,
        });
        setNotice(
          json.overlapWarning
            ? `Booked — but ${json.overlapWarning.message}`
            : 'Appointment booked. A reminder was added to your tasks.',
        );
      }
      setFormWhen('');
      setFormLocation('');
      setFormNotes('');
      setFormDuration('30');
      setFormType('call');
      setRebookingId(null);
      setShowForm(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not book the appointment.');
    } finally {
      setBooking(false);
    }
  }

  async function changeStatus(appt: AppointmentView, action: 'complete' | 'cancel' | 'no-show') {
    setNotice(null);
    setError('');
    try {
      if (action === 'cancel' && !window.confirm(`Cancel this appointment with ${appt.lead_name || 'this lead'}? Its reminder will be removed.`)) return;
      await api({ action, appointmentId: appt.id });
      setNotice(
        action === 'complete'
          ? 'Marked done.'
          : action === 'cancel'
            ? 'Cancelled. Its reminder was removed.'
            : 'Marked no-show. Book a new time when you are ready.',
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the appointment.');
    }
  }

  function startRebook(appt: AppointmentView) {
    setFormLeadId(appt.lead_id);
    setRebookingId(appt.id);
    setFormWhen(toLocalInput(new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()));
    setShowForm(true);
    setNotice(null);
    setError('');
  }

  if (loading || !gate) {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Appointments</h1>
        <p className="mt-2 text-white/70">Loading your appointments…</p>
      </div>
    );
  }
  if (gate.kind !== 'ok') {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Appointments</h1>
        <p className="mt-2 text-white/70">
          {gate.kind === 'pending'
            ? 'Your agent request is pending activation — your appointments will appear here once active.'
            : 'This workspace is for agents on Findle Experts.'}{' '}
          <Link href="/agents/signup" className="text-[#42E5F7] underline">Request an agent profile →</Link>
        </p>
      </div>
    );
  }

  const buckets = data
    ? bucketAppointments(data.appointments, torontoToday(), new Date())
    : { today: [], upcoming: [], needsNewTime: [], done: [] };
  const rebooking = rebookingId ? data?.appointments.find((a) => a.id === rebookingId) : null;

  return (
    <div className="mt-6">
      <Suspense>
        <LeadPreselect onLead={preselectLead} />
      </Suspense>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-bold">Appointments</h1>
          <p className="mt-1 text-[14px] text-white/70">
            Your meetings, in one place. No calendar sync yet — this is your workspace diary.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setRebookingId(null);
            setShowForm((v) => !v);
          }}
          className={btnCls}
        >
          {showForm ? 'Close' : 'Book appointment'}
        </button>
      </div>
      {notice ? <p className="mt-4 rounded-lg bg-[#42E5F7]/10 px-4 py-3 text-[14px] text-[#42E5F7]">{notice}</p> : null}
      {error ? <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p> : null}
      {notice || error ? (
        <div role="status" aria-live="polite" className={`fixed inset-x-4 bottom-4 z-50 mx-auto max-w-xl rounded-2xl px-5 py-4 text-[15px] font-semibold shadow-2xl ${error ? 'bg-red-500 text-white' : 'bg-[#42E5F7] text-[#060D36]'}`}>
          {error || notice}
        </div>
      ) : null}

      {showForm ? (
        <form onSubmit={book} className="mt-4 space-y-3 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <p className="text-[15px] font-semibold">
            {rebooking ? `New time for ${rebooking.lead_name || 'this lead'}` : 'Book an appointment'}
          </p>
          {rebooking ? null : (
            <div>
              <label className={labelCls} htmlFor="appt-lead">Who is it with?</label>
              <select
                id="appt-lead"
                className={inputCls}
                value={formLeadId}
                onChange={(e) => setFormLeadId(e.target.value)}
                required
              >
                <option value="">Choose a lead…</option>
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.full_name || l.email || 'Unnamed lead'}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="appt-when">Date and time</label>
              <input
                id="appt-when"
                type="datetime-local"
                className={inputCls}
                value={formWhen}
                onChange={(e) => setFormWhen(e.target.value)}
                required
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="appt-duration">Length (minutes)</label>
              <select
                id="appt-duration"
                className={inputCls}
                value={formDuration}
                onChange={(e) => setFormDuration(e.target.value)}
              >
                {['15', '30', '45', '60', '90', '120'].map((d) => (
                  <option key={d} value={d}>{d} min</option>
                ))}
              </select>
            </div>
          </div>
          {rebooking ? null : (
            <>
              <div>
                <label className={labelCls} htmlFor="appt-type">What kind?</label>
                <select id="appt-type" className={inputCls} value={formType} onChange={(e) => setFormType(e.target.value)}>
                  {APPOINTMENT_TYPES.map((t) => (
                    <option key={t} value={t}>{t === 'call' ? 'Call' : t === 'video' ? 'Video call' : t === 'in-person' ? 'In-person meeting' : 'Showing'}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls} htmlFor="appt-location">Where? (address or video link — optional)</label>
                <input
                  id="appt-location"
                  className={inputCls}
                  value={formLocation}
                  onChange={(e) => setFormLocation(e.target.value)}
                  placeholder="e.g. 5 Montpelier St, Brampton, or a Meet link"
                />
              </div>
              <div>
                <label className={labelCls} htmlFor="appt-notes">Notes (optional)</label>
                <input
                  id="appt-notes"
                  className={inputCls}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="e.g. Bring the Rosemont Grove price list"
                />
              </div>
            </>
          )}
          <button type="submit" disabled={booking} className={btnCls}>
            {booking ? 'Booking…' : rebooking ? 'Book the new time' : 'Book appointment'}
          </button>
          <p className="text-[12px] text-white/50">
            Booking adds one reminder to your tasks, due that day. Cancelling removes it.
          </p>
        </form>
      ) : null}

      <AppointmentSection
        title="Today"
        detail="Booked for today — earliest first."
        appointments={buckets.today}
        emptyText="Nothing booked for today."
        onComplete={(a) => void changeStatus(a, 'complete')}
        onCancel={(a) => void changeStatus(a, 'cancel')}
        onNoShow={(a) => void changeStatus(a, 'no-show')}
      />
      <AppointmentSection
        title="Upcoming"
        detail="Booked for a later day."
        appointments={buckets.upcoming}
        emptyText="Nothing booked ahead. Pick a lead and book a time."
        onComplete={(a) => void changeStatus(a, 'complete')}
        onCancel={(a) => void changeStatus(a, 'cancel')}
        onNoShow={(a) => void changeStatus(a, 'no-show')}
      />
      <AppointmentSection
        title="Needs a new time"
        detail="The time passed without a result — book a new time."
        appointments={buckets.needsNewTime}
        emptyText="Nothing waiting for a new time."
        onCancel={(a) => void changeStatus(a, 'cancel')}
        onRebook={(a) => startRebook(a)}
      />
      {buckets.done.length > 0 ? (
        <AppointmentSection
          title="Done"
          detail="Completed, cancelled, or no-show — newest first."
          appointments={buckets.done}
          emptyText=""
        />
      ) : null}
      <p className="mt-6 text-[12px] text-[#9A9CA8]">
        Double-booking is allowed — if a new time overlaps one you already have, you will see a
        warning and the appointment is still booked.
      </p>
    </div>
  );
}
