// lib/crm-notes.ts — Findle CRM Release 2: notes parsers + stage map.
//
// The Release 1 CRM stored next action / agent / task / budget / areas /
// financing / requested action / campaign as labelled lines inside the
// `notes` text field. Migration 006_crm_release_2.sql added dedicated
// columns and the one-off backfill copied the values out. These parsers
// are the READ FALLBACK for rows whose values never left `notes`, and the
// single source of truth for both the CRM page and the tests — the Python
// backfill (crm-release-2/backfill.py) mirrors these regexes exactly.
// All new writes go to the columns, never back into notes.

export const STAGES = [
  'New',
  'Contact requested',
  'Contacted',
  'Consultation scheduled',
  'Qualified',
  'Actively searching',
  'Offer preparation',
  'Under contract',
  'Closed',
  'Nurture',
] as const;

export type Stage = (typeof STAGES)[number];

/** The pipeline stage a lead belongs to — unset/blank means New. */
export function stageOf(stage: string | null | undefined): string {
  return stage || 'New';
}

/** Group leads into one bucket per stage (plus a bucket per unknown stage
 *  value, so no lead is ever dropped from the board). */
export function groupByStage<T extends { stage: string | null | undefined }>(
  leads: T[],
): Record<string, T[]> {
  const out: Record<string, T[]> = {};
  for (const s of STAGES) out[s] = [];
  for (const lead of leads) {
    const s = stageOf(lead.stage);
    if (!out[s]) out[s] = [];
    out[s].push(lead);
  }
  return out;
}

// --- Next-action parsing (Release 1 legacy format, read fallback) -------
// Stored as a dated line inside `notes`:
//   [2026-11-05] Next: Call to confirm budget — by 2026-11-07
// Last matching line wins.
export function parseNextAction(notes: string | null): { action: string; due: string } {
  if (!notes) return { action: '', due: '' };
  const matches = [...notes.matchAll(/Next:\s*(.+?)(?:\s*[—–-]\s*by\s*(\d{4}-\d{2}-\d{2}))?\s*$/gm)];
  if (matches.length === 0) return { action: '', due: '' };
  const last = matches[matches.length - 1];
  return { action: (last[1] || '').trim(), due: last[2] || '' };
}

// --- Structured lead-record fields (Release 1 legacy format) ------------
// Stored as labelled lines inside `notes`, e.g. `Budget: $800K`.
export function parseField(notes: string | null, label: string): string {
  if (!notes) return '';
  const m = notes.match(new RegExp(`^${label}:\\s*(.+)$`, 'm'));
  return m ? m[1].trim() : '';
}

export function parseTask(notes: string | null): string {
  if (!notes) return '';
  const m = notes.match(/^\[Task\]\s*(.+)$/m);
  return m ? m[1].trim() : '';
}

// --- Column-first reads (Release 2) --------------------------------------
// Prefer the dedicated column; fall back to the legacy notes line so rows
// whose values never left `notes` still display correctly.
export type LeadRecord = {
  notes: string | null;
  next_action?: string | null;
  next_action_due?: string | null;
  assigned_agent?: string | null;
  follow_up_task?: string | null;
  budget?: string | null;
  areas?: string | null;
  financing?: string | null;
  requested_action?: string | null;
  campaign?: string | null;
};

export function fieldValue(
  lead: LeadRecord,
  col: 'assigned_agent' | 'budget' | 'areas' | 'financing' | 'requested_action' | 'campaign',
  label: string,
): string {
  const v = lead[col];
  if (v) return String(v);
  return parseField(lead.notes, label);
}

export function nextValue(lead: LeadRecord): { action: string; due: string } {
  const parsed = parseNextAction(lead.notes);
  return {
    action: lead.next_action || parsed.action,
    due: lead.next_action_due || parsed.due,
  };
}

export function taskValue(lead: LeadRecord): string {
  return lead.follow_up_task || parseTask(lead.notes);
}

// --- Reminder selection (Release 2, mirrored by crm_reminder.py) ---------
// A lead is due for a follow-up reminder when it has a next-action due
// date on or before `today` and is not Closed (stage or status). The
// reminder lists at most REMINDER_CAP items, oldest due first.
export const REMINDER_CAP = 50;

export type DueLead = {
  next_action_due: string | null;
  stage: string | null;
  status: string | null;
};

export function isDueForReminder(lead: DueLead, today: string): boolean {
  if (!lead.next_action_due) return false;
  if (lead.next_action_due > today) return false;
  if (lead.stage === 'Closed' || lead.status === 'Closed') return false;
  return true;
}

export function selectDueLeads<T extends DueLead>(leads: T[], today: string): T[] {
  return leads
    .filter((l) => isDueForReminder(l, today))
    .sort((a, b) => (a.next_action_due || '').localeCompare(b.next_action_due || ''))
    .slice(0, REMINDER_CAP);
}
