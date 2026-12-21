// lib/crm-phase3.ts — Findle CRM Phase 3 (Speed to lead, Dec 3, 2026).
// Pure logic: routing evaluation, CASL consent gates, reply/nurture
// templates, 5-minute reassignment decision, daily-brief builder, inbox
// thread grouping, dedupe keys. No I/O, no sends. The server engine
// (lib/crm-phase3-engine.ts) is dry-run locked in this phase: every
// would-send is logged, nothing is ever sent to a real lead.
import { isDoNotContact, type CrmContact, type CrmConsent, type CrmActivity } from './crm-phase2';

export const PHASE3_MARKER = 'crm-phase3-speed-to-lead-v1';

// Automations ship OFF. Even when switched on in Settings, the engine
// stays dry-run until a future phase unlocks live sends server-side.
export const AUTOMATION_DEFS = [
  { key: 'new_lead', name: 'New lead — route, instant reply, owner alert, call task', trigger: 'new_lead' },
  { key: 'no_response_5min', name: 'No response in 5 minutes — round-robin reassign + owner alert', trigger: 'no_response_5min' },
  { key: 'nurture_contacted', name: 'Stage Contacted — 7-day nurture (draft steps only)', trigger: 'stage_contacted' },
  { key: 'daily_brief', name: 'Daily brief — weekday 7:30 a.m. (preview only, no send scheduled)', trigger: 'daily_brief' },
] as const;
export type AutomationKey = (typeof AUTOMATION_DEFS)[number]['key'];

export type RoutingConditions = {
  project?: string; area?: string; source?: string;
  budget_min_cents?: number; budget_max_cents?: number;
  vertical?: 'realty' | 'finance' | 'both';
};
export type RoutingRule = {
  id: string; team_id: string | null; name: string | null;
  conditions: RoutingConditions | null; assignees: string[] | null;
  round_robin_pointer: number | null; response_timeout_seconds: number | null;
  enabled: boolean | null;
};
export type TeamMemberLite = { user_id: string; email: string | null; role: string; vertical: string };

/** Vertical scoping (Phase 1): finance → broker/owner only; realty → agents/owner. */
export function eligibleAssignees(contactVertical: string | null, members: TeamMemberLite[]): TeamMemberLite[] {
  if (contactVertical === 'finance') return members.filter((m) => m.role === 'broker' || m.role === 'owner');
  return members.filter((m) => m.role === 'agent' || m.role === 'owner');
}

export function ruleMatches(rule: RoutingRule, c: CrmContact, projectTitle?: string | null): boolean {
  const cond = rule.conditions || {};
  if (cond.vertical && cond.vertical !== 'both' && c.vertical && c.vertical !== 'both' && cond.vertical !== c.vertical) return false;
  if (cond.area && !(c.areas || []).some((a) => a.toLowerCase().includes(cond.area!.toLowerCase()))) return false;
  if (cond.source && !(c.source || '').toLowerCase().includes(cond.source.toLowerCase())) return false;
  if (cond.project && !(projectTitle || '').toLowerCase().includes(cond.project.toLowerCase())) return false;
  if (cond.budget_min_cents != null && (c.budget_max_cents ?? 0) < cond.budget_min_cents) return false;
  if (cond.budget_max_cents != null && (c.budget_min_cents ?? 0) > cond.budget_max_cents) return false;
  return true;
}

export type RoutingDecision = {
  ruleId: string | null; ruleName: string | null; assigneeId: string | null;
  assigneeEmail: string | null; nextPointer: number; timeoutSeconds: number; reason: string;
};

/** First enabled matching rule wins; round-robin over its eligible assignees.
 *  No rule → owner (Sam) fallback, still logged. Ineligible assignees
 *  (e.g. a broker on a realty rule) are skipped, never assigned. */
