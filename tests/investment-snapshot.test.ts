import { describe,it,expect } from 'vitest';
import { investmentSnapshot } from '../lib/investment-snapshot';
const base={priceCents:80000000,downPct:20,ratePct:4.79,amortYears:25,monthlyRentCents:280000,monthlyCondoCents:40000,monthlyTaxCents:35000,monthlyInsuranceCents:5000,vacancyPct:5,managementPct:0};
describe('investment snapshot',()=>{
 it('computes scenario cash flow, can be negative',()=>{const r=investmentSnapshot(base);expect(r.mortgageCents).toBe(64000000);expect(r.effectiveRentCents).toBe(266000);expect(r.monthlyCashFlowCents).toBeLessThan(0);expect(r.grossYieldPct).toBe(4.2);});
 it('unknown rent = no figure, named',()=>{const r=investmentSnapshot({...base,monthlyRentCents:null});expect(r.monthlyCashFlowCents).toBeNull();expect(r.unknowns).toContain('monthly rent assumption');});
 it('unknown price = no figure',()=>{expect(investmentSnapshot({...base,priceCents:null}).monthlyCashFlowCents).toBeNull();});
 it('disclaimer makes no return promise',()=>{const d=investmentSnapshot(base).disclaimer;expect(d).toMatch(/not a forecast/i);expect(d).not.toMatch(/guaranteed|will earn/i);});
});
