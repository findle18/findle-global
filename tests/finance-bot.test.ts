// tests/finance-bot.test.ts — the Finance bot's deterministic core.
//
// Grounding rules under test: engine-computed figures only, a missing
// rate is asked for (never assumed, never computed), routing links are
// real tool/service URLs, and the system prompt carries the hard rules.
// No network calls here — the Groq path is exercised only in the live
// preview check.

import { describe, expect, it } from 'vitest';
import {
  FINANCE_BOT_SYSTEM_PROMPT,
  MINIMUM_DOWN_PAYMENT_RULE,
  deterministicFinanceReply,
  minimumDownPaymentCents,
  parseFinanceNumbers,
  toolLinksFor,
} from '../lib/finance-bot';

const D = (dollars: number) => dollars * 100;

// Minimum down payment grounding (Defect 5, Nov 27, 2026). The bot
// answered this WRONG before (a first-time vs repeat distinction that
// does not exist), so the deterministic path and the system prompt are
// pinned here: the tiered rule, verbatim, price only, never buyer type.
describe('minimum down payment tiers (Sam\'s rule, price only)', () => {
  it('$500,000 -> 5% ($25,000)', () => {
    expect(minimumDownPaymentCents(D(500000))).toBe(D(25000));
  });
  it('$500,001 -> $25,000 + 10% of $1 ($25,000.10)', () => {
    expect(minimumDownPaymentCents(D(500001))).toBe(2_500_010);
  });
  it('$700,000 -> $45,000', () => {
    expect(minimumDownPaymentCents(D(700000))).toBe(D(45000));
  });
  it('$1,499,999 -> $124,999.90', () => {
    expect(minimumDownPaymentCents(D(1499999))).toBe(12_499_990);
  });
  it('$1,500,000 -> 20% ($300,000)', () => {
    expect(minimumDownPaymentCents(D(1500000))).toBe(D(300000));
  });
  it('$2,000,000 -> 20% ($400,000)', () => {
    expect(minimumDownPaymentCents(D(2000000))).toBe(D(400000));
  });
});

describe('deterministic down-payment answers', () => {
  it('"How much down payment do I need in Ontario?" returns Sam\'s rule verbatim', () => {
    const reply = deterministicFinanceReply('How much down payment do I need in Ontario?');
    expect(reply).not.toBeNull();
    expect(reply?.answer).toContain('How much down payment do you need in Ontario?');
    expect(reply?.answer).toContain('$500,000 or less — 5%');
    expect(reply?.answer).toContain('Above $500,000 and below $1.5 million — 5% of the first $500,000, plus 10% of the remaining amount');
    expect(reply?.answer).toContain('$1.5 million or more — 20%');
    expect(reply?.answer).toContain('These rules apply to both first-time and repeat buyers');
    expect(reply?.answer).toContain('contact Nidhi Sharma, Mortgage Agent');
    // Never a minimum that differs by buyer type.
    expect(reply?.answer).not.toMatch(/first-time.*(5|10|20)%.*repeat|repeat.*(5|10|20)%.*first-time/i);
    expect(reply?.links.map((l) => l.href)).toContain('/finance/minimum-down-payment');
  });

  it('with a price stated, the computed minimum is appended', () => {
    const reply = deterministicFinanceReply('How much down payment do I need for a $700,000 home?');
    expect(reply).not.toBeNull();
    expect(reply?.answer).toContain('For a $700,000.00 home, the minimum down payment is $45,000.00.');
    expect(reply?.answer).toContain('both first-time and repeat buyers');
  });

  it('a monthly-payment question is NOT hijacked by the down-payment path', () => {
    const reply = deterministicFinanceReply(
      'What is my monthly payment on a $900,000 home with $180,000 down at 4.79%?',
    );
    expect(reply).not.toBeNull();
    expect(reply?.answer).toContain('$4,101.90');
    expect(reply?.answer).not.toContain('Purchase price — Minimum down payment');
  });

  it('the system prompt carries the rule verbatim, with the both-buyers line', () => {
    expect(FINANCE_BOT_SYSTEM_PROMPT).toContain(MINIMUM_DOWN_PAYMENT_RULE);
    expect(FINANCE_BOT_SYSTEM_PROMPT).toContain('applies to BOTH first-time and repeat buyers');
    expect(FINANCE_BOT_SYSTEM_PROMPT).toContain('never state a minimum that differs by buyer type');
  });
});

