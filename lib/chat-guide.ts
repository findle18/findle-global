// lib/chat-guide.ts — the guided-journey spine for the Findle chat
// surfaces (Phase A, Nov 12, 2026). Pure helpers, shared by /api/chat
// (stage + next action) and the ChatWidget (progress line + quick-reply
// chips), modelled on Paige's flow at houseme.ai: results first, one
// question at a time, quick replies at every stage, and the details
// ask only AFTER value is on screen — never a form blocking guidance.
//
// The journey has four stages:
//   1 — what the visitor wants (city → budget → home type)
//   2 — their matches (cards on screen)
//   3 — the numbers (one project in focus; deposits + cash to close)
//   4 — the next step (VIP package / a human from the Sales team)

import type { SearchFilters } from "./project-matching";
import { parseProjectId } from "./project-resolver";
const canonicalId = (id: string) => parseProjectId(id).canonicalRouteId ?? id;

export type GuideStage = 1 | 2 | 3 | 4;

export const STAGE_LABELS: Record<GuideStage, string> = {
  1: "What you’re looking for",
  2: "Your matches",
  3: "The numbers",
  4: "Your next step",
};

export function stageProgressText(stage: GuideStage): string {
  return `Step ${stage} of 4 — ${STAGE_LABELS[stage]}`;
}

export interface StageSignals {
  /** Properties are on screen for this reply. */
  propertyCount: number;
  /** One named project is the focus of this reply (title match). */
  hasTitleFocus: boolean;
  /** Contact details were shared but consent is still outstanding. */
  consentRequired: boolean;
  /** A lead has been captured (chat consent or VIP modal). */
  leadCaptured: boolean;
}

export function deriveStage(s: StageSignals): GuideStage {
  if (s.leadCaptured || s.consentRequired) return 4;
  if (s.hasTitleFocus) return 3;
  if (s.propertyCount > 0) return 2;
  return 1;
}

export interface NextActionProject {
  id: string;
  title: string;
}

export interface ChatNextAction {
  /**
   * link    — a plain deep link (expert page, a project's breakdown).
   * vip     — opens the VIP capture modal for a project.
   * finance — Phase 1 (F8): the mortgage terminal step — deep link to
   *           the Findle Finance intro path (Nidhi's introduction
   *           form), the second of Sam's two end outcomes.
   * meeting — Phase 1 (F8): the meeting terminal step — /talk-to-sam
   *           prefilled with the visitor's intent and the project
   *           under discussion, the first end outcome.
   * none    — no button; the guided chips steer.
   */
  kind: "link" | "vip" | "finance" | "meeting" | "none";
  label: string;
  href?: string;
  projectId?: string;
  projectTitle?: string;
}

/**
 * Index of the last message carrying a tappable next action, or -1.
 *
 * Phase 3 defect fix (Nov 27, 2026): the widget used to render the
 * action button only on the LAST message, but the send() flow appends
 * a qualification question AFTER the answer that carries the action
 * (e.g. the "Book a consultation" button after a cash answer). The
 * question stole "last" status and the button never rendered. The
 * button belongs to the last message that HAS an action, even when a
 * question follows it.
 */
export function lastActionMessageIndex(
  messages: Array<{ role?: string; content?: string; nextAction?: ChatNextAction | null }>,
): number {
  let idx = -1;
  for (let i = 0; i < messages.length; i++) {
    const a = messages[i]?.nextAction;
    if (a && a.kind !== "none") idx = i;
  }
  return idx;
}

/**
 * The one actionable next step for a reply. A project in focus points
 * at its full breakdown (deposits + cash to close, Findle Finance);
 * otherwise the top match carries the VIP-package offer. Value first:
 * the action is offered alongside the results, never instead of them.
 *
 * Phase 1 (F8, Sam's end objective — Nov 12): every journey should end
 * at a meeting, or at data for Sam or Nidhi. Two intent-driven
 * terminal steps slot in AHEAD of the defaults when the visitor's own
 * words ask for them (never forced before value is delivered):
 *   - meeting intent → the prefilled /talk-to-sam meeting request.
 *   - mortgage intent, or a qualification answer saying the mortgage
 *     hasn't started (Q8) → the Findle Finance intro path (Nidhi).
 */
