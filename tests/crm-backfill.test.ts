// tests/crm-backfill.test.ts — Findle CRM Release 2: notes parsers,
// column-first reads, kanban stage map, reminder selection.
//
// The fixtures are the REAL notes shapes from the 12 live leads rows
// (2026-11-10): 6 synthetic contact-form test rows + Sam's 2 own test
// rows. No third-party client PII — every fixture is synthetic or Sam's
// own test data. The Python backfill (crm-release-2/backfill.py) mirrors
// these regexes exactly; this test pins the TypeScript side.
// Run with: npx vitest run tests/crm-backfill.test.ts
import { describe, it, expect } from 'vitest';
import {
  STAGES,
  stageOf,
  groupByStage,
  parseNextAction,
  parseField,
  parseTask,
  fieldValue,
  nextValue,
  taskValue,
  isDueForReminder,
  selectDueLeads,
  REMINDER_CAP,
} from '../lib/crm-notes';

// --- Real notes shapes (live leads rows, 2026-11-10) -----------------------
const SYNTHETIC_CALLBACK_NOTES =
  '[Request] Callback request from Contact Test Synthetic\n' +
  'Role: Buyer\n' +
  'Message: Synthetic contact-form test — please ignore.\n' +
  '[Task] Follow up: Callback request — Synthetic contact-form test — please ignore.\n' +
  'Consent: service=yes (talk_to_sam, 2026-11-07T18:47:52.366Z); marketing=no';

const SAM_MORTGAGE_NOTES =
  '[Request] Mortgage help request from sam — Wants: Mortgage introduction — Purchase (residential) — Nidhi Sharma, Mortgage Alliance (FSRA Brokerage Licence #10530). Forward contact details to nisharma@mortgagealliance.com.\n' +
  'Requested action: Mortgage introduction — Purchase (residential) — Nidhi Sharma, Mortgage Alliance (FSRA Brokerage Licence #10530). Forward contact details to nisharma@mortgagealliance.com.\n' +
  'Message: Mortgage introduction request — not a mortgage application and implies no approval.\n' +
  '[Task] Follow up: Mortgage help request — Mortgage introduction — Purchase (residential) — Nidhi Sharma, Mortgage Alliance (FSRA Brokerage Licence #10530). Forward contact details to nisharma@mortgagealliance.com.\n' +
  'Consent: service=yes (talk_to_sam, 2026-11-09T17:24:01.300Z); marketing=yes';

describe('parseNextAction (Release 1 legacy format)', () => {
  it('parses action + due date from a dated Next: line', () => {
    expect(parseNextAction('[2026-11-05] Next: Call to confirm budget — by 2026-11-07'))
      .toEqual({ action: 'Call to confirm budget', due: '2026-11-07' });
  });

  it('parses an action with no due date', () => {
    expect(parseNextAction('Next: Call soon')).toEqual({ action: 'Call soon', due: '' });
  });

  it('last Next: line wins', () => {
    const notes = '[2026-11-01] Next: First call — by 2026-11-02\n[2026-11-03] Next: Second call — by 2026-11-04';
    expect(parseNextAction(notes)).toEqual({ action: 'Second call', due: '2026-11-04' });
  });

  it('returns empty when there is no Next: line', () => {
    expect(parseNextAction(SYNTHETIC_CALLBACK_NOTES)).toEqual({ action: '', due: '' });
    expect(parseNextAction(null)).toEqual({ action: '', due: '' });
  });
});

describe('parseField / parseTask (real live shapes)', () => {
  it('reads the [Task] line from the 6 synthetic callback rows', () => {
    expect(parseTask(SYNTHETIC_CALLBACK_NOTES)).toBe(
      'Follow up: Callback request — Synthetic contact-form test — please ignore.',
    );
    expect(parseField(SYNTHETIC_CALLBACK_NOTES, 'Requested action')).toBe('');
  });

  it('reads Requested action + [Task] from Sam’s mortgage test row', () => {
    expect(parseField(SAM_MORTGAGE_NOTES, 'Requested action')).toBe(
      'Mortgage introduction — Purchase (residential) — Nidhi Sharma, Mortgage Alliance (FSRA Brokerage Licence #10530). Forward contact details to nisharma@mortgagealliance.com.',
    );
    expect(parseTask(SAM_MORTGAGE_NOTES)).toBe(
      'Follow up: Mortgage help request — Mortgage introduction — Purchase (residential) — Nidhi Sharma, Mortgage Alliance (FSRA Brokerage Licence #10530). Forward contact details to nisharma@mortgagealliance.com.',
    );
  });

  it('returns empty for labels that are absent', () => {
    expect(parseField(SYNTHETIC_CALLBACK_NOTES, 'Budget')).toBe('');
    expect(parseField(SYNTHETIC_CALLBACK_NOTES, 'Agent')).toBe('');
    expect(parseField(null, 'Budget')).toBe('');
    expect(parseTask(null)).toBe('');
  });
});

