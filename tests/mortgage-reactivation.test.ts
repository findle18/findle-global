// tests/mortgage-reactivation.test.ts — reactivation draft copy
// (Phase 2 review, Phase 3 birthday/annual) + the §6 cadence rule.
// Pure functions — no network, no database.
import { describe, expect, it } from 'vitest';
import {
  draftAnnualCheckIn,
  draftBirthday,
  draftReviewAsk,
} from '../lib/mortgage-drafts';
import type { DraftClientFacts } from '../lib/mortgage-drafts';
import { hasMarketingTouchThisMonth } from '../lib/mortgage-messages';

const BASE: DraftClientFacts = {
  firstName: 'Test',
  lastName: 'Client',
  stage: 'funded',
  source: null,
  isFirstTimeBuyer: null,
  propertyPriceCents: null,
  closingDate: '2025-12-01',
  renewalDate: null,
  lenderName: null,
};

describe('draftReviewAsk', () => {
  it('includes the review link when one is on file', () => {
    const body = draftReviewAsk(BASE, 'https://example.invalid/review');
    expect(body).toContain('https://example.invalid/review');
    expect(body).toContain("It's been a week since your mortgage funded");
    expect(body).toContain('— Nidhi, Findle Finance.');
    expect(body).not.toContain('%');
  });
  it('contains NO link at all when no review URL is on file', () => {
    const body = draftReviewAsk(BASE, null);
    expect(body).not.toContain('http');
    expect(body).not.toContain('www.');
    expect(body).toContain('Just reply to this message');
    expect(body).toContain("I'll send you the link");
  });
  it('includes the booking link only via signOff when one is set', () => {
    const body = draftReviewAsk(BASE, 'https://example.invalid/review', 'https://calendly.com/nidhi/30min');
    expect(body).toContain('Grab a time here: https://calendly.com/nidhi/30min');
    expect(draftReviewAsk(BASE, 'https://example.invalid/review', null)).not.toContain('calendly');
  });
  it('never quotes a rate or promises approval', () => {
    for (const url of ['https://example.invalid/review', null]) {
      const body = draftReviewAsk(BASE, url);
      expect(body).not.toMatch(/\d+(\.\d+)?%/);
      expect(body).not.toMatch(/approved|guaranteed rate/i);
    }
  });
  it('uses "there" when the client has no first name', () => {
    expect(draftReviewAsk({ ...BASE, firstName: null }, null)).toContain('Hi there,');
  });
});

describe('draftBirthday', () => {
  it('greets by name, signs as Nidhi, never quotes a rate', () => {
    const body = draftBirthday(BASE);
    expect(body).toContain('Hi Test,');
    expect(body).toContain('Happy birthday!');
    expect(body).toContain("it's Nidhi from Findle Finance");
    expect(body).toContain('— Nidhi, Findle Finance.');
    expect(body).not.toContain('%');
  });
});

describe('draftAnnualCheckIn', () => {
  it('marks the closing anniversary and offers a review, no rate', () => {
    const body = draftAnnualCheckIn(BASE);
    expect(body).toContain('Hi Test,');
    expect(body).toContain("It's been a year since you closed on your home");
    expect(body).toContain('Anything changed on the mortgage side');
    expect(body).toContain('— Nidhi, Findle Finance.');
    expect(body).not.toContain('%');
  });
});

describe('hasMarketingTouchThisMonth (cadence rule, §6)', () => {
  const NOW = new Date('2026-12-01T12:00:00Z');
  it('a draft/birthday/annual touch this month blocks another', () => {
    for (const kind of ['review', 'birthday', 'annual']) {
      for (const status of ['draft', 'approved', 'sent']) {
        expect(
          hasMarketingTouchThisMonth(
            [{ kind, status, createdAt: '2026-12-01T09:00:00+00:00' }],
            NOW,
          ),
        ).toBe(true);
      }
    }
  });
  it('last month does not block, renewal kinds never block', () => {
    expect(
      hasMarketingTouchThisMonth(
        [{ kind: 'review', status: 'sent', createdAt: '2026-11-30T09:00:00+00:00' }],
        NOW,
      ),
    ).toBe(false);
    expect(
      hasMarketingTouchThisMonth(
        [{ kind: 'renewal_90', status: 'sent', createdAt: '2026-12-01T09:00:00+00:00' }],
        NOW,
      ),
    ).toBe(false);
  });
  it('superseded and failed touches do not block', () => {
    for (const status of ['superseded', 'failed']) {
      expect(
        hasMarketingTouchThisMonth(
          [{ kind: 'birthday', status, createdAt: '2026-12-01T09:00:00+00:00' }],
          NOW,
        ),
      ).toBe(false);
    }
  });
  it('no rows means no block', () => {
    expect(hasMarketingTouchThisMonth([], NOW)).toBe(false);
  });
});
