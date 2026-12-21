import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  assignmentNotification, canEditContact, duplicateGroups, freshnessLabel,
  freshnessState, isActiveTeamRole, mergePreview, sanitizeScorePoints,
  taskDueNotification, validateContactEdit, validateTeamChange,
  validateTeamInvite, validateWaitlist, SCORING_SETTINGS_STATUS,
} from '../lib/crm-workspace';
import { DEFAULT_SCORE_POINTS } from '../lib/crm-phase2';

describe('contact edit', () => {
  it('validates and mirrors contact+lead fields', () => {
    const v = validateContactEdit({ name: ' A B ', email: 'A@B.com', phone: '+1 905 555 0100', areas: 'Brampton, Caledon', budgetMax: '900,000', timeframe: '3 months', contactType: 'buyer' });
    expect(v.ok).toBe(true);
    if (v.ok) {
      expect(v.edit.contact.emails).toEqual(['a@b.com']);
      expect(v.edit.contact.phones).toEqual(['9055550100']);
      expect(v.edit.contact.budget_max_cents).toBe(90_000_000);
      expect(v.edit.lead.full_name).toBe('A B');
      expect(v.edit.lead.areas).toBe('Brampton, Caledon');
    }
  });
  it('rejects bad email/phone/budget/empty name', () => {
    expect(validateContactEdit({ name: '' }).ok).toBe(false);
    expect(validateContactEdit({ name: 'A', email: 'nope' }).ok).toBe(false);
    expect(validateContactEdit({ name: 'A', phone: '123' }).ok).toBe(false);
    expect(validateContactEdit({ name: 'A', budgetMax: '-5' }).ok).toBe(true); // stripped to 5
    expect(validateContactEdit({ name: 'A', budgetMax: '999999999' }).ok).toBe(false);
  });
  it('role gate: owner any, agent own, broker finance', () => {
    const c = { owner_id: 'u1', vertical: 'realty' };
    expect(canEditContact({ role: 'owner', user_id: 'sam' }, c).ok).toBe(true);
    expect(canEditContact({ role: 'agent', user_id: 'u1' }, c).ok).toBe(true);
    expect(canEditContact({ role: 'agent', user_id: 'u2' }, c).ok).toBe(false);
    expect(canEditContact({ role: 'broker', user_id: 'n' }, c).ok).toBe(false);
    expect(canEditContact({ role: 'broker', user_id: 'n' }, { owner_id: null, vertical: 'finance' }).ok).toBe(true);
    expect(canEditContact({ role: 'deactivated', user_id: 'x' }, c).ok).toBe(false);
  });
});

describe('duplicates + merge preview (gated)', () => {
  const rows = [
    { id: 'c1', kind: 'contact' as const, name: 'Jo', email: 'jo@x.com', phone: null, stage: 'New', owner: null, createdAt: null, leadId: 'l1' },
    { id: 'l1', kind: 'lead' as const, name: 'Jo', email: 'jo@x.com', phone: null, stage: 'New', owner: null, createdAt: null },
    { id: 'c2', kind: 'contact' as const, name: 'Jo Other', email: 'jo@x.com', phone: '9055550100', stage: 'Qualified', owner: null, createdAt: null, leadId: null },
  ];
  it('contact+its own lead alone is not a duplicate; third record is', () => {
    expect(duplicateGroups(rows.slice(0, 2))).toEqual([]);
    const g = duplicateGroups(rows);
    expect(g[0].match).toBe('email');
    expect(g[0].rows).toHaveLength(3);
  });
  it('preview is gated and deletes nothing', () => {
    const p = mergePreview(rows, 'c2');
    expect(p.gated).toBe(true);
    expect(p.keep).toBe('c2');
    expect(p.wouldArchive).toHaveLength(2);
    expect(p.note).toContain('Nothing was merged');
  });
  it('route refuses merge execution', () => {
    const route = readFileSync('app/api/crm/workspace/route.ts', 'utf8');
    expect(route).toContain("b.action === 'merge_execute'");
    expect(route).toContain('Merge execution is gated');
  });
});

