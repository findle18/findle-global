// CRM workspace fixes (Dec 15, 2026, Sam: "Fix all in crm deployment n
// tutorials" + "If it's not fixable notify me n remove"). Pure logic for
// contact edit validation, duplicate detection + merge preview (merge
// execution stays gated — no data is merged/deleted here), team
// management validation, in-app notifications, sync freshness, shared
// scoring points, and the pricing waitlist. No sends anywhere.
import { normEmail, normPhone } from './crm-unified';
import { DEFAULT_SCORE_POINTS, type ScorePoints } from './crm-phase2';

export const TEAM_ROLES = ['owner', 'agent', 'broker'] as const;
export const TEAM_VERTICALS = ['realty', 'finance', 'both'] as const;
export const DEACTIVATED_ROLE = 'deactivated';
export function isActiveTeamRole(role?: string | null): boolean {
  return (TEAM_ROLES as readonly string[]).includes(role || '');
}

// ---- 1. Contact edit -------------------------------------------------
export type ContactEditInput = {
  name?: string; email?: string; phone?: string; areas?: string;
  budgetMax?: string | number; timeframe?: string; contactType?: string;
};
export type ContactEdit = {
  contact: Record<string, unknown>; lead: Record<string, unknown>;
};
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export function validateContactEdit(input: ContactEditInput): { ok: true; edit: ContactEdit } | { ok: false; error: string } {
  const contact: Record<string, unknown> = {};
  const lead: Record<string, unknown> = {};
  const name = (input.name ?? '').trim();
  if (!name) return { ok: false, error: 'Name is required.' };
  if (name.length > 120) return { ok: false, error: 'Name is too long.' };
  contact.name = name; lead.full_name = name;
  const email = normEmail(input.email);
  if (email && !EMAIL_RE.test(email)) return { ok: false, error: 'Email looks invalid.' };
  contact.emails = email ? [email] : [];
  if (email) lead.email = email;
  const phoneRaw = (input.phone ?? '').trim();
  const phone = normPhone(phoneRaw);
  if (phoneRaw && phone.length < 10) return { ok: false, error: 'Phone needs at least 10 digits.' };
  contact.phones = phone ? [phone] : [];
  lead.phone = phone || null;
  const areas = (input.areas ?? '').split(',').map((a) => a.trim()).filter(Boolean).slice(0, 10);
  contact.areas = areas; lead.areas = areas.join(', ') || null;
  const budgetRaw = String(input.budgetMax ?? '').replace(/[^0-9.]/g, '');
  if (budgetRaw) {
    const dollars = Number(budgetRaw);
    if (!Number.isFinite(dollars) || dollars <= 0 || dollars > 100_000_000)
      return { ok: false, error: 'Budget must be a positive amount.' };
    contact.budget_max_cents = Math.round(dollars * 100);
    lead.budget = `Up to $${Math.round(dollars).toLocaleString('en-CA')}`;
  } else { contact.budget_max_cents = null; }
  const timeframe = (input.timeframe ?? '').trim().slice(0, 60);
  contact.timeframe = timeframe || null;
  const contactType = (input.contactType ?? '').trim().slice(0, 60);
  contact.contact_type = contactType || null;
  return { ok: true, edit: { contact, lead } };
}

// Who may edit a contact: owner any, agent own only, broker finance only.
export function canEditContact(
  member: { role: string; user_id?: string | null; email?: string | null },
  contact: { owner_id?: string | null; vertical?: string | null },
  lead?: { agent_id?: string | null; assigned_agent?: string | null } | null,
): { ok: boolean; error?: string } {
  if (member.role === 'owner') return { ok: true };
  if (member.role === 'broker')
    return contact.vertical === 'finance' || contact.vertical === 'both'
      ? { ok: true } : { ok: false, error: 'Broker can only edit finance contacts.' };
  if (member.role === 'agent') {
    const own = contact.owner_id === member.user_id
      || (lead && (lead.agent_id === member.user_id
        || normEmail(lead.assigned_agent) === normEmail(member.email)));
    return own ? { ok: true } : { ok: false, error: 'Agents can only edit their own contacts.' };
  }
  return { ok: false, error: 'Unknown team role.' };
}

