// Findle Experts — Appointment list components, CRM item 4 (2026-11-26).
// Presentational only: no fetching, no auth. The agent page and the
// screenshot check render these with real or synthetic data; the
// action callbacks come from the page that owns the data.
// Mobile-first, Findle navy/cyan, plain-English headings, one
// question per panel, big numbers. No horizontal overflow at 390px.
import React from 'react';
import { typeLabel, type AppointmentView } from '../../../lib/appointments';

export const CYAN = '#42E5F7';
export const AMBER = '#F5B544';
export const GREEN = '#7EE2A8';
export const RED = '#F27D7D';

function fmtWhen(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('en-CA', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/Toronto',
  });
}

export function AppointmentCard({
  appt,
  onComplete,
  onCancel,
  onNoShow,
  onRebook,
  showAgent,
}: {
  appt: AppointmentView;
  onComplete?: (appt: AppointmentView) => void;
  onCancel?: (appt: AppointmentView) => void;
  onNoShow?: (appt: AppointmentView) => void;
  onRebook?: (appt: AppointmentView) => void;
  showAgent?: boolean;
}) {
  const agentName = (appt as AppointmentView & { agent_name?: string | null }).agent_name;
  const isScheduled = appt.status === 'scheduled';
  const isNoShow = appt.status === 'no-show';
  const actionBtn =
    'rounded-lg border px-3 py-1.5 text-[13px] font-semibold';
  return (
    <li className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[16px] font-semibold">{appt.lead_name || 'Unnamed lead'}</p>
          <p className="mt-1 text-[14px] text-white/85">
            {typeLabel(appt.type)} · {fmtWhen(appt.scheduled_at)} · {appt.duration_minutes} min
          </p>
          <p className="mt-1 text-[13px] text-white/60">
            {appt.location_text || 'No location set'}
            {showAgent && agentName ? ` · ${agentName}` : ''}
            {appt.notes ? ` · ${appt.notes}` : ''}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full px-3 py-1 text-[12px] font-bold ${
            appt.status === 'completed'
              ? 'bg-[#7EE2A8]/15 text-[#7EE2A8]'
              : appt.status === 'cancelled'
                ? 'bg-white/10 text-white/60'
                : appt.status === 'no-show'
                  ? 'bg-[#F27D7D]/15 text-[#F27D7D]'
                  : 'bg-[#42E5F7]/15 text-[#42E5F7]'
          }`}
        >
          {appt.status === 'scheduled' ? 'Booked' : appt.status === 'no-show' ? 'No-show' : appt.status}
        </span>
      </div>
      {isScheduled || isNoShow ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {isScheduled && onComplete ? (
            <button type="button" onClick={() => onComplete(appt)} className={`bg-[#42E5F7] text-[#060D36] ${actionBtn}`}>
              Done — it happened
            </button>
          ) : null}
          {isNoShow && onRebook ? (
            <button type="button" onClick={() => onRebook(appt)} className={`bg-[#42E5F7] text-[#060D36] ${actionBtn}`}>
              Book a new time
            </button>
          ) : null}
          {isScheduled && onNoShow ? (
            <button type="button" onClick={() => onNoShow(appt)} className={`border-[#F27D7D] text-[#F27D7D] ${actionBtn}`}>
              No-show
            </button>
          ) : null}
          {onCancel ? (
            <button type="button" onClick={() => onCancel(appt)} className={`border-[#263C6D] text-white/70 ${actionBtn}`}>
              Cancel
            </button>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

export function AppointmentSection({
  title,
  detail,
  appointments,
  emptyText,
  ...actions
}: {
  title: string;
  detail: string;
  appointments: AppointmentView[];
  emptyText: string;
  onComplete?: (appt: AppointmentView) => void;
  onCancel?: (appt: AppointmentView) => void;
  onNoShow?: (appt: AppointmentView) => void;
  onRebook?: (appt: AppointmentView) => void;
  showAgent?: boolean;
}) {
  return (
    <section aria-label={title} className="mt-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[18px] font-bold">{title}</h2>
        <span className="text-[28px] leading-none font-bold text-[#42E5F7]">{appointments.length}</span>
      </div>
      <p className="mt-1 text-[13px] text-white/60">{detail}</p>
      {appointments.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5 text-[15px] text-white/85">
          {emptyText}
        </p>
      ) : (
        <ul className="mt-3 space-y-3">
          {appointments.map((a) => (
            <AppointmentCard key={a.id} appt={a} {...actions} />
          ))}
        </ul>
      )}
    </section>
  );
}
