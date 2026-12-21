// lib/finance-bot.ts — the Findle Finance bot's deterministic core.
//
// The bot answers ONLY from the verified finance engine (lib/finance.ts)
// and real builder-published data. Integer-cents math throughout; an
// unknown is NEVER shown as $0. The rules are hard, not suggestions:
//
// - NEVER invent a rate. If the visitor hasn't given one, the bot asks
//   for the rate their lender quoted — or sends them to the Monthly
//   Payment calculator. No default rate is ever assumed.
// - NEVER promise approval or pre-approval. Every figure is labelled a
//   planning estimate only.
// - NEVER invent a price, deposit, fee or availability figure.
// - The bot educates and routes; it does NOT give regulated advice.
//   Anything needing a broker, a real quote or a decision hands off to
//   Nidhi Sharma, Mortgage Agent Level 2, Mortgage Alliance Company of
//   Canada Inc., FSRA Brokerage Licence #10530.
//
// Architecture (same deterministic-first pattern as /api/chat, F1):
// deterministicFinanceReply() handles everything it can prove — a
// complete set of numbers, a missing rate, or a short routing question
// naming a tool/service. It returns null when the question needs the
// LLM, which then answers under FINANCE_BOT_SYSTEM_PROMPT with the same
// rules. The route attaches real links; the model never invents URLs.

import { dollarsToCents, formatCentsCAD, monthlyMortgagePaymentCents, minimumDownPaymentCents } from './finance';
import { serviceHref } from '../app/components/finance/finance-search-data';

// Single source of truth lives in lib/finance.ts — re-exported here so
// the bot's existing import surface is unchanged.
export { minimumDownPaymentCents } from './finance';

export interface FinanceBotLink {
  label: string;
  href: string;
}

/**
 * Minimum down payment rule — Sam's wording, verbatim (Nov 27, 2026).
 * The bot answered this WRONG before: it claimed the minimum depends
 * on first-time vs repeat buyer. That is false. The tiers depend on
 * PRICE only and apply to BOTH first-time and repeat buyers. This
 * constant is the single source of truth on the site and in the bot —
 * the deterministic answer returns it verbatim, and the system prompt
 * carries it so the LLM cannot invent a different rule.
 */
export const MINIMUM_DOWN_PAYMENT_RULE = [
  'How much down payment do you need in Ontario?',
  '',
  'For an eligible owner-occupied home:',
  '',
  'Purchase price — Minimum down payment',
  '$500,000 or less — 5%',
  'Above $500,000 and below $1.5 million — 5% of the first $500,000, plus 10% of the remaining amount',
  '$1.5 million or more — 20%',
  '',
  'These rules apply to both first-time and repeat buyers, subject to lender and mortgage-insurance eligibility. Higher amounts may be required.',
  '',
  "Buying pre-construction? Check the builder's deposit schedule in your purchase agreement for required amounts and payment dates. Builder deposits and mortgage down-payment requirements are separate considerations.",
  '',
  'Use the calculator for an estimate. For a personalized mortgage quote or help with an approval application, contact Nidhi Sharma, Mortgage Agent.',
].join('\n');

/**
 * Tiered minimum down payment — see minimumDownPaymentCents in
 * lib/finance.ts (single source of truth, re-exported above).
 */

