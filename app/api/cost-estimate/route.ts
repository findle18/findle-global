import { NextResponse } from "next/server";
import {
  monthlyMortgagePaymentCents,
  ontarioLandTransferTaxCents,
  cmhcPremiumCents,
  closingCostsCents,
  dollarsToCents,
  centsToWholeDollars,
  LEGAL_AND_DISBURSEMENTS_CENTS,
} from "../../../lib/finance";
import {
  EXAMPLE_AMORT_YEARS,
  EXAMPLE_DOWN_PCT,
  EXAMPLE_RATE_LABEL,
  EXAMPLE_RATE_PCT,
} from "../../../lib/finance-assumptions";

// Deterministic Canadian mortgage + closing cost math. No LLM arithmetic.
// All money math lives in lib/finance.ts (integer cents). Response shape
// is unchanged; the mortgage payment now uses Canadian semi-annual
// compounding (previously monthly compounding — ~0.5% lower payment).
//
// Remediation 2026-11-13 (F1/F3, closes P3-15):
//  - Inputs are validated. Non-numeric or out-of-range values return
//    400 instead of a 200 whose figures silently became null/NaN.
//  - No invented defaults inside the monthly total: heat previously
//    defaulted to a fabricated $150/mo and unknown property tax folded
//    in as $0, so the "total" looked complete when it was not. Unknown
//    components are now EXCLUDED from the sum and named in
//    monthly.excludes; monthly.complete is false in that case and the
//    total must be presented as partial. A component the caller
//    explicitly provides (including an explicit 0) counts as known.
//  - The assumptions actually used are echoed in `inputs` so every
//    surface can show them beside the result instead of recalculating
//    under different silent defaults (the 5% vs 4.79% handoff defect).

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      price,
      downPaymentPct = EXAMPLE_DOWN_PCT,
      rate = EXAMPLE_RATE_PCT,
      amortYears = EXAMPLE_AMORT_YEARS,
      propertyTaxAnnual,
      condoFeesMonthly,
      heatMonthly,
      firstTimeBuyer = false,
    } = body ?? {};

    if (!isNum(price) || price <= 0) {
      return NextResponse.json({ error: "A positive numeric price is required" }, { status: 400 });
    }
    if (!isNum(downPaymentPct) || downPaymentPct < 0 || downPaymentPct > 100) {
      return NextResponse.json({ error: "downPaymentPct must be a number between 0 and 100" }, { status: 400 });
    }
    if (!isNum(rate) || rate < 0 || rate > 25) {
      return NextResponse.json({ error: "rate must be a number between 0 and 25" }, { status: 400 });
    }
    if (!isNum(amortYears) || amortYears < 1 || amortYears > 40) {
      return NextResponse.json({ error: "amortYears must be a number between 1 and 40" }, { status: 400 });
    }
    for (const [name, v] of [
      ["propertyTaxAnnual", propertyTaxAnnual],
      ["condoFeesMonthly", condoFeesMonthly],
      ["heatMonthly", heatMonthly],
    ] as const) {
      if (v !== undefined && v !== null && (!isNum(v) || v < 0)) {
        return NextResponse.json({ error: `${name} must be a non-negative number when provided` }, { status: 400 });
      }
    }

    const priceCents = dollarsToCents(price);
    const downCents = Math.round((priceCents * downPaymentPct) / 100);
    const cmhcCents = cmhcPremiumCents(priceCents, downPaymentPct);
    const principalCents = priceCents - downCents + cmhcCents;
    const pmtCents = monthlyMortgagePaymentCents(principalCents, rate, amortYears);

    const closing = closingCostsCents(priceCents, firstTimeBuyer === true);
    const lttCents = closing.landTransferTaxCents;
    const lttRebateCents = closing.lttRebateCents;
    const closingCosts = closing.estimatedClosingCents;
    const taxMonthly = isNum(propertyTaxAnnual) ? Math.round(propertyTaxAnnual / 12) : null;
    const condoMonthly = isNum(condoFeesMonthly) ? condoFeesMonthly : null;
    const heat = isNum(heatMonthly) ? heatMonthly : null;

    const pmt = centsToWholeDollars(pmtCents);
    const excludes: string[] = [];
    if (taxMonthly === null) excludes.push("property tax");
    if (condoMonthly === null) excludes.push("condo fees");
    if (heat === null) excludes.push("heat / utilities");
    const monthlyTotal =
      pmt + (condoMonthly ?? 0) + (heat ?? 0) + (taxMonthly ?? 0);
    const complete = excludes.length === 0;

    return NextResponse.json({
      inputs: { price, downPaymentPct, rate, amortYears, firstTimeBuyer: firstTimeBuyer === true },
      monthly: {
        mortgage: pmt,
        propertyTax: taxMonthly,
        condoFees: condoMonthly,
        heat,
        total: monthlyTotal,
        complete,
        excludes,
        note: complete
          ? null
          : `Partial total — excludes ${excludes.join(", ")} (not provided). Add them for a complete monthly figure.`,
      },
      upfront: {
        downPayment: centsToWholeDollars(downCents),
        cmhcPremium: centsToWholeDollars(cmhcCents),
        landTransferTax: centsToWholeDollars(lttCents),
        lttRebate: centsToWholeDollars(lttRebateCents),
        legalAndDisbursements: centsToWholeDollars(LEGAL_AND_DISBURSEMENTS_CENTS),
        estimatedClosing: centsToWholeDollars(closingCosts),
        cashRequired: centsToWholeDollars(downCents + closingCosts),
      },
      assumptions: [
        body?.rate === undefined
          ? `${EXAMPLE_RATE_LABEL}, ${amortYears}-year amortization, monthly payments.`
          : `Rate ${rate}% (your assumption — not a live rate or lender quote), ${amortYears}-year amortization, monthly payments.`,
        "Ontario land transfer tax at 2026 marginal rates.",
        firstTimeBuyer === true
          ? "First-time buyer LTT rebate applied (up to $4,000)."
          : "No first-time buyer rebate applied.",
        "Estimates only — not lender qualification. Verify with a mortgage professional.",
      ],
      calculatedAt: new Date().toISOString().slice(0, 10),
    });
  } catch (e: any) {
    return NextResponse.json({ error: "Calculation failed" }, { status: 500 });
  }
}
