/**
 * Findle Team WhatsApp Inbox — Phase 4 templates + quick replies (preview).
 *
 * Sam approved all 5 template wordings + 8 quick replies as drafted on
 * Dec 15, 2026. Approval is WORDING only: nothing has been submitted to
 * Meta and nothing sends. Meta submission is a separate named go;
 * live sending is Phase 5, supervised, consented contacts only.
 *
 * Gates that do not move: STOP/opt-out blocks everything, spam is
 * silent, closed 24-hour window = approved template only, open window
 * = quick replies into compose for human edit/approval. Marketing
 * templates require consent. No finance template (Nidhi naming call
 * still Sam's). Reactivation is Findle-only, never Sam's name.
 */
import { composeGate, type WaActor, type WaConversation } from './team-whatsapp';

export type WaTemplateCategory = 'utility' | 'marketing';

export interface WaTemplate {
  /** Meta template name (not yet submitted). */
  name: string;
  label: string;
  category: WaTemplateCategory;
  /** Exact wording Sam approved Dec 15, 2026. {{1}}, {{2}}… variables. */
  body: string;
  variables: string[];
  consentRequired: boolean;
  status: 'submitted_pending_meta' | 'meta_approved_existing';
}

export const WA_TEMPLATES: WaTemplate[] = [
  {
    name: 'findle_followup_inquiry', label: 'Follow-up on inquiry', category: 'marketing',
    body: "Hi {{1}}, thanks for your interest in {{2}} on Findle. Reply here and our team will share the latest prices, deposits and incentives. Prices and incentives are subject to change — confirm with the builder.",
    variables: ['First name', 'Project / city'], consentRequired: true,
    status: 'submitted_pending_meta',
  },
  {
    name: 'findle_appointment_reminder', label: 'Appointment reminder', category: 'utility',
    body: "Hi {{1}}, a reminder from Findle about your {{2}} on {{3}}. Reply here if you need to reschedule.",
    variables: ['First name', 'Call / showing', 'Date + time'], consentRequired: false,
    status: 'submitted_pending_meta',
  },
  {
    name: 'findle_next_step_reminder', label: 'Next-step reminder', category: 'marketing',
    body: "Hi {{1}}, Findle here — the next step on {{2}} is {{3}}. Reply here when you're ready and our team will help you finish it.",
    variables: ['First name', 'Project', 'Next step'], consentRequired: true,
    status: 'submitted_pending_meta',
  },
  {
    name: 'findle_price_update', label: 'Price update', category: 'marketing',
    body: "Hi {{1}}, {{2}} just updated pricing/incentives on Findle. Reply UPDATE and our team will send the current details. Prices and incentives are subject to change — confirm with the builder. Reply STOP to opt out.",
    variables: ['First name', 'Project'], consentRequired: true,
    status: 'submitted_pending_meta',
  },
  {
    name: 'findle_reactivation', label: 'Reactivation (Findle only)', category: 'marketing',
    // Sam Dec 15: keep existing Meta-approved template as-is (2 vars + buttons on Meta side).
    body: "Hi {{1}}, this is Findle. You had reached out about {{2}}. Quick update: rates have come down, prices have softened, and a few options that fit your budget just opened up. Want us to send you the top picks? Just tap below.",
    variables: ['First name', 'Project / interest'], consentRequired: true,
    status: 'meta_approved_existing',
  },
];

export interface WaQuickReply { id: string; label: string; body: string }

/** Inside the 24-hour window only. Inserted into compose; human edits
 *  and taps send. No quick reply for STOP (blocked) or spam (silent). */
export const WA_QUICK_REPLIES: WaQuickReply[] = [
  { id: 'greeting_capture', label: 'Greeting / capture', body: 'Hi, thanks for messaging Findle. May I have your name and the best number to reach you?' },
  { id: 'consent', label: 'Consent', body: "Thanks, {{name}}. Is it okay for the Findle team to message you here about homes matching what you're looking for?" },
  { id: 'qualify', label: 'Qualify', body: "Which city are you looking in, what's your budget range, and how many bedrooms?" },
  { id: 'info_gate', label: 'Info gate', body: "Happy to share full details — first your name, best number, and your okay to message you here, then I'll send everything." },
  { id: 'has_agent', label: 'Has own agent', body: 'No problem at all — thanks for letting us know. Wishing you the best with your search.' },
  { id: 'showing_times', label: 'Showing times', body: "What days and times work best for you? We'll confirm once it's booked." },
  { id: 'price_disclaimer', label: 'Price disclaimer', body: 'Prices and incentives are subject to change. Confirm with the builder before buying.' },
  { id: 'polite_close', label: 'Polite close', body: "Thanks for your time. Message us here anytime you'd like updated options." },
];

/** Fill {{1}}, {{2}}… for preview. Unfilled variables stay visible and
 *  are reported so a half-filled template can never look send-ready. */
export function fillTemplate(t: WaTemplate, values: string[]): { text: string; missing: string[] } {
  const missing: string[] = [];
  const text = t.body.replace(/\{\{(\d+)\}\}/g, (m, n: string) => {
    const v = (values[Number(n) - 1] || '').trim();
    if (!v) { missing.push(t.variables[Number(n) - 1] || m); return m; }
    return v;
  });
  return { text, missing };
}

export function fillQuickReply(q: WaQuickReply, name: string): string {
  const first = name.split(' ')[0] || 'there';
  return q.body.replace(/\{\{name\}\}/g, first);
}

/**
 * What the compose area may offer for this chat. STOP/spam/no-access:
 * nothing. Closed window: the 5 approved templates only (marketing
 * ones only with consent). Open window: quick replies only.
 */
export function composeOptions(actor: WaActor, c: WaConversation, now = new Date()): {
  templates: WaTemplate[]; quickReplies: WaQuickReply[];
} {
  const gate = composeGate(actor, c, now);
  if (!gate.allowed) return { templates: [], quickReplies: [] };
  if (gate.mode === 'template_only') {
    return {
      templates: WA_TEMPLATES.filter((t) => !t.consentRequired || c.consent),
      quickReplies: [],
    };
  }
  return { templates: [], quickReplies: WA_QUICK_REPLIES };
}
