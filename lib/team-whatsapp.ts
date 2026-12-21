/**
 * Findle Team WhatsApp Inbox — Phase 1 role + gate logic (preview).
 *
 * Pure functions mirroring the RLS in
 * supabase/migrations/20261215_team_whatsapp_phase1.sql and the CRM
 * contact scoping in lib/crm-phase6-engine.ts:
 * owner (Sam) all; broker (Nidhi) finance only; agent own assigned.
 *
 * One system, not two: the contact-first intake flow runs inside the
 * assigned conversation. Intake decides what gets said first;
 * assignment decides who owns the chat and who can see it.
 * Nothing here sends. Sends stay supervised draft-approve (Phase 5).
 */

export type WaRole = 'owner' | 'broker' | 'agent';
export type WaVertical = 'realty' | 'finance' | 'both';
export type WaStatus = 'unassigned' | 'open' | 'closed';
export type IntakeStage =
  | 'greeting' | 'capture' | 'consent' | 'qualify'
  | 'info' | 'draft_alert' | 'done';

export interface WaActor { userId: string; role: WaRole }

export interface WaConversation {
  id: string;
  waId: string;
  assignedAgentId: string | null;
  status: WaStatus;
  vertical: WaVertical;
  intakeStage: IntakeStage;
  consent: boolean;
  optedOut: boolean;
  isSpam: boolean;
  lastInboundAt: string | null;
}

export function canSeeConversation(actor: WaActor, c: WaConversation): boolean {
  if (actor.role === 'owner') return true;
  if (actor.role === 'broker') return c.vertical === 'finance' || c.vertical === 'both';
  if (actor.role === 'agent') {
    return c.vertical !== 'finance' && c.assignedAgentId === actor.userId;
  }
  return false;
}

export function visibleConversations(actor: WaActor, all: WaConversation[]): WaConversation[] {
  return all.filter((c) => canSeeConversation(actor, c));
}

/** 24-hour customer-service window from last inbound message. */
export function windowOpen(c: WaConversation, now = new Date()): boolean {
  if (!c.lastInboundAt) return false;
  return now.getTime() - new Date(c.lastInboundAt).getTime() < 24 * 60 * 60 * 1000;
}

export type ComposeGate =
  | { allowed: true; mode: 'free_text' }
  | { allowed: true; mode: 'template_only' }
  | { allowed: false; reason: 'opted_out' | 'spam' | 'no_access' };

/**
 * Gates that do not move: STOP/opt-out blocks compose, spam is silent,
 * closed 24h window = approved template only. Even when allowed, the
 * reply is a draft a human approves — never an auto-send.
 */
export function composeGate(actor: WaActor, c: WaConversation, now = new Date()): ComposeGate {
  if (!canSeeConversation(actor, c)) return { allowed: false, reason: 'no_access' };
  if (c.optedOut) return { allowed: false, reason: 'opted_out' };
  if (c.isSpam) return { allowed: false, reason: 'spam' };
  return windowOpen(c, now)
    ? { allowed: true, mode: 'free_text' }
    : { allowed: true, mode: 'template_only' };
}

/**
 * Contact-first intake, merged into the assigned chat. Info/listings
 * are only reachable after capture + consent + qualify; refuse or
 * has-agent parks at draft_alert (draft + alert to Sam, no info).
 */
export function nextIntakeStage(
  c: WaConversation,
  event: 'greeted' | 'captured' | 'consented' | 'qualified' | 'refused' | 'has_agent',
): IntakeStage {
  if (event === 'refused' || event === 'has_agent') return 'draft_alert';
  switch (c.intakeStage) {
    case 'greeting': return event === 'greeted' ? 'capture' : c.intakeStage;
    case 'capture': return event === 'captured' ? 'consent' : c.intakeStage;
    case 'consent': return event === 'consented' && c.consent ? 'qualify' : c.intakeStage;
    case 'qualify': return event === 'qualified' ? 'info' : c.intakeStage;
    case 'info': return 'done';
    default: return c.intakeStage;
  }
}

/** Dry-run assignment on sample chats: manual owner assignment only.
 *  Round-robin is Sam's open decision — not implemented in Phase 1. */
export function assignConversation(
  actor: WaActor, c: WaConversation, agentId: string,
): WaConversation {
  if (actor.role !== 'owner') throw new Error('Only the owner assigns chats in Phase 1.');
  return { ...c, assignedAgentId: agentId, status: 'open' };
}

/* Phase 2 UI helpers (preview, sample data only) */
export type WaFilter = 'all' | 'mine' | 'unassigned';
export function filterConversations(actor: WaActor, all: WaConversation[], f: WaFilter, q = ''): WaConversation[] {
  const needle = q.trim().toLowerCase();
  return visibleConversations(actor, all).filter((c) =>
    (f === 'all' || (f === 'mine' ? c.assignedAgentId === actor.userId : !c.assignedAgentId)) &&
    (!needle || c.waId.toLowerCase().includes(needle)));
}
export interface ResponseStat { agentId: string; chats: number; avgFirstResponseMins: number | null }
export function responseStats(rows: { assignedAgentId: string | null; firstResponseMins: number | null }[]): ResponseStat[] {
  const by = new Map<string, number[]>();
  for (const r of rows) if (r.assignedAgentId) {
    const a = by.get(r.assignedAgentId) || []; if (r.firstResponseMins != null) a.push(r.firstResponseMins); by.set(r.assignedAgentId, a);
  }
  return [...by.entries()].map(([agentId, mins]) => ({
    agentId, chats: rows.filter((r) => r.assignedAgentId === agentId).length,
    avgFirstResponseMins: mins.length ? Math.round(mins.reduce((x, y) => x + y, 0) / mins.length) : null,
  })).sort((a, b) => (a.avgFirstResponseMins ?? 9999) - (b.avgFirstResponseMins ?? 9999));
}
/** Deterministic preview draft — fills compose only, human approves/sends. */
export function aiDraft(c: WaConversation, name: string): string {
  if (c.optedOut || c.isSpam) return '';
  const first = name.split(' ')[0] || 'there';
  switch (c.intakeStage) {
    case 'greeting': return `Hi ${first}, thanks for messaging Findle. May I have your name and best number so I can help properly?`;
    case 'capture': return `Thanks ${first}. Could you confirm this is the best number, and may we message you here about homes?`;
    case 'consent': return `Thanks ${first}. With your permission, I'll share options that fit. What area and budget should I focus on?`;
    case 'qualify': return `Got it, ${first}. A couple of quick questions on beds and timeline, then I'll send matching options.`;
    default: return `Hi ${first}, following up on your Findle enquiry — would you like the latest options that match?`;
  }
}
