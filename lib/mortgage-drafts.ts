// lib/mortgage-drafts.ts — follow-up draft copy for Nidhi's mortgage
// CRM (Phase 1, preview only; Phases 2 + 3 added 2026-12-01).
//
// PURE functions: no database, no network, no LLM. Every draft is
// built ONLY from facts already stored on the client file (name,
// stage, source, stored figures) plus the broker's booking link when
// one is set. Anything not on the file is asked about, never stated.
//
// The rules are the Finance bot's rules (lib/finance-bot.ts), applied
// to broker follow-up copy:
// - NEVER invent a rate. Drafts never quote one.
// - NEVER promise approval or pre-approval. Every draft hands the
//   real quote to Nidhi.
// - NEVER invent a price, deposit, fee or availability figure.
// - The bot educates and routes; the draft does the same in one
//   short message, then asks ONE qualification question.
//
// Drafts are drafts: they sit in the Outbox (mortgage_messages,
// status 'draft') until the broker approves the exact text. Nothing
// here sends anything.

export type DraftKind =
  | 'first_reply'
  | 'qualification'
  | 'renewal_120'
  | 'renewal_90'
  | 'renewal_60'
  | 'renewal_30'
  | 'manual'
  | 'template'
  | 'review'
  | 'birthday'
  | 'annual';

export interface DraftClientFacts {
  firstName: string | null;
  lastName: string | null;
  stage: string;
  source: string | null;
  isFirstTimeBuyer: boolean | null;
  propertyPriceCents: number | null;
  closingDate: string | null;
  renewalDate: string | null;
  lenderName: string | null;
}

export function clientDisplayName(facts: DraftClientFacts): string {
  return (facts.firstName ?? '').trim() || 'there';
}

function signOff(bookingUrl: string | null): string {
  const book = bookingUrl
    ? ` Grab a time here: ${bookingUrl}`
    : '';
  return ` — Nidhi, Findle Finance.${book}`;
}

/**
 * First reply to a new lead: greeting + one qualification question.
 * The question is the next unanswered step of the spine
 * (purpose → timeline → first-time buyer → home to sell → mortgage
 * → has agent), judged from what the file already holds. Nothing is
 * assumed: an unanswered step is asked, never stated.
 */
export function draftFirstReply(
  facts: DraftClientFacts,
  bookingUrl: string | null,
): { body: string; nextQuestion: string } {
  const name = clientDisplayName(facts);
  const next = nextQualificationQuestion(facts);
  const body =
    `Hi ${name}, it's Nidhi from Findle Finance. Thanks for reaching out${facts.source ? ` about ${facts.source}` : ''} — happy to help with the mortgage side. ${next.question}${signOff(bookingUrl)}`;
  return { body, nextQuestion: next.key };
}

export interface SpineStep {
  key: string;
  question: string;
}

/**
 * The next unanswered qualification step, from the file's stored
 * facts only. Order is the spine: purpose → timeline → first-time
 * buyer → home to sell → mortgage → has agent. The engine can only
 * see the steps the file stores — purpose (source), timeline
 * (closing_date) and mortgage (property price). First-time buyer,
 * home-to-sell and has-agent have no stored field, so the broker
 * asks those in person and records the answer as a note; the engine
 * never repeats a question it cannot see answered. When the three
 * stored steps are all present, the next step is to book.
 */
export function nextQualificationQuestion(facts: DraftClientFacts): SpineStep {
  // Purpose: the file's source names it when present; otherwise ask.
  if (!facts.source) {
    return {
      key: 'purpose',
      question: 'Are you buying your first home, moving up, renewing, or refinancing?',
    };
  }
  // Timeline: no closing date stored yet — ask.
  if (!facts.closingDate) {
    return {
      key: 'timeline',
      question: 'When are you hoping to buy — and are you pre-approved yet?',
    };
  }
  // Mortgage: no property price stored yet — ask.
  if (facts.propertyPriceCents === null) {
    return {
      key: 'mortgage',
      question: 'What price range are you looking at, and how much do you have for a down payment?',
    };
  }
  return {
    key: 'ready',
    question: 'Shall we book a quick call to go over your options?',
  };
}

/**
 * Follow-up draft after a reply: acknowledges what the client said
 * (passed in as the broker's own summary — never invented) and asks
 * the next spine question.
 */
export function draftQualificationFollowUp(
  facts: DraftClientFacts,
  clientSaid: string,
  bookingUrl: string | null,
): { body: string; nextQuestion: string } {
  const name = clientDisplayName(facts);
  const next = nextQualificationQuestion(facts);
  const said = clientSaid.trim().slice(0, 200);
  const body =
    `Hi ${name}, it's Nidhi from Findle Finance. Thanks — ${said ? `"${said}" — noted. ` : ''}${next.question}${signOff(bookingUrl)}`;
  return { body, nextQuestion: next.key };
}

