import Link from 'next/link';
import Footer from '../components/Footer';
import type { Metadata } from 'next';

// Index,follow (Sam, Dec 21, 2026 — index everything). Draft notice in body pending qualified review.
export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Methodology — How Findle Verifies Pre-Construction Information | Findle',
    description:
      'How Findle Global collects, checks and corrects pre-construction project information: sources, verification standards, selection bias, corrections and update policy.',
    alternates: { canonical: 'https://www.findle.global/methodology' },
  };
}

export default function MethodologyPage() {
  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF] font-sans selection:bg-[#151C67]/30">
      <div className="max-w-4xl mx-auto px-6 py-12">
        {/* Draft notice */}
        <div className="mb-10 rounded-xl border-2 border-[#42E5F7] bg-[#42E5F7]/10 p-5">
          <p className="text-sm font-bold text-[#FFFFFF]">
            Draft — pending qualified review
          </p>
          <p className="mt-1 text-sm text-[#D9D9D9]">
            This page has not been reviewed by a qualified legal,
            mortgage or tax professional. It describes how Findle works — it is not
            advice about any transaction.
          </p>
        </div>

        <header className="mb-10 text-center">
          <p className="text-[10px] tracking-[0.3em] uppercase text-[#FFFFFF] mb-4">
            Findle Global · About our data
          </p>
          <h1 className="font-serif text-4xl md:text-5xl font-bold leading-tight mb-4">
            Methodology
          </h1>
          <p className="text-lg text-[#D9D9D9]">
            How Findle collects, checks and corrects pre-construction information — and
            what it cannot promise.
          </p>
          <p className="mt-4 text-xs text-[#9A9CA8]">
            By Findle Global Editorial Team · Reviewer: pending qualified review ·
            Checked Nov 5–6, 2026
          </p>
        </header>

        <div className="space-y-14 leading-relaxed">
          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              What Findle is
            </h2>
            <p className="mb-4 text-sm sm:text-base">
              Findle Global is a real estate technology platform that lists new-build
              condominiums, townhomes and detached homes across Ontario, with project
              facts sourced from builder price lists, builder portals and public builder
              records. Findle is not a licensed real estate brokerage, and nothing on
              this site is legal, mortgage or tax advice.
            </p>
            <p className="text-sm sm:text-base">
              Prices, availability, incentives, deposit structures and closing dates
              change, and should be verified against the builder before an offer. A
              listing on Findle means the project exists in our records with the facts
              shown — it is not a recommendation to buy it.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              Definitions
            </h2>
            <div className="overflow-x-auto rounded-xl border border-[#263C6D] bg-[#0E144E]/70">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[#FFFFFF] border-b border-[#263C6D]">
                    <th className="p-3">Term</th>
                    <th className="p-3">What it means on Findle</th>
                  </tr>
                </thead>
                <tbody className="text-[#D9D9D9]">
                  <tr className="border-b border-[#263C6D]">
                    <td className="p-3 font-semibold">Deposit schedule</td>
                    <td className="p-3">The staged instalments in the Agreement of Purchase and Sale, with amounts, due dates and the payee.</td>
                  </tr>
                  <tr className="border-b border-[#263C6D]">
                    <td className="p-3 font-semibold">Interim occupancy</td>
                    <td className="p-3">Living in a condominium unit before the condominium is registered and title transfers, while paying a monthly occupancy fee. Condo only.</td>
                  </tr>
                  <tr className="border-b border-[#263C6D]">
                    <td className="p-3 font-semibold">Final closing</td>
                    <td className="p-3">The date title transfers, the mortgage funds, and land transfer tax and closing costs are paid.</td>
                  </tr>
                  <tr className="border-b border-[#263C6D]">
                    <td className="p-3 font-semibold">Assignment</td>
                    <td className="p-3">Transferring the buyer&apos;s rights under the Agreement of Purchase and Sale to another buyer before final closing, where the builder permits it.</td>
                  </tr>
                  <tr className="border-b border-[#263C6D]">
                    <td className="p-3 font-semibold">Development charges &amp; levies</td>
                    <td className="p-3">Municipal charges for growth-related infrastructure, which a builder may pass through to the buyer under the agreement, sometimes capped.</td>
                  </tr>
                  <tr className="border-b border-[#263C6D]">
                    <td className="p-3 font-semibold">Price basis</td>
                    <td className="p-3">Whether a quoted price is net of the HST rebate, inclusive of HST (net of rebate), or exclusive of HST. The basis is stated with the price wherever we know it.</td>
                  </tr>
                  <tr>
                    <td className="p-3 font-semibold">HST relief streams</td>
                    <td className="p-3">Three distinct programs: (1) all-buyer enhanced relief up to $130,000 (agreements Apr 1, 2026–Mar 31, 2027); (2) federal first-time buyer GST rebate up to $50,000; (3) Ontario first-time buyer provincial rebate up to $80,000. They are never added together.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              How we verify a project
            </h2>
            <ol className="space-y-3 text-sm sm:text-base list-decimal ml-5">
              <li>
                <strong>Builder documents first.</strong> Prices, deposits, occupancy
                and incentives come from the builder&apos;s own price lists, portals and
                broker releases wherever we can obtain them. Each verification records
                the source and its date — for example, Fieldgate Homes&apos; UpTown
                Woodbridge price list dated October 28, 2026, or Brightstone&apos;s
                October 30, 2026 broker email for OG Urban Towns.
              </li>
              <li>
                <strong>Two sources where it matters.</strong> A price, deposit or date
                that affects a buying decision is checked against a second source
                before it is published as fact. Where only one source exists, the
                listing says so or leaves the field unpublished.
              </li>
              <li>
                <strong>Never invent a missing fact.</strong> If the builder has not
                published a bed count, a deposit structure or an occupancy date, the
                listing says so — &ldquo;See floor plans&rdquo; for unknown bedrooms,
                an empty field for unknown terms — rather than filling the gap with a
                guess or a marketing claim.
              </li>
              <li>
                <strong>Price basis is part of the price.</strong> A price is never
                shown without its basis where the basis is known, and a rebate is
                never calculated from a price that is already net of that rebate.
              </li>
              <li>
                <strong>Government relief is not a builder incentive.</strong> HST
                rebates are government programs and are never listed as builder
                concessions. Fees (for example, a monthly POTL fee) are costs, not
                incentives, and are shown as costs.
              </li>
              <li>
                <strong>Third-party data is labelled by its nature.</strong> Where a
                figure comes from a broker page or portal rather than the builder
                itself, it is treated as third-party-sourced and flagged for
                confirmation — for example, Navera at Mayfield Village, whose beds,
                sizes and deposits come from two agreeing broker pages citing the
                builder&apos;s September 2026 feature sheet, pending broker-portal
                confirmation.
              </li>
              <li>
                <strong>Expired terms are removed, not carried.</strong> A promotion
                with an expiry date stops being shown as current once it expires — for
                example, Five Oaks&apos; grand-opening bonuses, which expired on
                October 25, 2026.
              </li>
            </ol>
            <p className="mt-4 text-sm sm:text-base">
              The top 20 commercially important projects were verified field by field
              against builder sources on November 5–6, 2026. Verification is a point in
              time: builders change prices and terms without notice, and a verified
              figure can become stale. Every project page carries a checked date; treat
              anything older than a few weeks as a starting point, not a quote.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              Selection bias — what the directory is not
            </h2>
            <p className="mb-4 text-sm sm:text-base">
              The Findle directory is not the whole Ontario pre-construction market. It
              is the set of projects Findle has collected — about 755 listings as of
              November 5, 2026 — drawn from builder portals, broker releases and
              research. Projects we have not yet collected, projects whose builders do
              not publish information publicly, and projects outside our coverage are
              absent, and their absence says nothing about their quality.
            </p>
            <p className="mb-4 text-sm sm:text-base">
              Coverage is also uneven by design: projects with public price lists and
              portals are documented in depth, while projects that publish nothing
              appear with little more than a name, a builder and a status. A thin
              listing means thin public information, not a thin project.
            </p>
            <p className="text-sm sm:text-base">
              Any aggregate drawn from Findle&apos;s records — a count, a price range,
              a deposit distribution — describes Findle&apos;s records, not the Ontario
              market as a whole. We do not present samples from our directory as market
              totals.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              Corrections policy
            </h2>
            <p className="mb-4 text-sm sm:text-base">
              If a price, date or term on Findle is wrong, we want to know. Email{' '}
              <a href="mailto:connect@findle.global" className="text-[#FFFFFF] font-semibold underline decoration-[#42E5F7] underline-offset-2">
                connect@findle.global
              </a>{' '}
              with the project name, the field in question, and the correct figure with
              its source (a builder price list, portal page or broker release). We
              check it against the builder&apos;s records and correct it, with the
              checked date updated on the page.
            </p>
            <p className="text-sm sm:text-base">
              Corrections are recorded, not silently rewritten: when a published figure
              changes materially, the page&apos;s checked date changes with it. We do
              not delete a project&apos;s history to make a correction look like it
              was always right.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              Update standards
            </h2>
            <ul className="space-y-2 text-sm sm:text-base list-disc ml-5">
              <li>
                <strong>Checked dates are real.</strong> A page shows the date its
                facts were last checked against a source — not the date the page was
                designed or the date the site was deployed.
              </li>
              <li>
                <strong>Guides are reviewed, not just published.</strong> Any guide
                carrying legal, mortgage or tax guidance is marked as pending qualified
                review until a qualified reviewer has signed it off, and is not
                indexed before then.
              </li>
              <li>
                <strong>Rates and rules are dated.</strong> Interest rates, rebate
                windows and mortgage rules change. Where a guide states a rate or a
                rule, it states the date it was true — for example, the Bank of
                Canada&apos;s policy rate of 2.50% set on October 28, 2026 — and the
                reader is told to confirm the current figure.
              </li>
              <li>
                <strong>Sources are named beside claims.</strong> Material facts link
                to their primary source — the Canada Revenue Agency, the Bank of
                Canada, CMHC, the Condominium Act, 1998, Tarion, or the builder&apos;s
                own documents — so a reader can check the claim without taking our
                word for it.
              </li>
              <li>
                <strong>No ranking is promised.</strong> Nothing on Findle promises a
                search ranking, an AI citation, a mortgage approval, a rebate, a return
                or an appreciation in value.
              </li>
            </ul>
          </section>

          <section className="rounded-2xl border border-[#42E5F7]/40 bg-[#0E144E]/70 p-6 sm:p-8">
            <h2 className="font-serif text-xl font-bold mb-3">Start with the guides</h2>
            <p className="text-sm sm:text-base mb-4">
              The methodology above is how we work. The guides below apply it to the
              decisions buyers actually face:
            </p>
            <ul className="space-y-2 text-sm sm:text-base">
              <li>
                <Link href="/learn/pre-construction-deposit-schedules" className="text-[#FFFFFF] font-semibold underline decoration-[#42E5F7] underline-offset-2">
                  Pre-Construction Deposit Schedules in Ontario
                </Link>
              </li>
              <li>
                <Link href="/learn/pre-construction-closing-costs-ontario" className="text-[#FFFFFF] font-semibold underline decoration-[#42E5F7] underline-offset-2">
                  Pre-Construction Closing Costs in Ontario
                </Link>
              </li>
              <li>
                <Link href="/learn/interim-occupancy-vs-final-closing" className="text-[#FFFFFF] font-semibold underline decoration-[#42E5F7] underline-offset-2">
                  Interim Occupancy vs Final Closing
                </Link>
              </li>
            </ul>
          </section>
        </div>

        <footer className="mt-16 pt-8 border-t border-[#263C6D] text-center">
          <p className="text-[#FFFFFF] font-bold mb-2 text-sm">FINDLE GLOBAL</p>
          <p className="text-[#9A9CA8] text-xs">
            General information only — not legal, mortgage or tax advice. Checked
            Nov 5–6, 2026.
          </p>
        </footer>
      </div>
      <Footer />
    </main>
  );
}
