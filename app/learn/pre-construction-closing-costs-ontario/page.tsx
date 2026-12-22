import LearnSchema from '../../components/LearnSchema';
import Link from 'next/link';
import Footer from '../../components/Footer';
import type { Metadata } from 'next';

// Index,follow (Sam, Dec 21, 2026 — index everything). Draft notice in body pending qualified review.
export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Pre-Construction Closing Costs in Ontario | Findle',
    description:
      'The full closing-cost checklist for Ontario pre-construction: land transfer tax, legal fees, development charges, HST treatment and project conditions — with real builder examples.',
    openGraph: { images: [{ url: '/og-share.jpg', width: 1200, height: 630, alt: 'Findle Learn' }] },
  alternates: { canonical: 'https://www.findle.global/learn/pre-construction-closing-costs-ontario' },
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

export default function ClosingCostsPage() {
  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF] font-sans selection:bg-[#151C67]/30">
        <LearnSchema title={'Pre-Construction Closing Costs in Ontario | Findle'} description={'The full closing-cost checklist for Ontario pre-construction: land transfer tax, legal fees, development charges, HST treatment and project conditions — with real builder examples.'} path={'/learn/pre-construction-closing-costs-ontario'} />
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
            Pre-Construction Closing Costs in Ontario
          </h1>
          <p className="text-lg text-[#D9D9D9]">
            Everything beyond the purchase price that you pay, in cash, on closing day.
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
            Closing costs are everything you pay on top of the purchase price when title
            transfers: land transfer tax is usually the largest single item, then legal
            fees, title insurance, tax and utility adjustments, and project-specific
            charges such as development charges and levies. Your deposits already paid
            count toward the purchase price — they are not closing costs. And your
            mortgage does not cover closing costs: they are due in cash on closing day.
          </p>
        </section>

        <div className="space-y-14 leading-relaxed">
          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              The checklist
            </h2>
            <div className="overflow-x-auto rounded-xl border border-[#263C6D] bg-[#0E144E]/70 mb-4">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[#FFFFFF] border-b border-[#263C6D]">
                    <th className="p-3">Cost</th>
                    <th className="p-3">What it is</th>
                    <th className="p-3">What to expect</th>
                  </tr>
                </thead>
                <tbody className="text-[#D9D9D9]">
                  <tr className="border-b border-[#263C6D]">
                    <td className="p-3 font-semibold">Land transfer tax</td>
                    <td className="p-3">Provincial tax on the purchase price, paid at closing</td>
                    <td className="p-3">Graduated brackets (see below); first-time buyers may claim up to $4,000 back</td>
                  </tr>
                  <tr className="border-b border-[#263C6D]">
                    <td className="p-3 font-semibold">Legal fees &amp; disbursements</td>
                    <td className="p-3">Your lawyer&apos;s work on closing, title search and registration</td>
                    <td className="p-3">Varies by lawyer and file — get a written quote; not a fixed tariff</td>
                  </tr>
                  <tr className="border-b border-[#263C6D]">
                    <td className="p-3 font-semibold">Title insurance</td>
                    <td className="p-3">Protects against title defects and some closing risks</td>
                    <td className="p-3">Varies by insurer and price — your lawyer will advise</td>
                  </tr>
                  <tr className="border-b border-[#263C6D]">
                    <td className="p-3 font-semibold">Development charges &amp; levies</td>
                    <td className="p-3">Municipal charges the builder passes through under the agreement</td>
                    <td className="p-3">Project-specific — some builders cap them, some don&apos;t (see below)</td>
                  </tr>
                  <tr className="border-b border-[#263C6D]">
                    <td className="p-3 font-semibold">HST on the purchase</td>
                    <td className="p-3">13% HST on a new home, usually netted against a rebate the builder credits</td>
                    <td className="p-3">Depends on the price basis — net, inclusive or exclusive (see below)</td>
                  </tr>
                  <tr className="border-b border-[#263C6D]">
                    <td className="p-3 font-semibold">Adjustments</td>
                    <td className="p-3">Prepaid property taxes, condo fees, utilities and Tarion enrolment</td>
                    <td className="p-3">Set out in the statement of adjustments your lawyer prepares</td>
                  </tr>
                  <tr>
                    <td className="p-3 font-semibold">Interim occupancy fees</td>
                    <td className="p-3">Monthly fees paid while living in a condo before final closing</td>
                    <td className="p-3">Condo only — see our interim-occupancy guide</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-sm sm:text-base">
              Toronto buyers pay a second, municipal land transfer tax on top of the
              provincial one, with its own first-time buyer rebate of up to $4,475.
              Outside Toronto there is no municipal land transfer tax.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              Land transfer tax, worked out
            </h2>
            <p className="mb-4 text-sm sm:text-base">
              Ontario&apos;s land transfer tax is graduated — each rate applies only to
              the slice of the price inside its band: 0.5% on the first $55,000, 1% from
              $55,000 to $250,000, 1.5% from $250,000 to $400,000, 2% from $400,000 to
              $2,000,000, and 2.5% on the portion above $2,000,000 (for land with one
              or two single-family residences). Eligible first-time buyers can claim a
              refund of up to $4,000 — enough to cover the tax on a home up to roughly
              $368,000.{' '}
              <Cite href="https://www.ontario.ca/document/land-transfer-tax/land-transfer-tax-refunds-first-time-homebuyers" label="Ontario Ministry of Finance — first-time buyer refunds" />
            </p>
            <p className="mb-4 text-sm sm:text-base">
              Worked example — a back-to-back town at North Gate Trails in Ajax, priced
              at $559,990 (Lakeview Homes price list, November 3, 2026):
            </p>
            <div className="rounded-xl border border-[#263C6D] bg-[#0E144E]/70 p-5 text-sm sm:text-base mb-4">
              <p>$55,000 × 0.5% = $275.00</p>
              <p>$195,000 × 1% = $1,950.00</p>
              <p>$150,000 × 1.5% = $2,250.00</p>
              <p>$159,990 × 2% = $3,199.80</p>
              <p className="font-bold text-[#FFFFFF] mt-2">
                Total land transfer tax: $7,674.80
              </p>
              <p className="text-[#9A9CA8] text-sm mt-1">
                A qualifying first-time buyer would claim up to $4,000 back, leaving
                $3,674.80. Your lawyer confirms the final figure — the tax is calculated
                on the value of the consideration, which is normally the purchase price.
              </p>
            </div>
            <p className="text-sm sm:text-base">
              <Link href="/projects/north-gate-trails-ajax" className="text-[#FFFFFF] font-semibold underline decoration-[#42E5F7] underline-offset-2">
                See North Gate Trails on Findle
              </Link>
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              HST: read the price basis before you do any maths
            </h2>
            <p className="mb-4 text-sm sm:text-base">
              Builder prices are quoted on one of three bases, and the basis changes
              what you owe. A price <strong>net of HST rebate</strong> already has the
              rebate credited — never add a further rebate to it. A price <strong>inclusive
              of HST, net of rebate</strong> is the same idea stated differently. A price
              <strong> exclusive of HST</strong> has the tax still to be added. Real
              examples from projects we verified in November 2026: North Gate Trails is
              net of HST; UpTown Woodbridge is inclusive of HST, net of the enhanced
              Ontario rebate; Founders Walk in Stouffville is exclusive of HST — its
              $759,990 starting price has HST on top.
            </p>
            <p className="mb-4 text-sm sm:text-base">
              There are three distinct HST relief streams in Ontario right now — do not
              mix them up or add them together:
            </p>
            <ul className="space-y-3 text-sm sm:text-base list-disc ml-5 mb-4">
              <li>
                <strong>All-buyer enhanced relief, up to $130,000.</strong> The Ontario
                Enhanced New Housing Rebate (up to $80,000, the 8% provincial part) plus
                the Ontario New Home Affordability Payment (up to $50,000, the 5%
                federal part). Agreements signed April 1, 2026–March 31, 2027; full 13%
                rebated on homes up to $1 million, $130,000 cap to $1.5 million, then
                tapering to $24,000 at $1.85 million. In force retroactive to April 1,
                2026 (Ontario Bill 114, Royal Assent May 12, 2026; federal Bill C-26,
                Royal Assent June 18, 2026).
              </li>
              <li>
                <strong>Federal first-time buyer GST rebate, up to $50,000.</strong>{' '}
                100% of the federal GST on a new home up to $1 million, phasing out to
                zero at $1.5 million, for agreements on or after March 20, 2025 and
                before 2031 (Bill C-4, Royal Assent March 12, 2026).{' '}
                <Cite href="https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/19-3-10/first-time-home-buyers-gst-hst-rebate.html" label="CRA — first-time home buyers' GST/HST rebate (Memorandum 19-3-10)" />
              </li>
              <li>
                <strong>Ontario first-time buyer provincial rebate, up to $80,000.</strong>{' '}
                100% of the provincial part of the HST on a new home up to $1 million,
                under the same federal first-time buyer framework.
              </li>
            </ul>
            <p className="text-sm sm:text-base">
              The $130,000 all-buyer figure is the combined total of the provincial
              $80,000 and the federal $50,000 — it is not $130,000 on top of a separate
              $50,000 federal rebate. Eligibility turns on your agreement date, the
              home&apos;s price, construction start and completion dates, and whether
              the home is your primary residence or a qualifying rental property. Your
              lawyer and tax adviser confirm eligibility — never count on a rebate
              before they have.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              What builders cap — and what they don&apos;t
            </h2>
            <p className="mb-4 text-sm sm:text-base">
              Some builders cap the charges you face at closing, and the cap is a real
              term of the agreement — but only where it is written into your price list
              or APS. North Gate Trails caps closing costs at $7,000 + HST (back-to-back
              towns), $8,000 + HST (other towns) and $8,500 + HST (detached), per the
              builder&apos;s November 3, 2026 price lists and FAQ.
            </p>
            <p className="mb-4 text-sm sm:text-base">
              OG Urban Towns in Mississauga caps development charges at $0 and closing
              costs at $5,000, with free assignments and a 10% deposit within 180 days —
              confirmed in writing in Brightstone&apos;s October 30, 2026 broker email.
              Those are current terms for that project, as of that email.
            </p>
            <p className="mb-4 text-sm sm:text-base">
              And a caution about expired terms: Five Oaks in Oakville offered free
              assignments, $0 development-charge increases and closing costs capped at
              $5,000 as grand-opening bonuses — those expired on October 25, 2026. Do
              not treat them as current Five Oaks terms; the project&apos;s current
              assignment and development-charge terms were unpublished when we last
              checked.
            </p>
            <p className="text-sm sm:text-base">
              Fees that look like incentives are not always incentives. Derry Lane in
              Mississauga charges $150 per month in POTL (common-element) fees on its
              towns — that is a recurring cost, not a builder concession, and it belongs
              in your monthly budget, not in a list of savings.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              Limitations — what this guide does not cover
            </h2>
            <ul className="space-y-2 text-sm sm:text-base list-disc ml-5">
              <li>
                Legal fees, title insurance and disbursements vary by lawyer, lender
                and file. This guide gives no dollar figure for them because there is
                no standard one — get a written estimate from your lawyer.
              </li>
              <li>
                Development-charge and levy treatment was unpublished for most of the
                projects we verified, including Derry Lane, St Davids Collection,
                Founders Walk and North Hill. Where a project does not publish a cap,
                assume the charges apply in full until your lawyer confirms otherwise.
              </li>
              <li>
                Assignment terms — whether you can transfer your agreement before
                closing, and what it costs — were unpublished for most projects we
                verified. Abacot Hill states free assignment; OG Urban Towns states
                free assignments. Do not assume the same elsewhere.
              </li>
              <li>
                Mortgage qualification at closing is tested at the higher of your
                contract rate plus 2% or 5.25%, and insured mortgages generally require
                gross debt service at or below 39% and total debt service at or below
                44%, with at least one borrower at a 600 credit score.{' '}
                <Cite href="https://www.cmhc-schl.gc.ca/professionals/project-funding-and-mortgage-financing/mortgage-loan-insurance/calculating-gds-tds" label="CMHC — calculating GDS/TDS" />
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
                <Link href="/projects/north-gate-trails-ajax" className="text-[#FFFFFF] font-semibold underline decoration-[#42E5F7] underline-offset-2">
                  North Gate Trails
                </Link>{' '}
                — Lakeview Homes, Ajax. Capped closing costs $7,000–$8,500 + HST;
                tentative closings from October 2027.
              </li>
              <li>
                <Link href="/projects/og-urban-towns-mississauga" className="text-[#FFFFFF] font-semibold underline decoration-[#42E5F7] underline-offset-2">
                  OG Urban Towns
                </Link>{' '}
                — Brightstone, Mississauga. Development charges capped $0; closing
                costs capped $5,000; occupancy April 2028.
              </li>
              <li>
                <Link href="/projects/derry-lane-mississauga" className="text-[#FFFFFF] font-semibold underline decoration-[#42E5F7] underline-offset-2">
                  Derry Lane
                </Link>{' '}
                — Ballymore Homes, Mississauga. $150/month POTL fee on towns.
              </li>
              <li>
                <Link href="/projects/five-oaks-oakville" className="text-[#FFFFFF] font-semibold underline decoration-[#42E5F7] underline-offset-2">
                  Five Oaks
                </Link>{' '}
                — Caivan, Oakville. Grand-opening bonuses expired October 25, 2026;
                current assignment and charge terms unpublished.
              </li>
              <li>
                <Link href="/projects/founders-walk-whitchurch-stouffville" className="text-[#FFFFFF] font-semibold underline decoration-[#42E5F7] underline-offset-2">
                  Founders Walk
                </Link>{' '}
                — OPUS &amp; Fairgate Homes, Stouffville. Prices exclusive of HST.
              </li>
            </ul>
          </section>

          <section className="rounded-2xl border border-[#42E5F7]/40 bg-[#0E144E]/70 p-6 sm:p-8">
            <h2 className="font-serif text-xl font-bold mb-3">Your next step</h2>
            <p className="text-sm sm:text-base mb-4">
              Closing costs are cash you need on top of your deposits. Map your deposit
              dates first, then add the closing costs from this checklist — starting
              with land transfer tax — so the total cash figure is in front of you
              before you sign:
            </p>
            <Link
              href="/tools/deposit-schedule"
              className="inline-block rounded-full bg-[#151C67] px-6 py-3 text-sm font-bold text-white hover:bg-[#151C67]/90"
            >
              Build your deposit schedule →
            </Link>
            <p className="mt-4 text-sm">
              Then ask your lawyer for a written closing-cost estimate for your specific
              agreement — and read the companion guide:{' '}
              <Link href="/learn/interim-occupancy-vs-final-closing" className="text-[#FFFFFF] font-semibold underline decoration-[#42E5F7] underline-offset-2">
                Interim Occupancy vs Final Closing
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
