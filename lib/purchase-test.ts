// Test My Purchase (Dec 17, 2026): deterministic CMA-style estimate +
// finance math for resale listing detail. Original Findle implementation
// benchmarked on industry patterns (range + confidence + visible comps,
// like HouseSigma/Zillow/Redfin; Canadian calculator rules like
// WOWA/Ratehub/CMHC). No AI, no MLS data leaves the site, estimate is
// never an appraisal. Sold comps are VOW-gated in the UI layer; this
// module only does math on rows it is handed.
import {
  cmhcPremiumBreakdownCents,
  firstTimeBuyerRebateCents,
  minimumDownPaymentCents,
  monthlyMortgagePaymentCents,
  ontarioLandTransferTaxCents,
  torontoLandTransferTaxCents,
} from './finance';

export interface SubjectHome {
  price: number;
  beds?: number;
  baths?: number;
  sqft?: number;
  lat?: number;
  lng?: number;
  city?: string;
  subType?: string;
}
export interface CompHome extends SubjectHome {
  key: string;
  address?: string;
  brokerage?: string;
  mls?: string;
  dom?: number;
  sold?: boolean;
  closeDate?: string;
}
export interface AdjustedComp extends CompHome {
  adjustedPrice: number;
  weight: number;
  distanceKm?: number;
  adjustments: string[];
}
export interface Estimate {
  ok: boolean;
  compsUsed: number;
  low?: number;
  likely?: number;
  high?: number;
  confidence: 'High' | 'Medium' | 'Low';
  confidenceReason: string;
  verdict?: 'below' | 'in-line' | 'above';
  gapPct?: number;
  comps: AdjustedComp[];
}