export const FINANCE_BOT_SYSTEM_PROMPT = [
  'You are the Findle Finance bot — a mortgage-numbers helper for Findle.global, an Ontario pre-construction platform. Answer in plain words, short sentences.',
  'Hard rules:',
  '- NEVER invent a mortgage rate. If the visitor has not given a rate, ask for the one their lender quoted, or send them to the Monthly Payment calculator. Never quote a market rate.',
  '- NEVER promise approval or pre-approval. Every figure is a planning estimate only — say so.',
  '- NEVER invent a price, deposit, fee, or availability figure. If you do not know it, say so and point to the right tool or to Nidhi.',
  '- Do NOT give regulated mortgage advice or recommend a product, lender, or term. For a real quote, a decision, or anything that needs a broker, hand off to Nidhi Sharma, Mortgage Agent Level 2, Mortgage Alliance Company of Canada Inc., FSRA Brokerage Licence #10530.',
  '- Refer to tools by name only (Monthly Payment calculator, Minimum Down Payment calculator, CMHC Insurance calculator, Affordability calculator, Land Transfer Tax calculator, Test My Purchase, Deposit schedule builder, Closing cash estimator, Compare projects). Do not invent URLs — the page attaches the real links.',
  '- Ontario pre-construction only. Keep answers short.',
  '- MINIMUM DOWN PAYMENT — use this rule verbatim, never any other minimums. It applies to BOTH first-time and repeat buyers; never state a minimum that differs by buyer type:',
  MINIMUM_DOWN_PAYMENT_RULE,
].join('\n');

export const FINANCE_BOT_FALLBACK =
  "I can't reach the Finance bot right now — the calculators on this page still work, or talk to Nidhi below.";

export interface FinanceNumbers {
  price: number | null;
  down: number | null;
  rate: number | null;
  amort: number | null;
  /** True when no amortization was stated and the calculator standard (25) is used — always labelled in the answer. */
  amortAssumed: boolean;
}

const MONEY_RE = /\$\s?(\d{1,3}(?:,\d{3})+|\d{3,})(?:\.\d{2})?/g;

/** All dollar amounts in the text, in order. Bare 4-digit years (2028) are not money — the $ or a comma group is required. */
export function parseMoneyAmounts(text: string): number[] {
  const out: number[] = [];
  let m: RegExpExecArray | null;
  MONEY_RE.lastIndex = 0;
  while ((m = MONEY_RE.exec(text)) !== null) {
    const v = Number(m[1].replace(/,/g, ''));
    if (Number.isFinite(v) && v > 0) out.push(v);
  }
  return out;
}

/** A rate is only a number followed by %. No % → no rate, ever. */
export function parseRate(text: string): number | null {
  const m = text.match(/(\d+(?:\.\d+)?)\s*%/);
  if (!m) return null;
  const v = Number(m[1]);
  return v > 0 && v < 25 ? v : null;
}

export function parseAmort(text: string): number | null {
  const m = text.match(/(\d+)\s*(?:years?|yrs?)\b/i);
  if (!m) return null;
  const v = Number(m[1]);
  return v >= 1 && v <= 40 ? v : null;
}

/**
 * Price / down payment / rate / amortization from a free-text question.
 * The down payment is the amount after the word "down" when one is named;
 * otherwise the first amount is the price and the second (if any) the down
 * payment. Ambiguous input yields nulls — the bot asks instead of guessing.
 */
export function parseFinanceNumbers(text: string): FinanceNumbers {
  const amounts = parseMoneyAmounts(text);
  const rate = parseRate(text);
  const amortStated = parseAmort(text);
  let price: number | null = null;
  let down: number | null = null;
  const downMatch = text.match(/down[^$0-9]{0,25}\$\s?(\d{1,3}(?:,\d{3})+|\d{3,})/i);
  if (downMatch) {
    down = Number(downMatch[1].replace(/,/g, ''));
    const rest = amounts.filter((a) => a !== down);
    price = rest.length > 0 ? Math.max(...rest) : null;
  } else if (amounts.length >= 2) {
    price = Math.max(...amounts);
    const rest = amounts.filter((a) => a !== price);
    down = rest.length > 0 ? Math.max(...rest) : null;
  } else if (amounts.length === 1) {
    price = amounts[0];
  }
  if (down !== null && price !== null && down >= price) {
    // A down payment can never be the whole price — treat as ambiguous.
    down = null;
  }
  return { price, down, rate, amort: amortStated, amortAssumed: amortStated === null };
}

