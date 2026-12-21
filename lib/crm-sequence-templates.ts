// Findle CRM — sequence template library (Dec 12, 2026).
//
// Adapted from the SensAI CRM sequence model (crm_sequences /
// crm_sequence_steps: name, description, triggerSource, steps with
// type + delayDays + title + content, {{merge}} personalisation)
// into Findle's existing follow-up engine (lib/followup-sequences).
//
// GATED / NO SENDS, by construction:
//   * A template is only a starting point. "Use this template" copies
//     it into the agent's editor as an INACTIVE sequence; the agent
//     edits and activates deliberately. Nothing enrols anyone.
//   * Enrolment still requires service-contact consent (the engine's
//     isEnrollableLead gate) and suppressed / do-not-contact leads
//     are blocked — see sequenceTemplateGate below.
//   * A due step only ever creates a reminder task. Email, text and
//     WhatsApp steps are DRAFT reminders: the agent writes and sends
//     in their own words, on their own channel, after checking the
//     conversation (WhatsApp: supervised, 24-hour window rules).
//     There is no send call anywhere on this path.
//   * Copy rules: no broker commission / co-op wording, no invented
//     price/deposit/date/incentive, no return promises. Project
//     facts come from the verified Findle record at send time —
//     templates carry merge fields, never numbers.

import type { SequenceChannel, SequenceInput } from './followup-sequences';

export type SequenceTemplateStep = {
  /** Days after enrolment (Findle day_offset; SensAI delayDays). */
  dayOffset: number;
  channel: SequenceChannel;
  /** Short step title (SensAI step title). */
  title: string;
  /** Suggested wording with {{merge}} fields (SensAI step content). */
  suggestedText: string;
};

export type SequenceTemplate = {
  id: string;
  name: string;
  description: string;
  /** SensAI triggerSource, adapted: when an agent would start this. */
  trigger: string;
  steps: SequenceTemplateStep[];
};

/** SensAI step types → Findle channels. SensAI 'task'/'wait' have no
 *  send channel in Findle: a task step becomes a call reminder, and
 *  a wait is just the next step's day offset. */
export function sensaiStepTypeToChannel(type: string): SequenceChannel | null {
  switch (type) {
    case 'email': return 'email';
    case 'text': return 'text';
    case 'call_reminder': return 'call';
    case 'task': return 'call';
    case 'wait': return null;
    default: return null;
  }
}

const S = (dayOffset: number, channel: SequenceChannel, title: string, suggestedText: string): SequenceTemplateStep =>
  ({ dayOffset, channel, title, suggestedText });

