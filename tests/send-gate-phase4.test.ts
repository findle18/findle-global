import { describe, it, expect } from 'vitest';
import { canSend, canSendMarketing, dryRunCounts, transactionalFooter } from '../lib/send-gate';

const lead = { email: 'a@b.ca', phone: '905-555-0100', marketingConsent: true, contactConsent: true };
const globalSup = [{ email: 'a@b.ca', channel: 'email', scope: 'global', reason: 'unsubscribe' }];
const scopedSup = [{ email: 'a@b.ca', channel: 'agent_digest', scope: 'agent:x', reason: 'unsubscribe' }];

describe('Phase 4 send gate', () => {
  it('marketing allowed with express consent, no suppression', () => {
    expect(canSendMarketing(lead, 'email').ok).toBe(true);
  });
  it('marketing blocked without consent', () => {
    expect(canSend({ ...lead, marketingConsent: false }, 'email', 'marketing').ok).toBe(false);
  });
  it('marketing allowed on unexpired implied, blocked expired', () => {
    const base = { ...lead, marketingConsent: false };
    expect(canSend({ ...base, impliedConsentUntil: '2999-01-01' }, 'email', 'marketing').ok).toBe(true);
    expect(canSend({ ...base, impliedConsentUntil: '2020-01-01' }, 'email', 'marketing').ok).toBe(false);
  });
  it('global suppression blocks marketing', () => {
    expect(canSend(lead, 'email', 'marketing', globalSup).ok).toBe(false);
  });
  it('scoped suppression never blocks global marketing', () => {
    expect(canSend(lead, 'email', 'marketing', scopedSup).ok).toBe(true);
  });
  it('transactional survives marketing unsubscribe, needs service consent', () => {
    expect(canSend(lead, 'email', 'transactional', globalSup).ok).toBe(true);
    expect(canSend({ ...lead, contactConsent: false, marketingConsent: false },
      'email', 'transactional').ok).toBe(false);
  });
  it('hard bounce blocks transactional', () => {
    const hard = [{ email: 'a@b.ca', channel: 'email', scope: 'global', reason: 'hard bounce' }];
    expect(canSend(lead, 'email', 'transactional', hard).ok).toBe(false);
  });
  it('DNC, test, synthetic, invalid blocked', () => {
    expect(canSend({ ...lead, doNotContact: true }, 'email', 'marketing').ok).toBe(false);
    expect(canSend({ ...lead, isTest: true }, 'email', 'transactional').ok).toBe(false);
    expect(canSend({ ...lead, email: 'x@example.com' }, 'email', 'marketing').ok).toBe(false);
    expect(canSend({ ...lead, email: 'nope' }, 'email', 'marketing').ok).toBe(false);
  });
  it('sms/whatsapp need phone + consent; email suppression does not block sms', () => {
    expect(canSend(lead, 'sms', 'marketing', globalSup).ok).toBe(true);
    const smsSup = [{ phone: '9055550100', channel: 'sms', scope: 'global', reason: 'STOP' }];
    expect(canSend(lead, 'sms', 'marketing', smsSup).ok).toBe(false);
    expect(canSend({ ...lead, phone: null }, 'whatsapp', 'marketing').ok).toBe(false);
  });
  it('dry-run counts by reason', () => {
    const r = dryRunCounts([lead, { ...lead, email: 'c@d.ca', marketingConsent: false },
      { ...lead, email: 'e@f.ca', isTest: true }], 'email', 'marketing');
    expect(r).toMatchObject({ total: 3, allowed: 1 });
    expect(Object.values(r.blocked).reduce((a, b) => a + b, 0)).toBe(2);
  });
  it('transactional footer carries brokerage + address + unsubscribe', () => {
    const f = transactionalFooter('https://www.findle.global/unsubscribe?token=x');
    expect(f).toContain('Century 21 Property Zone');
    expect(f).toContain('L6Y 6H4');
    expect(f).toContain('Unsubscribe');
  });
});
