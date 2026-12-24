import { describe, it, expect, vi } from 'vitest';
import { safeNext, genericAuthError, shouldShowThirdVisitPrompt, parseAccountSource, pageTypeForPath } from '../lib/signup-phase2';
import { projectAlertGateStatus, detectProjectChanges, composeWelcomeEmail, composeProjectChangeEmail } from '../lib/project-alerts';
import { sendAlertEmail, TEST_RECIPIENT } from '../lib/project-alerts-server';

describe('signup phase2 pure logic', () => {
  it('safeNext same-site only', () => {
    expect(safeNext('/projects/x')).toBe('/projects/x');
    expect(safeNext('//evil.com')).toBe('/my');
    expect(safeNext('/\\evil.com')).toBe('/my');
    expect(safeNext('https://evil.com')).toBe('/my');
    expect(safeNext(null)).toBe('/my');
  });
  it('errors never reveal account existence', () => {
    expect(genericAuthError('User already registered', 'signup')).not.toMatch(/already|exists/i);
    expect(genericAuthError('Invalid login credentials', 'signin')).not.toMatch(/not found|no account/i);
  });
  it('third visit prompt + 30d suppression', () => {
    const now = Date.now();
    expect(shouldShowThirdVisitPrompt(['a', 'b'], null, now)).toBe(false);
    expect(shouldShowThirdVisitPrompt(['a', 'b', 'c'], null, now)).toBe(true);
    expect(shouldShowThirdVisitPrompt(['a', 'b', 'c'], now - 1000, now)).toBe(false);
    expect(shouldShowThirdVisitPrompt(['a', 'b', 'c'], now - 31 * 86400e3, now)).toBe(true);
  });
  it('source parse strips PII-ish chars, keeps UTM', () => {
    const s = parseAccountSource('https://www.findle.global/projects/x?utm_source=ig&utm_campaign=dec', 'https://instagram.com/p/1', 'header');
    expect(s).toMatchObject({ landing: '/projects/x', referrer: 'instagram.com', utm_source: 'ig', utm_campaign: 'dec', source: 'header' });
  });
  it('page types', () => {
    expect(pageTypeForPath('/projects/x')).toBe('project');
    expect(pageTypeForPath('/tools/pre-construction-cash-needed')).toBe('calculator');
    expect(pageTypeForPath('/compare')).toBe('compare');
  });
});

describe('project alerts', () => {
  it('gates off by default', () => {
    const g = projectAlertGateStatus({});
    expect(g.sendingEnabled).toBe(false);
    expect(g.blockers.length).toBe(3);
    // Separate gates: MKT_* off must not block consented project alerts.
    const on = projectAlertGateStatus({ PROJECT_ALERTS_ENABLED: 'true', MKT_CASL_MAILING_ADDRESS: '1 Main St', RESEND_API_KEY: 'x' });
    expect(on.sendingEnabled).toBe(true);
  });
  it('first sighting seeds silently; price/deposit/launch detected', () => {
    const cur = { slug: 'x', title: 'X', city: 'Brampton', priceText: '$649,990', depositText: '5%', status: 'Now Selling' };
    expect(detectProjectChanges(null, cur)).toEqual([]);
    const prev = { ...cur, priceText: '$699,990', depositText: '10%', status: 'Coming Soon' };
    expect(detectProjectChanges(prev, cur).map((c) => c.field)).toEqual(['price', 'deposit', 'launch']);
    expect(detectProjectChanges(cur, cur)).toEqual([]);
  });
  it('emails carry sender + unsubscribe', () => {
    const w = composeWelcomeEmail({ savedProjectTitle: 'X', caslAddress: '1 Main St', unsubscribeUrl: 'https://www.findle.global/unsubscribe' });
    expect(w.text).toContain('Century 21 Property Zone');
    expect(w.text).toContain('Unsubscribe:');
    expect(w.headers['List-Unsubscribe']).toContain('unsubscribe');
    const c = composeProjectChangeEmail({ changes: [{ slug: 'x', title: 'X', field: 'price', from: '$1', to: '$2' }], caslAddress: '1 Main St', unsubscribeUrl: 'u' });
    expect(c.subject).toContain('price update');
  });
  it('sender refuses when gates off; test only to Sam', async () => {
    const mail = composeWelcomeEmail({ caslAddress: 'a', unsubscribeUrl: 'u' });
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 200 }));
    const off = await sendAlertEmail({ to: 'a@b.com', mail, idempotencyKey: 'k', env: {}, fetchImpl: fetchImpl as any });
    expect(off.sent).toBe(false); expect(fetchImpl).not.toHaveBeenCalled();
    const wrong = await sendAlertEmail({ to: 'a@b.com', mail, idempotencyKey: 'k', testOnly: true, env: { RESEND_API_KEY: 'x' }, fetchImpl: fetchImpl as any });
    expect(wrong.sent).toBe(false);
    const ok = await sendAlertEmail({ to: TEST_RECIPIENT, mail, idempotencyKey: 'k', testOnly: true, env: { RESEND_API_KEY: 'x' }, fetchImpl: fetchImpl as any });
    expect(ok.sent).toBe(true); expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
