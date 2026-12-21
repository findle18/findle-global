// app/finance/minimum-down-payment/page.tsx — standalone Minimum Down
// Payment calculator (server wrapper: metadata + H1). The tier rule is
// Sam's wording (Nov 27, 2026) and the math is lib/finance.ts — the same
// function the Finance bot uses, so the page and the bot never disagree.

import type { Metadata } from 'next';
import Link from 'next/link';
import Footer from '../../components/Footer';
import CalculatorSeoSection from '../../components/CalculatorSeoSection';
import MinimumDownPaymentCalculator from './MinimumDownPaymentCalculator';

export const metadata: Metadata = {
  title: 'Minimum Down Payment Calculator Ontario | Findle',
  description:
    'The minimum down payment on any Ontario home price — 5% to $500,000, 5% + 10% of the rest below $1.5M, 20% at $1.5M or more. Same rule for first-time and repeat buyers. Planning estimate only.',
  alternates: { canonical: 'https://www.findle.global/finance/minimum-down-payment' },
};

export default function MinimumDownPaymentPage() {
  return (
    <main className="min-h-screen bg-white text-[#101828]">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        <nav className="type-spec text-[13px] text-[#667085] mb-6" aria-label="Breadcrumb">
          <Link href="/" className="hover:text-[#101828]">Home</Link>
          <span className="mx-2">/</span>
          <Link href="/finance" className="hover:text-[#101828]">Finance</Link>
          <span className="mx-2">/</span>
          <span className="text-[#101828] font-semibold">Minimum Down Payment</span>
        </nav>

        <h1 className="type-page-title mb-3">
          Minimum Down Payment calculator
        </h1>
        <p className="type-body text-[15px] text-[#475467] mb-8 max-w-2xl leading-relaxed">
          How much down payment do you need in Ontario? Enter a price — the minimum follows the
          price tiers, the same for first-time and repeat buyers. Planning estimate only, never
          an offer or approval.
        </p>

        <MinimumDownPaymentCalculator />

        
        <CalculatorSeoSection
          name="Minimum Down Payment calculator"
          description="The minimum down payment on any Ontario home price: 5% to $500,000, 5% plus 10% of the rest below $1.5M, 20% at $1.5M or more. Planning estimate only."
          path="/finance/minimum-down-payment"
          methodology="The minimum follows the price tiers: 5% of the first $500,000, plus 10% of the portion above $500,000 for homes under $1.5 million, and 20% at $1.5 million or more. The same tier rule applies to first-time and repeat buyers for eligible owner-occupied homes, subject to eligibility. Builder deposits are separate from this down payment."
          sources="the tier rule stated on this page, checked against Ratehub.ca's mortgage down payment guide on November 27, 2026."
          reviewed="December 21, 2026"
          faqs={[
          { q: "What is the minimum down payment on a $700,000 home?", a: "5% of the first $500,000 is $25,000, plus 10% of the remaining $200,000 is $20,000, for a minimum of $45,000, subject to eligibility." },
          { q: "Do first-time buyers get a lower minimum down payment?", a: "No. The same tier rule applies to first-time and repeat buyers. First-time status can matter for amortization options and rebates, not for the minimum down payment." },
          { q: "Are builder deposits part of the down payment?", a: "Builder deposits count toward the purchase price and are paid during construction, but they are separate from the mortgage down payment calculated here. Plan for both." }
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
