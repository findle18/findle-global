import { NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { supabase } from '../../../lib/supabase';
import { parseDepositLines } from '../../../lib/deposits';
import {
  resolveInstalments,
  extractSheetDate,
  type DepositInput,
} from '../../../lib/help-me-choose';
import {
  evaluateCashTimeline,
  extractDepositInstalments,
  parseCashTimeline,
  parseDueDays,
  type CashTimelineItem,
} from '../../../lib/qr-assistant';

// GET /api/deposit-search — deposit-schedule search (2026-11-26).
//
// Natural-language cash-vs-deposits: the buyer states cash as a TIMELINE
// ("I have $35,000 now and another $25,000 in six months") and the route
// evaluates cumulative cash vs cumulative deposits at EVERY deadline, in
// code, in integer cents. A signing date turns day-counts into calendar
// dates; without one, deadlines stay relative ("30 days after signing").
// %-deposits resolve against the selected unit's documented price —
// project-level "starting from" prices are labelled as such and never
// treated as a unit price. Missing price/instalment → the missing term
// is named and fit is "unconfirmed", never guessed.
//
// Query params: q (natural language, optional), cashNow (cents),
// cashLater (cents), cashLaterDays (days), signingDate (YYYY-MM-DD),
// city, project (c21-<uuid>, optional — single-project check).
// One search_events row is logged per search (parsed filters only,
// hashed buyer key — no question text, no PII, no raw budgets).

function parseCents(raw: string | null): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

function priceCentsFromText(priceText: string | null): number | null {
  if (!priceText) return null;
  const m = priceText.replace(/,/g, '').match(/\$?\s*(\d{5,7})/);
  return m ? Number(m[1]) * 100 : null;
}

function depositInputsFor(lines: string[]): {
  inputs: DepositInput[];
  statedTotalCents: number | null;
  missing: string | null;
} {
  const parsed = parseDepositLines(lines || []);
  for (const plan of parsed.plans) {
    if (plan.instalments && plan.instalments.length > 0) {
      return {
        inputs: plan.instalments.map((x) => ({
          dueDays: parseDueDays(x.when),
          amountCents: Math.round(x.amount * 100),
          label: x.when,
        })),
        statedTotalCents: plan.total !== null ? Math.round(plan.total * 100) : null,
        missing: null,
      };
    }
  }
  const direct = extractDepositInstalments(lines || []);
  if (direct) {
    return {
      inputs: direct.inputs,
      statedTotalCents: direct.statedTotalCents,
      missing: direct.sumMatchesTotal ? null : 'deposit total (instalments do not sum to the stated total)',
    };
  }
  return { inputs: [], statedTotalCents: null, missing: 'deposit schedule' };
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = (url.searchParams.get('q') || '').trim();
  const city = (url.searchParams.get('city') || '').trim();
  const projectParam = (url.searchParams.get('project') || '').trim();
  const signingDate = url.searchParams.get('signingDate') || null;
  const cashNow = parseCents(url.searchParams.get('cashNow'));
  const cashLater = parseCents(url.searchParams.get('cashLater'));
  const cashLaterDays = parseCents(url.searchParams.get('cashLaterDays'));

  // Cash timeline: explicit params win; otherwise parse the NL query.
  let cash: CashTimelineItem[] | null = null;
  if (cashNow !== null) {
    cash = [{ availableDays: 0, amountCents: cashNow }];
    if (cashLater !== null && cashLater > 0) {
      cash.push({ availableDays: cashLaterDays ?? 180, amountCents: cashLater });
    }
  } else if (q) {
    cash = parseCashTimeline(q);
  }
  if (!cash || cash.length === 0) {
    return NextResponse.json(
      { error: 'Tell us your cash first — e.g. "I have $35,000 now and another $25,000 in six months".' },
      { status: 400 },
    );
  }

  let query = supabase
    .from('c21_portal_listings')
    .select('id, slug, title, city, developer, price_text, price_basis, deposit_list, highlights')
    .limit(60);
  if (city) query = query.ilike('city', `%${city}%`);
  if (projectParam) {
    const bare = projectParam.replace(/^c21-/i, '');
    query = query.eq('id', bare);
  }
  const { data: rows, error } = await query;
  if (error) {
    return NextResponse.json({ error: 'Could not search projects' }, { status: 500 });
  }

  const results = (rows ?? []).map((row) => {
    const { inputs, statedTotalCents, missing } = depositInputsFor(row.deposit_list || []);
    const priceCents = priceCentsFromText(row.price_text);
    const { instalments, unresolvedPercent } = resolveInstalments(inputs, priceCents);
    const evald = evaluateCashTimeline(instalments, cash as CashTimelineItem[], signingDate);
    const sourceDate = extractSheetDate((row.deposit_list || []).join(' '));
    const missingTerms: string[] = [];
    if (missing) missingTerms.push(missing);
    if (unresolvedPercent) missingTerms.push('unit price (a %-deposit cannot be resolved without it)');
    if (inputs.length > 0 && instalments.length === 0) missingTerms.push('deposit amounts');
    return {
      projectId: `c21-${row.id}`,
      slug: row.slug,
      title: row.title,
      city: row.city,
      developer: row.developer,
      priceText: row.price_text,
      priceBasis: row.price_basis,
      priceIsStartingFrom: true,
      statedTotalCents,
      firstPayment: evald.points[0] ?? null,
      tightest: evald.tightest,
      points: evald.points,
      fits: evald.points.length > 0 ? evald.fits : null,
      fitUnconfirmed: evald.points.length === 0 || missingTerms.length > 0,
      missingTerms,
      sourceDate,
      sourceText: (row.deposit_list || [])[0] ?? null,
    };
  });

  // Search-demand event (aggregates only): one row per search.
  const dated = results.filter((r) => r.points.length > 0);
  const outcome =
    dated.length === 0 ? 'inventory_incomplete' : results.some((r) => r.fits) ? 'matched' : 'no_matching_inventory';
  const tightestDay = results
    .map((r) => r.tightest?.dueDays ?? null)
    .filter((d): d is number => d !== null);
  const maxDay = tightestDay.length > 0 ? Math.max(...tightestDay) : null;
  const depositTiming =
    maxDay === null ? 'unknown' : maxDay < 90 ? 'under_3_months' : maxDay <= 180 ? '3_to_6_months' : maxDay <= 365 ? '6_to_12_months' : 'over_12_months';
  const buyerKey = createHash('sha256')
    .update(`${req.headers.get('x-forwarded-for') || ''}|${req.headers.get('user-agent') || ''}`)
    .digest('hex')
    .slice(0, 16);
  const priceMax = results
    .map((r) => (r.priceText ? priceCentsFromText(r.priceText) : null))
    .filter((n): n is number => n !== null);
  await supabase.from('search_events').insert({
    buyer_key: buyerKey,
    city: city || null,
    home_type: null,
    beds: null,
    price_min_cents: null,
    price_max_cents: priceMax.length > 0 ? Math.max(...priceMax) : null,
    deposit_timing: depositTiming,
    outcome,
    surface: 'deposit-search',
  });

  return NextResponse.json({ results, outcome, cashTimeline: cash });
}
