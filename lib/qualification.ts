// lib/qualification.ts — Sam's qualification spine for the guided
// Findle chat (Phase 1 accuracy, F9 — Nov 12, 2026).
//
// Sam's direction (Nov 12): "Ask correct qualifying questions", and the
// bot's end objective is a meeting, or data for Sam or Nidhi. The spine:
//
//   Q1 location · Q2 type + beds · Q3 budget   → the search filters,
//        asked BEFORE first results (they drive matching).
//   Q4 timeline · Q5 purpose · Q6 first-time buyer · Q7 home to sell ·
//   Q8 mortgage status                          → asked AFTER first
//        results are on screen (value before capture), one at a time.
//   Q9 already working with an agent            → asked LATE, at the
//        capture moment (stage 3→4). If yes, Sam's team respects the
//        relationship — it is recorded, never steered around (D16).
//
// Every question is skippable; a skipped question simply leaves its
// field empty. Answers are held client-side, echoed to /api/chat with
// each POST (the same pattern as the filters), and — when a consented
// capture happens — written into the leads table's EXISTING CRM
// columns (budget / areas / intent / timeline / financing). No schema
// change: those columns were added by migration 006 and the original
// leads table, and the ai_chat insert used to leave every one empty.

export interface QualificationState {
  /** Q4 — hoping to buy / move in when. Free-text chip label. */
  timeline: string | null;
  /** Q5 — 'live' | 'invest' | 'both'. */
  purpose: string | null;
  /** Q6 — first-time buyer. */
  firstTimeBuyer: boolean | null;
  /** Q7 — has a home to sell. */
  homeToSell: boolean | null;
  /** Q8 — mortgage status, talk-to-sam FINANCING_STAGES vocabulary. */
  mortgageStatus: string | null;
  /** Q9 — already working with an agent (recorded, respected). */
  hasAgent: boolean | null;
}

export function emptyQualification(): QualificationState {
  return {
    timeline: null,
    purpose: null,
    firstTimeBuyer: null,
    homeToSell: null,
    mortgageStatus: null,
    hasAgent: null,
  };
}

/** Validate qualification state arriving from a client before it is trusted. */
export function sanitizeQualification(raw: unknown): QualificationState {
  const out = emptyQualification();
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Record<string, unknown>;
  const str = (v: unknown, max = 40): string | null =>
    typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
  const tri = (v: unknown): boolean | null => (v === true ? true : v === false ? false : null);
  out.timeline = str(r.timeline);
  const purpose = str(r.purpose, 12);
  out.purpose = purpose === "live" || purpose === "invest" || purpose === "both" ? purpose : null;
  out.firstTimeBuyer = tri(r.firstTimeBuyer);
  out.homeToSell = tri(r.homeToSell);
  out.mortgageStatus = str(r.mortgageStatus);
  out.hasAgent = tri(r.hasAgent);
  return out;
}

export type QualKey = keyof QualificationState;

export interface QualQuestion {
  key: QualKey;
  /** Asked when this stage is first reached (4/5/6/7/8 after results; 9 late). */
  askAtStage: 2 | 3 | 4;
  prompt: string;
  chips: { label: string; value: string | boolean | null }[];
}

const SKIP = { label: "Skip", value: null };

