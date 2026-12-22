import LearnSchema from '../../components/LearnSchema';
import Link from 'next/link';
import Footer from '../../components/Footer';
import type { Metadata } from 'next';
import {
  Cite,
  DraftNotice,
  GuideMeta,
  GuideNextStep,
  ProjectLink,
  SOURCES,
  headingClass,
  panelClass,
} from '../../../lib/guides';
import {
  COOLING_OFF_CONDO,
  COOLING_OFF_FREEHOLD_FROM_2028,
  COOLING_OFF_FREEHOLD_TODAY,
} from '../../../lib/cooling-off';

// Draft guide — legal/financial content pending qualified review.
// Index,follow (Sam, Dec 21, 2026 — index everything) with self-canonical.
export const metadata: Metadata = {
  title: 'The Pre-Construction Buying Process in Ontario | Findle',
  description:
    'A sourced milestone checklist for buying pre-construction in Ontario: research, worksheet, agreement and lawyer review, deposits, construction, occupancy, and final closing.',
  openGraph: { images: [{ url: '/og-share.jpg', width: 1200, height: 630, alt: 'Findle Learn' }] },
  alternates: { canonical: 'https://www.findle.global/learn/pre-construction-buying-process-ontario' },
};

export default function BuyingProcessGuidePage() {
  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF] font-sans selection:bg-[#151C67]/30">
        <LearnSchema title={'The Pre-Construction Buying Process in Ontario | Findle'} description={'A sourced milestone checklist for buying pre-construction in Ontario: research, worksheet, agreement and lawyer review, deposits, construction, occupancy, and final closing.'} path={'/learn/pre-construction-buying-process-ontario'} />
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <DraftNotice />

        <header className="mb-12 border-b border-[#263C6D] pb-8">
          <p className="text-[10px] tracking-[0.3em] uppercase text-[#FFFFFF] mb-4">Findle Learn · Buying process</p>
          <h1 className="text-3xl sm:text-5xl font-black uppercase tracking-[-0.03em] leading-tight">
            The pre-construction buying process in Ontario
          </h1>
          <p className="mt-4 text-base sm:text-lg text-[#D9D9D9] leading-relaxed">
            From first search to keys in hand: the milestones, the documents, and the
            decisions — in the order they actually happen.
          </p>
          <GuideMeta />
        </header>

        <section className="mb-12 rounded-2xl border border-[#42E5F7]/30 bg-[#0E144E]/70 p-6 sm:p-8">
          <h2 className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] mb-3">The short answer</h2>
          <p className="text-base leading-relaxed">
            You research and compare, register for a release, submit a worksheet for the
            unit you want, sign an Agreement of Purchase and Sale (APS) after a lawyer
            reviews it, pay staged deposits during construction, inspect the home before
            occupancy, and close twice if it is a condo — interim occupancy, then final
            closing when title transfers. Your mortgage only funds at final closing, and
            you re-qualify for it then, not on signing day.{' '}
            <Cite href={SOURCES.fcacPreparingMortgage} label="FCAC, preparing for a mortgage" />
          </p>
        </section>

        <nav className="mb-16 rounded-2xl border border-[#263C6D] bg-[#0E144E]/70 p-6 sm:p-8 text-xs">
          <h2 className="text-xs uppercase tracking-[0.2em] text-[#D9D9D9] mb-4">On this page</h2>
          <ol className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[#FFFFFF]">
            <li><a href="#milestones" className="hover:underline">1. The milestone checklist</a></li>
            <li><a href="#agreement" className="hover:underline">2. Agreement &amp; lawyer review</a></li>
            <li><a href="#deposits" className="hover:underline">3. Deposits — worked example</a></li>
            <li><a href="#financing" className="hover:underline">4. Financing &amp; the HST rebate</a></li>
            <li><a href="#construction" className="hover:underline">5. Construction, inspection &amp; occupancy</a></li>
            <li><a href="#closing" className="hover:underline">6. Final closing &amp; title transfer</a></li>
            <li><a href="#projects" className="hover:underline">7. Projects to compare</a></li>
            <li><a href="#limits" className="hover:underline">8. Limitations &amp; what is unverified</a></li>
            <li><a href="#sources" className="hover:underline">9. Sources</a></li>
          </ol>
        </nav>

        <div className="space-y-16 text-[#D9D9D9] text-base leading-relaxed">
          <section id="milestones">
            <h2 className={headingClass}>1. The milestone checklist</h2>
            <p className="mb-6">
              Every pre-construction purchase follows the same spine. The dates and dollar
              amounts change by project; the order does not.
            </p>
            <div className="overflow-x-auto mb-6">
              <table className="w-full text-left text-sm border-collapse border border-[#263C6D]">
                <thead>
                  <tr className="bg-[#0E144E] text-[#FFFFFF] text-xs">
                    <th className="border border-[#263C6D] p-3">Milestone</th>
                    <th className="border border-[#263C6D] p-3">What happens</th>
                    <th className="border border-[#263C6D] p-3">Documents</th>
                    <th className="border border-[#263C6D] p-3">Decision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#263C6D]">
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Research</td>
                    <td className="border border-[#263C6D] p-3">Compare projects, builders, prices, and deposit structures.</td>
                    <td className="border border-[#263C6D] p-3">Price lists, floor plans, site plans</td>
                    <td className="border border-[#263C6D] p-3">Shortlist 2–3 projects that fit budget and timeline.</td>
                  </tr>
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Registration / VIP</td>
                    <td className="border border-[#263C6D] p-3">Register for a release to get pricing and floor plans first.</td>
                    <td className="border border-[#263C6D] p-3">Registration form, ID</td>
                    <td className="border border-[#263C6D] p-3">Which release to attend; which unit types to target.</td>
                  </tr>
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Worksheet</td>
                    <td className="border border-[#263C6D] p-3">You record the unit you want and your details; the builder allocates units from worksheets. A worksheet is not the purchase contract.</td>
                    <td className="border border-[#263C6D] p-3">Worksheet, deposit cheque details</td>
                    <td className="border border-[#263C6D] p-3">First and second choice of unit; confirm the deposit total.</td>
                  </tr>
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Agreement</td>
                    <td className="border border-[#263C6D] p-3">You sign the APS. A lawyer reviews it first — see §2.</td>
                    <td className="border border-[#263C6D] p-3">APS, disclosure statement (condo), Condominium Buyer&apos;s Guide (condo)</td>
                    <td className="border border-[#263C6D] p-3">Sign, negotiate a term, or walk away.</td>
                  </tr>
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Deposits</td>
                    <td className="border border-[#263C6D] p-3">Staged payments to the builder&apos;s lawyer or trustee, on the schedule in the APS.</td>
                    <td className="border border-[#263C6D] p-3">Deposit schedule, certified cheques, receipts</td>
                    <td className="border border-[#263C6D] p-3">Confirm each instalment date and the exact payee.</td>
                  </tr>
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Construction</td>
                    <td className="border border-[#263C6D] p-3">The builder builds; you get updates. Delays happen — the APS sets out what notice you get.</td>
                    <td className="border border-[#263C6D] p-3">Builder updates, Tarion warranty information</td>
                    <td className="border border-[#263C6D] p-3">Track the closing date; keep your financing file current.</td>
                  </tr>
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Inspection (PDI)</td>
                    <td className="border border-[#263C6D] p-3">Before occupancy, walk through the home and record deficiencies.</td>
                    <td className="border border-[#263C6D] p-3">PDI form, deficiency list</td>
                    <td className="border border-[#263C6D] p-3">Record every deficiency in writing before you move in.</td>
                  </tr>
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Interim occupancy (condo only)</td>
                    <td className="border border-[#263C6D] p-3">You may move in and pay the builder a monthly occupancy fee. You do not own the unit yet.</td>
                    <td className="border border-[#263C6D] p-3">Occupancy notice, fee statement</td>
                    <td className="border border-[#263C6D] p-3">Budget for the fee; it builds no equity.</td>
                  </tr>
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Final closing</td>
                    <td className="border border-[#263C6D] p-3">The building registers, title transfers, your mortgage funds, and you pay land transfer tax and closing costs.</td>
                    <td className="border border-[#263C6D] p-3">Final closing statement, mortgage instructions, Tarion enrolment</td>
                    <td className="border border-[#263C6D] p-3">Re-qualify with your lender; bring the balance in certified funds.</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> the purchase is a multi-year sequence, not a single
              transaction. The two moments that decide it are the lawyer review before
              signing and the re-qualification before final closing.
            </p>
          </section>

          <section id="agreement">
            <h2 className={headingClass}>2. Agreement &amp; lawyer review</h2>
            <p className="mb-4">
              The Agreement of Purchase and Sale is the contract. It sets the price, the
              deposit schedule, the closing dates, and what happens if either side cannot
              close. Have a real-estate lawyer review it <strong>before</strong> you sign —
              after signing, your options narrow sharply.
            </p>
            <p className="mb-4">
              {COOLING_OFF_CONDO}{' '}
              <Cite href={SOURCES.condoAct} label="Condominium Act, 1998, s. 73" />
            </p>
            <p className="mb-4">
              <strong>That cooling-off right is condo-only.</strong> {COOLING_OFF_FREEHOLD_TODAY}{' '}
              <Cite href={SOURCES.condoAct} label="Condominium Act, 1998" />
            </p>
            <p className="mb-4">
              {COOLING_OFF_FREEHOLD_FROM_2028}{' '}
              <Cite href={SOURCES.hcraDirectives} label="HCRA Directives & Advisories" />{' '}
              <Cite href={SOURCES.oReg290} label="O. Reg. 290/26" />
            </p>
            <p className="mb-4">
              Ask your lawyer to confirm, for your specific APS: the deposit amounts and
              dates, the closing and occupancy dates and how delays are handled, the
              assignment terms, development-charge and levy caps, and what happens if the
              appraisal comes in below the contract price. Assignment terms were
              unpublished for 8 of the 20 projects Findle verified in November 2026 — if
              your APS does not state them, treat that as an open question, not a yes.
            </p>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> the lawyer review is the cheapest insurance in
              the whole transaction. It happens before signing, not after.
            </p>
          </section>

          <section id="deposits">
            <h2 className={headingClass}>3. Deposits — worked example</h2>
            <p className="mb-4">
              Deposits are paid in instalments during construction and applied toward your
              down payment at final closing. The schedule is set by the builder and written
              into the APS — it varies by project, so always read the schedule for the
              project you are buying.
            </p>
            <div className={`${panelClass} mb-6`}>
              <h3 className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] mb-3">
                Worked example — North Gate Trails, Ajax (real listing, verified Nov 3, 2026)
              </h3>
              <p className="text-sm mb-4">
                <ProjectLink project="northGateTrails" /> (Lakeview Homes) — a 30&apos;
                detached home priced $799,990–$889,990, net of HST for qualifying
                purchasers. Deposit: <strong>$100,000 total</strong>, staged to 150 days —
                $10,000 on signing, $15,000 at 30 days, $15,000 at 60 days, then $20,000
                at 90, 120, and 150 days. Cheques payable to{' '}
                <strong>Estates of Northgate Inc.</strong> Tentative closings from October
                2027. Prices from the builder&apos;s November 3, 2026 price lists.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse border border-[#263C6D]">
                  <thead>
                    <tr className="bg-[#0E144E] text-[#FFFFFF] text-xs">
                      <th className="border border-[#263C6D] p-3">Step</th>
                      <th className="border border-[#263C6D] p-3">Amount</th>
                      <th className="border border-[#263C6D] p-3">Running total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#263C6D]">
                    <tr><td className="border border-[#263C6D] p-3">On signing</td><td className="border border-[#263C6D] p-3">$10,000</td><td className="border border-[#263C6D] p-3">$10,000</td></tr>
                    <tr><td className="border border-[#263C6D] p-3">30 days</td><td className="border border-[#263C6D] p-3">$15,000</td><td className="border border-[#263C6D] p-3">$25,000</td></tr>
                    <tr><td className="border border-[#263C6D] p-3">60 days</td><td className="border border-[#263C6D] p-3">$15,000</td><td className="border border-[#263C6D] p-3">$40,000</td></tr>
                    <tr><td className="border border-[#263C6D] p-3">90 days</td><td className="border border-[#263C6D] p-3">$20,000</td><td className="border border-[#263C6D] p-3">$60,000</td></tr>
                    <tr><td className="border border-[#263C6D] p-3">120 days</td><td className="border border-[#263C6D] p-3">$20,000</td><td className="border border-[#263C6D] p-3">$80,000</td></tr>
                    <tr><td className="border border-[#263C6D] p-3">150 days</td><td className="border border-[#263C6D] p-3">$20,000</td><td className="border border-[#263C6D] p-3">$100,000</td></tr>
                    <tr>
                      <td className="border border-[#263C6D] p-3 font-semibold">At final closing (on a $799,990 purchase)</td>
                      <td className="border border-[#263C6D] p-3">Balance $699,990 + closing costs</td>
                      <td className="border border-[#263C6D] p-3">—</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="text-sm mt-4">
                On the lowest 30&apos; price, the $100,000 deposit is 12.5% of the purchase
                price paid before closing. Closing costs for this project are capped at
                $8,500 + HST for the 30&apos; detached, per the builder&apos;s FAQ — land
                transfer tax is separate and depends on the price and municipality, so it
                is not included in this example. The price is already net of the enhanced
                HST rebate for qualifying purchasers: do not add a further rebate on top.
              </p>
            </div>
            <p className="mb-4">
              Schedules differ widely. The same builder&apos;s back-to-back towns at North
              Gate Trails take $70,000 (7 × $10,000 to 180 days), while{' '}
              <ProjectLink project="uptownWoodbridge" /> charges $120,000 on a standard
              180-day schedule for a 32&apos; single — or $130,000 on an accelerated 60-day
              schedule. <ProjectLink project="derryLane" /> towns take 5 × $20,000
              ($100,000) to 210 days. Ask which schedule applies to your unit; two buyers
              in the same project can be on different schedules.
            </p>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> deposits secure the purchase. They do not secure
              the financing — that is a separate approval, on a separate timeline.
            </p>
          </section>

          <section id="financing">
            <h2 className={headingClass}>4. Financing &amp; the HST rebate</h2>
            <h3 className="text-lg font-bold text-[#FFFFFF] mb-3">The mortgage rules that decide whether you close</h3>
            <p className="mb-4">
              Your mortgage does not fund until final closing, and you must qualify for it
              then. Lenders qualify you at the higher of your contract rate plus 2% or
              5.25% — the stress test.{' '}
              <Cite href={SOURCES.osfiMqr} label="OSFI, minimum qualifying rate" />
              {' '}For an insured mortgage, housing costs must generally stay within a gross
              debt service ratio of 39% of gross income and total debt service of 44%
              (CMHC, insured-mortgage ratios), with at least one borrower at a 600 credit
              score (CMHC minimum).{' '}
              <Cite href={SOURCES.fcacPreparingMortgage} label="FCAC, preparing for a mortgage" />
            </p>
            <p className="mb-4">
              Minimum down payments are tiered by price and apply to both
              first-time and repeat buyers: 5% on homes $500,000 or less; 5% of the
              first $500,000 plus 10% of the amount above $500,000 and below $1.5
              million; and 20% at $1.5 million or more. The rules apply to an
              eligible owner-occupied home, subject to lender and
              mortgage-insurance eligibility, and higher amounts may be required.
              Buying pre-construction? Check the builder&apos;s deposit schedule in
              your purchase agreement — builder deposits and mortgage down-payment
              requirements are separate considerations.{' '}
              <Cite href={SOURCES.fcacDownPayment} label="FCAC, down payment" />
              {' '}The insured-mortgage cap rose from $1 million to $1.5 million on December
              15, 2024, and 30-year amortizations became available to first-time buyers
              and buyers of newly constructed homes, with a premium surcharge.
            </p>
            <p className="mb-6">
              Rate context, checked November 6, 2026: the Bank of Canada policy rate is
              2.50% after the October 28, 2026 increase, and bank prime is 4.70%. The next
              Bank of Canada decision is December 9, 2026.{' '}
              <Cite href={SOURCES.bocRate} label="Bank of Canada, policy rate" />
              {' '}Your contract rate is not the policy rate — get a current quote from your
              lender or broker, and read the full qualification guide in{' '}
              <Link href="/blogs/how-to-qualify-for-a-preconstruction-property-loan-in-canada-2026" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">
                How to Qualify for a Preconstruction Property Loan
              </Link>
              .
            </p>
            <h3 className="text-lg font-bold text-[#FFFFFF] mb-3">The HST rebate: three distinct streams</h3>
            <p className="mb-4">
              Ontario buyers in 2026 face three separate rebate streams. They are not the
              same program, and their maxima do not add together.
            </p>
            <div className="overflow-x-auto mb-4">
              <table className="w-full text-left text-sm border-collapse border border-[#263C6D]">
                <thead>
                  <tr className="bg-[#0E144E] text-[#FFFFFF] text-xs">
                    <th className="border border-[#263C6D] p-3">Stream</th>
                    <th className="border border-[#263C6D] p-3">Who</th>
                    <th className="border border-[#263C6D] p-3">Maximum</th>
                    <th className="border border-[#263C6D] p-3">Window</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#263C6D]">
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Ontario enhanced relief (ENHR + ONHAP)</td>
                    <td className="border border-[#263C6D] p-3">All eligible buyers of new homes</td>
                    <td className="border border-[#263C6D] p-3">Up to $130,000 combined ($80,000 provincial + $50,000 federal portion)</td>
                    <td className="border border-[#263C6D] p-3">APS Apr 1, 2026 – Mar 31, 2027</td>
                  </tr>
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Federal first-time buyer GST rebate (Bill C-4)</td>
                    <td className="border border-[#263C6D] p-3">Eligible first-time buyers only</td>
                    <td className="border border-[#263C6D] p-3">Up to $50,000 (100% of GST to $1M, phasing out to $1.5M)</td>
                    <td className="border border-[#263C6D] p-3">APS Mar 20, 2025 – before 2031</td>
                  </tr>
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Ontario first-time buyer provincial rebate</td>
                    <td className="border border-[#263C6D] p-3">Eligible first-time buyers in Ontario</td>
                    <td className="border border-[#263C6D] p-3">Up to $80,000 (100% of the provincial part to $1M)</td>
                    <td className="border border-[#263C6D] p-3">Same eligibility window as the federal first-time buyer rebate</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mb-4">
              The all-buyer enhanced relief is in force retroactive to April 1, 2026:
              Ontario Bill 114 (Royal Assent May 12, 2026) rebates the 8% provincial part
              (ENHR, up to $80,000) and the federal top-up Bill C-26 (Royal Assent June 18,
              2026) covers the 5% federal part (ONHAP, up to $50,000). Construction must
              generally begin by December 31, 2028 and be substantially complete by
              December 31, 2031. Tiers: up to $1 million the full 13% is rebated; $1–$1.5
              million the $130,000 cap holds; $1.5–$1.85 million it tapers to $24,000; above
              $1.85 million the existing $24,000 applies.{' '}
              <Cite href={SOURCES.craFthbRebate} label="CRA, Memorandum 19-3-10" />
            </p>
            <p className="mb-4">
              The federal first-time buyer rebate became law with Bill C-4 (Royal Assent
              March 12, 2026); the CRA has accepted applications since March 17, 2026.{' '}
              <Cite href={SOURCES.craFthbRebate} label="CRA, Memorandum 19-3-10" />
              {' '}The Ontario first-time buyer provincial rebate covers the provincial part
              alongside it.{' '}
              <Cite href={SOURCES.craFthbWhoCanApply} label="CRA, who can apply" />
            </p>
            <p className="mb-4">
              <strong>Do not add the three maxima together.</strong> The Ontario New Home
              Affordability Payment is reduced by any federal rebate you are entitled to —
              it fills the gap the federal rebates leave rather than paying the same tax
              twice. And if a builder quotes a price &ldquo;net of HST rebate,&rdquo; that
              price already reflects the relief: never add a further rebate on top of a net
              price. Eligibility turns on your contract, the dates, and your use of the
              home — confirm it with your lawyer and tax adviser before counting on any
              amount.
            </p>
          </section>

          <section id="construction">
            <h2 className={headingClass}>5. Construction, inspection &amp; occupancy</h2>
            <p className="mb-4">
              While the home is built, the builder sends construction updates. Delays are
              common on large projects; your APS sets out what notice the builder must
              give and what your options are. Keep your financing file current through the
              wait — income changes, new debts, or parental leave can all affect
              qualification at closing, and lenders re-verify income then.
            </p>
            <p className="mb-4">
              Before you take occupancy, walk through the home in a pre-delivery
              inspection (PDI) and record every deficiency in writing. Tarion administers
              Ontario&apos;s mandatory new-home warranty.{' '}
              <Cite href={SOURCES.tarion} label="Tarion" />
            </p>
            <p className="mb-4">
              For a condo, interim occupancy is the phase between the unit being habitable
              and the building being registered: you may move in and pay the builder a
              monthly occupancy fee — interest on the unpaid balance, estimated property
              taxes, and projected condo fees — but you do not own the unit and pay no
              mortgage yet, because title has not transferred.{' '}
              <Cite href={SOURCES.condoAct} label="Condominium Act, 1998, ss. 80–81" />
              {' '}The fee builds no equity. Freehold homes do not have interim occupancy;
              they close once, on title transfer.
            </p>
          </section>

          <section id="closing">
            <h2 className={headingClass}>6. Final closing &amp; title transfer</h2>
            <p className="mb-4">
              Final closing happens when the building is registered (condo) or the home is
              complete (freehold): title transfers to you, your mortgage funds, and you
              pay land transfer tax and closing costs. The balance of the purchase price —
              contract price minus deposits already paid — is due in certified funds.
            </p>
            <p className="mb-4">
              Re-run your qualification six to nine months before the projected closing
              date. If the appraisal comes in below the contract price, the lender funds
              against the lower appraised value and you cover the shortfall in cash. That
              is the single most common closing-day surprise in pre-construction — plan a
              cash buffer for it rather than discovering it at the lawyer&apos;s office.
            </p>
          </section>

          <section id="projects">
            <h2 className={headingClass}>7. Projects to compare</h2>
            <p className="mb-4">
              Real listings with verified deposit structures, as checked November 5–6, 2026.
              Prices change — confirm with the builder before relying on them.
            </p>
            <ul className="space-y-3 text-sm">
              <li>
                <ProjectLink project="northGateTrails" /> — freehold towns from $559,990,
                detached from $799,990 (net of HST). Deposits $70,000–$120,000 by home type.
              </li>
              <li>
                <ProjectLink project="uptownWoodbridge" /> — freehold towns from $699,990,
                singles to $1,749,990. Standard and accelerated deposit schedules.
              </li>
              <li>
                <ProjectLink project="fiveOaks" /> — freehold towns from $799,106 (net of HST
                rebate); singles from $1,549,990. Deposit milestones not published — ask the
                sales centre.
              </li>
              <li>
                <ProjectLink project="soleil" /> — freehold towns $822,115–$886,717 (net of HST
                rebate); three quick-move-in homes ready March 2027.
              </li>
            </ul>
          </section>

          <section id="limits">
            <h2 className={headingClass}>8. Limitations &amp; what is unverified</h2>
            <ul className="list-disc pl-6 space-y-2 text-sm">
              <li>
                <strong>Assignment terms</strong> were unpublished for 8 of the 20 projects
                Findle verified in November 2026. This guide does not state assignment rules;
                ask your lawyer what your APS allows.
              </li>
              <li>
                <strong>Occupancy and closing dates</strong> were unpublished for several
                verified projects (including UpTown Woodbridge, Abacot Hill, St Davids,
                Founders Walk, and North Hill). Dates in this guide come only from the
                projects named.
              </li>
              <li>
                <strong>Five Oaks deposit milestones</strong> could not be extracted from the
                builder&apos;s scanned grand-opening price list. The guide does not invent them.
              </li>
              <li>
                <strong>Navera&apos;s beds, sizes, and deposit figures</strong> come from two
                agreeing broker pages citing the builder&apos;s September 2026 feature sheet —
                not from the builder&apos;s own site. They need broker-portal confirmation.
              </li>
              <li>
                <strong>Rates and rules change.</strong> The Bank of Canada decides next on
                December 9, 2026; the enhanced HST relief window closes March 31, 2027.
                Re-check both before you sign.
              </li>
              <li>
                This guide covers Ontario only. It is educational and is not mortgage, tax,
                or legal advice.
              </li>
            </ul>
          </section>

          <section id="sources" className="border-t border-[#263C6D] pt-8 text-sm">
            <h2 className="text-xl font-bold uppercase tracking-tight text-[#FFFFFF] mb-4">Sources</h2>
            <ul className="space-y-2">
              <li>
                <a href={SOURCES.bocRate} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">Bank of Canada — Policy interest rate</a>
                <span className="text-[#9A9CA8]"> — 2.50% (Oct 28, 2026); next decision Dec 9, 2026.</span>
              </li>
              <li>
                <a href={SOURCES.condoAct} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">Condominium Act, 1998 (Ontario)</a>
                <span className="text-[#9A9CA8]"> — s. 73 rescission (condo-only); ss. 80–81 interim occupancy.</span>
              </li>
              <li>
                <a href={SOURCES.craFthbRebate} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">CRA — First-time home buyers&apos; GST/HST rebate (Memorandum 19-3-10)</a>
                <span className="text-[#9A9CA8]"> — Bill C-4, Royal Assent Mar 12, 2026; Ontario Enhanced New Housing Rebate (Notice 346) referenced.</span>
              </li>
              <li>
                <a href={SOURCES.craFthbWhoCanApply} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">CRA — Who can apply (FTHB GST/HST rebate)</a>
                <span className="text-[#9A9CA8]"> — eligibility criteria and agreement dates.</span>
              </li>
              <li>
                <a href={SOURCES.osfiMqr} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">OSFI — Minimum qualifying rate for uninsured mortgages</a>
                <span className="text-[#9A9CA8]"> — greater of contract rate + 2% or 5.25%.</span>
              </li>
              <li>
                <a href={SOURCES.fcacDownPayment} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">FCAC — How much you need for a down payment</a>
                <span className="text-[#9A9CA8]"> — 5% / 10% tiers; 20% at $1.5M+; insured cap $1.5M (Dec 15, 2024).</span>
              </li>
              <li>
                <a href={SOURCES.fcacPreparingMortgage} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">FCAC — Preparing to get a mortgage</a>
                <span className="text-[#9A9CA8]"> — GDS 39% / TDS 44% guidelines.</span>
              </li>
              <li>
                <a href={SOURCES.tarion} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">Tarion</a>
                <span className="text-[#9A9CA8]"> — Ontario&apos;s new-home warranty administrator.</span>
              </li>
              <li>
                <span className="font-semibold text-[#FFFFFF]">Ontario 2026 Budget; Bill 114, HST Relief Implementation Act (Royal Assent May 12, 2026); Bill C-26 (Royal Assent June 18, 2026)</span>
                <span className="text-[#9A9CA8]"> — Ontario enhanced HST relief (ENHR up to $80,000 + ONHAP up to $50,000); window Apr 1, 2026 – Mar 31, 2027. Named in text; no direct Ontario budget URL was verifiable at publication.</span>
              </li>
              <li>
                <span className="font-semibold text-[#FFFFFF]">Findle F02 verification log (Nov 5–6, 2026)</span>
                <span className="text-[#9A9CA8]"> — North Gate Trails, UpTown Woodbridge, and Derry Lane deposit structures verified against builder price lists dated Nov 3, Oct 28, and Oct 13, 2026.</span>
              </li>
            </ul>
            <p className="mt-6 text-xs text-[#9A9CA8] leading-relaxed">
              Related Findle reading:{' '}
              <Link href="/guide" className="font-semibold text-[#FFFFFF] underline">Pre-Construction Buyer Guide (2026)</Link>
              {' '}·{' '}
              <Link href="/blogs/how-to-qualify-for-a-preconstruction-property-loan-in-canada-2026" className="font-semibold text-[#FFFFFF] underline">How to Qualify for a Preconstruction Property Loan</Link>
              {' '}·{' '}
              <Link href="/learn/freehold-vs-condo-townhouse" className="font-semibold text-[#FFFFFF] underline">Freehold vs. condo townhouse</Link>
            </p>
          </section>
        </div>

        <div className="mt-16">
          <GuideNextStep />
        </div>

        <p className="mt-10 text-xs text-[#9A9CA8] leading-relaxed">
          This guide is educational and is not mortgage, tax, or legal advice. Speak with a
          licensed mortgage professional and a real-estate lawyer before making decisions.
          Figures checked November 6, 2026.
        </p>
      </div>
      <Footer />
    </main>
  );
}
