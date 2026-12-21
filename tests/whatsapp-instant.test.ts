import { describe, it, expect } from 'vitest';
import { decideWaInstant, pickTemplate, waInstantGates, WA_INSTANT_TEMPLATES } from '../lib/whatsapp-instant';

const now = Date.parse('2026-12-15T15:00:00Z');
const contact = { name: 'Synthetic Test', emails: ['synthetic@example.com'], phones: ['+14165550100'], tags: [], is_test: true };
const base = {
  waTimestamp: new Date(now - 60_000).toISOString(), now,
  contact, consents: [], alreadyHandled: false,
};

describe('whatsapp instant decision', () => {
  it('contact capture first: no listings/info before name+phone+consent', () => {
    const d = decideWaInstant({ ...base, body: 'Hi, 3 bed townhome in Brampton under 900k? Send listings' });
    expect(d.action).toBe('reply'); expect(d.template).toBe('findle_qualify');
    expect(d.nextStage).toBe('contact_capture'); expect(d.infoAllowed).toBe(false);
    expect(d.prompt).toBe("Hi, thanks for messaging Findle. What's your name?");
  });
  it('after 1-2 replies with contact+consent -> qualify, then info allowed', () => {
    const flow = { stage: 'contact_capture' as const, captured: {} };
    const d1 = decideWaInstant({ ...base, body: 'My name is Alex Test, yes this number is best, yes I consent', flow });
    expect(d1.nextStage).toBe('qualify'); expect(d1.infoAllowed).toBe(false);
    const d2 = decideWaInstant({ ...base, body: 'Brampton, budget 700k, 4 bed detached', flow: { stage: 'qualify', captured: d1.captured } });
    expect(d2.nextStage).toBe('info'); expect(d2.infoAllowed).toBe(true);
  });
  it('refuses contact -> draft+alert, no info; cooldown exempt during capture', () => {
    const d = decideWaInstant({ ...base, body: "I don't want to share, just send listings" });
    expect(d.action).toBe('draft_alert'); expect(d.infoAllowed).toBe(false);
    const d2 = decideWaInstant({ ...base, body: 'My name is Alex, yes confirm, yes consent', lastAutoReplyAt: new Date(now - 60_000).toISOString(), lastAutoReplyStage: 'contact_capture' });
    expect(d2.action).toBe('reply');
  });
  it('hot intent -> hot touchbase; returning -> reactivation; default qualify', () => {
    expect(pickTemplate('ready to book a showing today')).toBe('findle_hot_touchbase_v1');
    expect(pickTemplate('any update?', { returning: true })).toBe('findle_reactivation');
    expect(pickTemplate('hello')).toBe('findle_qualify');
    for (const t of WA_INSTANT_TEMPLATES) expect(t).toMatch(/^findle_/);
  });
  it('outside 24h -> draft+alert, no send', () => {
    const d = decideWaInstant({ ...base, body: 'price please', waTimestamp: new Date(now - 25 * 3600_000).toISOString() });
    expect(d.action).toBe('draft_alert');
  });
  it('spam silent; STOP suppresses; duplicate skipped; cooldown skipped', () => {
    expect(decideWaInstant({ ...base, body: 'crypto winner claim your free money https://x.example' }).action).toBe('silent');
    const stop = decideWaInstant({ ...base, body: 'STOP' });
    expect(stop.action).toBe('skip'); expect(stop.suppress).toBe(true);
    expect(decideWaInstant({ ...base, body: 'hi', alreadyHandled: true }).action).toBe('skip');
    expect(decideWaInstant({ ...base, body: 'hi', lastAutoReplyAt: new Date(now - 5 * 60_000).toISOString() }).action).toBe('skip');
  });
  it('DNC name and suppression are absolute', () => {
    const dnc = { ...contact, name: 'Sumera Rana', emails: ['sumerarana683@hotmail.ca'] };
    expect(decideWaInstant({ ...base, body: 'hi, price?', contact: dnc }).action).toBe('skip');
    expect(decideWaInstant({ ...base, body: 'hi', suppressions: [{ phone: '4165550100' }] }).action).toBe('skip');
  });
  it('has agent -> draft+alert', () => {
    expect(decideWaInstant({ ...base, body: 'I already have an agent, thanks' }).action).toBe('draft_alert');
  });
  it('gates: dry-run default, live only double-gated', () => {
    expect(waInstantGates({}).live).toBe(false);
    expect(waInstantGates({ WA_INSTANT_ENABLED: 'true' }).live).toBe(false);
    expect(waInstantGates({ WA_INSTANT_ENABLED: 'true', WA_INSTANT_DRY_RUN: 'false' }).live).toBe(true);
  });
});
