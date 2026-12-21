// lib/finance-pilot.ts — Findle Finance pilot configuration.
//
// The pilot is the 20 F02-verified projects (see
// ~/workspace/findle-seo-days1-14/f02-verification-log.md). Every id below
// was verified against live c21_portal_listings on 2026-11-06: all 20
// resolve. To change the pilot, edit PILOT_PROJECT_IDS here — nothing
// else in the codebase hard-codes the pilot list.
//
// Deposit completeness is recorded honestly per project from the live
// rows (2026-11-06): only 19 of 755 listings in c21_portal_listings
// publish ANY deposit info, so 6 of the 20 pilot projects have no
// deposit structure on file. A missing deposit never blocks a plan —
// the finance UI must show "deposit not published" rather than invent
// a figure.
//
// Hard rules carried over from the F02 work: never invent prices,
// deposits, rates or licence details; never mention broker commission
// or co-op anywhere; never scrape REALM/TRREB.

export const PILOT_ENABLED = true;

/** id, title, city — titles/cities as stored in c21_portal_listings. */
export const PILOT_PROJECT_META: ReadonlyArray<{
  id: string;
  title: string;
  city: string;
}> = [
  { id: 'cb979544-f156-4be2-ab72-07b14750ae4e', title: 'Five Oaks', city: 'Oakville' },
  { id: '13e7a826-deb5-4886-aa8f-1291f6367b89', title: 'North Gate Trails', city: 'Ajax' },
  { id: 'e48448b5-9708-4112-a3de-fb276723cd23', title: 'UpTown Woodbridge', city: 'Vaughan' },
  { id: 'dfedf3af-a399-4818-877d-51eb7d042204', title: 'Derry Lane', city: 'Mississauga' },
  { id: '98c43e62-bd5a-4f2f-989c-84e377d9bfd3', title: 'Abacot Hill', city: 'Mississauga' },
  { id: '3edf8641-ec7d-43f6-a03a-46c2cc252be8', title: 'St Davids Collection', city: 'Niagara-on-the-Lake' },
  { id: '2f09688a-a685-4b81-a40b-447857fe5afa', title: 'Founders Walk', city: 'Whitchurch-Stouffville' },
  { id: 'e71b8bad-9ea3-48f8-878b-ee29e3f03bd7', title: 'North Hill', city: 'Bolton' },
  { id: 'bf320d01-d999-45f2-8a37-6374dbcf214d', title: 'Valley Brooke Townhomes', city: 'Vaughan' },
  { id: 'db9cafb9-5297-4861-8bc3-6aaaba8f69c8', title: 'Meadowvale Brooks', city: 'Mississauga' },
  { id: '29dbd6ed-4e58-47ac-8f50-8114c55aa5ee', title: 'Queensville', city: 'East Gwillimbury' },
  { id: '3cf4646d-1f8a-4470-be4d-6ac4785abd4b', title: 'Arbor Grove', city: 'Brampton' },
  { id: 'f1157cb0-cdc2-447c-9741-371cf43e5cea', title: 'Rolling Woods', city: 'Brampton' },
  { id: 'c8e3faf3-8e82-401a-ae96-222f702146c0', title: 'OG Urban Towns', city: 'Mississauga' },
  { id: '6fcb846e-a369-4432-a307-d47b7afb851e', title: 'Bridgelands', city: 'Vaughan' },
  { id: '76e1059a-6bf4-4d29-b459-824fdfbdf4e2', title: 'Westfield - The Grand Semis', city: 'Brampton' },
  { id: 'e952536d-2758-4184-97d8-9be0e85490f2', title: 'Avenue Towns', city: 'Markham' },
  { id: '866a63b5-d9e6-439e-9d18-eba65ca48356', title: 'Heartlake Collection', city: 'Brampton' },
  { id: '2f766731-3055-4591-848c-4eb262a6ba09', title: 'Soleil', city: 'Milton' },
  { id: '61d5309c-0b19-416f-95bd-6bdce22c9d28', title: 'Navera at Mayfield Village', city: 'Brampton' },
];

/** The 20 F02-verified pilot project ids (c21 UUIDs). */
export const PILOT_PROJECT_IDS: string[] = PILOT_PROJECT_META.map((p) => p.id);

export function isPilotProject(id: string): boolean {
  return PILOT_ENABLED && PILOT_PROJECT_IDS.includes(id);
}

export interface PilotCompleteness {
  /** True when the live c21_portal_listings row publishes a deposit_list. */
  hasDepositInfo: boolean;
  /** Honest note on what finance data is missing for this project. */
  note: string;
}

/**
 * Per-project finance-data completeness, from the live rows checked
 * 2026-11-06. 14 of 20 publish a deposit structure; 6 publish none.
 * "Deposit published" means the row's deposit_list is non-empty — it
 * does not mean every milestone is verified; see the per-project note.
 */