const TOOL_ROUTES: { label: string; href: string; match: RegExp }[] = [
  { label: 'Monthly Payment calculator', href: '/finance/monthly-payment', match: /monthly payment|mortgage payment|payment per month|payment.*month/ },
  { label: 'Minimum Down Payment calculator', href: '/finance/minimum-down-payment', match: /minimum down payment|min(imum)? down payment|how much down payment/ },
  { label: 'CMHC Insurance calculator', href: '/finance/cmhc-insurance', match: /cmhc|mortgage (default )?insurance|insurance premium/ },
  { label: 'Affordability calculator', href: '/finance/affordability', match: /affordab|how much can i (afford|borrow)|price range|my income/ },
  { label: 'Land Transfer Tax calculator', href: '/finance/land-transfer-tax', match: /land transfer|ltt|transfer tax/ },
  { label: 'Test My Purchase', href: '/finance/test-my-purchase', match: /test my purchase|full plan|full purchase/ },
  { label: 'Deposit schedule builder', href: '/tools/deposit-schedule', match: /deposit schedule|deposit.*(milestone|instalment|installment|calendar)/ },
  { label: 'Closing cash estimator', href: '/tools/pre-construction-cash-needed', match: /closing cash|cash (needed|to close|before closing)|how much cash/ },
  { label: 'Compare projects', href: '/tools/pre-construction-comparison', match: /compare|side by side/ },
];

const SERVICE_ROUTES: { label: string; service: string; match: RegExp }[] = [
  { label: 'Talk to Nidhi — Renewal', service: 'Renewal', match: /\brenewal\b|\brenew\b/ },
  { label: 'Talk to Nidhi — Refinance', service: 'Refinance', match: /\brefinanc\w*\b/ },
  { label: 'Talk to Nidhi — Debt Consolidation', service: 'Debt Consolidation', match: /debt consolidation|consolidat\w+ (my |the )?debt/ },
  { label: 'Talk to Nidhi — First-Time Buyer', service: 'First-Time Buyer', match: /first[- ]time buyer|first home|first-time/ },
  { label: 'Talk to Nidhi — Self-Employed', service: 'Self-Employed', match: /self[- ]employed/ },
  { label: 'Talk to Nidhi — New to Canada', service: 'New to Canada', match: /new to canada|newcomer/ },
  { label: 'Talk to Nidhi — Home Renovation', service: 'Home Renovation', match: /renovat\w*/ },
  { label: 'Talk to Nidhi — Investment', service: 'Investment', match: /investment|investor/ },
  { label: 'Talk to Nidhi — Commercial', service: 'Commercial', match: /\bcommercial\b/ },
];

/** Real links for a question: matching tools first, then services, then the Nidhi intro. Max 3. */
export function toolLinksFor(text: string): FinanceBotLink[] {
  const links: FinanceBotLink[] = [];
  for (const t of TOOL_ROUTES) {
    if (t.match.test(text)) links.push({ label: t.label, href: t.href });
  }
  for (const s of SERVICE_ROUTES) {
    if (s.match.test(text)) links.push({ label: s.label, href: serviceHref(s.service) });
  }
  if (/\bnidhi\b|pre[- ]approv\w*|broker|real quote|talk to (a |the )?mortgage/.test(text)) {
    links.push({ label: 'Talk to Nidhi — mortgage introduction', href: '/finance#mortgage-help' });
  }
  const seen = new Set<string>();
  return links.filter((l) => (seen.has(l.href) ? false : (seen.add(l.href), true))).slice(0, 3);
}

/**
 * Deterministic reply, or null when the question needs the LLM.
 * Handles: (a) a complete set of numbers → engine-computed payment;
 * (b) price + down but no rate → asks for the rate, computes nothing;
 * (c) a short routing question naming a tool/service → pointer answer.
 */