export function evaluateRouting(
  c: CrmContact, rules: RoutingRule[], members: TeamMemberLite[], projectTitle?: string | null,
): RoutingDecision {
  const eligible = new Set(eligibleAssignees(c.vertical, members).map((m) => m.user_id));
  for (const rule of rules) {
    if (!rule.enabled || !ruleMatches(rule, c, projectTitle)) continue;
    const pool = (rule.assignees || []).filter((id) => eligible.has(id));
    if (pool.length === 0) continue;
    const pointer = rule.round_robin_pointer ?? 0;
    const assigneeId = pool[((pointer % pool.length) + pool.length) % pool.length];
    return {
      ruleId: rule.id, ruleName: rule.name, assigneeId,
      assigneeEmail: members.find((m) => m.user_id === assigneeId)?.email ?? null,
      nextPointer: pointer + 1,
      timeoutSeconds: rule.response_timeout_seconds ?? 300,
      reason: `Matched rule "${rule.name || rule.id}" (round-robin ${pointer} → ${pointer + 1})`,
    };
  }
  const owner = members.find((m) => m.role === 'owner');
  return {
    ruleId: null, ruleName: null, assigneeId: owner?.user_id ?? null,
    assigneeEmail: owner?.email ?? null, nextPointer: 0, timeoutSeconds: 300,
    reason: 'No enabled routing rule matched — owner fallback',
  };
}

// --- Consent (CASL, server-side) -------------------------------------------
// crm_consents channels: 'service_email'/'service_sms'/'service' = service
// consent; 'marketing_email'/'marketing' and legacy 'email' (seeded Phase 1
// from leads.marketing_consent) = marketing consent. A withdrawn row on any
// channel, do-not-contact tag/email, or is_test excludes the contact from
// every automated message. leads.contact_consent (service) may also be
// passed in by the engine since Phase 1 only mirrored marketing consent.
export type ConsentVerdict = { service: boolean; marketing: boolean; excluded: boolean; reason: string };

export function consentVerdict(
  c: Pick<CrmContact, 'emails' | 'tags' | 'is_test'>,
  consents: CrmConsent[],
  leadConsent?: { contact_consent?: boolean | null; marketing_consent?: boolean | null } | null,
): ConsentVerdict {
  const live = consents.filter((x) => x.granted_at && !x.withdrawn_at);
  const service = live.some((x) => /^service/.test(x.channel || '')) || leadConsent?.contact_consent === true;
  const marketing = live.some((x) => /^(marketing|email$)/.test(x.channel || '')) || leadConsent?.marketing_consent === true;
  // Excluded contacts never receive a real message. The dry-run engine may
  // still queue a labelled test record for is_test synthetics (nothing can
  // send in this phase); DNC/withdrawn are blocked even in dry-run.
  if (isDoNotContact(c)) return { service, marketing, excluded: true, reason: 'Do-not-contact / unsubscribed' };
  if (consents.some((x) => x.withdrawn_at)) return { service, marketing, excluded: true, reason: 'Consent withdrawn (unsubscribed)' };
  if (c.is_test) return { service, marketing, excluded: true, reason: 'Test contact — excluded from live automations (dry-run proof only)' };
  return {
    service, marketing, excluded: false,
    reason: service ? 'Service consent on file' : 'No service consent on file',
  };
}

// --- Templates (honest copy, no invented prices/deposits) -------------------
export function instantReplyEmail(c: CrmContact, projectTitle?: string | null): { subject: string; body: string } {
  const first = (c.name || 'there').split(' ')[0];
  const project = projectTitle ? ` about ${projectTitle}` : '';
  return {
    subject: projectTitle ? `Thanks for your interest in ${projectTitle} — Findle` : 'Thanks for reaching out — Findle',
    body: [
      `Hi ${first},`,
      '',
      `Thanks for your inquiry${project} on Findle. This is an instant acknowledgement so you know it landed — a member of the team will follow up personally, usually within minutes during business hours.`,
      '',
      'If you can, reply with your budget range, preferred area and timeframe, and we will send the most relevant options first. Pricing and deposit details are confirmed with the builder before anything is quoted.',
      '',
      '— Findle (connect@findle.global)',
      'Reply STOP / unsubscribe to stop these messages.',
    ].join('\n'),
  };
}

export function instantReplySms(c: CrmContact, projectTitle?: string | null): string {
  const first = (c.name || 'there').split(' ')[0];
  return `Hi ${first}, thanks for your Findle inquiry${projectTitle ? ` about ${projectTitle}` : ''}. We got it and will follow up personally shortly. Reply STOP to opt out.`;
}