describe('column-first reads (Release 2)', () => {
  it('prefers the column over a stale notes line', () => {
    const lead = {
      notes: '[2026-11-05] Next: Old action — by 2026-11-06',
      next_action: 'New action',
      next_action_due: '2026-11-12',
      follow_up_task: null,
      assigned_agent: 'Sam',
    };
    expect(nextValue(lead)).toEqual({ action: 'New action', due: '2026-11-12' });
    expect(fieldValue(lead, 'assigned_agent', 'Agent')).toBe('Sam');
  });

  it('falls back to the notes line when the column is empty', () => {
    const lead = {
      notes: SAM_MORTGAGE_NOTES,
      next_action: null,
      next_action_due: null,
      follow_up_task: null,
      assigned_agent: null,
      requested_action: null,
    };
    expect(nextValue(lead)).toEqual({ action: '', due: '' });
    expect(taskValue(lead)).toContain('Follow up: Mortgage help request');
    expect(fieldValue(lead, 'requested_action', 'Requested action')).toContain(
      'Mortgage introduction',
    );
  });
});

describe('kanban stage map', () => {
  it('has exactly the 10 pipeline stages, New first, Closed present', () => {
    expect(STAGES).toHaveLength(10);
    expect(STAGES[0]).toBe('New');
    expect(STAGES).toContain('Closed');
    expect(new Set(STAGES).size).toBe(10);
  });

  it('stageOf maps null/blank to New', () => {
    expect(stageOf(null)).toBe('New');
    expect(stageOf(undefined)).toBe('New');
    expect(stageOf('')).toBe('New');
    expect(stageOf('Qualified')).toBe('Qualified');
  });

  it('groupByStage buckets every lead and never drops an unknown stage', () => {
    const leads = [
      { stage: 'New' },
      { stage: null },
      { stage: 'Qualified' },
      { stage: 'Some legacy stage' },
    ];
    const groups = groupByStage(leads);
    expect(groups['New']).toHaveLength(2);
    expect(groups['Qualified']).toHaveLength(1);
    expect(groups['Some legacy stage']).toHaveLength(1);
    expect(groups['Closed']).toHaveLength(0);
  });
});

describe('reminder selection (mirrors crm_reminder.py select_due)', () => {
  const today = '2026-11-10';
  const base = { next_action_due: '2026-11-10', stage: 'Contacted', status: 'Contacted' };

  it('includes due-today and overdue leads', () => {
    expect(isDueForReminder({ ...base }, today)).toBe(true);
    expect(isDueForReminder({ ...base, next_action_due: '2026-11-09' }, today)).toBe(true);
  });

  it('excludes future due dates and rows with no due date', () => {
    expect(isDueForReminder({ ...base, next_action_due: '2026-11-11' }, today)).toBe(false);
    expect(isDueForReminder({ ...base, next_action_due: null }, today)).toBe(false);
  });

  it('excludes Closed leads by stage or by status', () => {
    expect(isDueForReminder({ ...base, stage: 'Closed' }, today)).toBe(false);
    expect(isDueForReminder({ ...base, status: 'Closed' }, today)).toBe(false);
  });

  it('caps at REMINDER_CAP (50), oldest due first', () => {
    const many = Array.from({ length: 60 }, (_, i) => ({
      next_action_due: `2026-11-${String((i % 9) + 1).padStart(2, '0')}`,
      stage: 'New',
      status: 'New',
    }));
    const picked = selectDueLeads(many, today);
    expect(picked).toHaveLength(REMINDER_CAP);
    expect(picked[0].next_action_due).toBe('2026-11-01');
    expect(picked[49].next_action_due <= today).toBe(true);
  });
});
