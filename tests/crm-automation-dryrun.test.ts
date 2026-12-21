import { describe, expect, it } from 'vitest';
import { evaluateAutomationDryRun, AUTOMATION_TRIGGERS } from '../lib/crm-automation-dryrun';

const team = [
  { id: '1', email: 'sam@test.invalid', role: 'owner', vertical: 'both', openLeads: 9 },
  { id: '2', email: 'broker@test.invalid', role: 'broker', vertical: 'finance', openLeads: 1 },
  { id: '3', email: 'agent@test.invalid', role: 'agent', vertical: 'realty', openLeads: 2 },
];
const base = { name: 'Test Buyer', email: 'test.buyer@example.invalid', contactConsent: true, team };

describe('crm automation dry-run phase 2', () => {
  it('all five triggers produce disabled draft + task, never send', () => {
    for (const trigger of AUTOMATION_TRIGGERS) {
      const r = evaluateAutomationDryRun({
        ...base, trigger, property: '123 Test Street',
        shareWithAgent: true, hoursSinceContact: 72,
      });
      expect(r.status, trigger).toBe('draft_ready');
      expect(r.send).toBe(false);
      expect(r.draft?.enabled).toBe(false);
      expect(r.draft?.body.length).toBeGreaterThan(20);
      expect(r.task?.title.length).toBeGreaterThan(5);
      expect(r.routing.suggestedEmail).toBe('agent@test.invalid');
    }
  });
  it('finance routes to broker dry-run', () => {
    const r = evaluateAutomationDryRun({ ...base, trigger: 'new_lead', vertical: 'finance' });
    expect(r.routing.suggestedEmail).toBe('broker@test.invalid');
    expect(r.routing.dryRun).toBe(true);
  });
  it('blocks no consent, spam, do-not-contact', () => {
    expect(evaluateAutomationDryRun({ ...base, trigger: 'new_lead', contactConsent: false }).status).toBe('blocked');
    expect(evaluateAutomationDryRun({ ...base, trigger: 'new_lead', spam: true }).reason).toMatch(/spam/i);
    expect(evaluateAutomationDryRun({ ...base, trigger: 'new_lead', doNotContact: true }).reason).toMatch(/do not contact/i);
    for (const r of [
      evaluateAutomationDryRun({ ...base, trigger: 'new_lead', contactConsent: false }),
    ]) { expect(r.draft).toBeNull(); expect(r.task).toBeNull(); expect(r.send).toBe(false); }
  });
  it('saved requires share consent; no-reply exits on reply / early window', () => {
    expect(evaluateAutomationDryRun({ ...base, trigger: 'saved', shareWithAgent: false }).status).toBe('blocked');
    expect(evaluateAutomationDryRun({ ...base, trigger: 'no_reply', replied: true, hoursSinceContact: 99 }).status).toBe('blocked');
    expect(evaluateAutomationDryRun({ ...base, trigger: 'no_reply', hoursSinceContact: 10 }).status).toBe('blocked');
  });
  it('showing draft never claims booked; evaluation says not appraisal', () => {
    expect(evaluateAutomationDryRun({ ...base, trigger: 'showing' }).draft?.body).toMatch(/Nothing is booked/);
    expect(evaluateAutomationDryRun({ ...base, trigger: 'evaluation' }).draft?.body).toMatch(/not an appraisal/i);
  });
});