export const NURTURE_STEPS = [
  { day: 1, key: 'price_list', label: 'Price list', body: 'Here is the current price list for {{project}}. Prices are confirmed with the builder before quoting — reply and we will walk through the options that fit your budget.' },
  { day: 3, key: 'deposit_structure', label: 'Deposit structure', body: 'A quick look at how deposits work for {{project}}: instalments are set by the builder per home type. Reply and we will send the exact schedule for the home you are considering — nothing is estimated.' },
  { day: 5, key: 'video', label: 'Project video', body: 'A short video walkthrough of {{project}} and the neighbourhood. Reply with any questions and we will get builder-confirmed answers.' },
  { day: 7, key: 'hst_explainer', label: 'HST relief explainer', body: 'How HST and any available relief apply to a new build like {{project}} depends on the price basis and your situation. Reply and we will run your numbers with the assumptions shown.' },
] as const;

export function renderNurtureStep(step: (typeof NURTURE_STEPS)[number], projectTitle?: string | null): string {
  return step.body.replaceAll('{{project}}', projectTitle || 'the project you asked about');
}

export const INBOX_TEMPLATES = [
  { key: 'intro', label: 'Template: intro + qualify', body: 'Hi {{name}}, thanks for your inquiry. What budget range, area and timeframe are you working with? I will send the most relevant options first.' },
  { key: 'price_list', label: 'Template: price list offer', body: 'Hi {{name}}, I can send the current price list and floor plans. Pricing is confirmed with the builder before quoting — which home type are you considering?' },
  { key: 'book_visit', label: 'Template: book a visit', body: 'Hi {{name}}, would a short call or a site visit help? I can work around your schedule this week.' },
] as const;

// --- Dedupe keys (one alert/reply per lead per event) -----------------------
export const dedupe = {
  ownerAlert: (contactId: string) => `crm3:new-lead:owner-alert:${contactId}`,
  instantEmail: (contactId: string) => `crm3:new-lead:instant-email:${contactId}`,
  instantSms: (contactId: string) => `crm3:new-lead:instant-sms:${contactId}`,
  reassignAlert: (contactId: string, fromId: string | null) => `crm3:reassign:owner-alert:${contactId}:${fromId || 'none'}`,
  nurtureStep: (contactId: string, stepKey: string) => `crm3:nurture:${contactId}:${stepKey}`,
  callTask: (contactId: string) => `crm3:new-lead:call-task:${contactId}`,
};

// --- 5-minute reassignment ---------------------------------------------------
export type ReassignDecision = { due: boolean; reason: string; nextAssigneeId: string | null };
export function evaluateReassignment(input: {
  assignedAtMs: number; nowMs: number; timeoutSeconds: number;
  currentOwnerId: string | null; pool: string[]; responded: boolean;
}): ReassignDecision {
  if (input.responded) return { due: false, reason: 'Owner already responded', nextAssigneeId: null };
  const ageSec = (input.nowMs - input.assignedAtMs) / 1000;
  if (ageSec < input.timeoutSeconds) return { due: false, reason: `Only ${Math.floor(ageSec)}s elapsed (timeout ${input.timeoutSeconds}s)`, nextAssigneeId: null };
  const others = input.pool.filter((id) => id !== input.currentOwnerId);
  if (others.length === 0) return { due: false, reason: 'No other eligible assignee to reassign to', nextAssigneeId: null };
  return { due: true, reason: `No response in ${Math.floor(ageSec)}s (timeout ${input.timeoutSeconds}s)`, nextAssigneeId: others[0] };
}

