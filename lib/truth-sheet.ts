// lib/truth-sheet.ts — Precon Truth Sheet (Phase 2, Sam Dec 14, 2026).
//
// One deterministic sheet per pre-construction project, restricted to
// the fields a buyer must verify before signing: builder, deposit
// structure, levy / development-charge cap, assignment, HST treatment,
// occupancy / completion, and source + date. Every field is either
// quoted from the project record on file (state 'on_file', with the
// record's own wording preserved) or labelled Unknown. Nothing is
// inferred, estimated or back-filled: a capped mortgage rate is not a
// levy cap, a closing-cost line is not an occupancy date, and the
// record's updated_at is never presented as a builder source date.
import { parseDepositLines, type DepositPlan } from './deposits';
import { normalizeProjectRow, type NormalizedPriceBasis } from './normalized-project';

export interface TruthField {
  key: 'builder' | 'deposit' | 'levyCap' | 'assignment' | 'hst' | 'occupancy' | 'source';
  label: string;
  state: 'on_file' | 'unknown';
  /** Record wording / derived label when on file; null when unknown. */
  value: string | null;
  /** Plain-English consequence + what to confirm. Never a new fact. */
  note: string;
}

export interface TruthSheet {
  fields: TruthField[];
  knownCount: number;
  unknownLabels: string[];
  depositPlans: DepositPlan[];
  priceBasis: NormalizedPriceBasis;
  /** Exact starting price in dollars, or null (band/unknown never used). */
  exactPriceDollars: number | null;
}

export interface TruthRow {
  developer?: string | null;
  price_text?: string | null;
  price_basis?: string | null;
  deposit_list?: string[] | null;
  incentives_list?: string[] | null;
  highlights?: string[] | null;
  facts_list?: string[] | null;
  updated_at?: string | null;
  created_at?: string | null;
}

const clean = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 240);

function linesOf(row: TruthRow): string[] {
  const all = [
    ...(Array.isArray(row.highlights) ? row.highlights : []),
    ...(Array.isArray(row.facts_list) ? row.facts_list : []),
    ...(Array.isArray(row.incentives_list) ? row.incentives_list : []),
    ...(Array.isArray(row.deposit_list) ? row.deposit_list : []),
  ];
  return all.filter((l): l is string => typeof l === 'string' && l.trim().length > 0).map(clean);
}

const findLine = (lines: string[], re: RegExp): string | null =>
  lines.find((l) => re.test(l)) ?? null;

export const HST_BASIS_LABEL: Record<NormalizedPriceBasis, string> = {
  net_of_rebate: 'Price shown net of the HST rebate',
  hst_included: 'Price shown inclusive of HST',
  hst_extra: 'Price shown excluding HST — HST applies on top',
  unknown: 'HST treatment not published',
};

const HST_NOTE: Record<NormalizedPriceBasis, string> = {
  net_of_rebate:
    'The rebate is already deducted in the shown price. Rebate eligibility has conditions (occupancy / assignment can change it) — confirm you qualify before relying on this price.',
  hst_included:
    'HST is inside the shown price. Confirm in the purchase agreement how the HST and any rebate are treated on closing.',
  hst_extra:
    'Budget HST on top of the shown price. A new-housing rebate may reduce it if you are eligible — eligibility is not assumed here.',
  unknown:
    'We do not know whether HST is inside this price, on top of it, or net of a rebate. That difference can be tens of thousands — get it in writing from the builder.',
};

