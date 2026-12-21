// lib/app-shell.ts — Findle app shell v1 (mobile-web-first, 2026-11-26).
//
// Shared helpers for the /app shell + the agent queue API. Pure helpers
// (phone / greeting / reason labels) are imported by the queue screen;
// resolveAppCaller() + buildQueuePayload() serve /api/agent/queue.
//
// Tenancy + consent (never weaken):
//   * The caller's agent profile is resolved server-side from their JWT
//     (their active agent_profiles row). agent_id is NEVER trusted from
//     a request body or query string.
//   * Admin (Sam/HQ, app_metadata.role === 'admin') sees all leads;
//     an agent sees only rows whose agent_id is their own profile.
//     RLS (agent_read_leads) enforces the same tenancy a second time
//     because reads go through the caller's authed client.
//   * Only leads with service-contact consent (contact_consent = true)
//     are ever returned. Imported contacts with consent FALSE never
//     surface to agents. The filter is applied in the DB query in the
//     route, not in the UI.

import { authedClient, isAdmin } from './supabase';
import {
  buildTouchIndex,
  followUpHealth,
  torontoDateOf,
  type DashLead,
  type HealthRow,
  type TouchIndex,
} from './crm-dashboard';
import { torontoToday } from './deals';

export type { DashLead, HealthRow, TouchIndex } from './crm-dashboard';

export type AppScope = 'admin' | 'agent';

/** A queue lead as the API returns it — contact fields only, no notes. */
export type QueueLead = {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  target_property: string | null;
  buyer_type: string | null;
  status: string | null;
  source: string | null;
  stage: string | null;
  next_action: string | null;
  next_action_due: string | null;
  agent_id: string | null;
  created_at: string;
};

export type QueueRow = {
  lead: QueueLead;
  daysWaiting: number;
  reason: HealthRow['reason'];
  nextDue: string;
};

export type QueuePayload = {
  scope: AppScope;
  /** The Start-here call list, worst first (same order as the CRM). */
  queue: QueueRow[];
  total: number;
  generatedAt: string;
};

// --- Contact actions (same as the CRM Start-here cards) ------------------
// Each action only OPENS its channel (dialer / WhatsApp / texting / mail
// app); nothing is sent from the shell. A button renders only when the
// lead actually has the underlying phone / email on file.

/** Normalize a stored lead phone to international digits for tel: / wa.me.
 *  Stored numbers are mostly North American; a bare 10-digit number gets
 *  the +1 country code. */
export function phoneDigits(phone: string | null | undefined): string {
  const d = (phone || '').replace(/\D/g, '');
  if (d.length === 10) return `1${d}`;
  return d;
}

/** The Findle greeting prefilled on a fresh WhatsApp chat with a lead. */
export function whatsappGreeting(lead: {
  full_name: string | null;
  target_property?: string | null;
}): string {
  const firstName = (lead.full_name || '').split(' ')[0];
  return (
    `Hi${firstName ? ` ${firstName}` : ''}, Findle here — following up on your enquiry` +
    `${lead.target_property ? ` about ${lead.target_property}` : ''}. How can we help?`
  );
}

export function whatsappHref(lead: {
  full_name: string | null;
  phone: string | null | undefined;
  target_property?: string | null;
}): string {
  return `https://wa.me/${phoneDigits(lead.phone)}?text=${encodeURIComponent(
    whatsappGreeting(lead),
  )}`;
}

/** Short badge label for a follow-up-health reason. */
export function reasonLabel(reason: HealthRow['reason']): string {
  switch (reason) {
    case 'Follow-up overdue':
      return 'Overdue';
    case 'No contact yet':
      return 'Never contacted';
    case 'No next action':
      return 'No next step';
    case 'Awaiting follow-up':
      return 'Follow-up';
    default:
      return reason;
  }
}

// --- Server-side caller resolution (API routes only) ---------------------

export type AppCaller =
  | {
      sb: ReturnType<typeof authedClient>;
      userId: string;
      scope: AppScope;
      /** The caller's own agent profile id; null for admin (sees all). */
      profileId: string | null;
    }
  | { error: string; status: number };

/**
 * Resolve the /app caller from the request's Bearer token. Admins pass
 * through with scope 'admin'; anyone else needs an ACTIVE agent profile
 * (pending / suspended profiles get 403 — they cannot work the queue).
 */
export async function resolveAppCaller(req: Request): Promise<AppCaller> {
  const authHeader = req.headers.get('authorization');
  if (!authHeader) return { error: 'Missing Authorization header.', status: 401 };
  const sb = authedClient(req);
  const { data, error } = await sb.auth.getUser();
  if (error || !data?.user) return { error: 'Invalid or expired session.', status: 401 };
  if (isAdmin(data.user)) {
    return { sb, userId: data.user.id, scope: 'admin', profileId: null };
  }
  const { data: profile } = await sb
    .from('agent_profiles')
    .select('id, status')
    .eq('user_id', data.user.id)
    .maybeSingle();
  if (!profile || (profile as { status: string }).status !== 'active') {
    return { error: 'An active agent profile is required.', status: 403 };
  }
  return {
    sb,
    userId: data.user.id,
    scope: 'agent',
    profileId: (profile as { id: string }).id,
  };
}

// --- Queue payload (pure: unit-tested in tests/app-shell.test.ts) ---------

/** Columns the queue reads — includes `notes` only so followUpHealth's
 *  legacy next-action fallback sees the same rows the CRM sees; notes are
 *  stripped from the payload before it leaves the server. */
export const QUEUE_LEAD_COLUMNS =
  'id, full_name, email, phone, target_property, buyer_type, status, source, stage, notes, next_action, next_action_due, agent_id, created_at, contact_consent';

/** Shape the Start-here list from already-scoped, consented leads. */
export function buildQueuePayload(
  leads: DashLead[],
  touch: TouchIndex,
  today: string,
  scope: AppScope,
  limit = 10,
): QueuePayload {
  const rows = followUpHealth(leads, touch, today, limit);
  return {
    scope,
    queue: rows.map((row) => ({
      lead: stripLeadForQueue(row.lead),
      daysWaiting: row.daysWaiting,
      reason: row.reason,
      nextDue: row.nextDue,
    })),
    total: rows.length,
    generatedAt: new Date().toISOString(),
  };
}

function stripLeadForQueue(lead: DashLead): QueueLead {
  return {
    id: lead.id,
    full_name: lead.full_name,
    email: lead.email,
    phone: lead.phone ?? null,
    target_property: lead.target_property ?? null,
    buyer_type: (lead as { buyer_type?: string | null }).buyer_type ?? null,
    status: lead.status,
    source: lead.source,
    stage: lead.stage,
    next_action: (lead as { next_action?: string | null }).next_action ?? null,
    next_action_due: (lead as { next_action_due?: string | null }).next_action_due ?? null,
    agent_id: (lead as { agent_id?: string | null }).agent_id ?? null,
    created_at: lead.created_at,
  };
}

/** Re-exported so the route stays thin. */
export { buildTouchIndex, torontoToday, torontoDateOf };
