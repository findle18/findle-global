import Link from 'next/link';
import Footer from '../../components/Footer';
import { Cite, ProjectLink } from '../../../lib/guides';
import type { Metadata } from 'next';

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Incentive vs Total Purchase Cost: OG Urban Towns | Findle Case Studies',
    description:
      'OG Urban Towns from $399,990 comes with $0 development charges, a $5,000 closing-cost cap, free assignment and a free layout upgrade. The same $399,990 without those terms costs more — here is how much, and what cannot be priced.',
    alternates: {
      canonical: 'https://www.findle.global/case-studies/incentive-vs-total-cost',
    },
  };
}

export default function IncentiveVsTotalCostPage() {
  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF] font-sans selection:bg-[#151C67]/30">
      <div className="max-w-4xl mx-auto px-6 py-12">
        {/* Worked-comparison notice — no client, no invented outcome */}
        <div className="mb-10 rounded-xl border-2 border-[#42E5F7] bg-[#42E5F7]/10 p-5">
          <p className="text-sm font-bold text-[#FFFFFF]">
            Worked comparison — no client involved, no outcome invented
          </p>
          <p className="mt-1 text-sm text-[#D9D9D9]">
            This case study compares one real set of builder terms against a
            labelled counterfactual: the same home, at the same price, without
            those terms. The counterfactual is illustrative — it is not a real
            project, and its unpublished amounts are shown as unpublished, not
            guessed. No client bought either version, and no saving is claimed
            beyond the figures the builder put in writing.
          </p>
        </div>

        <header className="mb-10 text-center">
          <p className="text-[10px] tracking-[0.3em] uppercase text-[#FFFFFF] mb-4">
            Findle Case Studies
          </p>
          <h1 className="font-serif text-4xl md:text-5xl font-bold leading-tight mb-4">
            Incentive versus total purchase cost
          </h1>
          <p className="text-lg text-[#D9D9D9]">
            OG Urban Towns from $399,990, with the incentives — or the same $399,990
            without them. The quantified difference is about $11,290–$13,511. The
            unquantified difference is the bigger one.
          </p>
          <p className="mt-4 text-xs text-[#9A9CA8]">
            By Findle Global Editorial Team · Checked Nov 6, 2026 · Sources:
            Brightstone preview price list, Jul 17, 2026; Brightstone broker email,
            Oct 30, 2026
          </p>
        </header>

        {/* Short answer */}
        <section className="mb-12 rounded-2xl border border-[#42E5F7]/40 bg-[#0E144E]/70 p-6 sm:p-8">
          <h2 className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] font-bold mb-3">
            The short answer
          </h2>
          <p className="text-base leading-relaxed">
            A promotion is not automatically better value — but it is not
            automatically worthless either. At OG Urban Towns, the October 30, 2026
            broker terms put real numbers on the table: development charges capped
            at $0, closing costs capped at $5,000, free assignment, a free layout
            upgrade worth $10,000, and one year of free maintenance. Against the
            same $399,990 home without those terms, the parts with a published
            figure are worth about $11,290–$13,511. The parts without a figure —
            uncapped development charges and uncapped closing costs — cannot be
            priced from any published source, which is exactly why the caps have
            value: they replace an open-ended liability with a known number. Compare
            like for like, term by term, and do not let the headline price do the
            comparison for you.
          </p>
        </section>

        <div className="space-y-14 leading-relaxed">
          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              1. The situation
            </h2>
            <p className="mb-4 text-sm sm:text-base">
              <ProjectLink project="ogUrbanTowns" /> is a condo-town project in
              Cooksville, Mississauga, by Brightstone. The entry unit is $399,990,
              1–3 bedrooms, 566–1,540 sq ft, occupancy April 2028. On October 30,
              2026, Brightstone confirmed a set of purchase terms in writing to
              brokers: 10% deposit within 180 days, underground parking included,
              one year of free maintenance, a free layout upgrade, development
              charges capped at $0, closing costs capped at $5,000, free assignments,
              and the right to lease during occupancy. The question this case study
              answers is narrow: what are those terms worth, against the same home
              bought without them?
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              2. The dated options
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm sm:text-base border border-[#263C6D] bg-[#0E144E]/70 rounded-xl overflow-hidden">
                <thead>
                  <tr className="bg-[#151C67] text-white text-left">
                    <th className="p-3 font-semibold">Option</th>
                    <th className="p-3 font-semibold">Price</th>
                    <th className="p-3 font-semibold">Source &amp; date</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t border-[#263C6D]">
                    <td className="p-3 font-semibold">
                      A — OG Urban Towns, with the Oct 30 terms
                    </td>
                    <td className="p-3">From $399,990</td>
                    <td className="p-3">
                      Brightstone broker email, Oct 30, 2026 (confirmed in writing);
                      preview price list, Jul 17, 2026
                    </td>
                  </tr>
                  <tr className="border-t border-[#263C6D]">
                    <td className="p-3 font-semibold">
                      B — The same $399,990 home, without the terms
                    </td>
                    <td className="p-3">From $399,990</td>
                    <td className="p-3">
                      <strong>Illustrative counterfactual.</strong> Not a real
                      project. Same price, same unit, standard terms.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-sm text-[#9A9CA8]">
              The price is held constant on purpose. The only thing that changes
              between A and B is the terms — so any difference in total cost is the
              value of the terms.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              3. The constraints
            </h2>
            <ul className="list-disc pl-6 space-y-2 text-sm sm:text-base">
              <li>
                <strong>One unit, one price.</strong> The comparison uses the entry
                unit at $399,990. Deposit on that unit is 10% within 180 days —
                $39,999 — under both options, because the deposit schedule is a
                payment term, not one of the incentives being tested.
              </li>
              <li>
                <strong>Only the Oct 30 terms count.</strong> An older July 17, 2026
                price list shows a different deposit schedule (17.5% staged). The
                October email is newer and confirmed in writing, so the 10% terms
                are the ones used here.
              </li>
              <li>
                <strong>The parking threshold matters.</strong> Underground parking
                is included at a $50,000 value — but not for units under $400,000.
                The $399,990 entry unit does not get it under either option, so
                parking changes nothing in this comparison. On a unit priced
                $400,000 or more, it would.
              </li>
              <li>
                <strong>Unpublished stays unpublished.</strong> Where the
                counterfactual&apos;s amount is not in any published source, this
                page says so instead of inventing a figure.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              4. The sourced comparison
            </h2>
            <div className="overflow-x-auto mb-6">
              <table className="w-full text-sm sm:text-base border border-[#263C6D] bg-[#0E144E]/70 rounded-xl overflow-hidden">
                <thead>
                  <tr className="bg-[#151C67] text-white text-left">
                    <th className="p-3 font-semibold">Term</th>
                    <th className="p-3 font-semibold">A — with the Oct 30 terms</th>
                    <th className="p-3 font-semibold">B — without them (illustrative)</th>
                    <th className="p-3 font-semibold">Difference</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t border-[#263C6D]">
                    <td className="p-3 font-semibold">Purchase price</td>
                    <td className="p-3">$399,990</td>
                    <td className="p-3">$399,990</td>
                    <td className="p-3">$0</td>
                  </tr>
                  <tr className="border-t border-[#263C6D]">
                    <td className="p-3 font-semibold">Deposit</td>
                    <td className="p-3">10% within 180 days ($39,999)</td>
                    <td className="p-3">10% within 180 days ($39,999)</td>
                    <td className="p-3">$0 — held constant</td>
                  </tr>
                  <tr className="border-t border-[#263C6D]">
                    <td className="p-3 font-semibold">Development charges</td>
                    <td className="p-3">
                      <strong>Capped at $0</strong>
                    </td>
                    <td className="p-3">
                      Uncapped — amount unpublished
                    </td>
                    <td className="p-3">
                      Cannot be priced. The cap removes an open-ended liability.
                    </td>
                  </tr>
                  <tr className="border-t border-[#263C6D]">
                    <td className="p-3 font-semibold">Closing costs</td>
                    <td className="p-3">
                      <strong>Capped at $5,000</strong>
                    </td>
                    <td className="p-3">
                      Uncapped — amount unpublished
                    </td>
                    <td className="p-3">
                      Cannot be priced. The cap is a ceiling, not a discount.
                    </td>
                  </tr>
                  <tr className="border-t border-[#263C6D]">
                    <td className="p-3 font-semibold">Assignment</td>
                    <td className="p-3">
                      <strong>Free</strong>
                    </td>
                    <td className="p-3">
                      Fee unpublished — and permission itself not stated
                    </td>
                    <td className="p-3">Cannot be priced.</td>
                  </tr>
                  <tr className="border-t border-[#263C6D]">
                    <td className="p-3 font-semibold">Layout upgrade</td>
                    <td className="p-3">
                      <strong>Free ($10,000 value, per the Oct 30 email)</strong>
                    </td>
                    <td className="p-3">$10,000 if purchased</td>
                    <td className="p-3 font-bold text-[#FFFFFF]">$10,000</td>
                  </tr>
                  <tr className="border-t border-[#263C6D]">
                    <td className="p-3 font-semibold">Maintenance, first year</td>
                    <td className="p-3">
                      <strong>Free for one year</strong>
                    </td>
                    <td className="p-3">
                      Payable from day one — see estimate below
                    </td>
                    <td className="p-3 font-bold text-[#FFFFFF]">
                      ~$1,290–$3,511 (estimate)
                    </td>
                  </tr>
                  <tr className="border-t border-[#263C6D]">
                    <td className="p-3 font-semibold">Underground parking</td>
                    <td className="p-3">
                      Not included on this unit — inclusion starts at $400,000+
                    </td>
                    <td className="p-3">Not included ($50,000 extra, Jul list)</td>
                    <td className="p-3">$0 on the entry unit</td>
                  </tr>
                  <tr className="border-t border-[#263C6D]">
                    <td className="p-3 font-semibold">
                      Right to lease during occupancy
                    </td>
                    <td className="p-3">
                      <strong>Included</strong>
                    </td>
                    <td className="p-3">Not stated</td>
                    <td className="p-3">
                      Unpriced — matters to an investor, worth nothing on paper to
                      an end user.
                    </td>
                  </tr>
                  <tr className="border-t border-[#263C6D]">
                    <td className="p-3 font-semibold">Land transfer tax</td>
                    <td className="p-3">$4,475</td>
                    <td className="p-3">$4,475</td>
                    <td className="p-3">$0 — same price, same tax</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <h3 className="font-serif text-xl font-bold mb-3">
              The first year of maintenance, estimated
            </h3>
            <p className="mb-4 text-sm sm:text-base">
              The July 17, 2026 price list puts the maintenance fee at $0.19 per sq
              ft. That fee may have changed since July, so the value of one free year
              is an estimate, not a builder figure:
            </p>
            <div className="rounded-xl border border-[#263C6D] bg-[#0E144E]/70 p-5 text-sm sm:text-base mb-4">
              <p>Smallest unit, 566 sq ft: $0.19 × 566 = $107.54/month → about $1,290.48 for the year</p>
              <p>Largest unit, 1,540 sq ft: $0.19 × 1,540 = $292.60/month → about $3,511.20 for the year</p>
              <p className="text-[#9A9CA8] text-sm mt-2">
                Confirm the current fee with the builder — the free year is worth
                whatever the fee is when occupancy arrives, not what it was in July.
              </p>
            </div>

            <h3 className="font-serif text-xl font-bold mb-3">
              Land transfer tax — the same on both sides
            </h3>
            <p className="mb-4 text-sm sm:text-base">
              Ontario&apos;s land transfer tax is graduated: 0.5% on the first $55,000,
              1% from $55,000 to $250,000, 1.5% from $250,000 to $400,000. On
              $399,990 that is $275.00 + $1,950.00 + $2,250.00 ={' '}
              <strong>$4,475.00</strong> — identical under both options, because the
              price is identical. An eligible first-time buyer would claim up to
              $4,000 back, leaving $475.00.{' '}
              <Cite
                href="https://www.ontario.ca/document/land-transfer-tax/land-transfer-tax-refunds-first-time-homebuyers"
                label="Ontario Ministry of Finance — first-time buyer refunds"
              />
            </p>

            <h3 className="font-serif text-xl font-bold mb-3">
              Adding it up
            </h3>
            <div className="rounded-xl border border-[#263C6D] bg-[#0E144E]/70 p-5 text-sm sm:text-base mb-4">
              <p className="font-semibold mb-2">
                Quantified difference (Option A vs Option B)
              </p>
              <p>Free layout upgrade: $10,000</p>
              <p>First year of maintenance free (estimated): ~$1,290–$3,511</p>
              <p className="font-bold text-[#FFFFFF] mt-2">
                Total quantified: about $11,290–$13,511
              </p>
              <p className="text-[#9A9CA8] text-sm mt-2">
                On top of that sit the unquantified terms: $0 development charges
                against an uncapped amount, and a $5,000 closing-cost cap against an
                uncapped amount. No published source prices the counterfactual side
                of either cap, so no total can be honestly stated. The caps are worth
                certainty as much as money — and for a buyer whose deposit is $39,999,
                an uncapped charge is the risk that matters most.
              </p>
            </div>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              5. The decision
            </h2>
            <p className="text-sm sm:text-base">
              There is no decision in this case study, because there is no buyer. No
              one chose Option A over Option B, and nothing here recommends the
              project. The comparison exists to show how to weigh an incentive
              package: separate what has a published figure from what only has a
              cap, and do not let the headline price stand in for either.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              6. Current status
            </h2>
            <p className="text-sm sm:text-base">
              As checked November 6, 2026: the terms above are the October 30, 2026
              broker terms, confirmed in writing, for a project with occupancy in
              April 2028. The entry price remains $399,990 on the builder&apos;s
              documents. A third-party VIP page advertises $379,990 &ldquo;after
              rebate&rdquo; — that figure is not used here: its rebate arithmetic is
              unexplained, and the same page conflicts with the builder&apos;s list
              on occupancy, sizes, address and deposit terms. Confirm the current
              terms with the builder before relying on them.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              7. Limitations
            </h2>
            <ul className="list-disc pl-6 space-y-2 text-sm sm:text-base">
              <li>
                <strong>The counterfactual cannot be fully priced.</strong>
                Development charges, closing costs and assignment fees without the
                Oct 30 terms are unpublished. The quantified $11,290–$13,511 is a
                floor on the package&apos;s value, not a total.
              </li>
              <li>
                <strong>The maintenance estimate rests on a July fee.</strong> The
                $0.19 per sq ft figure is from the July 17, 2026 price list; the
                fee at occupancy may differ. The free year itself is confirmed by
                the October email.
              </li>
              <li>
                <strong>The deposit payee is unconfirmed.</strong> The July list
                names Eizenman &amp; Dale LLP, In Trust, but that predates the
                October terms and may have been superseded. Confirm before issuing
                cheques.
              </li>
              <li>
                <strong>The street number is unresolved.</strong> The price list
                says 2532 Argyle Rd; third-party pages say 2512 Argyle Rd. The
                project, price and terms are unaffected.
              </li>
              <li>
                <strong>Parking has a threshold.</strong> The $50,000 parking
                inclusion applies only to units of $400,000 or more. It is worth
                nothing on the $399,990 entry unit in either option.
              </li>
              <li>
                <strong>No mortgage is modelled.</strong> Qualification, rates and
                the amount borrowed depend on the buyer&apos;s file and the lender.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              8. What another buyer can learn
            </h2>
            <ul className="list-disc pl-6 space-y-2 text-sm sm:text-base">
              <li>
                <strong>Separate the figure from the cap.</strong> A $10,000 layout
                upgrade is a figure — you can add it up. A $0 development-charge
                cap is a ceiling — its value is the risk it removes, and it cannot
                be added up from any published source.
              </li>
              <li>
                <strong>Read the threshold, not just the headline.</strong> Parking
                &ldquo;included ($50,000 value)&rdquo; is worth $0 on a $399,990 unit
                because inclusion starts at $400,000. The fine print is the term.
              </li>
              <li>
                <strong>Newer terms beat older ones.</strong> The October email
                superseded the July deposit schedule. A term sheet is only as good
                as its date.
              </li>
              <li>
                <strong>A promotion is not automatically better value.</strong> Add
                up what has a figure, name what does not, and compare the totals —
                including the totals you cannot finish. If the unfinished part is
                the biggest part, say so.
              </li>
            </ul>
          </section>

          <section className="rounded-2xl border border-[#466BA4]/20 bg-[#151C67] p-6 sm:p-8 text-white">
            <h2 className="text-xs uppercase tracking-[0.2em] text-[#42E5F7] mb-3">
              Your next step
            </h2>
            <p className="leading-relaxed text-white/90 mb-4">
              Read the{' '}
              <Link
                href="/learn/pre-construction-closing-costs-ontario"
                className="font-semibold text-white underline decoration-[#42E5F7] decoration-2 underline-offset-2"
              >
                closing-costs guide
              </Link>{' '}
              for the full checklist of what is due on closing day — capped or not.
            </p>
            <p className="leading-relaxed text-white/90">
              The project:{' '}
              <ProjectLink project="ogUrbanTowns" />
            </p>
          </section>
        </div>

        <footer className="mt-16 pt-8 border-t border-[#263C6D] text-center">
          <p className="text-[#FFFFFF] font-bold mb-2 text-sm">FINDLE GLOBAL</p>
          <p className="text-[#9A9CA8] text-xs">
            Worked comparison only — not legal, mortgage or tax advice. Figures
            checked Nov 6, 2026 against the Brightstone preview price list (Jul 17,
            2026) and the Brightstone broker email (Oct 30, 2026); confirm against
            your own agreement before you rely on them.
          </p>
        </footer>
      </div>
      <Footer />
    </main>
  );
}