describe('parseFinanceNumbers', () => {
  it('reads price, down, rate and amortization from a plain question', () => {
    expect(parseFinanceNumbers('$900,000 home with $180,000 down at 4.79% over 25 years')).toEqual({
      price: 900000,
      down: 180000,
      rate: 4.79,
      amort: 25,
      amortAssumed: false,
    });
  });

  it('finds the down payment after the word "down"', () => {
    const n = parseFinanceNumbers('What is my payment on $799,990 with $160,000 down at 5.1%?');
    expect(n.price).toBe(799990);
    expect(n.down).toBe(160000);
    expect(n.rate).toBe(5.1);
    expect(n.amort).toBeNull();
    expect(n.amortAssumed).toBe(true);
  });

  it('a bare year is not money and a missing rate stays null', () => {
    const n = parseFinanceNumbers('What will I pay for a $650,000 condo closing in 2028?');
    expect(n.price).toBe(650000);
    expect(n.down).toBeNull();
    expect(n.rate).toBeNull();
  });
});

describe('deterministicFinanceReply', () => {
  it('computes the verified fixture payment from the engine', () => {
    const r = deterministicFinanceReply(
      'What is my monthly payment on a $900,000 home with $180,000 down at 4.79% over 25 years?',
    );
    expect(r).not.toBeNull();
    expect(r?.answer).toContain('$4,101.90');
    expect(r?.answer).toContain('Planning estimate only');
    expect(r?.links.map((l) => l.href)).toContain('/finance/monthly-payment');
  });

  it('asks for the rate instead of inventing one — and computes nothing', () => {
    const r = deterministicFinanceReply(
      'What is my monthly payment on a $900,000 home with $180,000 down?',
    );
    expect(r).not.toBeNull();
    expect(r?.answer).toMatch(/need a rate/i);
    expect(r?.answer).not.toMatch(/\$\d[\d,]*\/mo|\$\d[\d,]* a month/);
  });

  it('labels the assumed 25-year amortization when none is stated', () => {
    const r = deterministicFinanceReply('Payment on $900,000 with $180,000 down at 4.79%?');
    expect(r?.answer).toContain('25 years is the standard used here');
    expect(r?.answer).toContain('$4,101.90');
  });

  it('routes a short tool question to the real tool link', () => {
    const r = deterministicFinanceReply('How do I build a deposit schedule?');
    expect(r).not.toBeNull();
    expect(r?.links.map((l) => l.href)).toContain('/tools/deposit-schedule');
  });

  it('routes a service question to the preselected intro link', () => {
    const r = deterministicFinanceReply('I need to refinance my mortgage.');
    expect(r).not.toBeNull();
    expect(r?.links.map((l) => l.href)).toContain('/finance?service=Refinance#mortgage-help');
  });

  it('returns null for an open question — the LLM handles it', () => {
    expect(
      deterministicFinanceReply(
        'Can you explain in plain words how deposits work on a pre-construction home and what happens if the appraisal comes in low?',
      ),
    ).toBeNull();
  });
});

describe('toolLinksFor', () => {
  it('links land transfer tax and affordability questions to the real calculators', () => {
    expect(toolLinksFor('What is the land transfer tax on this purchase?').map((l) => l.href)).toContain(
      '/finance/land-transfer-tax',
    );
    expect(toolLinksFor('Can I afford this on my income?').map((l) => l.href)).toContain(
      '/finance/affordability',
    );
  });
});

describe('FINANCE_BOT_SYSTEM_PROMPT', () => {
  it('carries the hard grounding rules and the Nidhi handoff', () => {
    expect(FINANCE_BOT_SYSTEM_PROMPT).toMatch(/NEVER invent a mortgage rate/i);
    expect(FINANCE_BOT_SYSTEM_PROMPT).toMatch(/NEVER promise approval/i);
    expect(FINANCE_BOT_SYSTEM_PROMPT).toMatch(/Nidhi Sharma/);
    expect(FINANCE_BOT_SYSTEM_PROMPT).toMatch(/FSRA Brokerage Licence #10530/);
    expect(FINANCE_BOT_SYSTEM_PROMPT).toMatch(/Do not invent URLs/i);
  });
});
