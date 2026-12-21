// lib/findle-score.ts — Findle Score (preview, Dec 12, 2026).
//
// Deterministic, verified-fields-only. The score measures how
// completely a project's decision facts are DOCUMENTED on Findle —
// published price + HST basis, deposit schedule, beds/size, selling
// status + location, builder + dated source. It is NOT a judgement
// of price value, builder quality, investment return, or future
// appreciation: Findle holds no verified comparable/return data to
// score those honestly, so they are never scored or implied.
//
// Rules (Findle standing rules):
//  - Input is the normalized project record (lib/normalized-project):
//    a field scores only when its state is `known`. Unknown = 0 for
//    that factor and is named as missing — never filled, never
//    treated as a defect of the project itself.
//  - A price conflict on file caps the price factor and downgrades
//    confidence: neither figure is presented as settled.
//  - No commission/co-op, no invented price/deposit/date/rebate.
//  - Same input → same score. No AI, no randomness, no dates read
//    from the clock (freshness uses only a dated source cited in
//    the record itself).

import {
  normalizeProjectRow,
  type NormalizedProject,
} from './normalized-project';
import { fieldStatusGaps, hasFieldStatusGap, type ProjectFieldStatus } from './field-status';

export interface FindleScoreFactor {
  key: 'price' | 'deposits' | 'home' | 'status-location' | 'builder-source';
  label: string;
  points: number;
  max: number;
  /** What on file earned the points, in plain words. */
  evidence: string;
  /** What is not on file that would raise this factor, or null. */
  missing: string | null;
}

export type FindleScoreConfidence = 'High' | 'Medium' | 'Low';

export interface FindleScore {
  /** 0–100 documentation score. */
  score: number;
  /** Documentation label — never a quality/return claim. */
  label: 'Well documented' | 'Mostly documented' | 'Partly documented' | 'Lightly documented';
  confidence: FindleScoreConfidence;
  /** Core fields on file, e.g. 8 of 9. */
  coreFieldsKnown: number;
  coreFieldsTotal: number;
  factors: FindleScoreFactor[];
  /** Every missing item across factors, in factor order. */
  missing: string[];
  /** PR2 deductions from shared field status (Truth Sheet unknowns,
   *  unverified floor plans, unrecorded availability, conflicts). */
  deductions: string[];
  /** One-line honest framing, shown wherever the score is shown. */
  disclaimer: string;
}

export const FINDLE_SCORE_DISCLAIMER =
  'Findle Score measures how completely this project is documented on Findle — published price, deposits, home details, status and source. It is not a rating of price value, builder quality, or investment return. Confirm current terms with the builder before an offer.';

export interface FindleScoreOptions {
  /** A conflicting price claim is on file (lib/project-conflicts). */
  priceConflict?: boolean;
  /** Live builder document links on file. */
  documentsCount?: number;
  /** Shared field-status source (lib/field-status) — same unknowns
   *  the Truth Sheet shows. Any gap deducts and caps below 85. */
  fieldStatus?: ProjectFieldStatus;
}

const known = (f: { state: string }) => f.state === 'known';