// --- Daily brief --------------------------------------------------------------
export type DailyBrief = {
  generatedFor: string; newLeads: number; hotLeads: number;
  callQueue: { name: string; score: number }[];
  deadlines: { label: string; due: string }[];
  yesterdayActivity: number; lines: string[];
};
export function buildDailyBrief(input: {
  nowMs: number;
  contacts: CrmContact[];
  scores: Map<string, number>;
  tasks: { title: string; due_at?: string | null; due_date: string | null; done: boolean }[];
  activities: CrmActivity[];
}): DailyBrief {
  const day = 86_400_000;
  const real = input.contacts.filter((c) => !c.is_test && !isDoNotContact(c));
  const newLeads = real.filter((c) => input.nowMs - Date.parse(c.created_at) < day).length;
  const hot = real.filter((c) => (input.scores.get(c.id) ?? 0) >= 80);
  const callQueue = [...real]
    .sort((a, b) => (input.scores.get(b.id) ?? 0) - (input.scores.get(a.id) ?? 0))
    .slice(0, 10)
    .map((c) => ({ name: c.name || (c.emails || [])[0] || 'Lead', score: input.scores.get(c.id) ?? 0 }));
  const deadlines = input.tasks
    .filter((t) => !t.done && (t.due_at || t.due_date))
    .sort((a, b) => String(a.due_at || a.due_date).localeCompare(String(b.due_at || b.due_date)))
    .slice(0, 10)
    .map((t) => ({ label: t.title, due: String(t.due_at || t.due_date) }));
  const yesterdayActivity = input.activities.filter((a) => {
    const t = Date.parse(a.occurred_at);
    return t >= input.nowMs - 2 * day && t < input.nowMs - day;
  }).length;
  const generatedFor = new Date(input.nowMs).toISOString().slice(0, 10);
  return {
    generatedFor, newLeads, hotLeads: hot.length, callQueue, deadlines, yesterdayActivity,
    lines: [
      `Daily brief — ${generatedFor} (weekday 7:30 a.m. config; preview only, nothing sent)`,
      `New leads (24h): ${newLeads} · Hot leads: ${hot.length} · Yesterday's activity: ${yesterdayActivity}`,
      `Call queue: ${callQueue.map((q) => `${q.name} (${q.score})`).join(', ') || 'empty'}`,
      `Deadlines: ${deadlines.map((d) => `${d.label} — ${d.due}`).join('; ') || 'none'}`,
    ],
  };
}

// --- Inbox threads -------------------------------------------------------------
export type InboxThread = { contactId: string; entries: CrmActivity[]; lastAt: string };
const MESSAGE_KINDS = /email|sms|whatsapp|ig|message/i;
export function inboxThreads(activities: CrmActivity[]): InboxThread[] {
  const by = new Map<string, CrmActivity[]>();
  for (const a of activities) {
    if (!a.contact_id || !MESSAGE_KINDS.test(a.kind || '')) continue;
    by.set(a.contact_id, [...(by.get(a.contact_id) || []), a]);
  }
  return [...by.entries()]
    .map(([contactId, entries]) => ({
      contactId,
      entries: [...entries].sort((x, y) => x.occurred_at.localeCompare(y.occurred_at)),
      lastAt: entries.map((e) => e.occurred_at).sort().at(-1) || '',
    }))
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

/** SMS gate: no Twilio env => SMS-BLOCKED, never a fake send. */
export function smsStatus(env: Record<string, string | undefined> = process.env) {
  // Same env names as lib/mortgage-sms.ts (not imported: it pulls
  // node:crypto, which must stay out of client bundles).
  const sid = (env.TWILIO_ACCOUNT_SID ?? '').trim();
  const token = (env.TWILIO_AUTH_TOKEN ?? '').trim();
  const from = (env.TWILIO_FROM_NUMBER ?? env.TWILIO_PHONE_NUMBER ?? '').trim();
  // Placeholder values (present in env today) must gate as blocked:
  // a real SID is AC + 32 hex, a real auth token is 32 hex.
  const real = Boolean(from) && /^AC[0-9a-f]{32}$/i.test(sid) && /^[0-9a-f]{32}$/i.test(token);
  return real
    ? { state: 'configured' as const, detail: 'Twilio env present (sends still dry-run locked in Phase 3)' }
    : {
        state: 'SMS-BLOCKED' as const,
        detail: 'SMS-BLOCKED: Twilio not configured — no SMS can send. Sam adds TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER (or TWILIO_PHONE_NUMBER) himself in Vercel env.',
        missingEnv: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER'],
      };
}