export const PILOT_COMPLETENESS: Record<string, PilotCompleteness> = {
  'cb979544-f156-4be2-ab72-07b14750ae4e': {
    hasDepositInfo: true,
    note: 'Deposit structure published (towns/singles totals, staged to 330 days). Per-model bed counts and sqft not published; post-grand-opening terms unconfirmed.',
  },
  '13e7a826-deb5-4886-aa8f-1291f6367b89': {
    hasDepositInfo: true,
    note: 'Deposit structure published (per-collection totals + milestones, payee on file). Assignment terms not published.',
  },
  'e48448b5-9708-4112-a3de-fb276723cd23': {
    hasDepositInfo: true,
    note: 'Deposit structure published (standard + accelerated schedules, payee on file). Assignment terms and per-collection closing dates not published.',
  },
  'dfedf3af-a399-4818-877d-51eb7d042204': {
    hasDepositInfo: true,
    note: 'Deposit structure published (towns/semis/detached totals + payee). Assignment terms and development-charge treatment not published.',
  },
  '98c43e62-bd5a-4f2f-989c-84e377d9bfd3': {
    hasDepositInfo: true,
    note: 'Deposit structure published (33ft/50ft schedules + payee). Windsor 50ft bed count and occupancy dates not published.',
  },
  '3edf8641-ec7d-43f6-a03a-46c2cc252be8': {
    hasDepositInfo: true,
    note: 'Deposit structure published (towns/detached schedules + payee). Assignment terms, development charges and occupancy dates not published.',
  },
  '2f09688a-a685-4b81-a40b-447857fe5afa': {
    hasDepositInfo: true,
    note: 'Deposit structure published (towns/detached totals + payee). Assignment terms, development charges and occupancy dates not published.',
  },
  'e71b8bad-9ea3-48f8-878b-ee29e3f03bd7': {
    hasDepositInfo: true,
    note: 'Deposit structure published (towns/detached schedules + payee). Assignment terms, development charges and occupancy dates not published.',
  },
  '03064c2d-722e-4b3c-ac26-246b2a854285': {
    hasDepositInfo: true,
    note: 'Deposit structure published (staged schedule). Deposit payee, assignment terms and development-charge treatment not published.',
  },
  'db9cafb9-5297-4861-8bc3-6aaaba8f69c8': {
    hasDepositInfo: true,
    note: 'Deposit structure published (semis/singles totals + payee). Occupancy dates, assignment terms and development-charge treatment not published.',
  },
  '29dbd6ed-4e58-47ac-8f50-8114c55aa5ee': {
    hasDepositInfo: true,
    note: 'One deposit line on file, but it is third-party-sourced (earlier phases) — new-release deposit terms, payee, occupancy and assignment terms are all unconfirmed.',
  },
  '3cf4646d-1f8a-4470-be4d-6ac4785abd4b': {
    hasDepositInfo: false,
    note: 'No deposit structure published. No deposit details, incentives or assignment terms on file — pricing from the builder site only.',
  },
  'f1157cb0-cdc2-447c-9741-371cf43e5cea': {
    hasDepositInfo: true,
    note: 'Deposit total published (builder deck, June 2026 — dated). Exact starting price, deposit payee and current incentives unconfirmed; price list is VIP-gated.',
  },
  'c8e3faf3-8e82-401a-ae96-222f702146c0': {
    hasDepositInfo: true,
    note: 'Deposit terms published (10% within 180 days, Oct 2026 broker email). Deposit payee unconfirmed (July list only); entry price has an unresolved third-party conflict.',
  },
  '6fcb846e-a369-4432-a307-d47b7afb851e': {
    hasDepositInfo: true,
    note: 'Deposit structure published (OPUS + DECO schedules, Nov 9–10, 2026: towns $80,000; 26\'/32\' detached $110,000; 38\' $150,000; 42\' $170,000). Arista deposit structure UNKNOWN — not in the Nov 10 release documents, never invented. No closing dates published.',
  },
  '76e1059a-6bf4-4d29-b459-824fdfbdf4e2': {
    hasDepositInfo: false,
    note: 'No deposit structure published — nothing published for this product yet (price, plans, occupancy all unpublished). Do not import figures from other Westfield phases.',
  },
  'e952536d-2758-4184-97d8-9be0e85490f2': {
    hasDepositInfo: false,
    note: 'No deposit structure published. Price, deposits, occupancy, assignment and incentives all unpublished.',
  },
  '866a63b5-d9e6-439e-9d18-eba65ca48356': {
    hasDepositInfo: false,
    note: 'No deposit structure published. Price, beds, sqft, deposits and occupancy all unpublished. Do not merge with other Heartlake-named projects.',
  },
  '2f766731-3055-4591-848c-4eb262a6ba09': {
    hasDepositInfo: false,
    note: 'No deposit structure published. Deposit structure, assignment terms and development charges unpublished (third-party 10% claim is unverified — do not quote).',
  },
  '61d5309c-0b19-416f-95bd-6bdce22c9d28': {
    hasDepositInfo: true,
    note: 'Deposit structure published (14-instalment schedule, portal-verified Nov 6, 2026). Deposit payee not in portal docs; per-model prices unpublished.',
  },
};

/**
 * Reconcile the static pilot completeness note against the live record
 * (Dec 3, 2026 audit — Arbor Grove). PILOT_COMPLETENESS is a Nov 6, 2026
 * snapshot; the listing record is the source of truth. When the note's
 * deposit claim contradicts the record's actual deposit schedule (note
 * says none published but a schedule is on file, or vice versa), the
 * stale note is dropped entirely rather than shown beside figures that
 * disprove it. Notes whose deposit claim still matches the record pass
 * through unchanged.
 */
export function reconciledPilotNote(
  id: string,
  hasDepositSchedule: boolean,
): string {
  const note = PILOT_COMPLETENESS[id]?.note ?? '';
  if (!note) return '';
  const claimsNone = /no deposit structure published/i.test(note);
  const claimsPublished =
    /deposit (structure|total|terms) published|one deposit line on file/i.test(note);
  // claimsNone wins first: "No deposit structure published" also
  // contains the claimsPublished substring.
  if (claimsNone) return hasDepositSchedule ? '' : note;
  if (claimsPublished && !hasDepositSchedule) return '';
  return note;
}
