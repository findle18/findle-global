// lib/cooling-off.ts — Phase D (§17): the single source of truth for
// Ontario new-home cooling-off copy.
//
// Verified November 10, 2026 against primary sources:
// - Condominium Act, 1998, s. 73 — new-condominium 10-day rescission right
//   (unchanged): https://www.ontario.ca/laws/statute/98c19
// - HCRA Directives & Advisories (November 2026): "The new information
//   sheets, addenda and freehold cooling-off period now start
//   January 1, 2028."
//   https://www.hcraontario.ca/conduct-requirements/hcra-directives-advisories/
// - O. Reg. 290/26: "THIS REGULATION IS NOT YET IN FORCE. It comes into
//   force on January 1, 2028" — applies to purchase agreements entered
//   into on or after that date; excludes vacant-land condominium homes
//   and homes on a parcel of tied land for a common elements condominium
//   corporation (s. 2(1)).
//   https://www.ontario.ca/laws/regulation/260290
//
// The previously planned 2027 start date was revised to
// January 1, 2028 — any copy still saying 2027 is stale. The exact
// trigger mechanics (which documents start the 10 days) and any
// agreement-specific deadline are for the buyer's lawyer; this copy
// states only what the sources above establish. Final wording still
// needs counsel review (audit §12 / Phase D report).

export const COOLING_OFF_CHECKED_DATE = 'November 10, 2026';

export const COOLING_OFF_SOURCES = {
  condoAct: 'https://www.ontario.ca/laws/statute/98c19',
  hcraDirectives:
    'https://www.hcraontario.ca/conduct-requirements/hcra-directives-advisories/',
  oReg290: 'https://www.ontario.ca/laws/regulation/260290',
} as const;

/** New condominiums bought from a developer — in force today. */
export const COOLING_OFF_CONDO =
  'For a new condominium bought from a developer, Ontario law gives you a 10-day rescission right under the Condominium Act, 1998, s. 73: you may cancel the agreement within 10 days of the later of receiving the fully executed Agreement of Purchase and Sale or the disclosure statement and Condominium Buyer\u2019s Guide, by written notice.';

/** New freehold homes — the position today (no statutory period yet). */
export const COOLING_OFF_FREEHOLD_TODAY =
  'There is no statutory cooling-off period for a new freehold home in Ontario today \u2014 the terms of the Agreement of Purchase and Sale itself govern, so do not sign a freehold APS assuming you have 10 days to change your mind.';

/** New freehold homes — the dated, forward-looking position. */
export const COOLING_OFF_FREEHOLD_FROM_2028 =
  'A statutory 10-day cooling-off period for new freehold homes starts January 1, 2028 (O. Reg. 290/26, not yet in force until then; HCRA Directives & Advisories, November 2026). It applies to purchase agreements entered into on or after that date, and does not cover vacant-land condominium or tied-land (POTL) homes.';

/** The full short-form answer (guide + FAQ): condo split from freehold. */
export const COOLING_OFF_SHORT_ANSWER = `${COOLING_OFF_CONDO} ${COOLING_OFF_FREEHOLD_TODAY} ${COOLING_OFF_FREEHOLD_FROM_2028}`;
