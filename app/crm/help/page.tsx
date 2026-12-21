'use client';
// CRM Help centre (Sam Dec 15: "create a help link if someone gets stuck").
// Searchable how-tos, I'm-stuck problem->fix paths, feature status board.
// Status = Dec 15 audit snapshot; tracker bot refreshes the live board
// (~/workspace/findle-crm-tracker/status-board.md) every 30 min and
// alerts Sam on breakage. Preview snapshot labelled as such.
import React, { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { TUTORIAL_CHAPTERS, chapterTimeLabel } from '../../../lib/crm-tutorial';
import { cardCls, headingStyle, labelCls, labelStyle } from '../useCrmData';
import { Chip } from '../ui';
import { SyncStatusCard } from '../WorkspaceWidgets';

const STATUS: { name: string; route: string; status: string }[] = [{"name": "CRM shell + team gate", "route": "/crm/*", "status": "working"}, {"name": "Today dashboard", "route": "/crm", "status": "untested-needs-Sam-login"}, {"name": "Unified inbox + Customer 360", "route": "/crm/unified", "status": "broken"}, {"name": "Pipeline board/list", "route": "/crm/pipeline", "status": "broken"}, {"name": "Leads list", "route": "/crm/leads", "status": "untested-needs-Sam-login"}, {"name": "Lead detail / profile", "route": "/crm/leads/[id]", "status": "untested-needs-Sam-login"}, {"name": "Tasks", "route": "/crm/tasks", "status": "untested-needs-Sam-login"}, {"name": "Drafts inbox", "route": "/crm/inbox", "status": "gated-by-design"}, {"name": "Automations + routing rules", "route": "/crm/automations", "status": "gated-by-design"}, {"name": "Team WhatsApp inbox", "route": "/crm/whatsapp-team", "status": "broken"}, {"name": "WhatsApp intake bot (connector)", "route": "~/workspace/findle-whatsapp-bot/bot.py", "status": "working"}, {"name": "WhatsApp templates (Meta)", "route": "wa.py templates", "status": "working"}, {"name": "Deals + allocation + deposits", "route": "/crm/deals", "status": "gated-by-design"}, {"name": "E-sign", "route": "/crm/deals (documents)", "status": "gated-by-design"}, {"name": "Builders + review queue + commissions", "route": "/crm/builders", "status": "gated-by-design"}, {"name": "Dialer", "route": "/crm/dialer", "status": "gated-by-design"}, {"name": "Growth / spend / CPL", "route": "/crm/growth", "status": "gated-by-design"}, {"name": "Marketing hub + approvals", "route": "/crm/marketing", "status": "gated-by-design"}, {"name": "Marketing campaigns", "route": "/crm/marketing/campaigns", "status": "gated-by-design"}, {"name": "Marketing templates", "route": "/crm/marketing/templates", "status": "untested-needs-Sam-login"}, {"name": "Marketing segments", "route": "/crm/marketing/segments", "status": "gated-by-design"}, {"name": "Marketing journeys", "route": "/crm/marketing/journeys", "status": "gated-by-design"}, {"name": "Marketing landing + forms", "route": "/crm/marketing/landing", "status": "gated-by-design"}, {"name": "Marketing events/RSVP", "route": "/crm/marketing/events", "status": "gated-by-design"}, {"name": "Marketing surveys", "route": "/crm/marketing/surveys", "status": "gated-by-design"}, {"name": "Marketing analytics", "route": "/crm/marketing/analytics", "status": "untested-needs-Sam-login"}, {"name": "Marketing consent centre", "route": "/crm/marketing/consent", "status": "untested-needs-Sam-login"}, {"name": "Marketing automation control room", "route": "/crm/marketing/automation", "status": "gated-by-design"}, {"name": "Marketing localStorage fallback", "route": "app/crm/marketing/shared.tsx", "status": "broken"}, {"name": "Integrations hub", "route": "/crm/integrations", "status": "gated-by-design"}, {"name": "AI Search Visibility", "route": "/crm/ai-visibility", "status": "broken"}, {"name": "Reports + forecast + leaderboard", "route": "/crm/reports", "status": "gated-by-design"}, {"name": "SEO Phase 3 admin", "route": "/crm/seo-phase3", "status": "gated-by-design"}, {"name": "Settings + scoring points (shared server-side)", "route": "/crm/settings", "status": "working"}, {"name": "Roles: owner/agent/broker", "route": "crm_team_members + RLS + APIs", "status": "broken"}, {"name": "Assignment (manual)", "route": "/api/crm/unified action=assign", "status": "missing"}, {"name": "Next action / follow-up discipline", "route": "leads.next_action + crm_tasks", "status": "missing"}, {"name": "Stage model", "route": "lib/crm-phase2.ts vs lib/crm-unified.ts", "status": "broken"}, {"name": "Mortgage CRM (Nidhi)", "route": "/mortgage/*", "status": "untested-needs-Sam-login"}, {"name": "Finance intro requests", "route": "/admin/finance", "status": "broken"}, {"name": "Subscription plans + pricing", "route": "/pricing", "status": "gated-by-design"}, {"name": "Customer saved listings/search alerts in 360", "route": "/crm/unified", "status": "missing"}, {"name": "Sync status surface", "route": "/crm/help + Today", "status": "working"}, {"name": "Team management UI", "route": "/crm/settings", "status": "working"}, {"name": "Contact edit", "route": "/crm/leads/[id]", "status": "working"}, {"name": "Duplicate detection + merge preview (execution gated)", "route": "/crm/unified", "status": "gated-by-design"}, {"name": "In-app notifications (assignment/task due)", "route": "CRM shell Alerts", "status": "working"}, {"name": "Pricing Join waitlist capture", "route": "/pricing", "status": "working"}, {"name": "WhatsApp Instant simulator", "route": "removed Dec 15", "status": "gated-by-design"}];
const STATUS_LABEL: Record<string, string> = {
  working: 'Working', 'gated-by-design': 'Gated (by design)', broken: 'Broken — fix in preview',
  missing: 'Missing — fix in preview', 'untested-needs-Sam-login': 'Needs signed-in test',
};

const HOWTO: { title: string; href: string; steps: string[]; tags: string }[] = [
  { title: 'Assign a lead (manual, Sam)', href: '/crm/unified', tags: 'assign owner agent unassigned',
    steps: ['Open Unified, tap the customer.', 'In Customer 360 use "Assign to" and pick the team member.', 'Assignment is manual by Sam — no round-robin. Agents then see only their own leads/chats.'] },
  { title: 'Set the next action', href: '/crm/unified', tags: 'next action follow up task reminder',
    steps: ['Unified → tap customer → type the next action → Save next action.', 'Add a task with a due date for anything time-bound.', 'Today queue surfaces overdue / hot / due first.'] },
  { title: 'Move a lead through stages', href: '/crm/pipeline', tags: 'stage pipeline nurture lost showing offer firm',
    steps: ['One stage list everywhere: New → Contacted → Qualified → Showing → Offer → Firm → Closed, plus Nurture and Lost.', 'Drag on Pipeline or use the stage menu; Unified and Pipeline now agree.', 'Lost always needs a reason.'] },
  { title: 'Reply on Team WhatsApp (supervised)', href: '/crm/whatsapp-team', tags: 'whatsapp reply send template consent window stop',
    steps: ['Triage queue = unassigned chats waiting for Sam (last 14 days; older behind "Show older chats").', 'Assign manually in the chat. Agents see own chats only; Nidhi finance-only.', 'Every human send is supervised: you approve each message. Inside the 24h window use quick replies; outside it, approved templates only (5 approved, marketing ones need consent).', 'STOP and spam stay silent — never reply.'] },
  { title: 'How the intake bot works', href: '/crm/whatsapp-team', tags: 'bot intake qualify consent listings paused',
    steps: ['Bot greets, captures name/number/consent, qualifies city/budget/beds, and only then shares listings/info.', 'If it hands off or someone refuses, Sam gets an alert in Instagram chat.', 'Paused by Sam is not broken — the tracker knows the difference.'] },
  { title: 'Work the Today queue', href: '/crm', tags: 'today queue hot overdue call now unassigned',
    steps: ['Start at Today: call-now queue, tasks due, unassigned count.', 'Unassigned / no-next-action are the two numbers to drive to zero.'] },
  { title: 'Drafts inbox vs Team WhatsApp', href: '/crm/inbox', tags: 'inbox drafts duplicate which',
    steps: ['Drafts inbox = drafts only, nothing sends.', 'Live chats = Team WhatsApp (supervised, logged).', 'A "WhatsApp (personal, unlogged)" link opens your own phone — prefer Team WhatsApp so it is logged.'] },
  { title: 'Automations, marketing, integrations (gated)', href: '/crm/automations', tags: 'automation marketing send gated dry run google zoom esign',
    steps: ['Automations run dry-run only (would-send log, send=false).', 'Marketing sending is gated per channel until Sam says go; consent/suppression always enforced.', 'Google/Zoom need Sam app keys; e-sign has no provider yet. Gated means intentionally off, not broken.'] },
  { title: 'Finance introductions (Nidhi)', href: '/crm/settings', tags: 'finance nidhi mortgage intro failed delivered',
    steps: ['Nidhi is finance-only in CRM; her surface is the mortgage CRM.', 'Failed introductions show a red "Failed — needs forwarding" banner in Admin Finance; forward manually, then Mark delivered.', 'Introductions carry contact details + project reference only, never financial details.'] },
  { title: 'Roles: who sees what', href: '/crm/settings', tags: 'roles agent broker owner permission access',
    steps: ['Sam (owner): everything + manual assignment.', 'Agents: own leads/chats only (server-enforced).', 'Nidhi (broker): finance only.', 'Not on the team list? CRM shows "team-only" — ask Sam to add you.'] },
  { title: 'Edit a contact', href: '/crm/leads', tags: 'edit contact name phone email city budget fix wrong',
    steps: ['Leads → open the lead → Edit contact → fix name/phone/email/city/budget → Save contact.', 'Owner edits any; agents own only; broker finance only — checked on the server.', 'The lead record mirrors the edit, so Unified agrees.'] },
  { title: 'Duplicates and merging', href: '/crm/unified', tags: 'duplicate merge same person twice',
    steps: ['Unified → Possible duplicates lists same email/phone/name groups.', 'Sam picks Keep, ticks "same person", then Preview merge (gated).', 'Merge execution is gated — preview only, nothing is merged or deleted until Sam confirms case by case.'] },
  { title: 'Add or deactivate a team member (Sam)', href: '/crm/settings', tags: 'team add agent invite deactivate role settings',
    steps: ['Settings → Team → Add member with email, role, vertical.', 'If they already have a Findle account, access activates now. If not, the invite is pending and no email is sent — they sign up first, then add again.', 'Deactivate removes CRM access and is reversible here. No data is deleted.'] },
  { title: 'Alerts: assignment + task due', href: '/crm/tasks', tags: 'notifications alerts bell assigned due overdue',
    steps: ['The Alerts button in the CRM header badges unread in-app notifications.', 'You get one when a lead is assigned to you and when your task is due/overdue.', 'In-app only — no email or WhatsApp is sent.'] },
  { title: 'Is intake/sync alive?', href: '/crm/help', tags: 'sync status freshness mls stale intake bot tracker',
    steps: ['Sync status below (and on Today) shows newest lead, site event, WhatsApp message and MLS sync with honest timestamps.', 'Stale = check before trusting counts. A paused bot is Sam\'s call, not a sync failure.'] },
  { title: 'Pricing waitlist', href: '/pricing', tags: 'pricing waitlist agent pro join charge',
    steps: ['Join waitlist on /pricing saves name+email to the CRM (source pricing_waitlist).', 'Coming soon — no price, no card, no charge. Follow up when Sam sets pricing.'] },
];

const STUCK: { problem: string; fix: string; href: string }[] = [
  { problem: 'A lead has no owner and I cannot assign it', fix: 'Unified → tap customer → "Assign to". (This button was missing — fixed in this preview.) Lead detail also has Assign.', href: '/crm/unified' },
  { problem: '854 leads, no next actions, where do I start?', fix: 'Today queue first (overdue/hot/due), then Preview auto-tasks in Unified — it previews count and caps creation, skipping old New leads. Never bulk-blast: consent is on file for only a few leads.', href: '/crm' },
  { problem: 'Stage looks different on Pipeline vs Unified', fix: 'One vocabulary now (incl. Nurture/Lost). Legacy labels map automatically; moving a stage updates both records.', href: '/crm/pipeline' },
  { problem: 'Team WhatsApp triage is flooded with old chats', fix: 'Triage now defaults to last 14 days + real conversation rows. Use "Show older chats" for history. A note says when only the latest messages are loaded.', href: '/crm/whatsapp-team' },
  { problem: 'I cannot send from Team WhatsApp', fix: 'Sends are supervised and need the WhatsApp token in Vercel (Sam secure paste). Until then the intake bot replies via connector and human sends stay supervised — the banner on the page says which state you are in.', href: '/crm/whatsapp-team' },
  { problem: 'A lead is missing from Leads/Pipeline', fix: 'Some leads have no CRM contact row — they show in Unified (banner counts them). Work them from Unified until contacts are created.', href: '/crm/unified' },
  { problem: 'Finance introduction failed', fix: 'Admin Finance red banner counts failures. Forward manually to Nidhi, then Mark delivered. Nothing auto-resends.', href: '/crm/help' },
  { problem: 'Marketing/automation "saved" but nothing sent', fix: 'Sending is gated by design (dry-run). If the database is unavailable, saves now fail loudly instead of fake-saving to your browser.', href: '/crm/marketing' },
  { problem: 'Scores differ on my phone vs desktop', fix: 'Scoring points are now shared server-side — Sam saves them in Settings and every device reads the same points. Reload once if a device still shows old scores.', href: '/crm/settings' },
  { problem: 'Wrong phone/email on a lead', fix: 'Leads → open lead → Edit contact → Save. Agents can edit own contacts only; broker finance only.', href: '/crm/leads' },
  { problem: 'Same person appears twice', fix: 'Unified → Possible duplicates. Sam previews the merge (gated) — nothing merges or deletes automatically.', href: '/crm/unified' },
  { problem: 'Where did WhatsApp Instant go?', fix: 'Removed Dec 15 — it was a legacy simulator duplicating the live bot. Use Team WhatsApp, the one WhatsApp inbox.', href: '/crm/whatsapp-team' },
  { problem: 'I see "CRM is team-only"', fix: 'Your account is not on the CRM team list. Ask Sam to add you with the right role (owner/agent/broker).', href: '/crm/help' },
];

export default function CrmHelpPage() {
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const howto = useMemo(() => HOWTO.filter((h) => !needle || `${h.title} ${h.tags} ${h.steps.join(' ')}`.toLowerCase().includes(needle)), [needle]);
  const stuck = useMemo(() => STUCK.filter((s) => !needle || `${s.problem} ${s.fix}`.toLowerCase().includes(needle)), [needle]);
  const status = useMemo(() => STATUS.filter((s) => !needle || `${s.name} ${s.route} ${s.status}`.toLowerCase().includes(needle)), [needle]);
  const counts = useMemo(() => STATUS.reduce((a: Record<string, number>, s) => ({ ...a, [s.status]: (a[s.status] || 0) + 1 }), {}), []);
  const videoRef = useRef<HTMLVideoElement>(null);
  const chapters = useMemo(() => TUTORIAL_CHAPTERS.filter((c) => !needle || `${c.title} ${c.steps.join(' ')}`.toLowerCase().includes(needle)), [needle]);
  const seekTo = (start: number) => { const v = videoRef.current; if (!v) return; v.currentTime = start; void v.play().catch(() => {}); v.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
  return (
    <div className="space-y-4 max-w-full overflow-x-clip">
      <div>
        <p className={labelCls} style={labelStyle}>Findle CRM · Help centre</p>
        <h1 className="text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#0b1533]" style={headingStyle}>Stuck? Start here.</h1>
        <p className="text-sm text-[#5B6B8C] mt-1">Search a task or problem. Gated means intentionally off until Sam says go — not broken.</p>
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search help… e.g. assign, whatsapp, stage, failed"
        aria-label="Search help" className="w-full rounded-full border border-[rgba(6,13,54,0.15)] bg-white px-4 py-3 text-sm outline-none focus:border-[#0e7490]" />

      <section className={cardCls} aria-label="CRM tutorial video">
        <p className={labelCls} style={labelStyle}>Watch — CRM tutorial (17:34)</p>
        <p className="mt-1 text-[13px] text-[#5B6B8C]">Plays right here, team-only. Tap a chapter to jump to it; steps under each chapter match the video.</p>
        <video ref={videoRef} controls playsInline preload="metadata"
          poster="/api/crm/tutorial-video?poster=1" src="/api/crm/tutorial-video"
          className="mt-3 w-full max-w-full rounded-2xl bg-black aspect-video" />
        <div className="mt-3 space-y-2">
          {chapters.map((c) => (
            <details key={c.title} className="rounded-2xl border border-[rgba(6,13,54,0.08)] px-4 py-3">
              <summary className="cursor-pointer font-semibold text-[#060d36] text-sm">
                <button type="button" onClick={(e) => { e.preventDefault(); seekTo(c.start); }}
                  className="mr-2 rounded-full bg-[#0e7490] px-2.5 py-0.5 text-xs font-bold text-white align-middle">
                  ▶ {chapterTimeLabel(c.start)}</button>
                {c.title}
              </summary>
              <ol className="mt-2 list-decimal pl-5 space-y-1 text-sm text-[#344054]">
                {c.steps.map((st) => <li key={st}>{st}</li>)}
              </ol>
            </details>
          ))}
          {!chapters.length && <p className="text-sm text-[#5B6B8C]">No tutorial chapter matches that search.</p>}
        </div>
      </section>

      <SyncStatusCard />

      <section className={cardCls} aria-label="I'm stuck">
        <p className={labelCls} style={labelStyle}>I&apos;m stuck — problem → fix</p>
        <div className="mt-2 space-y-2">
          {stuck.map((s) => (
            <details key={s.problem} className="rounded-2xl border border-[rgba(6,13,54,0.08)] px-4 py-3">
              <summary className="cursor-pointer font-semibold text-[#060d36] text-sm">{s.problem}</summary>
              <p className="mt-2 text-sm text-[#344054]">{s.fix}</p>
              <Link href={s.href} className="mt-2 inline-block text-sm font-semibold text-[#0e7490] underline">Open the screen →</Link>
            </details>
          ))}
          {!stuck.length && <p className="text-sm text-[#5B6B8C]">No match. Try "assign", "whatsapp" or "stage".</p>}
        </div>
      </section>

      <section className={cardCls} aria-label="How to">
        <p className={labelCls} style={labelStyle}>How to — per feature</p>
        <div className="mt-2 space-y-2">
          {howto.map((h) => (
            <details key={h.title} className="rounded-2xl border border-[rgba(6,13,54,0.08)] px-4 py-3">
              <summary className="cursor-pointer font-semibold text-[#060d36] text-sm">{h.title}</summary>
              <ol className="mt-2 list-decimal pl-5 space-y-1 text-sm text-[#344054]">
                {h.steps.map((st) => <li key={st}>{st}</li>)}
              </ol>
              <Link href={h.href} className="mt-2 inline-block text-sm font-semibold text-[#0e7490] underline">Open →</Link>
            </details>
          ))}
          {!howto.length && <p className="text-sm text-[#5B6B8C]">No how-to matches that search.</p>}
        </div>
      </section>

      <section className={cardCls} aria-label="Feature status">
        <p className={labelCls} style={labelStyle}>Feature status board</p>
        <p className="mt-1 text-[13px] text-[#5B6B8C]">Preview snapshot from the Dec 15 audit ({STATUS.length} features). The tracker bot re-checks live every 30 minutes and alerts Sam on breakage; fixes marked "in preview" go live only on Sam&apos;s deploy go.</p>
        <p className="mt-2 flex flex-wrap gap-1.5">
          {Object.entries(counts).map(([k, v]) => <Chip key={k} label={`${STATUS_LABEL[k] || k}: ${v}`} />)}
        </p>
        <ul className="mt-3 divide-y divide-[rgba(6,13,54,0.06)] text-sm">
          {status.map((s) => (
            <li key={s.name} className="py-2 flex flex-wrap items-center gap-2">
              <span className="font-medium text-[#060d36] min-w-0 flex-1">{s.name}</span>
              <span className="text-xs text-[#5B6B8C] break-all">{s.route}</span>
              <Chip label={STATUS_LABEL[s.status] || s.status} />
            </li>
          ))}
        </ul>
      </section>
      <p className="text-[13px] text-[#5B6B8C]">Still stuck? Tell Sam the screen name + what you tapped + what you expected. Never send a lead message to test — use Help/tracker status instead.</p>
    </div>
  );
}
