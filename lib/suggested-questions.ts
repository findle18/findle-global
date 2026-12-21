// lib/suggested-questions.ts — the hero's suggested-question pool
// (Sam, Nov 24, 2026: "there should be many other tabs and that should
// keep on changing so that customers get the right kind of questions
// in their mind").
//
// The hero shows ONE window of SUGGESTED_WINDOW_SIZE questions at a
// time; the client rotates the window through this pool every few
// seconds (RedesignClient) so a visitor who lingers sees fresh ideas
// — cities, budgets, home types, registrations, deposits, closings,
// and cheapest / newest angles. Every question is phrased so the Ask
// Findle pipeline (deterministic filters + title lookup + superlative
// ranking) can actually answer it from listing data; nothing here
// promises a figure the data does not publish.

export const SUGGESTED_QUESTIONS: string[] = [
  "What's new in Oakville?",
  'Condos under $650K?',
  "Who's taking registrations?",
  'Cheapest project in Ajax?',
  'Townhomes in Brampton under $700K?',
  "What's selling in Mississauga?",
  'Detached homes in Caledon?',
  'Newest launches in Vaughan?',
  '3-bedroom townhomes in Milton?',
  'Condos in Toronto under $800K?',
  "What's new in Pickering?",
  'Stacked townhomes in Mississauga?',
  'Semi-detached homes in Brampton?',
  'Projects in Niagara Falls under $500K?',
  'Largest homes in Oakville?',
  "What's the deposit for Maya Towns?",
  'Freehold townhomes in Brampton?',
  "What's new in Whitby?",
  'Condos in Markham under $700K?',
  'Townhomes in Ajax under $650K?',
  "Who's taking registrations in Brampton?",
  // Finance (Nov 27, 2026): the Ask pipeline answers these with the
  // finance answer + calculator pointers (lib/answer-compose
  // composeFinanceAnswer) — same as the Finance-tab hints.
  'What is my monthly mortgage payment?',
  'How much cash do I need before closing?',
];

export const SUGGESTED_WINDOW_SIZE = 3;

/** The window of questions shown at a rotation offset (wraps around). */
export function suggestedWindow(offset: number, size: number = SUGGESTED_WINDOW_SIZE): string[] {
  const pool = SUGGESTED_QUESTIONS;
  if (!pool.length) return [];
  const start = ((offset % pool.length) + pool.length) % pool.length;
  const out: string[] = [];
  for (let i = 0; i < Math.min(size, pool.length); i++) out.push(pool[(start + i) % pool.length]);
  return out;
}
