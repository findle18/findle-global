// Investment snapshot — scenario arithmetic ONLY from entered assumptions.
// No forecast, no promised return, no invented rent/price. Unknown rent
// means no cash-flow figure is shown.
import { monthlyMortgagePaymentCents } from './finance';

export interface InvestmentInput {
  priceCents: number | null;
  downPct: number;
  ratePct: number;
  amortYears: number;
  monthlyRentCents: number | null; // user assumption, never sourced/invented
  monthlyCondoCents: number;
  monthlyTaxCents: number;
  monthlyInsuranceCents: number;
  vacancyPct: number;
  managementPct: number;
}
export interface InvestmentResult {
  mortgageCents: number | null;
  monthlyMortgageCents: number | null;
  effectiveRentCents: number | null;
  monthlyCostsCents: number | null;
  monthlyCashFlowCents: number | null; // can be negative — shown as-is
  grossYieldPct: number | null;
  cashInvestedCents: number | null;
  unknowns: string[];
  disclaimer: string;
}
export const INVESTMENT_DISCLAIMER =
  'Scenario arithmetic from the assumptions you entered only. This is not a forecast, valuation, or promise of rent, appreciation, or return. Confirm price, deposits, fees, taxes and financing before you commit.';
const clean = (v:number)=> Number.isFinite(v)&&v>0?Math.round(v):0;
export function investmentSnapshot(i:InvestmentInput):InvestmentResult{
  const unknowns:string[]=[];
  if(!i.priceCents||i.priceCents<=0) unknowns.push('purchase price');
  if(i.monthlyRentCents===null) unknowns.push('monthly rent assumption');
  if(unknowns.length||!i.priceCents) return {mortgageCents:null,monthlyMortgageCents:null,effectiveRentCents:null,monthlyCostsCents:null,monthlyCashFlowCents:null,grossYieldPct:null,cashInvestedCents:null,unknowns,disclaimer:INVESTMENT_DISCLAIMER};
  const down=Math.round(i.priceCents*Math.min(100,Math.max(0,i.downPct))/100);
  const mortgage=i.priceCents-down;
  const pay=monthlyMortgagePaymentCents(mortgage,i.ratePct,i.amortYears);
  const rent=clean(i.monthlyRentCents??0);
  const effective=Math.round(rent*(1-Math.min(100,Math.max(0,i.vacancyPct))/100));
  const mgmt=Math.round(effective*Math.min(100,Math.max(0,i.managementPct))/100);
  const costs=pay+clean(i.monthlyCondoCents)+clean(i.monthlyTaxCents)+clean(i.monthlyInsuranceCents)+mgmt;
  return {mortgageCents:mortgage,monthlyMortgageCents:pay,effectiveRentCents:effective,monthlyCostsCents:costs,monthlyCashFlowCents:effective-costs,grossYieldPct:Math.round((rent*12/i.priceCents)*10000)/100,cashInvestedCents:down,unknowns,disclaimer:INVESTMENT_DISCLAIMER};
}
