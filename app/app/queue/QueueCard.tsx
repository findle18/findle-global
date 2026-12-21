// Findle app shell v1 (2026-11-26) — /app/queue.
// The Start-here call list, mobile-first: same data as the web workspace
// (via /api/agent/queue), same cards, same four actions (Call / WhatsApp
// / Text / Email). Each action only OPENS its channel; nothing is sent
// from here. A button renders only when the lead has the underlying
// phone / email on file.
import { phoneDigits, reasonLabel, whatsappHref, type QueueRow } from '../../../lib/app-shell';

const RED = '#F87171';
const AMBER = '#F2C14E';
const MUTED = '#9A9CA8';

function reasonColor(reason: QueueRow['reason']): string {
  if (reason === 'Follow-up overdue' || reason === 'No contact yet') return RED;
  if (reason === 'No next action') return AMBER;
  return MUTED;
}

export default function QueueCard({ row }: { row: QueueRow }) {
  const { lead, daysWaiting, reason } = row;
  const color = reasonColor(reason);
  const digits = phoneDigits(lead.phone);
  return (
    <article
      className="min-w-0 rounded-2xl border border-[#263C6D] bg-[#0E144E] px-4 py-4"
      style={{ borderLeft: `4px solid ${color}` }}
    >
      <div className="flex items-center gap-4">
        <div className="w-[72px] shrink-0 text-center">
          <div className="text-[32px] font-bold leading-none" style={{ color }}>
            {daysWaiting}d
          </div>
          <div className="mt-1 text-[11px] text-[#9A9CA8]">waiting</div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-bold text-[#FFFFFF]">
            {lead.full_name || 'No name'}
          </div>
          <div className="mt-1 truncate text-[12px] text-[#9A9CA8]">
            {lead.stage || 'New'} · From {lead.source || 'unknown source'}
          </div>
          {row.nextDue && (
            <div className="mt-1 truncate text-[12px] text-[#D9D9D9]">
              Next: {lead.next_action || 'follow up'} — by {row.nextDue}
            </div>
          )}
        </div>
        <span
          className="shrink-0 rounded-full px-2 py-1 text-[11px] font-bold"
          style={{ color, background: '#060D36' }}
        >
          {reasonLabel(reason)}
        </span>
      </div>
      {(digits || lead.email) && (
        <div className="mt-3.5 flex flex-wrap gap-2 pl-[88px]">
          {digits && (
            <a
              href={`tel:+${digits}`}
              className="min-w-[calc(50%-4px)] flex-1 rounded-full bg-[#42E5F7] px-3 py-2.5 text-center text-[13px] font-bold text-[#060D36] hover:brightness-110"
            >
              Call
            </a>
          )}
          {digits && (
            <a
              href={whatsappHref(lead)}
              target="_blank"
              rel="noopener noreferrer"
              className="min-w-[calc(50%-4px)] flex-1 rounded-full bg-[#25D366] px-3 py-2.5 text-center text-[13px] font-bold text-[#060D36] hover:brightness-110"
            >
              WhatsApp
            </a>
          )}
          {digits && (
            <a
              href={`sms:+${digits}`}
              className="min-w-[calc(50%-4px)] flex-1 rounded-full bg-[#7EE2A8] px-3 py-2.5 text-center text-[13px] font-bold text-[#060D36] hover:brightness-110"
            >
              Text
            </a>
          )}
          {lead.email && (
            <a
              href={`mailto:${lead.email}?subject=${encodeURIComponent('Following up — Findle')}`}
              className="min-w-[calc(50%-4px)] flex-1 rounded-full bg-[#A78BFA] px-3 py-2.5 text-center text-[13px] font-bold text-[#060D36] hover:brightness-110"
            >
              Email
            </a>
          )}
        </div>
      )}
    </article>
  );
}