export const QUAL_QUESTIONS: QualQuestion[] = [
  {
    key: "timeline",
    askAtStage: 2,
    prompt: "Quick one so I can steer you right — when are you hoping to buy or move in?",
    chips: [
      { label: "0–3 months", value: "0–3 months" },
      { label: "3–6 months", value: "3–6 months" },
      { label: "6–12 months", value: "6–12 months" },
      { label: "12+ months", value: "12+ months" },
      { label: "Just researching", value: "Just researching" },
      SKIP,
    ],
  },
  {
    key: "purpose",
    askAtStage: 2,
    prompt: "Is this a home to live in, or an investment?",
    chips: [
      { label: "To live in", value: "live" },
      { label: "Investment", value: "invest" },
      { label: "Both", value: "both" },
      SKIP,
    ],
  },
  {
    key: "firstTimeBuyer",
    askAtStage: 2,
    prompt: "Are you a first-time buyer?",
    chips: [
      { label: "Yes", value: true },
      { label: "No", value: false },
      SKIP,
    ],
  },
  {
    key: "homeToSell",
    askAtStage: 2,
    prompt: "Do you have a home to sell as part of this move?",
    chips: [
      { label: "Yes", value: true },
      { label: "No", value: false },
      SKIP,
    ],
  },
  {
    key: "mortgageStatus",
    askAtStage: 2,
    prompt: "Where are you with a mortgage?",
    chips: [
      { label: "Pre-approved", value: "Pre-approved" },
      { label: "In progress", value: "Pre-approval in progress" },
      { label: "Not started yet", value: "Not started yet" },
      { label: "No mortgage needed", value: "No mortgage needed" },
      { label: "Prefer not to say", value: "Prefer not to say" },
    ],
  },
  {
    key: "hasAgent",
    askAtStage: 3,
    prompt: "One last thing — are you already working with a real estate agent?",
    chips: [
      { label: "Yes", value: true },
      { label: "No", value: false },
      SKIP,
    ],
  },
];

/** The next question to ask at a stage, or null when the spine is done. */
export function nextQualQuestion(
  q: QualificationState,
  answered: ReadonlySet<QualKey>,
  stage: number,
): QualQuestion | null {
  for (const question of QUAL_QUESTIONS) {
    if (question.askAtStage > stage) continue;
    if (answered.has(question.key)) continue;
    if (q[question.key] !== null) continue;
    return question;
  }
  return null;
}

/** True when Q8 says the visitor has not started a mortgage — the Nidhi routing trigger. */
export function mortgageNotStarted(q: QualificationState): boolean {
  return q.mortgageStatus === "Not started yet" || q.mortgageStatus === "Pre-approval in progress";
}

const PURPOSE_INTENT: Record<string, string> = {
  live: "To live in",
  invest: "Investor",
  both: "Live in + invest",
};

/**
 * Map the qualification answers + search filters onto the leads
 * table's existing CRM columns for a consented chat capture. Only
 * stated values are written — an unanswered question stays null, it
 * is never guessed.
 */
export function qualificationLeadFields(args: {
  qualification: QualificationState;
  city: string | null;
  maxPrice: number | null;
  extractedBudget: string | null;
}): {
  intent: string | null;
  timeline: string | null;
  financing: string | null;
  budget: string | null;
  areas: string | null;
  noteLines: string[];
} {
  const { qualification: q, city, maxPrice, extractedBudget } = args;
  const noteLines: string[] = [];
  if (q.firstTimeBuyer !== null) noteLines.push(`First-time buyer: ${q.firstTimeBuyer ? "yes" : "no"}`);
  if (q.homeToSell !== null) noteLines.push(`Has a home to sell: ${q.homeToSell ? "yes" : "no"}`);
  if (q.hasAgent !== null)
    noteLines.push(
      q.hasAgent
        ? "Already working with an agent — respect that relationship."
        : "Not working with another agent.",
    );
  return {
    intent: q.purpose ? PURPOSE_INTENT[q.purpose] ?? null : null,
    timeline: q.timeline,
    financing: q.mortgageStatus,
    budget:
      maxPrice != null
        ? `Under $${maxPrice.toLocaleString("en-CA")}`
        : extractedBudget,
    areas: city,
    noteLines,
  };
}

/** Short recap fragments for the "what Findle knows" line (widget header / prompt context). */
export function qualificationRecap(q: QualificationState): string[] {
  const parts: string[] = [];
  if (q.timeline) parts.push(`buying ${q.timeline === "Just researching" ? "— just researching" : `in ${q.timeline}`}`);
  if (q.purpose === "live") parts.push("to live in");
  if (q.purpose === "invest") parts.push("investing");
  if (q.purpose === "both") parts.push("live in + invest");
  if (q.firstTimeBuyer) parts.push("first-time buyer");
  if (q.homeToSell) parts.push("has a home to sell");
  if (q.mortgageStatus === "Pre-approved") parts.push("pre-approved");
  if (q.mortgageStatus === "Not started yet") parts.push("mortgage not started");
  return parts;
}
