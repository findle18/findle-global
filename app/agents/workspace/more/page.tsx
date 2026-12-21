// Findle Experts — Agent side, Phase 2 (2026-11-25, design §6).
// /agents/workspace/more — the "More" tab: everything that is not
// Today / Pipeline / Deals / Inbox.
import React from 'react';
import Link from 'next/link';

const LINKS = [
  // Way home (navigation plan, 2026-11-28, D9): first item, so the
  // homepage is one tap away from the More tab too.
  { href: '/', label: 'Findle home', detail: 'Back to the Findle homepage — search, saved homes and finance.' },
  { href: '/agents/workspace/import', label: 'Add & import leads', detail: 'Add one lead, or bring in a list from a CSV file. Only contacts who agreed to be contacted.' },
  { href: '/agents/workspace/tasks', label: 'Tasks', detail: 'Your own task list, optionally tied to leads and deals.' },
  { href: '/agents/workspace/appointments', label: 'Appointments', detail: 'Your meetings — today, upcoming, and ones that need a new time. Booking adds one reminder to your tasks.' },
  { href: '/agents/workspace/sequences', label: 'Follow-up sequences', detail: 'Reminder sequences for your leads — call, message or email on set days. Nothing is ever sent for you.' },
  { href: '/agents/workspace/reporting', label: 'Reporting', detail: 'Your pipeline in numbers — where your leads are, what is moving, what needs you today.' },
  { href: '/agents/workspace/preferences', label: 'Routing preferences', detail: 'Which territories, price range and monthly lead limit you want new leads routed to.' },
  { href: '/agents/workspace/launches', label: 'Launches & registrations', detail: 'Recent launches and the projects you are registered for.' },
  { href: '/agents/workspace/generators', label: 'Content generators', detail: 'Social post, listing description and email drafts for a real project — verified fields only, nothing sent for you.' },
  { href: '/agents/workspace/prompts', label: 'Prompt library', detail: 'Pre-con answers and WhatsApp qualification drafts — verified fields only, gated checklist before copy, nothing sent for you.' },
  { href: '/agents/workspace/billing', label: 'Billing', detail: 'Subscription management — pricing still to be decided.' },
  { href: '/agents/studio', label: 'Studio', detail: 'Post, upload video, and schedule content for your followers.' },
  { href: '/agents/messages', label: 'Inbox', detail: 'Chat with your clients on Findle.' },
  { href: '/agents/mentions', label: 'Mentions', detail: 'Who mentioned you in their posts.' },
  { href: '/agents/leaderboard', label: 'Most helpful agents', detail: 'The leaderboard, with the score formula on the page.' },
];

export default function AgentMorePage() {
  return (
    <div className="mt-6">
      <h1 className="text-[26px] font-bold">More</h1>
      <ul className="mt-4 space-y-3">
        {LINKS.map((l) => (
          <li key={l.href} className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
            <Link href={l.href} className="text-[16px] font-semibold text-[#42E5F7] underline">
              {l.label} →
            </Link>
            <p className="mt-1 text-[14px] text-white/70">{l.detail}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