const R = 6371;
export function distanceKm(aLat?: number, aLng?: number, bLat?: number, bLng?: number): number | undefined {
  if ([aLat, aLng, bLat, bLng].some((v) => v == null || !Number.isFinite(v))) return undefined;
  const dLat = ((bLat! - aLat!) * Math.PI) / 180;
  const dLng = ((bLng! - aLng!) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos((aLat! * Math.PI) / 180) * Math.cos((bLat! * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function weightedQuantile(rows: { v: number; w: number }[], q: number): number {
  const sorted = [...rows].sort((a, b) => a.v - b.v);
  const total = sorted.reduce((s, r) => s + r.w, 0);
  let acc = 0;
  for (const r of sorted) { acc += r.w; if (acc / total >= q) return r.v; }
  return sorted[sorted.length - 1].v;
}
const round1k = (n: number) => Math.round(n / 1000) * 1000;

/** Adjust each comp toward the subject, plainly and capped. */
export function adjustComp(subject: SubjectHome, comp: CompHome): AdjustedComp {
  const adjustments: string[] = [];
  let adj = comp.price;
  if (subject.sqft && comp.sqft && comp.sqft > 200) {
    const ppsf = comp.price / comp.sqft;
    const raw = (subject.sqft - comp.sqft) * ppsf * 0.6; // size at 60% of $/sqft
    const capped = Math.max(-0.15 * comp.price, Math.min(0.15 * comp.price, raw));
    if (Math.abs(capped) > 1000) { adj += capped; adjustments.push(`${subject.sqft > comp.sqft ? '+' : '−'} size ${Math.abs(subject.sqft - comp.sqft).toLocaleString()} sq ft`); }
  }
  if (subject.beds != null && comp.beds != null && subject.beds !== comp.beds) {
    adj += (subject.beds - comp.beds) * 0.015 * comp.price;
    adjustments.push(`${subject.beds > comp.beds ? '+' : '−'} ${Math.abs(subject.beds - comp.beds)} bed`);
  }
  if (subject.baths != null && comp.baths != null && subject.baths !== comp.baths) {
    adj += (subject.baths - comp.baths) * 0.01 * comp.price;
    adjustments.push(`${subject.baths > comp.baths ? '+' : '−'} ${Math.abs(subject.baths - comp.baths)} bath`);
  }
  const dist = distanceKm(subject.lat, subject.lng, comp.lat, comp.lng);
  let weight = comp.sold ? 1.4 : 1; // sold evidence outweighs asking
  if (dist != null) weight *= 1 / (1 + dist / 2);
  if (subject.beds != null && comp.beds != null) weight *= 1 / (1 + Math.abs(subject.beds - comp.beds) * 0.7);
  if (subject.sqft && comp.sqft) weight *= 1 / (1 + Math.abs(subject.sqft - comp.sqft) / Math.max(subject.sqft, 1));
  return { ...comp, adjustedPrice: Math.round(adj), weight, distanceKm: dist, adjustments };
}

export const MIN_COMPS = 8;
export function estimateFromComps(subject: SubjectHome, comps: CompHome[]): Estimate {
  const usable = comps.filter((c) => c.price > 50000 && c.key !== (subject as CompHome).key);
  const adjusted = usable.map((c) => adjustComp(subject, c)).sort((a, b) => b.weight - a.weight).slice(0, 24);
  if (adjusted.length < MIN_COMPS) {
    return { ok: false, compsUsed: adjusted.length, confidence: 'Low', comps: adjusted,
      confidenceReason: `Only ${adjusted.length} comparable ${adjusted.length === 1 ? 'home' : 'homes'} on file — Findle needs at least ${MIN_COMPS} before showing a range, so no estimate is shown rather than inventing one.` };
  }
  const rows = adjusted.map((c) => ({ v: c.adjustedPrice, w: c.weight }));
  const likely = weightedQuantile(rows, 0.5);
  let low = weightedQuantile(rows, 0.25);
  let high = weightedQuantile(rows, 0.75);
  // Range never narrower than ±3%: AVM median error on listed homes is
  // ~2-3% even for the best models; a tighter band would fake certainty.
  low = Math.min(low, likely * 0.97); high = Math.max(high, likely * 1.03);
  const spread = (high - low) / likely;
  const soldShare = adjusted.filter((c) => c.sold).length / adjusted.length;
  const confidence: Estimate['confidence'] =
    adjusted.length >= 16 && spread <= 0.14 ? 'High' : spread <= 0.24 ? 'Medium' : 'Low';
  const confidenceReason =
    `${adjusted.length} comparable homes (${Math.round(soldShare * 100)}% sold, rest asking), ` +
    `adjusted for size, beds and baths; middle half of adjusted prices spans ${Math.round(spread * 100)}% of the estimate. ` +
    (subject.sqft ? '' : 'Subject sq ft not in feed, so size adjustment is limited. ') +
    'Condition and renovations are not visible to any automated model.';
  const gapPct = ((subject.price - likely) / likely) * 100;
  const verdict = subject.price < low ? 'below' : subject.price > high ? 'above' : 'in-line';
  return { ok: true, compsUsed: adjusted.length, low: round1k(low), likely: round1k(likely), high: round1k(high),
    confidence, confidenceReason, verdict, gapPct: Math.round(gapPct * 10) / 10, comps: adjusted.slice(0, 8) };
}

// ---- Finance -------------------------------------------------------------
export interface FinanceInputs {
  price: number; down: number; ratePct: number; amortYears: number;
  firstTimeBuyer: boolean; toronto: boolean; legal: number;
  incomeAnnual: number; otherDebtsMonthly: number; taxAnnual: number;
  heatMonthly: number; condoFeeMonthly: number; cashAvailable: number;
  rentMonthly: number; vacancyPct: number; expensesMonthly: number;
}
export interface FinanceResult {
  minDown: number; downPct: number; downShortfall: number;
  cmhcPremium: number; mortgage: number; payment: number;
  qualifyingRate: number; qualifyingPayment: number;
  gds: number | null; tds: number | null;
  ontarioLtt: number; torontoLtt: number; lttRebate: number;
  cashToClose: number; reserveAfterClose: number | null;
  monthlyCarry: number; cashFlow: number; capRatePct: number | null;
  breakEvenRent: number;
}
const C = (dollars: number) => Math.round(dollars * 100);
const D = (cents: number) => Math.round(cents) / 100;

export function financeTest(i: FinanceInputs): FinanceResult {
  const priceC = C(i.price);
  const minDown = D(minimumDownPaymentCents(priceC));
  const downPct = i.price > 0 ? (i.down / i.price) * 100 : 0;
  const cmhc = cmhcPremiumBreakdownCents(priceC, C(i.down),
    { thirtyYearSurcharge: i.amortYears > 25 });
  const cmhcPremium = cmhc ? D(cmhc.totalPremiumCents) : 0;
  const mortgage = Math.max(0, i.price - i.down) + cmhcPremium;
  const payment = D(monthlyMortgagePaymentCents(C(mortgage), i.ratePct, i.amortYears));
  const qualifyingRate = Math.max(i.ratePct + 2, 5.25);
  const qualifyingPayment = D(monthlyMortgagePaymentCents(C(mortgage), qualifyingRate, i.amortYears));
  const housingQ = qualifyingPayment + i.taxAnnual / 12 + i.heatMonthly + 0.5 * i.condoFeeMonthly;
  const incomeM = i.incomeAnnual / 12;
  const gds = incomeM > 0 ? (housingQ / incomeM) * 100 : null;
  const tds = incomeM > 0 ? ((housingQ + i.otherDebtsMonthly) / incomeM) * 100 : null;
  const ontarioLtt = D(ontarioLandTransferTaxCents(priceC));
  const torontoLtt = i.toronto ? D(torontoLandTransferTaxCents(priceC)) : 0;
  const lttRebate = i.firstTimeBuyer ? D(firstTimeBuyerRebateCents(C(ontarioLtt))) : 0;
  const cashToClose = i.down + ontarioLtt + torontoLtt - lttRebate + i.legal;
  const monthlyCarry = payment + i.taxAnnual / 12 + i.heatMonthly + i.condoFeeMonthly + i.expensesMonthly;
  const effectiveRent = i.rentMonthly * (1 - i.vacancyPct / 100);
  const noiAnnual = effectiveRent * 12 - (i.taxAnnual + (i.heatMonthly + i.condoFeeMonthly + i.expensesMonthly) * 12);
  return {
    minDown, downPct, downShortfall: Math.max(0, minDown - i.down),
    cmhcPremium, mortgage, payment, qualifyingRate, qualifyingPayment,
    gds, tds, ontarioLtt, torontoLtt, lttRebate, cashToClose,
    reserveAfterClose: i.cashAvailable > 0 ? i.cashAvailable - cashToClose : null,
    monthlyCarry, cashFlow: effectiveRent - monthlyCarry,
    capRatePct: i.rentMonthly > 0 && i.price > 0 ? (noiAnnual / i.price) * 100 : null,
    breakEvenRent: i.vacancyPct < 100 ? monthlyCarry / (1 - i.vacancyPct / 100) : monthlyCarry,
  };
}

// ---- Verdict ---------------------------------------------------------------
export interface Verdict { label: 'Buy' | 'Wait' | 'Walk Away'; score: number; reasons: string[] }
export function purchaseVerdict(est: Estimate, f: FinanceResult): Verdict {
  let score = 50; const reasons: string[] = [];
  if (est.ok && est.gapPct != null) {
    if (est.verdict === 'below') { score += 18; reasons.push(`Asking ${Math.abs(est.gapPct)}% under the Findle Estimate midpoint.`); }
    else if (est.verdict === 'above') { score -= 18; reasons.push(`Asking ${est.gapPct}% over the Findle Estimate midpoint — negotiate or verify with a full CMA.`); }
    else reasons.push('Asking price sits inside the estimate range.');
    if (est.confidence === 'Low') { score -= 6; reasons.push('Estimate confidence is low — treat the range as a question, not an answer.'); }
  } else { score -= 8; reasons.push('No estimate shown (too few comparables) — price is unverified.'); }
  if (f.downShortfall > 0) { score -= 25; reasons.push(`Down payment is $${Math.round(f.downShortfall).toLocaleString()} under the Canadian minimum for this price.`); }
  if (f.gds != null) {
    if (f.gds <= 32) { score += 12; reasons.push(`Stress-test housing ratio ${f.gds.toFixed(0)}% of income — comfortable under the 39% GDS limit.`); }
    else if (f.gds <= 39) reasons.push(`Stress-test housing ratio ${f.gds.toFixed(0)}% — inside the 39% GDS limit, little room to spare.`);
    else { score -= 20; reasons.push(`Stress-test housing ratio ${f.gds.toFixed(0)}% exceeds the 39% GDS limit lenders use.`); }
  }
  if (f.tds != null && f.tds > 44) { score -= 12; reasons.push(`Total debt ratio ${f.tds.toFixed(0)}% exceeds the 44% TDS limit.`); }
  if (f.reserveAfterClose != null) {
    if (f.reserveAfterClose < 0) { score -= 25; reasons.push('Cash available does not cover cash-to-close.'); }
    else if (f.reserveAfterClose < f.monthlyCarry * 3) { score -= 10; reasons.push('Reserve after closing is under 3 months of carrying costs.'); }
    else { score += 10; reasons.push('Reserve after closing covers 3+ months of carrying costs.'); }
  }
  score = Math.max(0, Math.min(100, score));
  const label = score >= 65 ? 'Buy' : score >= 42 ? 'Wait' : 'Walk Away';
  return { label, score, reasons };
}