export function buildNextAction(args: {
  focus: NextActionProject | null;
  top: NextActionProject | null;
  leadCaptured: boolean;
  /** The visitor's latest message asks to meet / book / talk to Sam. */
  meetingIntent?: boolean;
  /** Button label for the meeting step — defaults to the established
   *  "Request a meeting about …" wording. Phase 3 (item 15) passes
   *  "Book a consultation" for a cash answer, where the meeting is the
   *  offered next step rather than the visitor's own ask. */
  meetingLabel?: string;
  /** The visitor's latest message is about mortgages / pre-approval. */
  mortgageIntent?: boolean;
  /** Q8 says the mortgage has not started — arm the Nidhi step at a numbers moment. */
  mortgageArmed?: boolean;
  /** The visitor asked for the VIP package — the capture IS the step. */
  vipIntent?: boolean;
}): ChatNextAction {
  if (args.meetingIntent) {
    return {
      kind: "meeting",
      label: args.meetingLabel ?? (args.focus ? `Request a meeting about ${args.focus.title}` : "Request a meeting with the Sales team"),
      href: args.focus
        ? `/talk-to-sam?type=consultation&project=${encodeURIComponent(args.focus.title)}`
        : "/talk-to-sam?type=consultation",
      projectId: args.focus?.id,
      projectTitle: args.focus?.title,
    };
  }
  if (args.mortgageIntent || args.mortgageArmed) {
    return {
      kind: "finance",
      label: "Talk to the mortgage expert",
      href: args.focus
        ? `/finance/test-my-purchase?project=${encodeURIComponent(canonicalId(args.focus.id))}#mortgage-help`
        : "/finance#mortgage-help",
      projectId: args.focus?.id,
      projectTitle: args.focus?.title,
    };
  }
  if (args.leadCaptured) {
    return {
      kind: "link",
      label: "Talk to a Findle Expert",
      href: "/talk-to-sam",
    };
  }
  if (args.vipIntent && (args.focus || args.top)) {
    const p = args.focus || args.top!;
    return {
      kind: "vip",
      label: "Send me the VIP package",
      projectId: p.id,
      projectTitle: p.title,
    };
  }
  if (args.focus) {
    return {
      kind: "link",
      label: `Get the full breakdown — ${args.focus.title}`,
      href: `/finance/test-my-purchase?project=${canonicalId(args.focus.id)}`,
      projectId: args.focus.id,
      projectTitle: args.focus.title,
    };
  }
  if (args.top) {
    return {
      kind: "vip",
      label: "Send me the VIP package",
      projectId: args.top.id,
      projectTitle: args.top.title,
    };
  }
  return { kind: "none", label: "" };
}

// ---------------------------------------------------------------------------
// Quick-reply chips (client-side). A chip either sends a message in the
// visitor's voice (parsed by the same filters pipeline) or links out.
// Chips are derived from the visitor's actual state and the actual
// returned cards — neighbourhoods come from the cards, never invented.
// ---------------------------------------------------------------------------

export interface GuideChip {
  label: string;
  send?: string;
  href?: string;
}

const CITY_CHIPS = ["Brampton", "Mississauga", "Vaughan", "Toronto", "Oakville", "Milton"];
const BUDGET_CHIPS = ["Under $800K", "Under $1M", "Under $1.5M"];
const TYPE_CHIPS = ["Townhouse", "Condo", "Detached"];

export interface ChipCard {
  neighborhood?: string | null;
}

export function guideChips(args: {
  stage: GuideStage;
  filters: SearchFilters | null;
  cards: ChipCard[];
  focusHref?: string | null;
}): GuideChip[] {
  const { stage, filters, cards } = args;
  if (stage === 1) {
    if (!filters || !filters.city) {
      return CITY_CHIPS.map((c) => ({ label: c, send: `I’m looking in ${c}` }));
    }
    if (!filters.maxPrice) {
      return BUDGET_CHIPS.map((b) => ({ label: b, send: b }));
    }
    if (!filters.propertyType) {
      return TYPE_CHIPS.map((t) => ({ label: t, send: t }));
    }
    return [{ label: "Show me what matches", send: "Show me what matches what I asked for" }];
  }
  if (stage === 2) {
    const hoods = [...new Set(cards.map((c) => (c.neighborhood || "").trim()).filter(Boolean))].slice(0, 2);
    return [
      ...hoods.map((h) => ({ label: h, send: `Homes in ${h}` })),
      { label: "Cheaper options", send: "Show me cheaper options" },
      { label: "More bedrooms", send: "Show me homes with more bedrooms" },
      { label: "Show me more", send: "Show me more options" },
    ];
  }
  if (stage === 3) {
    const chips: GuideChip[] = [];
    if (args.focusHref) chips.push({ label: "Get the full breakdown", href: args.focusHref });
    chips.push({ label: "What are the deposits?", send: "What are the deposits for this project?" });
    chips.push({ label: "See other matches", send: "Show me the other matches too" });
    chips.push({ label: "Talk to a Findle Expert", href: "/talk-to-sam" });
    return chips;
  }
  // Stage 4 — details are with the Sales team; keep the door open both ways.
  return [
    { label: "Talk to a Findle Expert", href: "/talk-to-sam" },
    { label: "Keep looking", send: "I’d like to keep looking at other projects" },
  ];
}

/** Per-property reaction chips (Paige pattern), rendered on each card. */
export function propertyChips(card: { title: string; city: string }): GuideChip[] {
  return [
    { label: "I like this one", send: `I like this one: ${card.title} — what are the deposits and next steps?` },
    { label: "Not quite right", send: `Not quite right — what else is similar to ${card.title}?` },
    { label: "What’s the area like?", send: `What’s the area like around ${card.title} in ${card.city}?` },
  ];
}
