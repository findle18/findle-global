// lib/talk-helpers.ts — pure helpers shared by the text chat surfaces
// (/api/chat and the ChatWidget). Kept free of DOM/browser APIs so they
// are unit-testable in tests/talk-navigator.test.ts.
//
// (The voice navigator that originally shared this file was removed
// 2026-11-14; its speech-only helpers — extractProjectSlugs,
// plainTextForSpeech, spokenSummary — went with it.)

/** Human price-basis label, matching the project page (app/projects/[slug]). */
export function priceBasisLabel(basis: string | null | undefined): string {
  switch ((basis || '').trim().toLowerCase()) {
    case 'net':
    case 'net_of_rebate':
      return 'Net of HST rebate';
    case 'inclusive':
    case 'hst_included':
      return 'HST included';
    case 'exclusive':
    case 'hst_extra':
      return 'HST extra';
    default:
      return 'Price basis not published';
  }
}