export const SEQUENCE_TEMPLATES: SequenceTemplate[] = [
  {
    id: 'new-lead-first-week',
    name: 'New lead — first week',
    description: 'For a fresh Findle lead who asked for project details. Qualify gently: city, home type and beds, budget, timeline — one question at a time.',
    trigger: 'new_lead',
    steps: [
      S(0, 'call', 'Intro call', 'Hi {{first_name|there}}, thanks for your interest in {{project|new-build homes}} in {{city|your area}}. Quick intro call: which city are you focused on, and what home type and bedrooms work for you?'),
      S(1, 'whatsapp', 'Shortlist offer (draft)', 'Hi {{first_name|there}}, I can send a shortlist matched to your budget and timeline. What budget range should I stay inside? Reply here and I will send verified options only.'),
      S(3, 'email', 'Matched projects email (draft)', 'Hi {{first_name|there}}, here are projects in {{city|your area}} that fit what you shared, with verified pricing and deposit details from Findle. Want floor plans for any of them?'),
      S(5, 'call', 'Timeline check', 'Hi {{first_name|there}}, checking in — what is your timeline to buy, and is this a first home, a move, or an investment? That helps me filter properly.'),
      S(7, 'text', 'Keep or close (draft)', 'Hi {{first_name|there}}, should I keep sending new matches in {{city|your area}}, or pause for now? Either is fine — just reply.'),
    ],
  },
  {
    id: 'launch-interest',
    name: 'Launch interest — early access',
    description: 'For a lead who registered for a specific launch. Verified details only; never quote a price or date that is not on the Findle record.',
    trigger: 'launch_registration',
    steps: [
      S(0, 'call', 'Confirm registration', 'Hi {{first_name|there}}, you registered for {{project|this launch}} in {{city|the GTA}}. Which layouts are you considering, and what budget should I plan around?'),
      S(2, 'email', 'Verified details (draft)', 'Hi {{first_name|there}}, here is what is verified so far for {{project|this project}} — pricing basis, deposit structure and occupancy as published. Anything not published yet is marked as such, never guessed.'),
      S(4, 'whatsapp', 'Appointment offer (draft)', 'Hi {{first_name|there}}, want me to book a sales-centre visit or a call to walk through {{project|the project}} plans? Tell me a time that suits you.'),
      S(7, 'call', 'Decision check', 'Hi {{first_name|there}}, where are you at with {{project|this launch}} — still keen, comparing options, or pausing? I can compare it against nearby projects on verified numbers.'),
    ],
  },
  {
    id: 'no-reply-nurture',
    name: 'No reply yet — gentle nurture',
    description: 'For a consented lead who has not replied. Low pressure, clear opt-out in every step, stops the moment they answer or opt out.',
    trigger: 'no_reply',
    steps: [
      S(2, 'text', 'Soft bump (draft)', 'Hi {{first_name|there}}, just floating this up — still looking in {{city|your area}}? Reply STOP and I will close the loop.'),
      S(7, 'email', 'Fresh matches (draft)', 'Hi {{first_name|there}}, a few new projects launched in {{city|your area}} since you enquired. Want a short, verified shortlist? Reply and I will send it.'),
      S(14, 'call', 'One call attempt', 'One call attempt for {{first_name|this lead}}: confirm city, budget and timeline, or agree to pause. If they ask to stop, mark do-not-contact immediately.'),
      S(30, 'email', 'Pause or continue (draft)', 'Hi {{first_name|there}}, I do not want to crowd your inbox. Should I keep you on new-launch alerts for {{city|your area}}, or pause them? One-word reply is fine.'),
    ],
  },
  {
    id: 'visit-follow-up',
    name: 'After a visit / call',
    description: 'After a sales-centre visit or a substantive call. Recap, answer open questions with verified facts, agree the next step.',
    trigger: 'visit_completed',
    steps: [
      S(0, 'email', 'Recap (draft)', 'Hi {{first_name|there}}, thanks for your time today. Recap of {{project|the project}} and the questions you raised — verified details are linked from Findle. Anything I missed?'),
      S(2, 'call', 'Open questions', 'Hi {{first_name|there}}, following up on your questions from our visit. I have checked the verified record — happy to walk through deposit timing and next steps.'),
      S(5, 'whatsapp', 'Comparison offer (draft)', 'Hi {{first_name|there}}, want a side-by-side of {{project|this project}} against the other option you mentioned? I will use verified pricing and deposits only.'),
      S(10, 'call', 'Next-step decision', 'Hi {{first_name|there}}, what would help you decide — a finance check, another visit, or more time? No pressure either way.'),
    ],
  },
  {
    id: 'price-incentive-watcher',
    name: 'Price / incentive watcher',
    description: 'For a lead watching one project. Only message when the verified record actually changes — never invent an incentive or a deadline.',
    trigger: 'project_watch',
    steps: [
      S(1, 'email', 'Watch confirmed (draft)', 'Hi {{first_name|there}}, you are watching {{project|this project}} in {{city|the GTA}}. I will only reach out when verified pricing, incentives or availability on the record change.'),
      S(14, 'call', 'Fortnight check', 'Check the verified record for {{project|the watched project}} first. Only call {{first_name|the lead}} if something real changed; otherwise log no-change and wait.'),
      S(30, 'email', 'Monthly verified update (draft)', 'Hi {{first_name|there}}, monthly check on {{project|your watched project}}: current verified status and pricing basis from Findle. Want me to keep watching, or widen the search?'),
      S(60, 'call', 'Still watching?', 'Hi {{first_name|there}}, still watching {{project|this project}}, or should I look at fresh options in {{city|your area}}?'),
    ],
  },
  {
    id: 'long-nurture',
    name: 'Long nurture — 90 days',
    description: 'For a consented lead with a longer timeline. Monthly value, no hype, easy exit. Finance questions route to a consented mortgage introduction.',
    trigger: 'long_timeline',
    steps: [
      S(7, 'email', 'Deposit timeline guide (draft)', 'Hi {{first_name|there}}, a short guide on how pre-construction deposits are staged, and how that differs from a mortgage down payment. Useful while you plan.'),
      S(30, 'email', 'City roundup (draft)', 'Hi {{first_name|there}}, this month in {{city|your area}}: new launches and verified price moves. Every figure links to its Findle record.'),
      S(60, 'call', 'Timeline refresh', 'Hi {{first_name|there}}, has your timeline moved at all? If financing questions are open, I can arrange a consented introduction to a mortgage professional.'),
      S(90, 'text', 'Keep alerts? (draft)', 'Hi {{first_name|there}}, keep the {{city|area}} launch alerts coming, or pause? Reply PAUSE and I will stop.'),
    ],
  },
];

