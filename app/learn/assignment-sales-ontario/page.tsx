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

// Draft guide — legal/tax content pending qualified review.
// Index,follow (Sam, Dec 21, 2026 — index everything) with self-canonical.
export const metadata: Metadata = {
  title: 'Assignment Sales in Ontario: Selling Your Pre-Construction Contract | Findle',
  description:
    'What an assignment sale is, when a builder allows it, what it costs, and how deposits are handled — with real verified examples from Findle listings.',
  openGraph: { images: [{ url: '/og-share.jpg', width: 1200, height: 630, alt: 'Findle Learn' }] },
  alternates: { canonical: 'https://www.findle.global/learn/assignment-sales-ontario' },
};

export default function AssignmentSalesGuidePage() {
  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF] font-sans selection:bg-[#151C67]/30">
        <LearnSchema title={'Assignment Sales in Ontario: Selling Your Pre-Construction Contract | Findle'} description={'What an assignment sale is, when a builder allows it, what it costs, and how deposits are handled — with real verified examples from Findle listings.'} path={'/learn/assignment-sales-ontario'} />
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <DraftNotice note="This guide explains assignment sales. It has not yet been reviewed by a qualified professional (real-estate lawyer or tax adviser). It is published for review only. Do not rely on it for a purchase decision — the tax and HST treatment of assignments is not settled in this guide and must be confirmed with your lawyer and tax adviser." />

        <header className="mb-12 border-b border-[#263C6D] pb-8">
          <p className="text-[10px] tracking-[0.3em] uppercase text-[#FFFFFF] mb-4">Findle Learn · Assignment sales</p>
          <h1 className="text-3xl sm:text-5xl font-black uppercase tracking-[-0.03em] leading-tight">
            Assignment sales in Ontario
          </h1>
          <p className="mt-4 text-base sm:text-lg text-[#D9D9D9] leading-relaxed">
            Selling your contract before the home is built — what the builder allows,
            what it costs, and why the deposit you already paid is part of the deal.
          </p>
          <GuideMeta />
        </header>

        <section className="mb-12 rounded-2xl border border-[#42E5F7]/30 bg-[#0E144E]/70 p-6 sm:p-8">
          <h2 className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] mb-3">The short answer</h2>
          <p className="text-base leading-relaxed">
            An assignment is a transfer of your Agreement of Purchase and Sale to
            another buyer before final closing. You are selling the contract, not the
            home — the new buyer steps into your agreement, takes over your price and
            deposit schedule, and closes with the builder. Whether you can assign at
            all, and what fee the builder charges, depends entirely on your APS. Most
            builders restrict it; a few allow it free. The tax and HST consequences are
            not settled in this guide — confirm them with your lawyer and tax adviser.
          </p>
        </section>

        <nav className="mb-16 rounded-2xl border border-[#263C6D] bg-[#0E144E]/70 p-6 sm:p-8 text-xs">
          <h2 className="text-xs uppercase tracking-[0.2em] text-[#D9D9D9] mb-4">On this page</h2>
          <ol className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[#FFFFFF]">
            <li><a href="#what" className="hover:underline">1. What an assignment is — and is not</a></li>
            <li><a href="#consent" className="hover:underline">2. Builder consent and fees</a></li>
            <li><a href="#money" className="hover:underline">3. Deposits and money</a></li>
            <li><a href="#example" className="hover:underline">4. Worked example — OG Urban Towns</a></li>
            <li><a href="#risks" className="hover:underline">5. What can go wrong</a></li>
            <li><a href="#projects" className="hover:underline">6. Projects to compare</a></li>
            <li><a href="#limits" className="hover:underline">7. Limitations &amp; what is unverified</a></li>
            <li><a href="#sources" className="hover:underline">8. Sources</a></li>
          </ol>
        </nav>

        <div className="space-y-16 text-[#D9D9D9] text-base leading-relaxed">
          <section id="what">
            <h2 className={headingClass}>1. What an assignment is — and is not</h2>
            <p className="mb-4">
              When you buy pre-construction, you sign an Agreement of Purchase and Sale
              (APS) with the builder. Until final closing, you own a contract, not a
              home. An assignment transfers that contract to another buyer. The assignee
              takes over your price, your deposit schedule, and your closing obligations
              — and the builder, not you, closes the sale with them.
            </p>
            <p className="mb-4">
              It is not a resale. There is no second closing with the builder, no new
              price list, and no guarantee a buyer exists. The assignee must arrange
              their own financing and qualify for their mortgage at closing, exactly as
              you would have — lenders re-verify income at closing, and the assignee&apos;s
              qualification is their own problem to solve, not yours to promise.
            </p>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> you are selling a position in a contract.
              Everything about the deal — price, dates, deposits — is inherited from the
              APS you signed.
            </p>
          </section>

          <section id="consent">
            <h2 className={headingClass}>2. Builder consent and fees</h2>
            <p className="mb-4">
              Most builders do not allow free assignment. The APS usually says the
              builder must consent, may charge a fee, may set conditions (for example,
              assignments only after a certain date, or only once), and may refuse. Read
              the assignment clause in your APS before you count on assigning — it is
              one of the terms a lawyer should flag at the review stage.
            </p>
            <p className="mb-4">
              What Findle verified in November 2026, across the top 20 projects: free
              assignment is confirmed for only three — Abacot Hill (Hallett Homes,
              &ldquo;FREE assignment&rdquo; in the builder&apos;s portal materials),
              OG Urban Towns (Brightstone, free assignments confirmed in writing in the
              October 30, 2026 broker email), and Founders Walk (OPUS &amp; Fairgate,
              free one-time assignment on the builder&apos;s site). North Gate Trails
              lists &ldquo;Assignment&rdquo; among its incentives, with no statement that
              it is free. For the other verified projects, assignment terms were simply
              unpublished — not stated as allowed, not stated as forbidden. Unpublished
              is not a yes.
            </p>
            <p className="mb-4">
              Where a fee applies, the APS states it — or it states that the builder may
              set one. Findle has no verified fee figure for any project that charges
              one, and this guide does not invent one.
            </p>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> assignment is a permission, not a right.
              Check the clause before you sign the APS, not when you want out.
            </p>
          </section>

          <section id="money">
            <h2 className={headingClass}>3. Deposits and money</h2>
            <p className="mb-4">
              By the time you assign, you have usually paid a large share of the deposit
              schedule. Those deposits were paid to the builder&apos;s lawyer or trustee
              under your APS, and they stay with the contract. How the assignee
              reimburses you for the deposits you already paid is set out in the
              assignment agreement between you and the assignee — check what your APS
              and the assignment documents say, and have your lawyer confirm the
              mechanics before you agree a price. The assignee then takes over the
              remaining deposit instalments on the original schedule.
            </p>
            <p className="mb-4">
              The assignment price is a negotiation between you and the assignee: it
              commonly reflects the deposits already paid plus any premium (or discount)
              the market will bear for the contract. The builder receives the contract
              price at closing, not the assignment price — the difference, if any, is
              between you and the assignee.
            </p>
            <p className="mb-4">
              The assignee&apos;s lender funds against the lower of the contract price and
              the appraised value at closing, as with any pre-construction purchase. If
              the appraisal comes in below the contract price, the assignee covers the
              shortfall in cash — which is one reason assignment buyers are harder to
              find when prices have fallen.
            </p>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> your deposits are not lost when you assign —
              they are part of what the assignee is buying. But the reimbursement terms
              are in the documents, not in this guide.
            </p>
          </section>

          <section id="example">
            <h2 className={headingClass}>4. Worked example — OG Urban Towns</h2>
            <div className={`${panelClass} mb-6`}>
              <h3 className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] mb-3">
                Worked example — OG Urban Towns, Mississauga (real listing, verified Oct 30, 2026)
              </h3>
              <p className="text-sm mb-4">
                <ProjectLink project="ogUrbanTowns" /> (Brightstone) — condo towns from{' '}
                <strong>$399,990</strong>, occupancy April 2028. Deposit: 10% within 180
                days — on the entry unit, <strong>$39,999</strong>. Assignments are free,
                confirmed in writing in Brightstone&apos;s October 30, 2026 broker email,
                along with $0 development charges, closing costs capped at $5,000, and the
                right to lease during occupancy.
              </p>
              <p className="text-sm mb-4">
                Walk it through: a buyer signs at $399,990 and pays the $39,999 deposit
                within 180 days. A year later they need to exit. Because assignment is
                free, the builder charges no assignment fee — but the builder must still
                consent, and the assignee must be acceptable to the builder. The assignee
                takes over the $399,990 contract and the remaining obligations; the
                $39,999 already paid is settled between buyer and assignee in the
                assignment agreement. The $0 development-charge cap and $5,000
                closing-cost cap travel with the contract.
              </p>
              <p className="text-sm">
                Compare that with a project where assignment is unpublished: the same
                buyer would first have to ask the builder whether assignment is allowed
                at all, and on what terms — and the answer could be no, or a fee this
                guide cannot state. That is the practical difference free assignment
                makes, and it is why the assignment clause belongs on your pre-signing
                checklist.
              </p>
            </div>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> free assignment removes one obstacle, not all
              of them. Consent, the assignee&apos;s financing, and the tax treatment still
              have to be dealt with.
            </p>
          </section>

          <section id="risks">
            <h2 className={headingClass}>5. What can go wrong</h2>
            <ul className="list-disc pl-6 space-y-2 mb-4">
              <li>
                <strong>The builder refuses consent</strong> or sets conditions you cannot
                meet. Your APS governs — if it gives the builder discretion, there may be
                no appeal.
              </li>
              <li>
                <strong>There is no buyer.</strong> Assignment demand follows the market.
                In a falling market, the assignee must still qualify at the contract
                price and cover any appraisal shortfall in cash.
              </li>
              <li>
                <strong>Tax and HST consequences.</strong> Assignments have tax and HST
                implications for both sides. This guide does not state them — they are
                flagged for the qualified reviewer, and your lawyer and tax adviser must
                confirm them for your transaction.
              </li>
              <li>
                <strong>You remain on the hook until the assignment closes.</strong> Until
                the builder accepts the assignee and the assignment is complete, your
                obligations under the APS continue — including the remaining deposit
                instalments.
              </li>
              <li>
                <strong>The HST rebate assignment.</strong> If your price is net of the
                HST rebate, the rebate was assigned to the vendor. An assignment can
                interact with that — ask your lawyer how it is handled before you assign.
              </li>
            </ul>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> assignment is an exit, not an escape hatch.
              It works when the contract allows it, a buyer exists, and the tax is
              understood in advance.
            </p>
          </section>

          <section id="projects">
            <h2 className={headingClass}>6. Projects to compare</h2>
            <p className="mb-4">
              Real listings with verified assignment terms, as checked November 5–6, 2026.
              Assignment terms change — confirm with the builder before relying on them.
            </p>
            <ul className="space-y-3 text-sm">
              <li>
                <ProjectLink project="ogUrbanTowns" /> — free assignments (Oct 30, 2026
                broker email); 10% deposit within 180 days; occupancy April 2028.
              </li>
              <li>
                <ProjectLink project="northGateTrails" /> — &ldquo;Assignment&rdquo; listed
                among incentives; no statement that it is free. Deposits $70,000–$120,000
                by home type.
              </li>
              <li>
                <ProjectLink project="fiveOaks" /> — assignment terms not published since
                the grand-opening bonuses expired October 25, 2026. Ask the sales centre.
              </li>
              <li>
                <ProjectLink project="uptownWoodbridge" /> — assignment terms not published
                in the October 28, 2026 price list. Ask the sales centre.
              </li>
            </ul>
          </section>

          <section id="limits">
            <h2 className={headingClass}>7. Limitations &amp; what is unverified</h2>
            <ul className="list-disc pl-6 space-y-2 text-sm">
              <li>
                <strong>HST/GST treatment of assignments is not stated in this guide.</strong>
                It is flagged for the qualified reviewer (real-estate lawyer / tax
                adviser). Do not assume the HST treatment of an assignment from this page.
              </li>
              <li>
                <strong>Tax consequences</strong> — including any business-income
                treatment — are not stated here. Confirm with your tax adviser.
              </li>
              <li>
                <strong>Assignment fees</strong> are unpublished for most of the 20 projects
                Findle verified in November 2026. This guide states no fee figure for any
                project.
              </li>
              <li>
                <strong>Deposit-reimbursement mechanics</strong> vary by APS and by
                assignment agreement. This guide describes what to check, not the rule for
                your contract.
              </li>
              <li>
                <strong>OG Urban Towns details</strong> rest on Brightstone&apos;s October 30,
                2026 broker email and the July 17, 2026 preview price list. The deposit
                payee (Eizenman &amp; Dale LLP, In Trust, July list only) and the street
                number (2532 vs 2512 Argyle Rd) are unresolved — confirm both with the
                builder.
              </li>
              <li>
                This guide covers Ontario only. It is educational and is not tax or legal
                advice.
              </li>
            </ul>
          </section>

          <section id="sources" className="border-t border-[#263C6D] pt-8 text-sm">
            <h2 className="text-xl font-bold uppercase tracking-tight text-[#FFFFFF] mb-4">Sources</h2>
            <ul className="space-y-2">
              <li>
                <span className="font-semibold text-[#FFFFFF]">Findle F02 verification log (Nov 5–6, 2026)</span>
                <span className="text-[#9A9CA8]"> — Abacot Hill free assignment (Hallett portal materials); OG Urban Towns free assignments, 10% deposit, $0 dev charges, $5,000 closing cap (Brightstone Oct 30, 2026 broker email); Founders Walk free one-time assignment (builder site); North Gate Trails &ldquo;Assignment&rdquo; incentive (VIP broker site + Renavu); assignment terms unpublished for 8 of the top 20.</span>
              </li>
              <li>
                <span className="font-semibold text-[#FFFFFF]">Findle F03 source map (Nov 5, 2026)</span>
                <span className="text-[#9A9CA8]"> — assignment vocabulary (G-08) and the flagged tax/HST consequences (B3-21) requiring qualified review.</span>
              </li>
              <li>
                <a href={SOURCES.condoAct} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">Condominium Act, 1998 (Ontario)</a>
                <span className="text-[#9A9CA8]"> — the statutory framework assignments operate inside for condo purchases.</span>
              </li>
            </ul>
            <p className="mt-6 text-xs text-[#9A9CA8] leading-relaxed">
              Related Findle reading:{' '}
              <Link href="/learn/pre-construction-buying-process-ontario" className="font-semibold text-[#FFFFFF] underline">The pre-construction buying process in Ontario</Link>
              {' '}·{' '}
              <Link href="/learn/new-home-hst-rebates-ontario" className="font-semibold text-[#FFFFFF] underline">New-home HST rebates in Ontario</Link>
              {' '}·{' '}
              <Link href="/learn/pre-construction-deposit-schedules" className="font-semibold text-[#FFFFFF] underline">Pre-construction deposit schedules</Link>
            </p>
          </section>
        </div>

        <div className="mt-16">
          <GuideNextStep />
        </div>

        <p className="mt-10 text-xs text-[#9A9CA8] leading-relaxed">
          This guide is educational and is not tax or legal advice. Speak with a
          real-estate lawyer and a tax adviser before assigning a contract.
          Figures checked November 6, 2026.
        </p>
      </div>
      <Footer />
    </main>
  );
}
