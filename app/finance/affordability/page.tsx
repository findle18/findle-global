// app/finance/affordability/page.tsx — standalone Affordability
// calculator (server wrapper: metadata + H1). The calculator itself is
// client-side and inverts the shared payment formula (lib/finance.ts)
// under the CMHC 32% gross debt service guideline. Planning estimate
// only — never a verdict, pre-approval or affordability approval.

import type { Metadata } from 'next';
import Link from 'next/link';
import Footer from '../../components/Footer';
import CalculatorSeoSection from '../../components/CalculatorSeoSection';
import AffordabilityCalculator from './AffordabilityCalculator';

export const metadata: Metadata = {
  title: 'Affordability Calculator | Findle',
  description:
    'Your income and costs → the price range to shop in, using the 32% gross debt service guideline. A planning estimate, never an approval.',
  alternates: { canonical: 'https://www.findle.global/finance/affordability' },
};

export default function AffordabilityPage() {
  return (
    <main className="min-h-screen bg-white text-[#101828]">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        <nav className="type-spec text-[13px] text-[#667085] mb-6" aria-label="Breadcrumb">
          <Link href="/" className="hover:text-[#101828]">Home</Link>
          <span className="mx-2">/</span>
          <Link href="/finance" className="hover:text-[#101828]">Finance</Link>
          <span className="mx-2">/</span>
          <span className="text-[#101828] font-semibold">Affordability</span>
        </nav>

        <h1 className="type-page-title mb-3">
          Affordability calculator
        </h1>
        <p className="type-body text-[15px] text-[#475467] mb-8 max-w-2xl leading-relaxed">
          What price range should you shop in? A planning estimate from your income, your rate and
          your monthly costs — using the 32% gross debt service guideline. Never a verdict,
          pre-approval or affordability approval.
        </p>

        <AffordabilityCalculator />

        
        <CalculatorSeoSection
          name="Affordability calculator"
          description="Your income and costs to the price range to shop in, using the 32% gross debt service guideline. A planning estimate, never an approval."
          path="/finance/affordability"
          methodology="The estimate applies the 32% gross debt service guideline: housing costs (mortgage payment, property tax, heating and half of condo fees where entered) are kept within 32% of gross income, then the shared Canadian payment formula is inverted to find the mortgage and price range that fit your rate, down payment and amortization."
          sources="the 32% gross debt service guideline stated on this page and the shared Findle finance engine."
          reviewed="December 21, 2026"
          faqs={[
          { q: "What is the 32% gross debt service guideline?", a: "It is a planning guideline that housing costs stay within 32% of gross income. Lenders also apply other tests, including a stress test, so this estimate is never an approval." },
          { q: "Why is this only a planning estimate?", a: "A lender reviews income documents, debts, credit and the property itself. This calculator uses only the numbers you enter and cannot approve or pre-approve a mortgage." },
          { q: "What monthly costs should I include?", a: "Include property tax, heating and condo fees where they apply, beside the mortgage payment. Leaving costs out makes the price range look higher than it is." }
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