export function sequenceTemplateById(id: string): SequenceTemplate | null {
  return SEQUENCE_TEMPLATES.find((t) => t.id === id) || null;
}

/** Personalise suggested wording for preview. Same safe fallbacks as
 *  the CRM marketing merge fields; unknown fields render empty. */
export function personalizeSequenceText(
  text: string,
  vars: Record<string, string | null | undefined>,
): string {
  return (text || '').replace(/\{\{\s*(\w+)(?:\|([^}]*))?\}\}/g, (_m, key, fallback) => {
    const v = vars[key];
    if (v && String(v).trim()) return String(v);
    if (fallback != null) return fallback;
    return {
      first_name: 'there', name: 'there', city: 'your area', area: 'your area',
      project: 'this project', agent: 'your Findle expert', timeline: 'your timeline',
    }[key as string] || '';
  });
}

/** Copy a template into a create-sequence payload. INACTIVE by
 *  default: copying never activates follow-up or enrols anyone —
 *  the agent reviews, edits, then activates deliberately. */
export function templateToSequenceInput(
  template: SequenceTemplate,
  opts: { activate?: boolean } = {},
): SequenceInput {
  return {
    name: template.name,
    isActive: opts.activate === true,
    steps: template.steps.map((s) => ({
      dayOffset: s.dayOffset,
      channel: s.channel,
      suggestedText: s.suggestedText,
    })),
  };
}

export type SequenceGateResult = { allowed: boolean; reason: string };

/** The gate every template enrolment must pass. Mirrors the engine's
 *  consent rule and the CRM suppression rule; channel steps are
 *  always draft reminders, never sends. */
export function sequenceTemplateGate(input: {
  contactConsent: boolean | null | undefined;
  suppressed?: boolean;
}): SequenceGateResult {
  if (input.suppressed) {
    return { allowed: false, reason: 'Do-not-contact — this lead must never be enrolled or messaged.' };
  }
  if (input.contactConsent !== true) {
    return { allowed: false, reason: 'No service-contact consent on file — enrolment is blocked until consent is recorded.' };
  }
  return {
    allowed: true,
    reason: 'Consented. Due steps create reminder tasks only — nothing is sent for you.',
  };
}

/** Per-channel handling note shown beside every template step. */
export function channelGateNote(channel: SequenceChannel): string {
  switch (channel) {
    case 'call': return 'Call task — you dial.';
    case 'email': return 'Email draft reminder — you write and send.';
    case 'text': return 'Text draft reminder — you write and send.';
    case 'whatsapp': return 'WhatsApp draft reminder — supervised, 24-hour window; you send.';
  }
}
