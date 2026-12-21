/**
 * Findle Team WhatsApp — Phase 3: contact-first intake merged inside
 * the assigned conversation (preview / dry-run only).
 *
 * One system: intake (lib/whatsapp-instant decideWaInstant) decides
 * what gets said first; team assignment decides who owns/sees the
 * chat. This module only SIMULATES inbound handling: it returns the
 * updated conversation, a draft for human approval, and an audit
 * entry. outboundSent is always 0 — nothing here can send, write to
 * production, or submit templates. Live enable is Phase 5 (Sam's go).
 */
import { decideWaInstant, type WaCaptured, type WaInstantDecision } from './whatsapp-instant';
import type { IntakeStage, WaActor, WaConversation } from './team-whatsapp';

export const INTAKE_STEPS: { stage: IntakeStage; label: string }[] = [
  { stage: 'greeting', label: 'Greeting' },
  { stage: 'capture', label: 'Name + number' },
  { stage: 'consent', label: 'Consent' },
  { stage: 'qualify', label: 'Qualify' },
  { stage: 'info', label: 'Listings / info' },
];
export function intakeStageLabel(s: IntakeStage): string {
  return INTAKE_STEPS.find((x) => x.stage === s)?.label
    || (s === 'draft_alert' ? 'Draft + alert Sam' : 'Done');
}

/** Unassigned triage queue: Sam (owner) only, spam never queues. */
export function triageQueue(actor: WaActor, all: WaConversation[]): WaConversation[] {
  if (actor.role !== 'owner') return [];
  return all.filter((c) => !c.assignedAgentId && !c.isSpam && !c.optedOut)
    .sort((a, b) => (a.lastInboundAt || '').localeCompare(b.lastInboundAt || ''));
}

export interface IntakeAudit {
  at: string; waId: string; stageFrom: IntakeStage; stageTo: IntakeStage;
  action: WaInstantDecision['action']; reason: string;
  infoAllowed: boolean; alertSam: boolean; outboundSent: 0; dryRun: true;
}
export interface IntakeSimResult {
  conversation: WaConversation; decision: WaInstantDecision;
  draft: string | null; alertSam: boolean; infoAllowed: boolean;
  outboundSent: 0; audit: IntakeAudit;
}

/**
 * Simulate one synthetic inbound message inside a conversation.
 * Gates unchanged: spam silent, STOP blocks + suppresses, refuse /
 * has-agent / closed 24h window -> draft + alert Sam, no info.
 * Listings/info only after capture + consent + qualify.
 */
export function simulateIntakeInbound(
  c: WaConversation, body: string,
  opts: { now?: number; captured?: WaCaptured; inboundAt?: string } = {},
): IntakeSimResult {
  const now = opts.now ?? Date.now();
  const inboundAt = opts.inboundAt ?? c.lastInboundAt ?? new Date(now).toISOString();
  const decision = decideWaInstant({
    body, waTimestamp: inboundAt, now,
    contact: null, consents: [], alreadyHandled: false,
    flow: {
      stage: c.intakeStage === 'greeting' ? 'greeting'
        : c.intakeStage === 'qualify' ? 'qualify'
        : c.intakeStage === 'info' ? 'info' : 'contact_capture',
      captured: { consent: c.consent, ...opts.captured },
    },
  });

  let next: WaConversation = { ...c, lastInboundAt: inboundAt };
  let alertSam = false;
  if (decision.action === 'silent') {
    next = { ...next, isSpam: true }; // silent: no reply, no alert, no queue
  } else if (decision.action === 'skip' && decision.suppress) {
    next = { ...next, optedOut: true, consent: false, intakeStage: 'done', status: 'closed' };
  } else if (decision.action === 'draft_alert') {
    // Refuse / has-agent / closed window: park, draft + alert, NO info.
    next = { ...next, intakeStage: 'draft_alert' };
    alertSam = true;
  } else if (decision.action === 'reply') {
    const cap = decision.captured;
    next = {
      ...next, consent: Boolean(cap.consent),
      intakeStage: decision.nextStage === 'info' ? 'info'
        : decision.nextStage === 'qualify' ? 'qualify'
        : cap.name && cap.phoneConfirmed ? 'consent' : 'capture',
    };
  }
  const infoAllowed = decision.infoAllowed && next.intakeStage === 'info';
  return {
    conversation: next, decision,
    draft: decision.action === 'silent' || decision.action === 'skip' ? null : decision.prompt,
    alertSam, infoAllowed, outboundSent: 0,
    audit: {
      at: new Date(now).toISOString(), waId: c.waId,
      stageFrom: c.intakeStage, stageTo: next.intakeStage,
      action: decision.action, reason: decision.reason,
      infoAllowed, alertSam, outboundSent: 0, dryRun: true,
    },
  };
}

/** Run a synthetic multi-message conversation; audit per step. */
export function runIntakeSimulation(
  start: WaConversation, bodies: string[], opts: { now?: number } = {},
): { conversation: WaConversation; audit: IntakeAudit[]; outboundSent: 0 } {
  let c = start; const audit: IntakeAudit[] = []; let captured: WaCaptured = {};
  for (const body of bodies) {
    const r = simulateIntakeInbound(c, body, { ...opts, captured });
    captured = { ...captured, ...r.decision.captured };
    c = r.conversation; audit.push(r.audit);
  }
  return { conversation: c, audit, outboundSent: 0 };
}
