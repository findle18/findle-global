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
  key?: string;
  price: number;
  beds?: number;
  baths?: number;
  sqft?: number;
  lat?: number;
  lng?: number;
  city?: string;
  subType?: string;
  neighbourhood?: string;
  postalCode?: string;
  lotSqft?: number;
  parking?: number;
  yearBuilt?: number;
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
  scope?: string;
  confidenceScore?: number;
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
export function sqftFromRange(range?:string, exact?:number): number|undefined {
  if(exact) return exact; if(!range) return undefined;
  const nums=(range.replace(/,/g,'').match(/\d+/g)??[]).map(Number).filter(n=>n>=200&&n<=20000);
  if(nums.length>=2) return Math.round((nums[0]+nums[1])/2);
  return nums[0];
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
  if (subject.lotSqft && comp.lotSqft) {
    const raw=(subject.lotSqft-comp.lotSqft)*12; const capped=Math.max(-0.08*comp.price,Math.min(0.08*comp.price,raw));
    if(Math.abs(capped)>1000){adj+=capped;adjustments.push(`${capped>0?'+':'−'} lot`);}
  }
  if (subject.parking!=null && comp.parking!=null && subject.parking!==comp.parking) {
    adj+=(subject.parking-comp.parking)*0.004*comp.price; adjustments.push(`${subject.parking>comp.parking?'+':'−'} parking`);
  }
  if (subject.yearBuilt && comp.yearBuilt && Math.abs(subject.yearBuilt-comp.yearBuilt)>=10) {
    const capped=Math.max(-0.05*comp.price,Math.min(0.05*comp.price,(subject.yearBuilt-comp.yearBuilt)*0.001*comp.price));
    adj+=capped; adjustments.push(`${capped>0?'+':'−'} age`);
  }
  const dist = distanceKm(subject.lat, subject.lng, comp.lat, comp.lng);
  let weight = comp.sold ? 1.6 : 1; // sold evidence outweighs asking
  if (comp.sold && comp.closeDate) {
    const months=(Date.now()-new Date(comp.closeDate).getTime())/2592e6;
    if(Number.isFinite(months)) weight*= months<=3?1.25:months<=6?1:months<=12?0.7:0.4;
  }
  if (dist != null) weight *= 1 / (1 + dist);
  if (subject.beds != null && comp.beds != null) weight *= 1 / (1 + Math.abs(subject.beds - comp.beds) * 0.7);
  if (subject.sqft && comp.sqft) weight *= 1 / (1 + Math.abs(subject.sqft - comp.sqft) / Math.max(subject.sqft, 1));
  return { ...comp, adjustedPrice: Math.round(adj), weight, distanceKm: dist, adjustments };
}

