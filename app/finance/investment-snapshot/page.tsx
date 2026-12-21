import type { Metadata } from 'next';
import Link from 'next/link';
import Footer from '../../components/Footer';
import CalculatorSeoSection from '../../components/CalculatorSeoSection';
import Snapshot from './Snapshot';
export const metadata:Metadata={title:'Investment Snapshot — Scenario Cash Flow | Findle',description:'Monthly cash-flow scenario from your own rent, cost and rate assumptions. Not a forecast or promise of return.',alternates:{canonical:'https://www.findle.global/finance/investment-snapshot'}};
export default function Page(){return <main className="min-h-screen bg-white text-[#101828]"><div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
<nav className="mb-6 text-[13px] text-[#667085]"><Link href="/">Home</Link><span className="mx-2">/</span><Link href="/finance">Finance</Link><span className="mx-2">/</span><span className="font-semibold text-[#101828]">Investment Snapshot</span></nav>
<h1 className="type-page-title mb-3">Investment snapshot</h1>
<p className="mb-8 max-w-2xl text-[15px] leading-relaxed text-[#475467]">See the monthly picture from <strong>your</strong> assumptions — rent, fees, tax, vacancy and rate. Findle never invents rent or promises a return; a negative cash flow is shown as negative.</p>
<Snapshot/>

        <CalculatorSeoSection
          name="Investment snapshot"
          description="Monthly cash-flow scenario from your own rent, cost and rate assumptions. Not a forecast or promise of return."
          path="/finance/investment-snapshot"
          methodology="The snapshot adds your assumed rent and subtracts the monthly costs you enter, such as mortgage payment, condo fees, property tax, insurance and vacancy allowance. Every input is your own assumption: Findle does not invent rent, forecast appreciation or promise a return, and a negative cash flow is shown as negative."
          sources="your own entered assumptions only; no market rent, appreciation or return figure is supplied by Findle."
          reviewed="December 21, 2026"
          faqs={[
          { q: "Does Findle predict rent or appreciation here?", a: "No. Rent, vacancy, costs and rate are your assumptions. The result is arithmetic on those assumptions, not a forecast or a promise of return." },
          { q: "What does a negative cash flow mean?", a: "It means the monthly costs you entered exceed the rent you assumed. The shortfall would come out of pocket each month unless your assumptions change." },
          { q: "Which costs should an investor include?", a: "Include the mortgage payment, condo fees, property tax, insurance, maintenance and a vacancy allowance. Leaving a cost out flatters the result." }
          ]}
        />
<p className="mt-8 text-[14px] text-[#475467]">Next: <Link className="font-bold text-[#0E7490] hover:underline" href="/finance/test-my-purchase">Test My Purchase →</Link></p>
</div><Footer/></main>;}
