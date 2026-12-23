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

// Draft guide — legal content pending qualified review.
// Index,follow (Sam, Dec 21, 2026 — index everything) with self-canonical.
export const metadata: Metadata = {
  title: 'Pre-Construction Delays: What to Do When Closing Slips | Findle',
  description:
    'A checklist for delayed pre-construction closings: the Tarion delayed-closing framework, what to do at each milestone, interim occupancy, and the documents to keep.',
  openGraph: { images: [{ url: '/og-share.jpg', width: 1200, height: 630, alt: 'Findle Learn' }] },
  alternates: { canonical: 'https://www.findle.global/learn/pre-construction-delays-checklist' },
};

export default function DelaysChecklistGuidePage() {
  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF] font-sans selection:bg-[#151C67]/30">
        <LearnSchema title={'Pre-Construction Delays: What to Do When Closing Slips | Findle'} description={'A checklist for delayed pre-construction closings: the Tarion delayed-closing framework, what to do at each milestone, interim occupancy, and the documents to keep.'} path={'/learn/pre-construction-delays-checklist'} />
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <DraftNotice note="This guide explains delayed closings. It has not yet been reviewed by a qualified professional (real-estate lawyer). It is published for review only. Do not rely on it for a purchase decision — compensation amounts and notice rules change, and must be confirmed with Tarion and your lawyer for your agreement." />

        <header className="mb-12 border-b border-[#263C6D] pb-8">
          <p className="text-[10px] tracking-[0.3em] uppercase text-[#FFFFFF] mb-4">Findle Learn · Delays checklist</p>
          <h1 className="text-3xl sm:text-5xl font-black uppercase tracking-[-0.03em] leading-tight">
            Pre-construction delays — what to do when closing slips
          </h1>
          <p className="mt-4 text-base sm:text-lg text-[#D9D9D9] leading-relaxed">
            Delays are common on large projects. The agreement and the Tarion addendum
            set the rules — and the records you keep from day one decide what you can
            claim.
          </p>
          <GuideMeta />
        </header>

        <section className="mb-12 rounded-2xl border border-[#42E5F7]/30 bg-[#0E144E]/70 p-6 sm:p-8">
          <h2 className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] mb-3">The short answer</h2>
          <p className="text-base leading-relaxed">
            When a closing slips, three things matter: the delay notice the builder
            must give you, the dates in your Agreement of Purchase and Sale and its
            Tarion addendum, and the paper trail you kept. Tarion&apos;s delayed-closing
            framework provides compensation in qualifying situations when a builder
            misses a firm closing or occupancy date without sufficient notice or a valid
            exception — the amount and the eligibility depend on your agreement and
            addendum, so confirm the current requirements and compensation with Tarion
            and your lawyer rather than relying on a figure in this guide.
          </p>
        </section>

        <nav className="mb-16 rounded-2xl border border-[#263C6D] bg-[#0E144E]/70 p-6 sm:p-8 text-xs">
          <h2 className="text-xs uppercase tracking-[0.2em] text-[#D9D9D9] mb-4">On this page</h2>
          <ol className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[#FFFFFF]">
            <li><a href="#framework" className="hover:underline">1. The delayed-closing framework</a></li>
            <li><a href="#checklist" className="hover:underline">2. What to do at each milestone</a></li>
            <li><a href="#occupancy" className="hover:underline">3. Interim occupancy vs final closing</a></li>
            <li><a href="#example" className="hover:underline">4. Worked example — Derry Lane</a></li>
            <li><a href="#documents" className="hover:underline">5. Documents to keep</a></li>
            <li><a href="#projects" className="hover:underline">6. Projects to compare</a></li>
            <li><a href="#limits" className="hover:underline">7. Limitations &amp; what is unverified</a></li>
            <li><a href="#sources" className="hover:underline">8. Sources</a></li>
          </ol>
        </nav>

        <div className="space-y-16 text-[#D9D9D9] text-base leading-relaxed">
          <section id="framework">
            <h2 className={headingClass}>1. The delayed-closing framework</h2>
            <p className="mb-4">
              Tarion administers Ontario&apos;s mandatory new-home warranty under the
              Ontario New Home Warranties Plan Act, and that warranty includes rules for
              delayed closing (freehold) and delayed occupancy (condo).{' '}
              <Cite href={SOURCES.tarion} label="Tarion" />
              {' '}Your APS must specify a closing date, and the Tarion addendum attached
              to it sets out how delays are handled: what notice the builder must give,
              what counts as an unavoidable delay, and what happens if the date passes.
            </p>
            <p className="mb-4">
              If the builder misses a firm closing or occupancy date without sufficient
              notice or a valid exception, compensation may be available. Whether you
              qualify depends on your agreement, the addendum language, and any
              exceptions — which is why this guide does not state a compensation figure
              as fact. Confirm the current requirements and compensation with Tarion and
              your lawyer for your agreement.
            </p>
            <p className="mb-4">
              An unavoidable delay — the addendum&apos;s term for events outside the
              builder&apos;s control, such as strikes or acts of God — is treated
              differently from an ordinary delay. Which kind of delay you are facing is
              the first question to ask when a notice arrives, and the answer is in the
              notice and the addendum, not in a phone call.
            </p>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> the framework exists, but it runs on dates
              and documents. Read the notice, read the addendum, and keep both.
            </p>
          </section>

          <section id="checklist">
            <h2 className={headingClass}>2. What to do at each milestone</h2>
            <div className="overflow-x-auto mb-6">
              <table className="w-full text-left text-sm border-collapse border border-[#263C6D]">
                <thead>
                  <tr className="bg-[#0E144E] text-[#FFFFFF] text-xs">
                    <th className="border border-[#263C6D] p-3">Milestone</th>
                    <th className="border border-[#263C6D] p-3">Do this</th>
                    <th className="border border-[#263C6D] p-3">Watch for</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#263C6D]">
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">On signing</td>
                    <td className="border border-[#263C6D] p-3">Record the closing date, the Tarion addendum terms, and the notice rules in your APS. Keep a copy of everything.</td>
                    <td className="border border-[#263C6D] p-3">A closing date described as tentative with no firm date behind it.</td>
                  </tr>
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">During construction</td>
                    <td className="border border-[#263C6D] p-3">Keep your financing file current; re-run qualification 6–9 months before the projected closing date.</td>
                    <td className="border border-[#263C6D] p-3">Income changes, new debts, or parental leave — lenders re-verify income at closing.</td>
                  </tr>
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Delay notice arrives</td>
                    <td className="border border-[#263C6D] p-3">Get it in writing. Note the date it arrived, the new date, and the reason given. Ask your lawyer whether it is an unavoidable delay under your addendum.</td>
                    <td className="border border-[#263C6D] p-3">A verbal notice, or a notice with no new date.</td>
                  </tr>
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Interim occupancy (condo)</td>
                    <td className="border border-[#263C6D] p-3">Budget for the monthly occupancy fee. It builds no equity and you pay no mortgage yet.</td>
                    <td className="border border-[#263C6D] p-3">An occupancy period running far longer than expected — the fee keeps coming.</td>
                  </tr>
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Final closing approaches</td>
                    <td className="border border-[#263C6D] p-3">Re-qualify with your lender. If the appraisal comes in below the contract price, you cover the shortfall in cash.</td>
                    <td className="border border-[#263C6D] p-3">A rate hold that expired during the delay — re-qualifying at a different rate.</td>
                  </tr>
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">After possession</td>
                    <td className="border border-[#263C6D] p-3">File any delayed-closing claim within the deadline that applies to your agreement. Keep every receipt for delay costs.</td>
                    <td className="border border-[#263C6D] p-3">Claim deadlines — they are not suggestions, and they run from possession.</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> most of the checklist is paperwork. The
              buyers who can claim are the ones who kept the notices and the receipts.
            </p>
          </section>

          <section id="occupancy">
            <h2 className={headingClass}>3. Interim occupancy vs final closing</h2>
            <p className="mb-4">
              For a condo, interim occupancy is the phase between the unit being habitable
              and the building being registered: you may move in and pay the builder a
              monthly occupancy fee — interest on the unpaid balance, estimated property
              taxes, and projected condo fees — but you do not own the unit and pay no
              mortgage yet, because title has not transferred.{' '}
              <Cite href={SOURCES.condoAct} label="Condominium Act, 1998, ss. 80–81" />
              {' '}The fee builds no equity.
            </p>
            <p className="mb-4">
              A delay during interim occupancy is expensive in a specific way: the
              occupancy fee keeps running while the final closing waits. Budget for a
              longer occupancy period than the builder projects, and ask what the fee is
              before you take occupancy — not after the first statement arrives.
            </p>
            <p className="mb-4">
              Freehold homes do not have interim occupancy; they close once, on title
              transfer. A delay on a freehold pushes the single closing date — and your
              financing, your moving plans, and your current housing all move with it.
            </p>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> know which kind of closing your home has.
              Condo buyers budget for the occupancy fee; freehold buyers budget for the
              move.
            </p>
          </section>

          <section id="example">
            <h2 className={headingClass}>4. Worked example — Derry Lane</h2>
            <div className={`${panelClass} mb-6`}>
              <h3 className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] mb-3">
                Worked example — Derry Lane, Mississauga (real listing, verified Oct 13, 2026)
              </h3>
              <p className="text-sm mb-4">
                <ProjectLink project="derryLane" /> (Ballymore) — towns net from{' '}
                <strong>$794,990</strong>, with closings for towns in{' '}
                <strong>July 2028</strong> and semis/detached in fall 2027, per the
                builder&apos;s October 13, 2026 portal price lists. Deposits: towns 5 ×
                $20,000 ($100,000); semis/detached 5 × $25,000 ($125,000), staged to 210
                days, payable to Ballymore (Uptown Meadowvale) Corp. Towns carry a $150/mo
                POTL fee.
              </p>
              <p className="text-sm mb-4">
                Walk the checklist against that July 2028 date. On signing, the buyer
                records the July 2028 closing, the Tarion addendum terms, and the deposit
                schedule — and keeps the price list. During construction, the buyer
                re-runs qualification in late 2027, six to nine months before closing. If
                a delay notice arrives in 2028, the buyer notes the date it arrived, the
                new date, and the reason, and asks their lawyer whether it is an
                unavoidable delay under the addendum. If the towns are freehold — and
                Derry Lane towns are freehold — there is no interim occupancy fee to
                budget for; the delay pushes the single closing date instead.
              </p>
              <p className="text-sm">
                What the buyer cannot do from the listing alone: state what compensation
                a delay would bring, or how much notice the builder must give. Those
                figures live in the APS and the Tarion addendum for the specific unit, and
                in Tarion&apos;s current rules — not in a price list.
              </p>
            </div>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> the checklist works from the dates you know.
              The compensation question is answered from the documents, not from the
              listing.
            </p>
          </section>

          <section id="documents">
            <h2 className={headingClass}>5. Documents to keep</h2>
            <ul className="list-disc pl-6 space-y-2 mb-4">
              <li><strong>Agreement of Purchase and Sale</strong> and its Tarion addendum — the closing date, the notice rules, and the delay terms.</li>
              <li><strong>Deposit receipts</strong> — every instalment, with the date and the payee.</li>
              <li><strong>Builder notices</strong> — every delay notice, in writing, with the date it arrived.</li>
              <li><strong>Tarion correspondence</strong> — registration, Warranty Information Sheet, and any claim forms.</li>
              <li><strong>PDI form</strong> — the pre-delivery inspection record and deficiency list.</li>
              <li><strong>Financing letters</strong> — pre-approval, rate holds, and re-qualification correspondence.</li>
              <li><strong>Delay-cost receipts</strong> — moving, storage, and temporary accommodation, kept from the day the delay starts.</li>
            </ul>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> keep the file from signing day. Reconstructing
              it after a delay is how claims are lost.
            </p>
          </section>

          <section id="projects">
            <h2 className={headingClass}>6. Projects to compare</h2>
            <p className="mb-4">
              Real listings with verified closing windows, as checked November 5–6, 2026.
              Dates change — confirm with the builder before relying on them.
            </p>
            <ul className="space-y-3 text-sm">
              <li>
                <ProjectLink project="derryLane" /> — towns July 2028; semis/detached fall
                2027. The worked example in §4.
              </li>
              <li>
                <ProjectLink project="northGateTrails" /> — tentative closings from October
                2027. Deposits $70,000–$120,000 by home type.
              </li>
              <li>
                <ProjectLink project="fiveOaks" /> — Ashford towns September 2028;
                Advantage towns March 2029. Singles closing date not stated in the portal.
              </li>
              <li>
                <ProjectLink project="soleil" /> — three quick-move-in homes ready March
                2027.
              </li>
            </ul>
          </section>

          <section id="limits">
            <h2 className={headingClass}>7. Limitations &amp; what is unverified</h2>
            <ul className="list-disc pl-6 space-y-2 text-sm">
              <li>
                <strong>Compensation figures are not stated in this guide.</strong> Several
                secondary sources cite a $7,500 maximum ($150 per day) for delayed-closing
                compensation, but this guide does not state that figure as settled —
                confirm the current amount and eligibility with Tarion and your lawyer.
              </li>
              <li>
                <strong>Notice-day rules</strong> — how much notice a builder must give,
                and what counts as sufficient — are not stated here. They are in the
                Tarion addendum for your agreement; confirm them with Tarion.
              </li>
              <li>
                <strong>Claim deadlines</strong> are not stated here. File within the
                deadline that applies to your agreement; confirm it with Tarion.
              </li>
              <li>
                <strong>Occupancy and closing dates</strong> were unpublished for several
                verified projects (including UpTown Woodbridge, Abacot Hill, St Davids,
                Founders Walk, and North Hill). Dates in this guide come only from the
                projects named.
              </li>
              <li>
                <strong>UpTown Woodbridge occupancy</strong> carries a logged discrepancy:
                the builder&apos;s own site says 2027 estimated occupancy; a Century 21
                Property Zone post from November 5, 2026 says closing 2028. The builder
                site is treated as the authority.
              </li>
              <li>
                This guide covers Ontario only. It is educational and is not legal advice.
              </li>
            </ul>
          </section>

          <section id="sources" className="border-t border-[#263C6D] pt-8 text-sm">
            <h2 className="text-xl font-bold uppercase tracking-tight text-[#FFFFFF] mb-4">Sources</h2>
            <ul className="space-y-2">
              <li>
                <a href={SOURCES.tarion} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">Tarion</a>
                <span className="text-[#9A9CA8]"> — administrator of the Ontario New Home Warranties Plan Act; delayed-closing and delayed-occupancy framework; 1/2/7-year warranty.</span>
              </li>
              <li>
                <a href={SOURCES.condoAct} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">Condominium Act, 1998 (Ontario)</a>
                <span className="text-[#9A9CA8]"> — ss. 80–81 interim occupancy; s. 73 rescission (condo-only).</span>
              </li>
              <li>
                <span className="font-semibold text-[#FFFFFF]">Findle F02 verification log (Nov 5–6, 2026)</span>
                <span className="text-[#9A9CA8]"> — Derry Lane closings and deposits (portal price lists Oct 13, 2026); North Gate Trails tentative closings from Oct 2027; Five Oaks Ashford Sept 2028 / Advantage Mar 2029; Soleil March 2027 quick-move-in homes.</span>
              </li>
              <li>
                <span className="font-semibold text-[#FFFFFF]">Findle F03 source map (Nov 5, 2026)</span>
                <span className="text-[#9A9CA8]"> — Tarion as administrator of the Ontario New Home Warranties Plan Act (G-09); interim occupancy framework (B3-02, B3-15).</span>
              </li>
            </ul>
            <p className="mt-6 text-xs text-[#9A9CA8] leading-relaxed">
              Related Findle reading:{' '}
              <Link href="/learn/pre-construction-buying-process-ontario" className="font-semibold text-[#FFFFFF] underline">The pre-construction buying process in Ontario</Link>
              {' '}·{' '}
              <Link href="/learn/builder-due-diligence" className="font-semibold text-[#FFFFFF] underline">Builder due diligence</Link>
              {' '}·{' '}
              <Link href="/learn/interim-occupancy-vs-final-closing" className="font-semibold text-[#FFFFFF] underline">Interim occupancy vs final closing</Link>
            </p>
          </section>
        </div>

        <div className="mt-16">
          <GuideNextStep />
        </div>

        <p className="mt-10 text-xs text-[#9A9CA8] leading-relaxed">
          This guide is educational and is not legal advice. Speak with a real-estate
          lawyer before making decisions about a delayed closing. Figures checked
          November 6, 2026.
        </p>
      </div>
      <Footer />
    </main>
  );
}