/** 'YYYY-MM-DD' → 'Dec 1, 2026'. Parsed by parts, never via Date. */
function formatDay(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (!y || !m || !d) return iso.slice(0, 10);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/**
 * Renewal check-in draft for a funded client. The renewal date and
 * lender come from the file — both must be present for the 120/90/60
 * drafts to read naturally; when the lender is unknown the draft says
 * so by not naming one. Never quotes a rate, never promises one.
 */
export function draftRenewalMessage(
  facts: DraftClientFacts,
  daysOut: 120 | 90 | 60 | 30,
): string {
  const name = clientDisplayName(facts);
  const renewal = facts.renewalDate ? formatDay(facts.renewalDate) : 'coming up';
  const lender = facts.lenderName ? ` with ${facts.lenderName}` : '';
  if (daysOut === 120) {
    return (
      `Hi ${name}, it's Nidhi from Findle Finance. Your mortgage renewal${lender} is coming up on ${renewal} — about 4 months out. ` +
      `Worth a quick review now while there's time to compare options. Want me to run the numbers for you? — Nidhi, Findle Finance.`
    );
  }
  if (daysOut === 90) {
    return (
      `Hi ${name}, it's Nidhi from Findle Finance. Your renewal${lender} is about 3 months away (${renewal}). ` +
      `I can review what your lender offers against the market and tell you plainly whether it's worth switching or staying. Shall I take a look? — Nidhi, Findle Finance.`
    );
  }
  if (daysOut === 60) {
    return (
      `Hi ${name}, it's Nidhi from Findle Finance. Your renewal${lender} is about 2 months away (${renewal}). ` +
      `If you'd like me to compare options and hold a rate while you decide, now's the time. Want to book a quick call? — Nidhi, Findle Finance.`
    );
  }
  return (
    `Hi ${name}, it's Nidhi from Findle Finance. Your renewal${lender} is about a month away (${renewal}). ` +
    `If you haven't locked anything in yet, let's talk this week — I can review your options and get things moving. — Nidhi, Findle Finance.`
  );
}

/**
 * The approved Findle reactivation template, rendered for the Outbox
 * so the broker sees EXACTLY what Meta will send (the template body
 * is Meta-locked and cannot be edited). Used only when the 24-hour
 * free-form window has closed — free-form text cannot go out then.
 */
export function renderReactivationTemplate(firstName: string, hook: string): string {
  const name = firstName.trim() || 'there';
  return (
    `Hi ${name}, this is Findle. You had reached out about ${hook}. ` +
    `Quick update: rates have come down, prices have softened, and a few options that fit your budget just opened up. ` +
    `Want us to send you the top picks? Just tap below.`
  );
}

/** The hook text for the template's {{2}} parameter, from the file. */
export function templateHookFor(facts: DraftClientFacts): string {
  if (facts.source) return facts.source;
  return 'your mortgage';
}

// ---------------------------------------------------------------------------
// Phase 2 + 3 — reactivation drafts (spec §5 review, §6 birthday/annual).
// Same rules as above. The booking link, when one is set, comes only
// from the signOff helper — never pasted raw. The review link is the
// broker's own Google review URL, supplied by Nidhi; when it is null
// the draft contains NO link at all and asks the client to reply so
// Nidhi can send the link herself. Never link anywhere else.
// ---------------------------------------------------------------------------

/**
 * Google review ask, drafted 7 days after funding (one per funded
 * file, never repeated — the generator enforces that with
 * review_asked_at). When reviewUrl is null the body contains no link:
 * the client replies and Nidhi sends the link. Never quotes a rate,
 * never promises anything.
 */
export function draftReviewAsk(
  facts: DraftClientFacts,
  reviewUrl: string | null,
  bookingUrl: string | null = null,
): string {
  const name = clientDisplayName(facts);
  const link = (reviewUrl ?? '').trim();
  if (!link) {
    return (
      `Hi ${name}, it's Nidhi from Findle Finance. It's been a week since your mortgage funded — thank you for trusting me with it. ` +
      `If you have a moment, would you share a few words about your experience? Just reply to this message and I'll send you the link — it only takes a minute, and it means a lot.${signOff(bookingUrl)}`
    );
  }
  return (
    `Hi ${name}, it's Nidhi from Findle Finance. It's been a week since your mortgage funded — thank you for trusting me with it. ` +
    `If you have a moment, would you share a few words about your experience? Here's the link: ${link} — it only takes a minute, and it means a lot.${signOff(bookingUrl)}`
  );
}

/**
 * Birthday draft: one per year, on the client's birthday (the
 * generator enforces the once-a-year rule with birthday_draft_year).
 * No figures, no rate, no promise — a greeting and an open door.
 */
export function draftBirthday(
  facts: DraftClientFacts,
  bookingUrl: string | null = null,
): string {
  const name = clientDisplayName(facts);
  return (
    `Hi ${name}, it's Nidhi from Findle Finance. Happy birthday! Wishing you a wonderful year ahead — ` +
    `and if anything changes on the mortgage side this year, I'm one message away.${signOff(bookingUrl)}`
  );
}

/**
 * Annual check-in draft: on the anniversary of the client's closing
 * date (the generator enforces the once-a-year rule with
 * annual_draft_year). Never quotes a rate or promises one — it asks
 * whether anything changed and offers a review.
 */
export function draftAnnualCheckIn(
  facts: DraftClientFacts,
  bookingUrl: string | null = null,
): string {
  const name = clientDisplayName(facts);
  return (
    `Hi ${name}, it's Nidhi from Findle Finance. It's been a year since you closed on your home — happy anniversary! ` +
    `Anything changed on the mortgage side — income, plans, or just questions? Happy to take a quick look if it would help.${signOff(bookingUrl)}`
  );
}
