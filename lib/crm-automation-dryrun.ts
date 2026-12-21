// CRM Phase 2 automation dry-run (Dec 14, 2026).
// Pure evaluator: builds routing suggestion, follow-up task and a draft
// message preview for each trigger. It NEVER sends. Drafts stay disabled
// until Sam explicitly enables live sending.
import { automationEligible, spamLike, suggestAssignee, type RouteCandidate } from './crm-unified';

export const AUTOMATION_TRIGGERS = ['new_lead', 'showing', 'evaluation', 'saved', 'no_reply'] as const;
export type AutomationTrigger = typeof AUTOMATION_TRIGGERS[number];

export type AutomationDryRunInput = {
  trigger: AutomationTrigger;
  name?: string | null;
  email?: string | null;
  vertical?: string | null;
  contactConsent?: boolean | null;
  marketingConsent?: boolean | null;
  doNotContact?: boolean;
  spam?: boolean;
  property?: string | null;
  shareWithAgent?: boolean;
  replied?: boolean;
  hoursSinceContact?: number | null;
  team?: RouteCandidate[];
};

export type AutomationDryRun = {
  trigger: AutomationTrigger;
  status: 'draft_ready' | 'blocked';
  reason: string;
  send: false;
  routing: { suggestedEmail: string | null; reason: string; dryRun: true };
  task: { title: string; dueOffsetHours: number; priority: 'High' | 'Normal' } | null;
  draft: { channel: 'email'; subject: string; body: string; enabled: false } | null;
};

const firstName = (name?: string | null) => (name || '').trim().split(/\s+/)[0] || 'there';

const PLANS: Record<AutomationTrigger, { task: string; due: number; priority: 'High' | 'Normal'; subject: string; body: (n: string, p: string) => string }> = {
  new_lead: {
    task: 'Call new lead and qualify city, budget and timeline', due: 1, priority: 'High',
    subject: 'Thanks for connecting with Findle',
    body: (n) => `Hi ${n}, thanks for connecting with Findle. Tell me your city, budget and timeline and I will shortlist homes that fit. Reply here or book a call when ready.`,
  },
  showing: {
    task: 'Confirm showing request with listing brokerage, then call customer', due: 2, priority: 'High',
    subject: 'Your showing request',
    body: (n, p) => `Hi ${n}, I received your showing request${p ? ` for ${p}` : ''}. I will confirm availability with the listing brokerage and call you to lock a time. Nothing is booked until I confirm with you.`,
  },
  evaluation: {
    task: 'Prepare branded CMA and call homeowner', due: 24, priority: 'High',
    subject: 'Your free home evaluation',
    body: (n, p) => `Hi ${n}, thanks for requesting a free home evaluation${p ? ` for ${p}` : ''}. I am preparing your neighbourhood CMA and will walk you through the estimate range. This is not an appraisal.`,
  },
  saved: {
    task: 'Review saved homes and suggest next step', due: 24, priority: 'Normal',
    subject: 'Homes you saved on Findle',
    body: (n, p) => `Hi ${n}, I saw you saved${p ? ` ${p}` : ' a home'} on Findle. Want me to check availability, compare it with similar homes, or book a showing?`,
  },
  no_reply: {
    task: 'No-reply follow-up call', due: 0, priority: 'Normal',
    subject: 'Still looking?',
    body: (n) => `Hi ${n}, just checking in. Are you still looking, or should I pause updates? Reply with your city and budget and I will send a tighter shortlist.`,
  },
};

export function evaluateAutomationDryRun(input: AutomationDryRunInput): AutomationDryRun {
  const team = input.team || [];
  const route = suggestAssignee({ vertical: input.vertical || 'realty' }, team);
  const routing = { suggestedEmail: route.member?.email || null, reason: route.reason, dryRun: true as const };
  const blocked = (reason: string): AutomationDryRun => ({
    trigger: input.trigger, status: 'blocked', reason, send: false, routing, task: null, draft: null,
  });

  const spam = input.spam ?? spamLike(input.name, input.email);
  const gate = automationEligible({
    contactConsent: input.contactConsent,
    marketingConsent: input.marketingConsent,
    doNotContact: input.doNotContact,
    spam,
  });
  if (!gate.ok) return blocked(gate.reason);
  if (input.trigger === 'saved' && !input.shareWithAgent) {
    return blocked('Saved homes not shared with agent — privacy consent required');
  }
  if (input.trigger === 'no_reply') {
    if (input.replied) return blocked('Customer already replied — no-reply automation exits');
    if ((input.hoursSinceContact ?? 0) < 48) return blocked('No-reply window not reached (48 hours)');
  }

  const plan = PLANS[input.trigger];
  const property = (input.property || '').trim();
  return {
    trigger: input.trigger,
    status: 'draft_ready',
    reason: 'Eligible — draft preview only, no live send without Sam go',
    send: false,
    routing,
    task: { title: plan.task, dueOffsetHours: plan.due, priority: plan.priority },
    draft: {
      channel: 'email',
      subject: plan.subject,
      body: plan.body(firstName(input.name), property),
      enabled: false,
    },
  };
}