// ---- 2. Duplicate detection + merge preview (execution gated) --------
export type DupRow = {
  id: string; kind: 'contact' | 'lead'; name: string | null;
  email: string | null; phone: string | null; stage: string | null;
  owner: string | null; createdAt: string | null; leadId?: string | null;
};
export type DupGroup = { key: string; match: 'email' | 'phone' | 'name'; rows: DupRow[] };
export function duplicateGroups(rows: DupRow[]): DupGroup[] {
  const by = new Map<string, DupGroup>();
  const add = (match: DupGroup['match'], value: string, row: DupRow) => {
    if (!value) return;
    const key = `${match}:${value}`;
    if (!by.has(key)) by.set(key, { key, match, rows: [] });
    const g = by.get(key)!;
    if (!g.rows.some((r) => r.kind === row.kind && r.id === row.id)) g.rows.push(row);
  };
  for (const r of rows) {
    add('email', normEmail(r.email), r);
    const p = normPhone(r.phone);
    add('phone', p.length >= 10 ? p : '', r);
    add('name', (r.name || '').trim().toLowerCase().replace(/\s+/g, ' '), r);
  }
  // A contact and its own lead row are the same record, not a duplicate:
  // drop groups whose rows are all one contact + its linked lead.
  const groups = [...by.values()].filter((g) => {
    if (g.rows.length < 2) return false;
    const contacts = g.rows.filter((r) => r.kind === 'contact');
    const leads = g.rows.filter((r) => r.kind === 'lead');
    if (contacts.length === 1 && leads.length === 1 && contacts[0].leadId === leads[0].id) return false;
    return true;
  });
  const rank = { email: 0, phone: 1, name: 2 } as const;
  return groups.sort((a, b) => rank[a.match] - rank[b.match] || b.rows.length - a.rows.length);
}

export function mergePreview(rows: DupRow[], keepId: string) {
  const keep = rows.find((r) => r.id === keepId) || rows[0];
  const drop = rows.filter((r) => r !== keep);
  const fill = (pick: (r: DupRow) => string | null) =>
    pick(keep) || drop.map(pick).find(Boolean) || null;
  return {
    keep: keep.id,
    wouldKeep: {
      name: fill((r) => r.name), email: fill((r) => r.email),
      phone: fill((r) => r.phone), stage: keep.stage, owner: fill((r) => r.owner),
    },
    wouldArchive: drop.map((r) => ({ id: r.id, kind: r.kind, name: r.name })),
    gated: true as const,
    note: 'Preview only — merge execution is gated. Nothing was merged, archived or deleted. Sam confirms merges case by case.',
  };
}

// ---- 3. Team management ----------------------------------------------
export function validateTeamInvite(input: { email?: string; role?: string; vertical?: string }):
  { ok: true; email: string; role: string; vertical: string } | { ok: false; error: string } {
  const email = normEmail(input.email);
  if (!EMAIL_RE.test(email)) return { ok: false, error: 'A valid email is required.' };
  const role = input.role || 'agent';
  if (!(TEAM_ROLES as readonly string[]).includes(role)) return { ok: false, error: 'Unknown role.' };
  const vertical = input.vertical || (role === 'broker' ? 'finance' : 'realty');
  if (!(TEAM_VERTICALS as readonly string[]).includes(vertical)) return { ok: false, error: 'Unknown vertical.' };
  return { ok: true, email, role, vertical };
}

export function validateTeamChange(
  actor: { role: string; user_id?: string | null },
  target: { user_id?: string | null; role: string },
  change: { role?: string; vertical?: string; deactivate?: boolean },
  ownerCount: number,
): { ok: true; patch: Record<string, string> } | { ok: false; error: string } {
  if (actor.role !== 'owner') return { ok: false, error: 'Team management is owner-only.' };
  if (target.user_id && target.user_id === actor.user_id)
    return { ok: false, error: 'You cannot change or deactivate your own owner account.' };
  const patch: Record<string, string> = {};
  if (change.deactivate) {
    if (target.role === 'owner' && ownerCount <= 1)
      return { ok: false, error: 'Cannot deactivate the last owner.' };
    patch.role = DEACTIVATED_ROLE;
    return { ok: true, patch };
  }
  if (change.role) {
    if (!(TEAM_ROLES as readonly string[]).includes(change.role))
      return { ok: false, error: 'Unknown role.' };
    if (target.role === 'owner' && change.role !== 'owner' && ownerCount <= 1)
      return { ok: false, error: 'Cannot demote the last owner.' };
    patch.role = change.role;
  }
  if (change.vertical) {
    if (!(TEAM_VERTICALS as readonly string[]).includes(change.vertical))
      return { ok: false, error: 'Unknown vertical.' };
    patch.vertical = change.vertical;
  }
  if (!Object.keys(patch).length) return { ok: false, error: 'Nothing to change.' };
  return { ok: true, patch };
}