export function findleScore(
  p: NormalizedProject,
  opts: FindleScoreOptions = {},
): FindleScore {
  const factors: FindleScoreFactor[] = [];

  // --- Price clarity /25: exact price 15 (band 7, conflict-capped 5),
  //     HST basis known 10.
  {
    const exact = known(p.priceCents) && (p.priceCents.value ?? 0) > 0;
    const band = !exact && known(p.priceBand);
    const basisKnown =
      known(p.priceBasis) && p.priceBasis.value !== 'unknown' && p.priceBasis.value !== null;
    let pricePts = exact ? 15 : band ? 7 : 0;
    if (opts.priceConflict && pricePts > 5) pricePts = 5;
    const basisPts = basisKnown ? 10 : 0;
    const evidence = [
      opts.priceConflict
        ? 'Conflicting price claims on file — neither figure is settled'
        : exact
          ? 'Exact starting price published'
          : band
            ? 'Price published as a descriptive range, no exact figure'
            : 'No published price on file',
      basisKnown ? 'HST price basis on file' : 'HST price basis not on file',
    ].join(' · ');
    const missing = opts.priceConflict
      ? 'Builder confirmation of which price governs'
      : !exact
        ? 'Exact published starting price'
        : !basisKnown
          ? 'HST price basis (net / included / extra)'
          : null;
    factors.push({
      key: 'price',
      label: 'Price clarity',
      points: pricePts + basisPts,
      max: 25,
      evidence,
      missing,
    });
  }

  // --- Deposit clarity /20: explicit instalments + total 20,
  //     stated total 14, summary only 8, none 0. Supplements are
  //     never peer plans and never earn deposit points alone.
  {
    const plans = (known(p.deposits) ? (p.deposits.value ?? []) : []).filter(
      (plan) => plan.kind !== 'supplement',
    );
    const explicit = plans.some(
      (plan) => (plan.instalments?.length ?? 0) > 0 && (plan.total !== null || plan.totalText),
    );
    const statedTotal = plans.some((plan) => plan.total !== null || plan.totalText);
    const summaryOnly = plans.length > 0;
    const points = explicit ? 20 : statedTotal ? 14 : summaryOnly ? 8 : 0;
    factors.push({
      key: 'deposits',
      label: 'Deposit clarity',
      points,
      max: 20,
      evidence: explicit
        ? 'Deposit schedule with explicit instalments and total on file'
        : statedTotal
          ? 'Deposit total stated, instalments not fully explicit'
          : summaryOnly
            ? 'Deposit summary on file, no explicit schedule'
            : 'No deposit schedule on file',
      missing: explicit ? null : 'Explicit deposit schedule (amounts + due dates)',
    });
  }

  // --- Home details /20: bedrooms 10, size 10.
  {
    const beds = known(p.beds);
    const sqft = known(p.sqft);
    factors.push({
      key: 'home',
      label: 'Home details',
      points: (beds ? 10 : 0) + (sqft ? 10 : 0),
      max: 20,
      evidence: [
        beds ? 'Bedroom range on file' : 'Bedrooms not published',
        sqft ? 'Size range on file' : 'Size not published',
      ].join(' · '),
      missing: !beds ? 'Bedroom range' : !sqft ? 'Size range (sq ft)' : null,
    });
  }

  // --- Status & location /20: status 8, city 4, verified pin 8.
  {
    const status = p.statusKind !== 'unknown';
    const city = known(p.city);
    const geo = known(p.geo);
    factors.push({
      key: 'status-location',
      label: 'Status & location',
      points: (status ? 8 : 0) + (city ? 4 : 0) + (geo ? 8 : 0),
      max: 20,
      evidence: [
        status ? 'Selling status on file' : 'Selling status not on file',
        city ? 'City on file' : 'City not on file',
        geo ? 'Verified map pin on file' : 'No verified map pin',
      ].join(' · '),
      missing: !status
        ? 'Selling status'
        : !city
          ? 'City'
          : !geo
            ? 'Verified map location'
            : null,
    });
  }

  // --- Builder & source /15: builder 5, dated source cited in the
  //     record 10 (builder documents on file without a dated source: 5).
  {
    const builder = known(p.developer);
    const dated = p.recordSource !== null;
    const docs = (opts.documentsCount ?? 0) > 0;
    factors.push({
      key: 'builder-source',
      label: 'Builder & source',
      points: (builder ? 5 : 0) + (dated ? 10 : docs ? 5 : 0),
      max: 15,
      evidence: [
        builder ? 'Builder on file' : 'Builder not on file',
        dated
          ? `Dated source cited in record (${p.recordSource?.dateLabel})`
          : docs
            ? 'Builder documents on file, no dated source cited'
            : 'No dated builder source on file',
      ].join(' · '),
      missing: !builder
        ? 'Builder name'
        : !dated
          ? 'Dated builder price list / source'
          : null,
    });
  }

  const deductions = opts.fieldStatus ? fieldStatusGaps(opts.fieldStatus) : [];
  const rawScore = factors.reduce((sum, f) => sum + f.points, 0);
  // Any unknown/conflicting decision field: deduct 5 per gap and cap
  // at 84 — never 100, never 'Well documented' beside a Truth Sheet
  // that says Unknown (Arbor Grove contradiction, PR2).
  const score = opts.fieldStatus && hasFieldStatusGap(opts.fieldStatus)
    ? Math.max(0, Math.min(rawScore - 5 * Math.max(deductions.length, 1), 84))
    : rawScore;
  const label =
    score >= 85
      ? 'Well documented'
      : score >= 65
        ? 'Mostly documented'
        : score >= 45
          ? 'Partly documented'
          : 'Lightly documented';

  // Confidence: core fields on file (9), conflict downgrades one level.
  const core = [
    known(p.priceCents) || known(p.priceBand),
    known(p.priceBasis) && p.priceBasis.value !== 'unknown',
    known(p.deposits) && (p.deposits.value ?? []).some((plan) => plan.kind !== 'supplement'),
    known(p.beds),
    known(p.sqft),
    p.statusKind !== 'unknown',
    known(p.city),
    known(p.geo),
    known(p.developer),
  ];
  const coreFieldsKnown = core.filter(Boolean).length;
  let level = coreFieldsKnown >= 8 ? 2 : coreFieldsKnown >= 5 ? 1 : 0;
  if ((opts.priceConflict || (opts.fieldStatus && hasFieldStatusGap(opts.fieldStatus))) && level > 0) level -= 1;
  const confidence: FindleScoreConfidence = level === 2 ? 'High' : level === 1 ? 'Medium' : 'Low';

  return {
    score,
    label,
    confidence,
    coreFieldsKnown,
    coreFieldsTotal: core.length,
    factors,
    missing: [
      ...factors.map((f) => f.missing).filter((m): m is string => m !== null),
      ...deductions,
    ],
    deductions,
    disclaimer: FINDLE_SCORE_DISCLAIMER,
  };
}