export const MIN_COMPS = 8;
const norm=(v?:string)=>(v??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const fsa=(v?:string)=>(v??'').replace(/\s/g,'').slice(0,3).toUpperCase();
/** Neighbourhood-only gate (Sam Dec 24, 2026): same named neighbourhood,
 *  or within 2 km when exact coordinates exist. Never citywide fallback.
 *  Same type, beds/baths within 1, size within 35% when known. */
export function isNeighbourhoodComp(subject: SubjectHome, comp: CompHome): boolean {
  if (subject.city && comp.city && norm(subject.city)!==norm(comp.city)) return false;
  if (subject.subType && comp.subType && norm(subject.subType)!==norm(comp.subType)) return false;
  if (subject.beds!=null && comp.beds!=null && Math.abs(subject.beds-comp.beds)>1) return false;
  if (subject.baths!=null && comp.baths!=null && Math.abs(subject.baths-comp.baths)>1) return false;
  if (subject.sqft && comp.sqft && Math.abs(subject.sqft-comp.sqft)/subject.sqft>0.35) return false;
  const sameHood = !!subject.neighbourhood && !!comp.neighbourhood && norm(subject.neighbourhood)===norm(comp.neighbourhood);
  const dist = distanceKm(subject.lat,subject.lng,comp.lat,comp.lng);
  if (sameHood) return dist==null || dist<=5;
  if (dist!=null) return dist<=2;
  // No coordinates: same full postal code area (first 3 + next char) is
  // the tightest honest proxy; FSA alone is too wide.
  return !!subject.postalCode && !!comp.postalCode && fsa(subject.postalCode)===fsa(comp.postalCode)
    && norm(subject.postalCode).slice(3,4)===norm(comp.postalCode).slice(3,4) && !!norm(subject.postalCode).slice(3,4);
}
export function estimateFromComps(subject: SubjectHome, comps: CompHome[]): Estimate {
  const usable = comps.filter((c) => c.price > 50000 && c.key !== (subject as CompHome).key && isNeighbourhoodComp(subject,c));
  let adjusted = usable.map((c) => adjustComp(subject, c)).sort((a, b) => b.weight - a.weight).slice(0, 24);
  // Outlier trim: drop adjusted prices >35% from the median (different
  // micro-market / luxury / teardown) when enough comps remain.
  if (adjusted.length>=MIN_COMPS) {
    const med=weightedQuantile(adjusted.map(c=>({v:c.adjustedPrice,w:c.weight})),0.5);
    const kept=adjusted.filter(c=>Math.abs(c.adjustedPrice-med)/med<=0.35);
    if (kept.length>=MIN_COMPS) adjusted=kept;
  }
  if (adjusted.length < MIN_COMPS) {
    return { ok: false, compsUsed: adjusted.length, confidence: 'Low', comps: adjusted,
      confidenceReason: `Only ${adjusted.length} neighbourhood comparable ${adjusted.length === 1 ? 'home' : 'homes'} — Findle compares within the neighbourhood only and needs at least ${MIN_COMPS}, so no estimate is shown rather than using homes from other areas.` };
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
  const dists=adjusted.map(c=>c.distanceKm).filter((d):d is number=>d!=null);
  const maxDist=dists.length?Math.max(...dists):undefined;
  let score=0;
  score+=Math.min(30,adjusted.length*1.5);
  score+=soldShare*30;
  score+=spread<=0.12?25:spread<=0.2?18:spread<=0.3?10:4;
  score+=maxDist!=null&&maxDist<=2?10:maxDist!=null&&maxDist<=5?6:3;
  score+=subject.sqft?5:0;
  const confidenceScore=Math.round(Math.min(100,score));
  const confidence: Estimate['confidence'] = confidenceScore>=70?'High':confidenceScore>=45?'Medium':'Low';
  const scope=`Neighbourhood only${subject.neighbourhood?`: ${subject.neighbourhood}`:''}${maxDist!=null?`, all within ${maxDist.toFixed(1)} km`:''} — no homes from other areas.`;
  const confidenceReason =
    `${scope} ${adjusted.length} comparable homes (${Math.round(soldShare * 100)}% sold, rest asking), ` +
    `same type, beds/baths within 1, adjusted for size, beds, baths, lot, parking and age; ` +
    `middle half spans ${Math.round(spread * 100)}% of the estimate. Confidence ${confidenceScore}/100. ` +
    (subject.sqft ? '' : 'Subject sq ft not in feed, so size adjustment is limited. ') +
    (soldShare===0?'Asking prices only — sign in for sold (VOW) comps to sharpen this. ':'') +
    'Condition and renovations are not visible to any automated model.';
  const gapPct = ((subject.price - likely) / likely) * 100;
  const verdict = subject.price < low ? 'below' : subject.price > high ? 'above' : 'in-line';
  return { ok: true, compsUsed: adjusted.length, low: round1k(low), likely: round1k(likely), high: round1k(high),
    confidence, confidenceReason, scope, confidenceScore, verdict, gapPct: Math.round(gapPct * 10) / 10, comps: adjusted.slice(0, 8) };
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
