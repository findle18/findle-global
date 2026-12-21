// app/finance/land-transfer-tax/page.tsx — standalone Land Transfer
// Tax calculator (server wrapper: metadata + H1). The calculator itself
// is client-side and uses the shared LTT functions from lib/finance.ts
// — the same ones Test My Purchase uses.

import type { Metadata } from 'next';
import Link from 'next/link';
import Footer from '../../components/Footer';
import CalculatorSeoSection from '../../components/CalculatorSeoSection';
import LandTransferTaxCalculator from './LandTransferTaxCalculator';

export const metadata: Metadata = {
  title: 'Land Transfer Tax Calculator | Findle',
  description:
    'Ontario land transfer tax, first-time buyer rebate and Toronto municipal tax on any price. Planning estimate — confirm with your lawyer.',
  alternates: { canonical: 'https://www.findle.global/finance/land-transfer-tax' },
};

export default function LandTransferTaxPage() {
  return (
    <main className="min-h-screen bg-white text-[#101828]">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        <nav className="type-spec text-[13px] text-[#667085] mb-6" aria-label="Breadcrumb">
          <Link href="/" className="hover:text-[#101828]">Home</Link>
          <span className="mx-2">/</span>
          <Link href="/finance" className="hover:text-[#101828]">Finance</Link>
          <span className="mx-2">/</span>
          <span className="text-[#101828] font-semibold">Land Transfer Tax</span>
        </nav>

        <h1 className="type-page-title mb-3">
          Land Transfer Tax calculator
        </h1>
        <p className="type-body text-[15px] text-[#475467] mb-8 max-w-2xl leading-relaxed">
          Ontario land transfer tax on any price — with the first-time buyer rebate and Toronto
          municipal tax. Planning estimate only, never legal or tax advice.
        </p>

        <LandTransferTaxCalculator />

        
        <CalculatorSeoSection
          name="Land Transfer Tax calculator"
          description="Ontario land transfer tax, first-time buyer rebate and Toronto municipal tax on any price. Planning estimate, confirm with your lawyer."
          path="/finance/land-transfer-tax"
          methodology="Ontario land transfer tax is calculated in price brackets on the purchase price. Toronto purchases add the municipal land transfer tax in its own brackets. Where you indicate first-time buyer status, the eligible first-time buyer rebate is applied up to its cap. This is a planning estimate, never legal or tax advice."
          sources="the Ontario and Toronto bracket tables encoded in the shared Findle finance engine."
          reviewed="December 21, 2026"
          faqs={[
          { q: "Who pays land transfer tax in Ontario?", a: "The buyer pays land transfer tax at closing, based on the purchase price. It is a closing cost on top of the down payment." },
          { q: "Do Toronto buyers pay land transfer tax twice?", a: "Toronto purchases pay both the Ontario land transfer tax and the Toronto municipal land transfer tax, each in its own brackets. This calculator shows both." },
          { q: "What rebate do first-time buyers get?", a: "Eligible first-time buyers can claim a rebate against the Ontario tax up to its cap, and Toronto offers its own first-time rebate. Eligibility rules apply, so confirm with your lawyer." }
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