// --- Worked examples (labelled samples, scored by the same engine) ---

export interface FindleScoreExample {
  name: string;
  note: string;
  result: FindleScore;
}

const sampleRow = (row: Record<string, unknown>) => normalizeProjectRow(row);

export const FINDLE_SCORE_EXAMPLES: FindleScoreExample[] = [
  {
    name: 'Sample A — fully documented',
    note: 'Exact price + HST basis, explicit deposits, beds/size, verified pin, dated builder price list.',
    result: findleScore(
      sampleRow({
        id: 'sample-a',
        title: 'Sample A',
        developer: 'Sample Builder',
        city: 'Brampton',
        price_text: 'From $711,000',
        price_basis: 'net',
        beds_text: '3 - 5 bedrooms',
        sqft_text: '1,388 - 2,637 Sq.Ft',
        deposit_list: [
          'Towns: $80,000 total — $10,000 on signing, $10,000 in 30 days, $20,000 in 90 days, $20,000 in 180 days, $20,000 in 270 days (per builder price list, Nov 24, 2026)',
        ],
        selling_status: 'Selling Now',
        latitude: 43.7315,
        longitude: -79.7624,
      }),
      { documentsCount: 2 },
    ),
  },
  {
    name: 'Sample B — partly documented',
    note: 'Exact price but HST basis unknown, deposit summary only, no verified pin, no dated source.',
    result: findleScore(
      sampleRow({
        id: 'sample-b',
        title: 'Sample B',
        developer: 'Sample Builder',
        city: 'Milton',
        price_text: 'From $799,900',
        beds_text: '3 - 4 bedrooms',
        sqft_text: '1,500 - 2,100 Sq.Ft',
        deposit_list: ['Deposit: 5% over 12 months'],
        selling_status: 'Selling Now',
      }),
    ),
  },
  {
    name: 'Sample C — lightly documented',
    note: 'Coming soon, price range only, no deposits, beds/size not published.',
    result: findleScore(
      sampleRow({
        id: 'sample-c',
        title: 'Sample C',
        city: 'Whitby',
        price_text: 'From the $700,000s',
        selling_status: 'Coming Soon',
      }),
    ),
  },
];
