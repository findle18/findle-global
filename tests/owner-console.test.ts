import { describe, expect, it } from 'vitest';
import {
  composeOwnerReportEmail, mergeSellerTags, ownerReportEligible,
  ownerReportGateStatus, parseSellTimeline, sellerIntentScore,
  sellerIntentTags, stripSellerTags,
} from '../lib/owner-console';

describe('owner console seller intent', () => {
  it('scores timeline + real signals, capped at 100', () => {
    expect(sellerIntentScore({ timeline: 'watching' })).toBe(0);
    expect(sellerIntentScore({ timeline: '0-3mo', monthlyOptIn: true })).toBe(50);
    expect(sellerIntentScore({
      timeline: 'Ready now', monthlyOptIn: true, reportOpens: 9,
      compsViewed: true, bookCallTap: true, valuationReruns: 9,
    })).toBe(100);
    expect(parseSellTimeline('3-6 months')).toBe('3-6mo');
    expect(parseSellTimeline('Just curious')).toBe('watching');
  });
  it('tags hot sellers and strips on opt-out', () => {
    const sig = { timeline: '0-3mo', monthlyOptIn: true, bookCallTap: true };
    expect(sellerIntentTags(sig)).toContain('seller:hot');
    expect(mergeSellerTags(['vip', 'seller:watching'], sig))
      .toEqual(['vip', 'seller:0-3mo', 'owner:monthly-report', 'seller:hot']);
    expect(stripSellerTags(['vip', 'seller:hot', 'owner:monthly-report'])).toEqual(['vip']);
  });
});

describe('owner console CASL gate', () => {
  it('sending is OFF by default', () => {
    const g = ownerReportGateStatus({});
    expect(g.sendingEnabled).toBe(false);
    expect(g.blockers.join(' ')).toMatch(/OWNER_REPORTS_ENABLED/);
  });
  it('eligible only when active + consented + not suppressed', () => {
    const row = { id: '1', email: 'A@Example.com', status: 'active', marketing_consent: true };
    expect(ownerReportEligible(row, new Set())).toBe(true);
    expect(ownerReportEligible(row, new Set(['a@example.com']))).toBe(false);
    expect(ownerReportEligible({ ...row, marketing_consent: false }, new Set())).toBe(false);
    expect(ownerReportEligible({ ...row, status: 'paused' }, new Set())).toBe(false);
    expect(ownerReportEligible({ ...row, status: 'unsubscribed' }, new Set())).toBe(false);
  });
});

describe('owner report email', () => {
  const base = {
    address: '123 Main Street', city: 'Brampton',
    caslAddress: '5 Montpelier Street, Brampton, ON',
    unsubscribeUrl: 'https://www.findle.global/api/owner-reports/unsubscribe?id=1&token=x',
    consoleUrl: 'https://www.findle.global/my/home',
  };
  it('no estimate => no number, plainly said', () => {
    const mail = composeOwnerReportEmail({ ...base, estimate: null });
    expect(mail.text).toMatch(/no number is shown/i);
    expect(mail.text).not.toMatch(/\$\d/);
    expect(mail.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  });
  it('estimate labelled asking, brokerage disclosure, Sales voice', () => {
    const mail = composeOwnerReportEmail({
      ...base,
      estimate: { low: 900000, high: 1000000, compsUsed: 9, confidence: 'Medium' },
    });
    expect(mail.text).toMatch(/Asking-price range: \$900,000 – \$1,000,000/);
    expect(mail.text).toMatch(/not closed sale prices, not market value/);
    expect(mail.text).toMatch(/Century 21 Property Zone Realty Inc\., Brokerage/);
    expect(mail.text).toMatch(/— Sales, Findle/);
  });
});