// ---- 4. In-app notifications -----------------------------------------
export type NotificationRow = {
  user_id: string; kind: string; channel: 'in_app'; status: 'unread';
  contact_id: string | null; dedupe_key: string; sent_at: null;
  detail: Record<string, unknown>;
};
export function assignmentNotification(input: {
  userId: string; leadId?: string | null; contactId?: string | null;
  leadName?: string | null; assignedBy?: string | null; at: string;
}): NotificationRow {
  return {
    user_id: input.userId, kind: 'assignment', channel: 'in_app', status: 'unread',
    contact_id: input.contactId || null,
    dedupe_key: `assign:${input.leadId || input.contactId || 'x'}:${input.userId}:${input.at.slice(0, 16)}`,
    sent_at: null,
    detail: {
      title: `Lead assigned to you${input.leadName ? `: ${input.leadName}` : ''}`,
      by: input.assignedBy || null, href: '/crm/unified', at: input.at,
    },
  };
}
export function taskDueNotification(input: {
  userId: string; taskId: string; title: string; dueDate: string;
  contactId?: string | null; overdue: boolean;
}): NotificationRow {
  return {
    user_id: input.userId, kind: 'task_due', channel: 'in_app', status: 'unread',
    contact_id: input.contactId || null,
    dedupe_key: `task_due:${input.taskId}:${input.dueDate}`,
    sent_at: null,
    detail: {
      title: `${input.overdue ? 'Task overdue' : 'Task due'}: ${input.title}`,
      dueDate: input.dueDate, href: '/crm/tasks',
    },
  };
}

// ---- 5. Sync freshness ------------------------------------------------
export function freshnessLabel(iso: string | null | undefined, nowMs: number): string {
  if (!iso) return 'No records yet';
  const ms = nowMs - Date.parse(iso);
  if (!Number.isFinite(ms)) return 'Unknown';
  if (ms < 0) return 'Just now';
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}
export function freshnessState(iso: string | null | undefined, nowMs: number, staleHours = 26): 'fresh' | 'stale' | 'none' {
  if (!iso || !Number.isFinite(Date.parse(iso))) return 'none';
  return nowMs - Date.parse(iso) <= staleHours * 3600_000 ? 'fresh' : 'stale';
}

// ---- 6. Pricing waitlist ----------------------------------------------
export function validateWaitlist(input: { name?: unknown; email?: unknown; plan?: unknown; website?: unknown; contactConsent?: unknown; marketingConsent?: unknown }):
  { ok: true; spam: boolean; name: string; email: string; plan: string; contactConsent: boolean; marketingConsent: boolean } | { ok: false; error: string } {
  if (typeof input.website === 'string' && input.website.trim())
    return { ok: true, spam: true, name: '', email: '', plan: '', contactConsent: false, marketingConsent: false }; // honeypot: silent
  const name = typeof input.name === 'string' ? input.name.trim().slice(0, 120) : '';
  const email = normEmail(typeof input.email === 'string' ? input.email : '');
  const plan = input.plan === 'team-builder' ? 'team-builder' : 'agent-pro';
  // Phase 2 (Dec 20, 2026): separate unticked boxes — service contact
  // REQUIRED, marketing OPTIONAL. Consent is never defaulted true.
  const contactConsent = input.contactConsent === true;
  const marketingConsent = input.marketingConsent === true;
  if (!name) return { ok: false, error: 'Your name is required.' };
  if (!EMAIL_RE.test(email)) return { ok: false, error: 'A valid email is required.' };
  if (!contactConsent) return { ok: false, error: 'Please tick the required box so we may contact you about the waitlist.' };
  return { ok: true, spam: false, name, email, plan, contactConsent, marketingConsent };
}

// ---- 7. Shared scoring points -----------------------------------------
// Stored in the existing crm_mkt_settings table (payload jsonb) under
// name='crm_scoring_points', status='crm' — deliberately NOT 'active',
// because marketing automation reads the latest status='active' row as
// its config. No prod migration needed.
export const SCORING_SETTINGS_NAME = 'crm_scoring_points';
export const SCORING_SETTINGS_STATUS = 'crm';
export function sanitizeScorePoints(raw: unknown): ScorePoints {
  const out = { ...DEFAULT_SCORE_POINTS };
  if (raw && typeof raw === 'object') {
    for (const k of Object.keys(DEFAULT_SCORE_POINTS) as (keyof ScorePoints)[]) {
      const v = Number((raw as Record<string, unknown>)[k]);
      if (Number.isFinite(v)) out[k] = Math.max(-200, Math.min(200, Math.round(v)));
    }
  }
  return out;
}
