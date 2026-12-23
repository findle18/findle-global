import LearnSchema from '../../components/LearnSchema';
import Link from 'next/link';
import Footer from '../../components/Footer';
import type { Metadata } from 'next';
import {
  COOLING_OFF_CONDO,
  COOLING_OFF_FREEHOLD_FROM_2028,
  COOLING_OFF_FREEHOLD_TODAY,
} from '../../../lib/cooling-off';

// Index,follow (Sam, Dec 21, 2026 — index everything). Draft notice in body pending qualified review.
export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Interim Occupancy vs Final Closing in Ontario | Findle',
    description:
      'What interim occupancy means for Ontario pre-construction condos: the timeline, the monthly occupancy fee, what changes at final closing, and how it differs from a freehold closing date.',
    openGraph: { images: [{ url: '/og-share.jpg', width: 1200, height: 630, alt: 'Findle Learn' }] },
  alternates: { canonical: 'https://www.findle.global/learn/interim-occupancy-vs-final-closing' },
  };
}

function Cite({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-xs font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] underline-offset-2 hover:text-[#42E5F7]"
    >
      Source: {label}
    </a>
  );
}

export default function InterimOccupancyPage() {
  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF] font-sans selection:bg-[#151C67]/30">
        <LearnSchema title={'Interim Occupancy vs Final Closing in Ontario | Findle'} description={'What interim occupancy means for Ontario pre-construction condos: the timeline, the monthly occupancy fee, what changes at final closing, and how it differs from a freehold closing date.'} path={'/learn/interim-occupancy-vs-final-closing'} />
      <div className="max-w-4xl mx-auto px-6 py-12">
        {/* Draft notice */}
        <div className="mb-10 rounded-xl border-2 border-[#42E5F7] bg-[#42E5F7]/10 p-5">
          <p className="text-sm font-bold text-[#FFFFFF]">
            Draft — pending qualified review
          </p>
          <p className="mt-1 text-sm text-[#D9D9D9]">
            This page has not been reviewed by a qualified legal,
            mortgage or tax professional. Do not rely on it for a transaction — confirm
            every figure with your lawyer and your mortgage professional before you sign
            or pay anything.
          </p>
        </div>

        <header className="mb-10 text-center">
          <p className="text-[10px] tracking-[0.3em] uppercase text-[#FFFFFF] mb-4">
            Findle Learn · Buying
          </p>
          <h1 className="font-serif text-4xl md:text-5xl font-bold leading-tight mb-4">
            Interim Occupancy vs Final Closing
          </h1>
          <p className="text-lg text-[#D9D9D9]">
            Why you can move in months before you own the home — and what changes on
            the day you do.
          </p>
          <p className="mt-4 text-xs text-[#9A9CA8]">
            By Findle Global Editorial Team · Reviewer: pending qualified review ·
            Checked Nov 5–6, 2026
          </p>
        </header>

        {/* Short answer */}
        <section className="mb-12 rounded-2xl border border-[#42E5F7]/40 bg-[#0E144E]/70 p-6 sm:p-8">
          <h2 className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] font-bold mb-3">
            The short answer
          </h2>
          <p className="text-base leading-relaxed">
            Interim occupancy applies to pre-construction condominiums. When your unit
            is ready to live in but the condominium corporation has not yet been
            registered, you move in and pay the builder a monthly occupancy fee — you
            do not yet own the unit and your mortgage does not start. Final closing
            happens later, once the building is registered: title transfers to you,
            your mortgage funds, and you pay land transfer tax and the remaining
            closing costs. The gap between the two dates varies by project and is set
            out in your agreement and disclosure documents.
          </p>
        </section>

        <div className="space-y-14 leading-relaxed">
          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              The timeline, step by step
            </h2>
            <ol className="space-y-3 text-sm sm:text-base list-decimal ml-5">
              <li>
                <strong>You sign the Agreement of Purchase and Sale</strong> and pay
                deposits on the staged schedule in the agreement.
              </li>
              <li>
                <strong>Construction finishes on your unit.</strong> You do a
                pre-delivery inspection and note any deficiencies.
              </li>
              <li>
                <strong>Interim occupancy begins.</strong> The unit is ready to live
                in, but the condominium is not yet registered. You move in and pay a
                monthly occupancy fee to the builder.
              </li>
              <li>
                <strong>The condominium is registered.</strong> The corporation comes
                into existence and the units can be conveyed.
              </li>
              <li>
                <strong>Final closing.</strong> Title transfers to you, your mortgage
                funds, and you pay land transfer tax and closing costs. The occupancy
                fee stops and mortgage payments begin.
              </li>
            </ol>
            <p className="mt-4 text-sm sm:text-base">
              How long the occupancy period lasts depends on the project — on how many
              units must be ready, on registration timing, and on construction progress.
              This guide gives no standard duration, because there is no verified
              standard: the dates that matter are the ones in your own agreement and
              disclosure statement, and your lawyer should confirm them with you.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              What the occupancy fee covers
            </h2>
            <p className="mb-4 text-sm sm:text-base">
              The monthly occupancy fee generally covers three things: interest on the
              unpaid balance of the purchase price, estimated monthly property taxes,
              and projected condominium maintenance fees. It is not a mortgage payment
              and it does not reduce the amount you owe — the principal balance stays
              the same throughout the occupancy period.
            </p>
            <p className="mb-4 text-sm sm:text-base">
              Because the fee is built from estimates, it can be adjusted: if the
              actual taxes or condo fees come in higher than estimated, the difference
              is reconciled, usually at final closing. Ask the builder for the fee
              breakdown in writing and have your lawyer check how adjustments are
              handled in your agreement.
            </p>
            <p className="text-sm sm:text-base">
              During interim occupancy you cannot make mortgage payments, because title
              has not transferred and there is nothing for the mortgage to attach to.
              You are paying to occupy a home you do not yet own — which is why the
              length of the occupancy period matters so much to your budget.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              What changes at final closing
            </h2>
            <div className="overflow-x-auto rounded-xl border border-[#263C6D] bg-[#0E144E]/70 mb-4">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[#FFFFFF] border-b border-[#263C6D]">
                    <th className="p-3">At interim occupancy</th>
                    <th className="p-3">At final closing</th>
                  </tr>
                </thead>
                <tbody className="text-[#D9D9D9]">
                  <tr className="border-b border-[#263C6D]">
                    <td className="p-3">You live in the unit</td>
                    <td className="p-3">You own the unit — title transfers to you</td>
                  </tr>
                  <tr className="border-b border-[#263C6D]">
                    <td className="p-3">Monthly occupancy fee to the builder</td>
                    <td className="p-3">Mortgage payments begin; occupancy fee stops</td>
                  </tr>
                  <tr className="border-b border-[#263C6D]">
                    <td className="p-3">No land transfer tax yet</td>
                    <td className="p-3">Land transfer tax and closing costs are due in cash</td>
                  </tr>
                  <tr className="border-b border-[#263C6D]">
                    <td className="p-3">Builder still owns the building</td>
                    <td className="p-3">Condominium corporation is registered and operating</td>
                  </tr>
                  <tr>
                    <td className="p-3">Deposits paid; balance outstanding</td>
                    <td className="p-3">Mortgage funds and the balance is paid</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-sm sm:text-base">
              Two things to plan for. First, your mortgage is re-verified at final
              closing — income, employment and debts are checked again, and a change
              since signing can affect qualification. Second, Tarion&apos;s warranty
              coverage periods run from the date of possession, so the warranty clock
              is already running during interim occupancy even though you do not yet
              own the home.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              Worked example: OG Urban Towns, Mississauga
            </h2>
            <p className="mb-4 text-sm sm:text-base">
              OG Urban Towns by Brightstone is a condominium townhome project in
              Cooksville, Mississauga, with occupancy scheduled for April 2028 (per the
              builder&apos;s July 17, 2026 preview price list). The deposit is 10% within
              180 days, development charges are capped at $0, closing costs are capped
              at $5,000, and assignments are free — all confirmed in writing in
              Brightstone&apos;s October 30, 2026 broker email. The same email confirms
              buyers have the right to lease during occupancy.
            </p>
            <p className="mb-4 text-sm sm:text-base">
              What that means in practice: a buyer who takes occupancy in April 2028
              pays the monthly occupancy fee from that date, may lease the unit during
              the occupancy period, and then pays land transfer tax and the remaining
              closing costs — capped at $5,000 by the builder — when the condominium
              registers and title transfers. The occupancy fee itself was not published
              for this project, so it cannot be budgeted from public information: ask
              the builder for the fee schedule before signing.
            </p>
            <p className="text-sm sm:text-base">
              <Link href="/projects/og-urban-towns-mississauga" className="text-[#FFFFFF] font-semibold underline decoration-[#42E5F7] underline-offset-2">
                See OG Urban Towns on Findle
              </Link>
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              Freehold is different — don&apos;t mix up the dates
            </h2>
            <p className="mb-4 text-sm sm:text-base">
              Interim occupancy is a condominium concept. A freehold home — a detached
              house or a freehold townhome — has no interim occupancy: there is one
              closing date, on which title transfers and the mortgage funds. When a
              freehold project publishes a date, it is a closing date.
            </p>
            <p className="mb-4 text-sm sm:text-base">
              Two real examples: North Gate Trails in Ajax lists tentative closings
              starting October 2027 for its freehold towns and detached homes, and Five
              Oaks in Oakville lists closings in September 2028 for its Ashford towns
              and March 2029 for its Advantage towns. Those are closing dates, not
              occupancy dates — there is no monthly occupancy fee period to budget for.
            </p>
            <p className="text-sm sm:text-base">
              The same distinction applies to the cooling-off period: {COOLING_OFF_CONDO}{' '}
              {COOLING_OFF_FREEHOLD_TODAY}{' '}
              <Cite href="https://www.ontario.ca/laws/statute/98c19" label="Condominium Act, 1998, s. 73" />{' '}
              {COOLING_OFF_FREEHOLD_FROM_2028}{' '}
              <Cite href="https://www.hcraontario.ca/conduct-requirements/hcra-directives-advisories/" label="HCRA Directives & Advisories" />{' '}
              <Cite href="https://www.ontario.ca/laws/regulation/260290" label="O. Reg. 290/26" />
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              Delays happen — know what protects you
            </h2>
            <p className="mb-4 text-sm sm:text-base">
              Occupancy dates in builder documents are targets, not guarantees. If
              occupancy is delayed, the builder must give notice under the agreement
              and the Tarion framework, and delayed-closing compensation may apply —
              up to $7,500 under Tarion&apos;s program. The exact notice periods,
              compensation rules and your rights if a delay extends beyond the outside
              date are set out in your agreement and the Tarion addendum to it: have
              your lawyer walk you through them before you sign, not after a delay is
              announced.
            </p>
            <p className="text-sm sm:text-base">
              If a delay means your mortgage approval or rate hold expires before final
              closing, you may need to re-qualify — at the rates and rules in force at
              that time. Mortgage qualification is tested at the higher of your
              contract rate plus 2% or 5.25%.{' '}
              <Cite href="https://www.cmhc-schl.gc.ca/professionals/project-funding-and-mortgage-financing/mortgage-loan-insurance/calculating-gds-tds" label="CMHC — calculating GDS/TDS" />
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              Limitations — what this guide does not cover
            </h2>
            <ul className="space-y-2 text-sm sm:text-base list-disc ml-5">
              <li>
                Occupancy-fee amounts were unpublished for the projects we verified,
                including OG Urban Towns. This guide explains what the fee covers, not
                what it costs — get the figure from the builder.
              </li>
              <li>
                The length of the occupancy period is project-specific and was not
                published for the projects we verified. This guide states no standard
                duration.
              </li>
              <li>
                Assignment terms during occupancy were unpublished for most projects we
                verified. Whether you can assign your agreement — and whether the
                assignee takes over the occupancy period — is a question for your
                lawyer.
              </li>
              <li>
                Rates move: the Bank of Canada raised its policy rate to 2.50% on
                October 28, 2026 (prime 4.70%), with the next decision scheduled for
                December 9, 2026.{' '}
                <Cite href="https://www.bankofcanada.ca/2026/10/fad-press-release-2026-10-28/" label="Bank of Canada, Oct 28, 2026" />
              </li>
            </ul>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              Projects used in this guide
            </h2>
            <ul className="space-y-2 text-sm sm:text-base">
              <li>
                <Link href="/projects/og-urban-towns-mississauga" className="text-[#FFFFFF] font-semibold underline decoration-[#42E5F7] underline-offset-2">
                  OG Urban Towns
                </Link>{' '}
                — Brightstone, Mississauga. Condo towns; occupancy April 2028; right
                to lease during occupancy.
              </li>
              <li>
                <Link href="/projects/north-gate-trails-ajax" className="text-[#FFFFFF] font-semibold underline decoration-[#42E5F7] underline-offset-2">
                  North Gate Trails
                </Link>{' '}
                — Lakeview Homes, Ajax. Freehold; tentative closings from October 2027
                (closing dates, not occupancy).
              </li>
              <li>
                <Link href="/projects/five-oaks-oakville" className="text-[#FFFFFF] font-semibold underline decoration-[#42E5F7] underline-offset-2">
                  Five Oaks
                </Link>{' '}
                — Caivan, Oakville. Freehold; closings September 2028 (Ashford towns)
                and March 2029 (Advantage towns).
              </li>
            </ul>
          </section>

          <section className="rounded-2xl border border-[#42E5F7]/40 bg-[#0E144E]/70 p-6 sm:p-8">
            <h2 className="font-serif text-xl font-bold mb-3">Your next step</h2>
            <p className="text-sm sm:text-base mb-4">
              Before you sign a condo agreement, get three things in writing from the
              builder: the occupancy fee and how it is calculated, the outside
              occupancy date, and the delayed-closing terms. Then map your deposit
              dates — the money you pay before occupancy even begins — with the deposit
              tool:
            </p>
            <Link
              href="/tools/deposit-schedule"
              className="inline-block rounded-full bg-[#151C67] px-6 py-3 text-sm font-bold text-white hover:bg-[#151C67]/90"
            >
              Build your deposit schedule →
            </Link>
            <p className="mt-4 text-sm">
              And read the companion guides:{' '}
              <Link href="/learn/pre-construction-deposit-schedules" className="text-[#FFFFFF] font-semibold underline decoration-[#42E5F7] underline-offset-2">
                Deposit Schedules
              </Link>{' '}
              ·{' '}
              <Link href="/learn/pre-construction-closing-costs-ontario" className="text-[#FFFFFF] font-semibold underline decoration-[#42E5F7] underline-offset-2">
                Closing Costs in Ontario
              </Link>
            </p>
          </section>
        </div>

        <footer className="mt-16 pt-8 border-t border-[#263C6D] text-center">
          <p className="text-[#FFFFFF] font-bold mb-2 text-sm">FINDLE GLOBAL</p>
          <p className="text-[#9A9CA8] text-xs">
            General information only — not legal, mortgage or tax advice. Figures checked
            Nov 5–6, 2026 against builder price lists, portals and broker emails;
            confirm against your own agreement before you rely on them.
          </p>
        </footer>
      </div>
      <Footer />
    </main>
  );
}