export function buildTruthSheet(row: TruthRow): TruthSheet {
  const normalized = normalizeProjectRow(row as Record<string, unknown>);
  const lines = linesOf(row);
  const depositLines = Array.isArray(row.deposit_list) ? row.deposit_list : [];
  const parsed = parseDepositLines(depositLines);
  const plans = parsed.plans.filter((p) => p.kind !== 'supplement');

  const builder =
    normalized.developerCanonical.state === 'known' ? normalized.developerCanonical.value : null;

  const depositValue =
    plans.length === 0
      ? null
      : plans
          .map((p) => {
            const head = p.label ? `${p.label}: ` : '';
            const total =
              p.totalText ??
              (p.total != null ? `$${p.total.toLocaleString('en-CA')} total` : null) ??
              p.summary ??
              p.note ??
              (p.instalments ? `${p.instalments.length} instalments published` : null);
            return total ? `${head}${total}` : null;
          })
          .filter(Boolean)
          .join(' · ') || null;

  // Levy cap: only a cap tied to levies / development charges / closing
  // costs counts. "Capped mortgage rates" and similar promos never match.
  const levyLine = findLine(
    lines,
    /(capped?|cap of|no cap|uncapped)[^|]{0,80}(lev|development charge|closing cost)|(lev|development charge)[^|]{0,80}(capped?|cap|uncapped)|closing costs? capped/i,
  );

  const assignmentLine = findLine(lines, /assignment/i);

  const basis: NormalizedPriceBasis =
    normalized.priceBasis.state === 'known' && normalized.priceBasis.value
      ? normalized.priceBasis.value
      : 'unknown';

  // Occupancy: an event line, never a closing-COST line.
  const occupancyLine = findLine(
    lines,
    /occupancy|tentative closing|estimated closing|closing date|completion|move[-\s]?in/i,
  );

  const source = normalized.recordSource;

  const fields: TruthField[] = [
    {
      key: 'builder',
      label: 'Builder',
      state: builder ? 'on_file' : 'unknown',
      value: builder,
      note: builder
        ? 'The builder named in this record. Confirm the legal vendor name in the purchase agreement — it can differ from the brand name.'
        : 'Builder not named in this record. Confirm who the vendor is before signing anything.',
    },
    {
      key: 'deposit',
      label: 'Deposit structure',
      state: depositValue ? 'on_file' : 'unknown',
      value: depositValue,
      note: depositValue
        ? 'As published in this record; the full schedule is on the project page. Deposits are part of your down payment, not extra — and they are at risk if you cannot close.'
        : 'No deposit schedule on file. Do not sign until the builder gives the full schedule and total in writing.',
    },
    {
      key: 'levyCap',
      label: 'Levy / development-charge cap',
      state: levyLine ? 'on_file' : 'unknown',
      value: levyLine,
      note: levyLine
        ? 'As published in this record. Confirm the exact cap amount and what it excludes in Schedule A — caps often exclude some charges.'
        : 'No levy cap on file. Uncapped development charges and levies can add thousands on closing — ask for a cap in writing.',
    },
    {
      key: 'assignment',
      label: 'Assignment',
      state: assignmentLine ? 'on_file' : 'unknown',
      value: assignmentLine,
      note: assignmentLine
        ? 'As published in this record. Confirm the assignment fee, builder consent, and HST-rebate impact in the agreement before counting on assigning.'
        : 'Assignment terms not on file. Never assume you can assign — many builders restrict it or charge a fee.',
    },
    {
      key: 'hst',
      label: 'HST treatment',
      state: basis !== 'unknown' ? 'on_file' : 'unknown',
      value: basis !== 'unknown' ? HST_BASIS_LABEL[basis] : null,
      note: HST_NOTE[basis],
    },
    {
      key: 'occupancy',
      label: 'Occupancy / completion',
      state: occupancyLine ? 'on_file' : 'unknown',
      value: occupancyLine,
      note: occupancyLine
        ? 'As published in this record. Tentative dates can move — check the outside occupancy date and delay-compensation terms in the agreement.'
        : 'No occupancy or completion date on file. Your deposit timeline and mortgage planning depend on this date — get it from the builder.',
    },
    {
      key: 'source',
      label: 'Source + date',
      state: source ? 'on_file' : 'unknown',
      value: source ? `${source.sourceLabel} dated ${source.dateLabel}` : null,
      note: source
        ? 'The dated builder source this record itself cites. Prices and incentives can change after that date — re-confirm before an offer.'
        : 'This record cites no dated builder sheet, so these figures are not verified against one. Confirm price, deposits and incentives with the builder before an offer.',
    },
  ];

  return {
    fields,
    knownCount: fields.filter((f) => f.state === 'on_file').length,
    unknownLabels: fields.filter((f) => f.state === 'unknown').map((f) => f.label),
    depositPlans: plans,
    priceBasis: basis,
    exactPriceDollars:
      normalized.priceCents.state === 'known' && normalized.priceCents.value
        ? normalized.priceCents.value / 100
        : null,
  };
}
