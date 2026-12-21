// app/finance/cmhc-insurance/page.tsx — standalone CMHC Insurance
// calculator (server wrapper: metadata + H1). Premium bands verified
// against Ratehub.ca's mortgage down payment guide, checked November 27,
// 2026. The premium is added to the mortgage, not paid upfront.

import type { Metadata } from 'next';
import Link from 'next/link';
import Footer from '../../components/Footer';
import CalculatorSeoSection from '../../components/CalculatorSeoSection';
import CmhcInsuranceCalculator from './CmhcInsuranceCalculator';

export const metadata: Metadata = {
  title: 'CMHC Insurance Calculator Ontario | Findle',
  description:
    'The CMHC mortgage default insurance premium on any Ontario home price and down payment — 4.00% / 3.10% / 2.80% by down-payment band, 20%+ not required. Planning estimate only.',
  alternates: { canonical: 'https://www.findle.global/finance/cmhc-insurance' },
};

export default function CmhcInsurancePage() {
  return (
    <main className="min-h-screen bg-white text-[#101828]">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        <nav className="type-spec text-[13px] text-[#667085] mb-6" aria-label="Breadcrumb">
          <Link href="/" className="hover:text-[#101828]">Home</Link>
          <span className="mx-2">/</span>
          <Link href="/finance" className="hover:text-[#101828]">Finance</Link>
          <span className="mx-2">/</span>
          <span className="text-[#101828] font-semibold">CMHC Insurance</span>
        </nav>

        <h1 className="type-page-title mb-3">
          CMHC Insurance calculator
        </h1>
        <p className="type-body text-[15px] text-[#475467] mb-8 max-w-2xl leading-relaxed">
          Mortgage default insurance is required on every mortgage with less than 20% down. Enter
          a price and a down payment to see the premium — and the total mortgage with the premium
          added. Planning estimate only, never an offer or approval.
        </p>

        <CmhcInsuranceCalculator />

        
        <CalculatorSeoSection
          name="CMHC Insurance calculator"
          description="The CMHC mortgage default insurance premium on any Ontario home price and down payment, by down-payment band. Planning estimate only."
          path="/finance/cmhc-insurance"
          methodology="Mortgage default insurance is required when the down payment is under 20%. The premium is a percentage of the mortgage amount set by the down-payment band (4.00%, 3.10% or 2.80% as shown on this page), and it is added to the mortgage rather than paid upfront. At 20% or more down, this insurance is not required."
          sources="the premium bands stated on this page, verified against Ratehub.ca's mortgage down payment guide on November 27, 2026."
          reviewed="December 21, 2026"
          faqs={[
          { q: "When is CMHC insurance required?", a: "Mortgage default insurance is required on insured mortgages with less than 20% down. With 20% or more down it is not required." },
          { q: "Is the CMHC premium paid upfront?", a: "No. The premium is added to the mortgage amount, so it is repaid over the amortization with interest. This calculator shows the total mortgage with the premium added." },
          { q: "Does a bigger down payment lower the premium?", a: "Yes. A larger down payment moves you into a lower premium band and shrinks the mortgage the percentage applies to." }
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
