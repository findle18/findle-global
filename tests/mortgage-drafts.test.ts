// tests/mortgage-drafts.test.ts — follow-up draft copy (Phase 1).
//
// Grounding rules under test: drafts use ONLY facts already on the
// file, never invent a rate (no % anywhere in the copy), never
// promise approval, sign as Nidhi from Findle Finance, and ask the
// next qualification-spine question the file cannot answer yet.
// Pure functions — no network, no database.
import { describe, expect, it } from 'vitest';
import {
  draftFirstReply,
  draftQualificationFollowUp,
  draftRenewalMessage,
  nextQualificationQuestion,
  renderReactivationTemplate,
  templateHookFor,
} from '../lib/mortgage-drafts';
import type { DraftClientFacts } from '../lib/mortgage-drafts';

const BASE: DraftClientFacts = {
  firstName: 'Test',
  lastName: 'Client',
  stage: 'lead',
  source: null,
  isFirstTimeBuyer: null,
  propertyPriceCents: null,
  closingDate: null,
  renewalDate: null,
  lenderName: null,
};

describe('draftFirstReply', () => {
  it('greets by first name and signs as Nidhi from Findle Finance', () => {
    const { body } = draftFirstReply(BASE, null);
    expect(body).toContain('Hi Test,');
    expect(body).toContain("it's Nidhi from Findle Finance");
    expect(body).toContain('— Nidhi, Findle Finance.');
  });
  it('never quotes a rate', () => {
    const { body } = draftFirstReply(BASE, null);
    expect(body).not.toContain('%');
  });
  it('includes the booking link when set, omits it when not', () => {
    expect(draftFirstReply(BASE, 'https://calendly.com/nidhi/30min').body).toContain(
      'https://calendly.com/nidhi/30min',
    );
    expect(draftFirstReply(BASE, null).body).not.toContain('calendly');
  });
  it('asks the purpose question first when the file has no source', () => {
    const { body, nextQuestion } = draftFirstReply(BASE, null);
    expect(nextQuestion).toBe('purpose');
    expect(body).toContain('first home, moving up, renewing, or refinancing');
  });
  it('uses "there" when the client has no first name', () => {
    const { body } = draftFirstReply({ ...BASE, firstName: null }, null);
    expect(body).toContain('Hi there,');
  });
});

describe('nextQualificationQuestion (spine)', () => {
  it('purpose → timeline → mortgage → ready, in order', () => {
    expect(nextQualificationQuestion(BASE).key).toBe('purpose');
    expect(nextQualificationQuestion({ ...BASE, source: 'Purchase' }).key).toBe('timeline');
    expect(
      nextQualificationQuestion({ ...BASE, source: 'Purchase', closingDate: '2027-03-01' }).key,
    ).toBe('mortgage');
    expect(
      nextQualificationQuestion({
        ...BASE,
        source: 'Purchase',
        closingDate: '2027-03-01',
        propertyPriceCents: 80000000,
      }).key,
    ).toBe('ready');
  });
  it('never repeats a question the file already answers', () => {
    // With source + closing + price stored, the engine moves on — it
    // does not ask the timeline question again.
    const step = nextQualificationQuestion({
      ...BASE,
      source: 'Purchase',
      closingDate: '2027-03-01',
      propertyPriceCents: 80000000,
    });
    expect(step.question).toContain('book a quick call');
  });
});

describe('draftQualificationFollowUp', () => {
  it('echoes what the client said (truncated) and asks the next question', () => {
    const { body } = draftQualificationFollowUp(
      { ...BASE, source: 'Purchase' },
      'We want to buy in spring',
      null,
    );
    expect(body).toContain('We want to buy in spring');
    expect(body).toContain('When are you hoping to buy');
  });
});

describe('draftRenewalMessage', () => {
  const facts = { ...BASE, renewalDate: '2027-04-01', lenderName: 'Sample Lender' };
  it.each([120, 90, 60, 30] as const)('%s days out names the date and the lender', (days) => {
    const body = draftRenewalMessage(facts, days);
    expect(body).toContain('Apr 1, 2027');
    expect(body).toContain('Sample Lender');
    expect(body).toContain("it's Nidhi from Findle Finance");
    expect(body).not.toContain('%');
  });
  it('reads naturally without a lender name', () => {
    const body = draftRenewalMessage({ ...facts, lenderName: null }, 90);
    expect(body).toContain('Your renewal is about 3 months away');
    expect(body).not.toContain('with undefined');
  });
  it('never quotes a rate or promises one', () => {
    for (const days of [120, 90, 60, 30] as const) {
      const body = draftRenewalMessage(facts, days);
      expect(body).not.toMatch(/\d+(\.\d+)?%/);
      expect(body).not.toMatch(/approved|guaranteed rate/i);
    }
  });
});

describe('renderReactivationTemplate', () => {
  it('renders the Meta-locked body with the two parameters', () => {
    const body = renderReactivationTemplate('Test', 'your mortgage pre-approval');
    expect(body).toBe(
      'Hi Test, this is Findle. You had reached out about your mortgage pre-approval. ' +
        'Quick update: rates have come down, prices have softened, and a few options that fit your budget just opened up. ' +
        'Want us to send you the top picks? Just tap below.',
    );
  });
  it('falls back to "there" without a name', () => {
    expect(renderReactivationTemplate('', 'your mortgage')).toContain('Hi there,');
  });
});

describe('templateHookFor', () => {
  it('uses the source when present, "your mortgage" otherwise', () => {
    expect(templateHookFor({ ...BASE, source: 'Renewal' })).toBe('Renewal');
    expect(templateHookFor(BASE)).toBe('your mortgage');
  });
});
