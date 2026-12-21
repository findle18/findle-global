import Link from 'next/link';
import Footer from '../../components/Footer';
import { Cite, ProjectLink } from '../../../lib/guides';
import type { Metadata } from 'next';

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Same Headline Price, Different Cash Needed | Findle Case Studies',
    description:
      'Two Ontario pre-construction homes priced $884 apart — North Gate Trails 30\' detached at $799,990 and Five Oaks towns from $799,106 — need very different cash by closing. A worked comparison from real builder price lists.',
    alternates: {
      canonical: 'https://www.findle.global/case-studies/same-price-different-cash',
    },
  };
}

export default function SamePriceDifferentCashPage() {
  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF] font-sans selection:bg-[#151C67]/30">
      <div className="max-w-4xl mx-auto px-6 py-12">
        {/* Worked-comparison notice — no client, no invented outcome */}
        <div className="mb-10 rounded-xl border-2 border-[#42E5F7] bg-[#42E5F7]/10 p-5">
          <p className="text-sm font-bold text-[#FFFFFF]">
            Worked comparison — no client involved, no outcome invented
          </p>
          <p className="mt-1 text-sm text-[#D9D9D9]">
            This case study compares two real builder price lists line by line. There
            is no client in this story, no purchase was made, and no outcome is
            claimed. Every figure below comes from a dated builder document listed
            under Sources.
          </p>
        </div>

        <header className="mb-10 text-center">
          <p className="text-[10px] tracking-[0.3em] uppercase text-[#FFFFFF] mb-4">
            Findle Case Studies
          </p>
          <h1 className="font-serif text-4xl md:text-5xl font-bold leading-tight mb-4">
            Same headline price, different cash needed
          </h1>
          <p className="text-lg text-[#D9D9D9]">
            Two homes priced $884 apart. One needs $122,079.80 in verified cash by
            closing. The other&apos;s cash need can&apos;t be finished — the builder
            hasn&apos;t published the closing-cost terms.
          </p>
          <p className="mt-4 text-xs text-[#9A9CA8]">
            By Findle Global Editorial Team · Checked Nov 6, 2026 · Sources: Lakeview
            Homes price lists, Nov 3, 2026; Caivan grand-opening price list, Oct 2026
          </p>
        </header>

        {/* Short answer */}
        <section className="mb-12 rounded-2xl border border-[#42E5F7]/40 bg-[#0E144E]/70 p-6 sm:p-8">
          <h2 className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] font-bold mb-3">
            The short answer
          </h2>
          <p className="text-base leading-relaxed">
            A North Gate Trails 30&apos; detached in Ajax is $799,990. A Five Oaks
            freehold town in Oakville starts at $799,106. On headline price they are
            $884 apart — practically the same home, on price alone. But the cash a
            buyer must have in hand by closing day is not the headline price. It is
            the deposit, paid during construction, plus the cash due on closing day:
            land transfer tax and the builder&apos;s closing-cost charges. On the
            verified figures, North Gate Trails needs $122,079.80. Five Oaks needs
            between $92,457.12 and $122,457.12 on the figures the builder has
            published — and then an unknown amount on top, because its current
            closing-cost terms are unpublished. The cheaper headline can need as much
            cash, or more. Entry price alone does not determine cash needed.
          </p>
        </section>

        <div className="space-y-14 leading-relaxed">
          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              1. The situation
            </h2>
            <p className="mb-4 text-sm sm:text-base">
              A buyer shopping on headline price finds two freehold homes in the
              Greater Toronto Area at almost the same number: a 30&apos; detached at
              North Gate Trails in North Ajax, and a freehold town at Five Oaks in
              Oakville. Both prices are quoted net of the Ontario enhanced HST rebate
              for eligible purchasers. Both are new-build homes bought from the
              builder, with deposits paid in stages during construction and the balance
              funded by a mortgage at final closing. The question is not which home is
              better — they are different products in different cities. The question
              is what each one actually demands in cash, and when.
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
                    <th className="p-3 font-semibold">Headline price</th>
                    <th className="p-3 font-semibold">Source &amp; date</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t border-[#263C6D]">
                    <td className="p-3 font-semibold">
                      <ProjectLink project="northGateTrails" /> — 30&apos; detached
                    </td>
                    <td className="p-3">$799,990, net of HST</td>
                    <td className="p-3">
                      Lakeview Homes price lists, Nov 3, 2026
                    </td>
                  </tr>
                  <tr className="border-t border-[#263C6D]">
                    <td className="p-3 font-semibold">
                      <ProjectLink project="fiveOaks" /> — Ashford freehold towns
                    </td>
                    <td className="p-3">$799,106, net of HST rebate</td>
                    <td className="p-3">
                      Caivan grand-opening price list, Oct 2026
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-sm text-[#9A9CA8]">
              Difference on headline price: $884. Both figures are starting prices
              for the lowest-priced model in each comparison — not the price of every
              home in the project.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              3. The constraints
            </h2>
            <ul className="list-disc pl-6 space-y-2 text-sm sm:text-base">
              <li>
                <strong>Same cash question, different homes.</strong> This is a
                comparison of cash mechanics, not a ranking. A 30&apos; detached in
                Ajax and a town in Oakville differ in size, location and closing date
                — the comparison isolates what the headline price hides.
              </li>
              <li>
                <strong>Both prices are net of the HST rebate, for eligible
                purchasers only.</strong> A buyer who does not qualify for the rebate
                pays HST on top. Neither builder sheet publishes the gross price, so
                no gross figure is computed here.
              </li>
              <li>
                <strong>Deposits count toward the purchase price.</strong> They are
                not extra. The cash figures below are the money the buyer must produce
                from savings — deposits during construction, plus closing-day cash —
                while the mortgage covers the balance of the price at closing.
              </li>
              <li>
                <strong>Different timelines.</strong> North Gate Trails closes from
                October 2027; Five Oaks Ashford towns close September 2028. The
                deposit schedules run on different clocks, which changes when the cash
                is due.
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
                    <th className="p-3 font-semibold">Line item</th>
                    <th className="p-3 font-semibold">North Gate Trails 30&apos; detached</th>
                    <th className="p-3 font-semibold">Five Oaks Ashford towns</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t border-[#263C6D]">
                    <td className="p-3 font-semibold">Headline price</td>
                    <td className="p-3">$799,990, net of HST</td>
                    <td className="p-3">$799,106, net of HST rebate</td>
                  </tr>
                  <tr className="border-t border-[#263C6D]">
                    <td className="p-3 font-semibold">Deposit total</td>
                    <td className="p-3">$100,000</td>
                    <td className="p-3">$80,000–$110,000</td>
                  </tr>
                  <tr className="border-t border-[#263C6D]">
                    <td className="p-3 font-semibold">Deposit timing</td>
                    <td className="p-3">
                      $10K + $15K + $15K + $20K × 3, staged to 150 days
                    </td>
                    <td className="p-3">
                      Staged from signing to 330 days. Additional $25,000 on lots
                      2–21, payable at 365 days.
                    </td>
                  </tr>
                  <tr className="border-t border-[#263C6D]">
                    <td className="p-3 font-semibold">Deposit payee</td>
                    <td className="p-3">Estates of Northgate Inc.</td>
                    <td className="p-3">
                      Caivan (Lions Valley) Inc. — confirm the business name before
                      issuing cheques.
                    </td>
                  </tr>
                  <tr className="border-t border-[#263C6D]">
                    <td className="p-3 font-semibold">Builder closing-cost cap</td>
                    <td className="p-3">
                      $8,500 + HST = <strong>$9,605</strong> (30&apos; &amp; 37&apos;
                      detached, per the builder&apos;s FAQ)
                    </td>
                    <td className="p-3">
                      <strong>Not published.</strong> The grand-opening $5,000 cap
                      expired Oct 25, 2026 and must not be treated as current.
                    </td>
                  </tr>
                  <tr className="border-t border-[#263C6D]">
                    <td className="p-3 font-semibold">Land transfer tax</td>
                    <td className="p-3">$12,474.80</td>
                    <td className="p-3">$12,457.12</td>
                  </tr>
                  <tr className="border-t border-[#263C6D]">
                    <td className="p-3 font-semibold">
                      Cash in hand by closing — verified items only
                    </td>
                    <td className="p-3 font-bold text-[#FFFFFF]">$122,079.80</td>
                    <td className="p-3 font-bold text-[#FFFFFF]">
                      $92,457.12–$122,457.12, plus an unpublished closing-cost amount
                    </td>
                  </tr>
                  <tr className="border-t border-[#263C6D]">
                    <td className="p-3 font-semibold">Closing</td>
                    <td className="p-3">Tentative closings from October 2027</td>
                    <td className="p-3">September 2028 (Ashford towns)</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <h3 className="font-serif text-xl font-bold mb-3">
              Land transfer tax, worked out
            </h3>
            <p className="mb-4 text-sm sm:text-base">
              Ontario&apos;s land transfer tax is graduated — each rate applies only to
              the slice of the price inside its band: 0.5% on the first $55,000, 1%
              from $55,000 to $250,000, 1.5% from $250,000 to $400,000, and 2% from
              $400,000 to $2,000,000. Eligible first-time buyers can claim a refund
              of up to $4,000.{' '}
              <Cite
                href="https://www.ontario.ca/document/land-transfer-tax/land-transfer-tax-refunds-first-time-homebuyers"
                label="Ontario Ministry of Finance — first-time buyer refunds"
              />
            </p>
            <div className="rounded-xl border border-[#263C6D] bg-[#0E144E]/70 p-5 text-sm sm:text-base mb-4">
              <p className="font-semibold mb-2">North Gate Trails — $799,990</p>
              <p>$55,000 × 0.5% = $275.00</p>
              <p>$195,000 × 1% = $1,950.00</p>
              <p>$150,000 × 1.5% = $2,250.00</p>
              <p>$399,990 × 2% = $7,999.80</p>
              <p className="font-bold text-[#FFFFFF] mt-2">
                Total land transfer tax: $12,474.80
              </p>
              <p className="text-[#9A9CA8] text-sm mt-1">
                A qualifying first-time buyer would claim up to $4,000 back, leaving
                $8,474.80.
              </p>
            </div>
            <div className="rounded-xl border border-[#263C6D] bg-[#0E144E]/70 p-5 text-sm sm:text-base mb-4">
              <p className="font-semibold mb-2">Five Oaks — $799,106</p>
              <p>$55,000 × 0.5% = $275.00</p>
              <p>$195,000 × 1% = $1,950.00</p>
              <p>$150,000 × 1.5% = $2,250.00</p>
              <p>$399,106 × 2% = $7,982.12</p>
              <p className="font-bold text-[#FFFFFF] mt-2">
                Total land transfer tax: $12,457.12
              </p>
              <p className="text-[#9A9CA8] text-sm mt-1">
                A qualifying first-time buyer would claim up to $4,000 back, leaving
                $8,457.12. The $884 headline gap produces only a $17.68 tax gap.
              </p>
            </div>

            <h3 className="font-serif text-xl font-bold mb-3">
              Cash in hand by closing — the arithmetic
            </h3>
            <div className="rounded-xl border border-[#263C6D] bg-[#0E144E]/70 p-5 text-sm sm:text-base mb-4">
              <p className="font-semibold mb-2">North Gate Trails 30&apos; detached</p>
              <p>Deposit $100,000 + capped closing costs $9,605 + land transfer tax $12,474.80</p>
              <p className="font-bold text-[#FFFFFF] mt-2">
                = $122,079.80 ($118,079.80 with the $4,000 first-time buyer refund)
              </p>
            </div>
            <div className="rounded-xl border border-[#263C6D] bg-[#0E144E]/70 p-5 text-sm sm:text-base mb-4">
              <p className="font-semibold mb-2">Five Oaks Ashford towns</p>
              <p>
                Deposit $80,000–$110,000 + land transfer tax $12,457.12 + closing
                costs (unpublished)
              </p>
              <p className="font-bold text-[#FFFFFF] mt-2">
                = $92,457.12–$122,457.12 before closing costs ($88,457.12–$118,457.12
                with the $4,000 first-time buyer refund, still before closing costs)
              </p>
              <p className="text-[#9A9CA8] text-sm mt-1">
                The Five Oaks range already reaches $377.32 above the North Gate
                Trails total — before a single dollar of development charges, levies
                or legal costs the builder has not published.
              </p>
            </div>
            <p className="text-sm sm:text-base">
              The timing matters as much as the totals. North Gate Trails collects its
              $100,000 within 150 days and closes from October 2027. Five Oaks
              stretches its deposits to 330 days — with a further $25,000 on lots
              2–21 at 365 days — and closes in September 2028, about eleven months
              later. A buyer with the same savings needs the money on very different
              dates.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              5. The decision
            </h2>
            <p className="text-sm sm:text-base">
              There is no decision in this case study, because there is no buyer. No
              one chose between these two homes, and nothing here recommends one over
              the other. The comparison exists to show what the headline price hides:
              two homes $884 apart can demand materially different cash, on different
              dates, with different certainty about the final number.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              6. Current status
            </h2>
            <p className="text-sm sm:text-base">
              As checked November 6, 2026: North Gate Trails is selling, with
              tentative closings from October 2027. Five Oaks is selling; its
              grand-opening bonuses — including the $5,000 closing-cost cap — expired
              October 25, 2026, and its current assignment and development-charge
              terms are unpublished. Both builders&apos; prices are subject to change
              without notice. Confirm every figure against the current price list
              before relying on it.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              7. Limitations
            </h2>
            <ul className="list-disc pl-6 space-y-2 text-sm sm:text-base">
              <li>
                <strong>Five Oaks closing costs are unknown.</strong> The totals
                above are a floor, not a complete cash figure. Legal fees, title
                insurance, tax and utility adjustments, and any development charges
                or levies are not in the published documents for either home and are
                excluded from both totals.
              </li>
              <li>
                <strong>Five Oaks deposit ranges are totals only.</strong> The
                per-collection mapping in the grand-opening price list could not be
                read reliably from the document, so the comparison uses the
                $80,000–$110,000 town range rather than a per-model schedule.
              </li>
              <li>
                <strong>Five Oaks bed counts and sizes per model are
                unpublished.</strong> The comparison is on cash, not on the homes
                themselves.
              </li>
              <li>
                <strong>HST for a non-qualifying buyer is not computed.</strong>
                Both prices are net of the rebate for eligible purchasers; a buyer
                who does not qualify pays HST on top, and neither sheet publishes
                the gross price.
              </li>
              <li>
                <strong>No mortgage is modelled.</strong> Mortgage qualification,
                rates and the amount borrowed at closing depend on the buyer&apos;s
                file and the lender. The cash figures are the buyer&apos;s own money,
                not the total cost of the home.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              8. What another buyer can learn
            </h2>
            <ul className="list-disc pl-6 space-y-2 text-sm sm:text-base">
              <li>
                <strong>Compare cash, not headlines.</strong> Deposit total, deposit
                timing, closing-cost caps and land transfer tax are the numbers that
                decide whether you can close — and they are barely visible in the
                headline price.
              </li>
              <li>
                <strong>A cap is worth more than a low number.</strong> North Gate
                Trails&apos; $8,500 + HST cap lets a buyer finish the maths. Five
                Oaks&apos; unpublished terms mean the maths cannot be finished at all.
              </li>
              <li>
                <strong>Expired terms are not terms.</strong> A $5,000 closing-cost
                cap that expired October 25, 2026 is not a $5,000 cap. Always check
                the date on the price list, not just the number.
              </li>
              <li>
                <strong>Ask for the missing line before you sign.</strong> If the
                builder has not published development charges, levies or assignment
                terms, get them in writing from the sales centre and your lawyer
                before the deposit schedule starts.
              </li>
            </ul>
          </section>

          <section className="rounded-2xl border border-[#466BA4]/20 bg-[#151C67] p-6 sm:p-8 text-white">
            <h2 className="text-xs uppercase tracking-[0.2em] text-[#42E5F7] mb-3">
              Your next step
            </h2>
            <p className="leading-relaxed text-white/90 mb-4">
              Run your own numbers in the{' '}
              <Link
                href="/tools/pre-construction-cash-needed"
                className="font-semibold text-white underline decoration-[#42E5F7] decoration-2 underline-offset-2"
              >
                pre-construction cash-needed tool
              </Link>
              , then read the{' '}
              <Link
                href="/learn/pre-construction-closing-costs-ontario"
                className="font-semibold text-white underline decoration-[#42E5F7] decoration-2 underline-offset-2"
              >
                closing-costs guide
              </Link>{' '}
              for the full checklist.
            </p>
            <p className="leading-relaxed text-white/90">
              The two projects:{' '}
              <ProjectLink project="northGateTrails" />
              {' '}·{' '}
              <ProjectLink project="fiveOaks" />
            </p>
          </section>
        </div>

        <footer className="mt-16 pt-8 border-t border-[#263C6D] text-center">
          <p className="text-[#FFFFFF] font-bold mb-2 text-sm">FINDLE GLOBAL</p>
          <p className="text-[#9A9CA8] text-xs">
            Worked comparison only — not legal, mortgage or tax advice. Figures
            checked Nov 6, 2026 against Lakeview Homes price lists (Nov 3, 2026) and
            the Caivan grand-opening price list (Oct 2026); confirm against your own
            agreement before you rely on them.
          </p>
        </footer>
      </div>
      <Footer />
    </main>
  );
}