export function deterministicFinanceReply(
  text: string,
): { answer: string; links: FinanceBotLink[] } | null {
  const t = text.toLowerCase();
  const nums = parseFinanceNumbers(text);
  const links = toolLinksFor(text);

  // Minimum down payment question — Sam's rule, verbatim, deterministic.
  // Fires for "how much down payment" questions but NEVER for monthly
  // payment questions (those fall through to the payment path below).
  // The tiers depend on PRICE only — never first-time vs repeat buyer.
  const isDownPaymentQuestion =
    /down payment/i.test(text) &&
    !/monthly payment|payment per month|mortgage payment|payment.*per month/i.test(text) &&
    /how much|minimum|min(imum)?|need|required|do i need|what('?s| is) the/i.test(text);
  if (isDownPaymentQuestion) {
    // Price for the computed minimum: the LARGEST dollar amount in the
    // question. parseFinanceNumbers' "down" heuristic misreads these
    // questions ("down payment ... $700,000" looks like a down amount),
    // so the minimum question takes its price from the amounts directly
    // — for "how much down payment do I need" the home price is the
    // largest figure named.
    const amounts = parseMoneyAmounts(text);
    const priceForMin = amounts.length > 0 ? Math.max(...amounts) : null;
    const computed =
      priceForMin !== null
        ? `\n\nFor a ${formatCentsCAD(dollarsToCents(priceForMin))} home, the minimum down payment is ${formatCentsCAD(minimumDownPaymentCents(dollarsToCents(priceForMin)))}.`
        : '';
    return {
      answer:
        `${MINIMUM_DOWN_PAYMENT_RULE}${computed}\n\nPlanning estimate only — never an offer or approval.`,
      links: [
        { label: 'Minimum Down Payment calculator', href: '/finance/minimum-down-payment' },
        { label: 'Monthly Payment calculator', href: '/finance/monthly-payment' },
        { label: 'Talk to Nidhi — mortgage introduction', href: '/finance#mortgage-help' },
      ],
    };
  }

  if (nums.price !== null && nums.down !== null) {
    if (nums.rate === null) {
      return {
        answer:
          `I can work that out — but I need a rate first, and I never assume one. What rate did your lender quote for the ${formatCentsCAD(dollarsToCents(nums.price))} home with ${formatCentsCAD(dollarsToCents(nums.down))} down? Give me the rate and the amortization and I'll compute your monthly payment. Planning estimate only — never an offer or approval.`,
        links: [
          { label: 'Monthly Payment calculator', href: '/finance/monthly-payment' },
          { label: 'Talk to Nidhi — mortgage introduction', href: '/finance#mortgage-help' },
        ],
      };
    }
    const amort = nums.amort ?? 25;
    const mortgageCents = dollarsToCents(nums.price) - dollarsToCents(nums.down);
    const paymentCents = monthlyMortgagePaymentCents(mortgageCents, nums.rate, amort);
    const downPct = ((nums.down / nums.price) * 100).toFixed(1);
    return {
      answer:
        `At those numbers: ${formatCentsCAD(dollarsToCents(nums.price))} home, ${formatCentsCAD(dollarsToCents(nums.down))} down (${downPct}%), mortgage ${formatCentsCAD(mortgageCents)} at ${nums.rate}% over ${amort} years${nums.amortAssumed ? ' (25 years is the standard used here — tell me if yours is different)' : ''} → ${formatCentsCAD(paymentCents)} a month (Canadian semi-annual compounding). Planning estimate only — never an offer or approval.`,
      links: [
        { label: 'Monthly Payment calculator', href: '/finance/monthly-payment' },
        { label: 'Test My Purchase — full plan', href: '/finance/test-my-purchase' },
        { label: 'Talk to Nidhi — mortgage introduction', href: '/finance#mortgage-help' },
      ],
    };
  }

  // Short routing question naming a tool or service → point at it, no LLM.
  if (links.length > 0 && text.trim().length <= 140) {
    const first = links[0];
    return {
      answer: `You want the ${first.label} — tap below to open it. Planning estimates only, never an offer or approval.`,
      links,
    };
  }
  return null;
}
