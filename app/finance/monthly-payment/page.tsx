// app/finance/monthly-payment/page.tsx — standalone Monthly Payment
// calculator (server wrapper: metadata + H1). The calculator itself is
// client-side and uses the shared Canadian-compounding payment formula
// from lib/finance.ts — the same one Test My Purchase uses.

import type { Metadata } from 'next';
import Link from 'next/link';
import Footer from '../../components/Footer';
import CalculatorSeoSection from '../../components/CalculatorSeoSection';
import MonthlyPaymentCalculator from './MonthlyPaymentCalculator';

export const metadata: Metadata = {
  title: 'Monthly Mortgage Payment Calculator | Findle',
  description:
    'Your monthly mortgage payment from price, down payment, your rate and amortization — with the full amortization table. Planning estimate only.',
  alternates: { canonical: 'https://www.findle.global/finance/monthly-payment' },
};

export default function MonthlyPaymentPage() {
  return (
    <main className="min-h-screen bg-white text-[#101828]">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        <nav className="type-spec text-[13px] text-[#667085] mb-6" aria-label="Breadcrumb">
          <Link href="/" className="hover:text-[#101828]">Home</Link>
          <span className="mx-2">/</span>
          <Link href="/finance" className="hover:text-[#101828]">Finance</Link>
          <span className="mx-2">/</span>
          <span className="text-[#101828] font-semibold">Monthly Payment</span>
        </nav>

        <h1 className="type-page-title mb-3">
          Monthly Payment calculator
        </h1>
        <p className="type-body text-[15px] text-[#475467] mb-8 max-w-2xl leading-relaxed">
          Your monthly mortgage payment — and what it costs over the whole amortization.
          Canadian semi-annual compounding, the same formula Test My Purchase uses. Planning
          estimate only, never an offer or approval.
        </p>

        <MonthlyPaymentCalculator />

        
        <CalculatorSeoSection
          name="Monthly Payment calculator"
          description="Your monthly mortgage payment from price, down payment, your rate and amortization, with the full amortization table. Planning estimate only."
          path="/finance/monthly-payment"
          methodology="The payment uses the Canadian mortgage formula with semi-annual compounding: your annual rate is converted to an equivalent monthly rate, then applied to the mortgage amount (price minus your down payment) over the amortization you choose. The amortization table splits each payment into interest and principal from the same formula."
          sources="the shared Findle finance engine (the same formula Test My Purchase uses)."
          reviewed="December 21, 2026"
          faqs={[
          { q: "How is a Canadian monthly mortgage payment calculated?", a: "Canadian fixed rates compound semi-annually, so the annual rate is first converted to an equivalent monthly rate. That monthly rate, the mortgage amount and the amortization produce the payment shown here." },
          { q: "Does this payment include property tax, condo fees or heating?", a: "No. This calculator shows principal and interest only. Property tax, condo fees, heating and other monthly costs are separate and belong in your affordability check." },
          { q: "Is the rate shown a live lender rate?", a: "No. The rate is your own planning assumption, or an editable example. It is not a live rate, a lender quote or an approval." }
          ]}
        />

        <p className="mt-8 text-[14px] text-[#475467]">
          Still deciding?{' '}
          <Link href="/finance#finance-bot" className="font-bold text-[#0E7490] hover:underline">
            Ask the Finance bot →
          </Link>
        </p>
      </div>
      <Footer />
    </main>
  );
}