describe('team management', () => {
  it('invite validation + honest pending copy in route', () => {
    expect(validateTeamInvite({ email: 'bad' }).ok).toBe(false);
    expect(validateTeamInvite({ email: 'a@b.com', role: 'agent' })).toMatchObject({ ok: true, vertical: 'realty' });
    const route = readFileSync('app/api/crm/workspace/route.ts', 'utf8');
    expect(route).toContain('invite_pending');
    expect(route).toContain('No email was sent');
  });
  it('owner-only, no self-change, last owner protected, deactivate reversible role', () => {
    const sam = { role: 'owner', user_id: 'sam' };
    expect(validateTeamChange({ role: 'agent', user_id: 'a' }, { user_id: 'b', role: 'agent' }, { role: 'broker' }, 1).ok).toBe(false);
    expect(validateTeamChange(sam, { user_id: 'sam', role: 'owner' }, { deactivate: true }, 2).ok).toBe(false);
    expect(validateTeamChange(sam, { user_id: 'b', role: 'owner' }, { role: 'agent' }, 1).ok).toBe(false);
    expect(validateTeamChange(sam, { user_id: 'b', role: 'agent' }, { deactivate: true }, 1))
      .toEqual({ ok: true, patch: { role: 'deactivated' } });
    expect(isActiveTeamRole('deactivated')).toBe(false);
    expect(isActiveTeamRole('agent')).toBe(true);
  });
});

describe('notifications + sync + scoring + waitlist', () => {
  it('in-app only, deduped keys, never marked sent', () => {
    const a = assignmentNotification({ userId: 'u', leadId: 'l', leadName: 'Jo', at: '2026-12-15T23:00:00Z' });
    expect(a.channel).toBe('in_app'); expect(a.sent_at).toBeNull(); expect(a.status).toBe('unread');
    const t = taskDueNotification({ userId: 'u', taskId: 't1', title: 'Call', dueDate: '2026-12-15', overdue: true });
    expect(t.dedupe_key).toBe('task_due:t1:2026-12-15');
    expect(t.detail.title).toContain('overdue');
  });
  it('freshness labels/states honest', () => {
    const now = Date.parse('2026-12-15T23:00:00Z');
    expect(freshnessLabel(null, now)).toBe('No records yet');
    expect(freshnessLabel('2026-12-15T22:30:00Z', now)).toBe('30m ago');
    expect(freshnessState('2026-12-10T00:00:00Z', now)).toBe('stale');
    expect(freshnessState(null, now)).toBe('none');
  });
  it('scoring sanitize clamps; settings row is not marketing-active', () => {
    expect(SCORING_SETTINGS_STATUS).not.toBe('active');
    const p = sanitizeScorePoints({ vipOrCallback: 9999, bogus: 5 });
    expect(p.vipOrCallback).toBe(200);
    expect(p.timeframe0to3).toBe(DEFAULT_SCORE_POINTS.timeframe0to3);
  });
  it('waitlist validates, honeypot silent, route source-tagged no charge', () => {
    expect(validateWaitlist({ name: 'A', email: 'a@b.com', plan: 'agent-pro', contactConsent: true })).toMatchObject({ ok: true, spam: false, contactConsent: true, marketingConsent: false });
    // Phase 2: no consent ticked = rejected, never defaulted true.
    expect(validateWaitlist({ name: 'A', email: 'a@b.com', plan: 'agent-pro' }).ok).toBe(false);
    expect(validateWaitlist({ name: 'A', email: 'bad' }).ok).toBe(false);
    expect(validateWaitlist({ website: 'x' })).toMatchObject({ ok: true, spam: true });
    const route = readFileSync('app/api/pricing-waitlist/route.ts', 'utf8');
    expect(route).toContain("source: 'pricing_waitlist'");
    expect(route).not.toContain('stripe');
  });
});

describe('removals (Sam: not fixable -> remove, notify)', () => {
  it('legacy WhatsApp Instant surface removed, pointer only', () => {
    const page = readFileSync('app/crm/whatsapp-instant/page.tsx', 'utf8');
    expect(page).toContain('WhatsApp Instant was removed');
    expect(page).not.toContain('decideWaInstant');
    const shell = readFileSync('app/crm/CrmShell.tsx', 'utf8');
    expect(shell).not.toContain('whatsapp-instant');
    expect(shell).toContain('NotificationsBell');
  });
  it('settings no longer per-browser scoring', () => {
    const page = readFileSync('app/crm/settings/page.tsx', 'utf8');
    expect(page).toContain('server-side');
    expect(page).not.toContain('this browser only');
    expect(page).toContain('Add member');
  });
});
