import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import Footer from '../../components/Footer';
import ComparisonTool from './ComparisonTool';
import { COOLING_OFF_FREEHOLD_FROM_2028 } from '../../../lib/cooling-off';

// The bare tool page is indexable. A parameterised view (?projects=...)
// canonicalises to the bare tool (Dec 21, 2026 — no noindex).
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ projects?: string | string[]; ids?: string | string[] }>;
}): Promise<Metadata> {
  const sp = await searchParams;
  if (sp?.projects || sp?.ids) {
    return {
      title: 'Compare pre-construction projects | Findle',
      alternates: {
        canonical: 'https://www.findle.global/tools/pre-construction-comparison',
      },
    };
  }
  return {
    title: 'Compare Ontario Pre-Construction Projects | Findle',
    description:
      'Compare 2–3 real pre-construction projects side by side — price, deposits, occupancy, assignment and development charges, with unknowns shown, never guessed.',
    alternates: {
      canonical: 'https://www.findle.global/tools/pre-construction-comparison',
    },
    // D4: twitter block carried explicitly — a child twitter object replaces
    // the root's wholesale, so the dynamic OG image is the twitter:image too
    // (otherwise it stays og-share.jpg). Static image, so the bare path.
    twitter: {
      card: 'summary_large_image',
      title: 'Compare Ontario Pre-Construction Projects | Findle',
      description:
        'Compare 2–3 real pre-construction projects side by side — price, deposits, occupancy, assignment and development charges, with unknowns shown, never guessed.',
      images: ['/tools/pre-construction-comparison/opengraph-image'],
    },
  };
}

export default function PreConstructionComparisonPage() {
  return (
    <main className="min-h-screen bg-[#060D36]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        <nav className="type-spec text-[13px] text-[#9A9CA8] mb-6">
          <Link href="/" className="hover:text-[#FFFFFF]">
            Home
          </Link>
          <span className="mx-2">/</span>
          <Link href="/directory" className="hover:text-[#FFFFFF]">
            Listings
          </Link>
          <span className="mx-2">/</span>
          <span className="text-[#FFFFFF] font-semibold">Compare projects</span>
        </nav>

        <div className="type-caption text-[#FFFFFF] mb-3">Free tool</div>
        <h1 className="type-h1 text-3xl sm:text-[42px] text-[#FFFFFF] mb-4">
          Compare pre-construction projects, side by side
        </h1>
        <p className="type-body text-[15px] text-[#D9D9D9] mb-6 max-w-2xl">
          Pick two or three real Findle projects and line them up on the same
          fields — headline price and its basis, deposits, occupancy, assignment,
          development charges, incentives and ongoing costs. Every project is
          judged on the same rows, so the differences you see are real
          differences, not different levels of detail.
        </p>

        {/* C5 (Phase C): how to use — 60 words. */}
        <p className="type-body text-[15px] text-[#D9D9D9] mb-6 max-w-2xl">
          Pick two or three projects from the directory, or paste their Findle
          links into the tool. Choose the same fields for each one — price and
          its basis, deposit total, occupancy, assignment terms, development
          charges and incentives. The table lines them up row by row, and
          anything the builder has not published shows as &ldquo;Not
          published&rdquo; instead of a guess.
        </p>

        <section className="bg-[#0E144E] border border-[#263C6D] rounded-3xl p-6 sm:p-8 mb-10 max-w-4xl">
          <h2 className="type-h3 text-[19px] text-[#FFFFFF] mb-4">
            What a comparison can — and cannot — tell you
          </h2>
          <div className="grid sm:grid-cols-2 gap-6">
            <div>
              <h3 className="type-caption text-[#FFFFFF] mb-2">It can tell you</h3>
              <ul className="space-y-2 text-[14px] text-[#D9D9D9] leading-relaxed list-disc pl-5">
                <li>
                  Which project asks for less cash up front — and when each
                  deposit cheque is due.
                </li>
                <li>
                  Whether a headline price already includes the HST rebate, or
                  has HST on top. A price shown “net of HST rebate” already
                  includes the relief: never add a further rebate to it.
                </li>
                <li>
                  Which closing dates, assignment terms and development-charge
                  caps are actually published — and which are still unknown.
                </li>
              </ul>
            </div>
            <div>
              <h3 className="type-caption text-[#FFFFFF] mb-2">It cannot tell you</h3>
              <ul className="space-y-2 text-[14px] text-[#D9D9D9] leading-relaxed list-disc pl-5">
                <li>
                  Which project is “best.” Best depends on your budget,
                  timeline and whether you plan to live in the home or rent
                  it out. This tool shows the trade-offs; the decision is
                  yours.
                </li>
                <li>
                  What a home will be worth at closing. No comparison can
                  promise appreciation, rent or a resale price.
                </li>
                <li>
                  Anything the builder has not published. Where a term is
                  unpublished, the table says “Not published” — it never
                  guesses a value to fill the gap.
                </li>
              </ul>
            </div>
          </div>
          <p className="type-spec text-[13px] text-[#9A9CA8] mt-6 leading-relaxed">
            Figures come from builder price lists, portals and broker releases
            as listed on Findle, and change without notice. The HST relief for
            new homes is government relief, not a builder incentive: the
            all-buyer enhanced relief (up to $130,000 combined, for agreements
            April 1, 2026 – March 31, 2027) is separate from the federal
            first-time buyer GST rebate (up to $50,000) and the Ontario
            first-time buyer provincial rebate (up to $80,000). Eligibility
            rules apply — confirm them with your lawyer and mortgage
            professional. The 10-day cooling-off right applies to new
            condominiums only (Condominium Act, 1998, s. 73); there is no
            statutory cooling-off period for new freehold homes today. {COOLING_OFF_FREEHOLD_FROM_2028}
          </p>
        </section>

        <Suspense
          fallback={
            <div className="flex justify-center py-20">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#42E5F7]/30 border-t-[#42E5F7]" />
            </div>
          }
        >
          <ComparisonTool />
        </Suspense>

        {/* C5 (Phase C): worked example + how to read the result + 4 question
            H3s — 490 words. Worked example uses real projects with figures as
            listed on Findle, checked December 1, 2026: UC Tower 3 (From
            $230,080 net, 5% deposit, Tribute price list Oct 31, 2026),
            Five Oaks Ashford Towns (From $799,106 net, $80,000 deposit to
            270 days, completion from Aug 31, 2028), Navera at Mayfield
            Village ($999,999, $120,000 deposit over 390 days in 14
            instalments) — all from Findle's own records. Fields not
            published for these rows are stated as not published, never
            filled in. */}
        <section className="mt-14 max-w-4xl">
          <h2 className="type-h3 text-[20px] text-[#FFFFFF] mb-4">What does a comparison look like in practice?</h2>
          <p className="type-body text-[15px] text-[#D9D9D9] leading-relaxed mb-4">
            <strong className="text-[#FFFFFF]">Worked example — three real projects, figures as listed on Findle and checked December 1, 2026.</strong>{' '}
            UC Tower 3 in Oshawa lists from $230,080 net of HST rebate, with only a 5%
            deposit (per the Tribute Communities price list, October 31, 2026) — no dollar
            total is published, and no instalment schedule. Five Oaks Ashford Towns in
            Oakville lists from $799,106 net, with an $80,000 deposit total paid in
            instalments to 270 days, and completion from August 31, 2028. Navera at
            Mayfield Village in Brampton lists at $999,999, with a $120,000 deposit total
            spread over 390 days in 14 instalments.
          </p>
          <p className="type-body text-[15px] text-[#D9D9D9] leading-relaxed mb-4">
            The cheapest headline price does not always mean the least cash up front — and
            the dearest does not always mean the most. UC Tower 3 asks for 5% of the price
            with no instalment schedule published; Navera asks for $120,000 spread over more
            than a year. What the table also shows is what is missing: occupancy dates,
            assignment terms and development-charge caps are not published for these three
            rows, and a comparison cannot fill those gaps.
          </p>
          <h3 className="type-h3 text-[19px] text-[#FFFFFF] mb-2 mt-6">How do I read the result?</h3>
          <p className="type-body text-[15px] text-[#D9D9D9] leading-relaxed mb-4">
            Read down each column, not across the rows. A column is one project&apos;s deal:
            its price and basis, its deposit total and timing, its occupancy and assignment
            terms. The row that matters most is usually the deposit — it is the cash you must
            have first. Compare that column against your budget and your timeline, not
            against the other headlines.
          </p>
          <h3 className="type-h3 text-[19px] text-[#FFFFFF] mb-2 mt-6">What if a field says &ldquo;Not published&rdquo;?</h3>
          <p className="type-body text-[15px] text-[#D9D9D9] leading-relaxed mb-4">
            It means the builder has not published that term on Findle, and the tool will not
            guess it. Treat it as a question to ask the builder or Sam before you sign —
            especially for occupancy dates, assignment fees and development-charge caps, where
            an unpublished term can change the total cost by thousands.
          </p>
          <h3 className="type-h3 text-[19px] text-[#FFFFFF] mb-2 mt-6">Can I compare a condo with a townhouse?</h3>
          <p className="type-body text-[15px] text-[#D9D9D9] leading-relaxed mb-4">
            Yes, the table lines up the same fields for any home type. But read the tenure
            rows carefully: a condo brings monthly common expenses and an interim occupancy
            period, while a freehold townhouse does not. The comparison shows the numbers;
            the{' '}
            <Link href="/learn/freehold-vs-condo-townhouse" className="text-[#FFFFFF] underline underline-offset-2">freehold-versus-condo guide</Link>{' '}
            explains what those numbers mean for how you will live in the home.
          </p>
          <h3 className="type-h3 text-[19px] text-[#FFFFFF] mb-2 mt-6">Does a lower price mean a better deal?</h3>
          <p className="type-body text-[15px] text-[#D9D9D9] leading-relaxed mb-4">
            Not on its own. A lower headline price can carry a larger deposit, an earlier
            occupancy date, or development charges that are not capped. A higher price can
            include the HST rebate already, or a longer deposit schedule that is easier on
            your cash. Compare the full column — price, deposit, timing and charges — before
            you judge a deal.
          </p>
          <p className="type-body text-[15px] text-[#D9D9D9] leading-relaxed mb-4">
            To work out the cash behind a comparison, use the{' '}
            <Link href="/tools/pre-construction-cash-needed" className="text-[#FFFFFF] underline underline-offset-2">pre-construction cash-needed tool</Link>{' '}
            and the{' '}
            <Link href="/tools/deposit-schedule" className="text-[#FFFFFF] underline underline-offset-2">deposit schedule builder</Link>.
            The{' '}
            <Link href="/research/ontario-deposit-tracker" className="text-[#FFFFFF] underline underline-offset-2">Ontario Deposit Tracker</Link>{' '}
            shows how deposits vary across builders, and the{' '}
            <Link href="/guide" className="text-[#FFFFFF] underline underline-offset-2">Findle guide</Link>{' '}
            explains the rest of the buying journey.
          </p>
          <p className="type-spec text-[12px] text-[#9A9CA8]">Last reviewed: December 1, 2026</p>
        </section>

        <section className="mt-14 max-w-4xl">
          <h2 className="type-h3 text-[20px] text-[#FFFFFF] mb-4">Keep reading</h2>
          <div className="grid sm:grid-cols-3 gap-4">
            <Link
              href="/learn/freehold-vs-condo-townhouse"
              className="block bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5 hover:border-[#42E5F7] transition-colors"
            >
              <div className="type-caption text-[#FFFFFF] mb-2">Guide</div>
              <div className="font-bold text-[15px] text-[#FFFFFF] mb-1">
                Freehold vs condo townhouse
              </div>
              <p className="type-spec text-[13px] text-[#D9D9D9]">
                Ownership, fees and maintenance — and why the comparison
                changes with the tenure.
              </p>
            </Link>
            <Link
              href="/learn/pre-construction-closing-costs-ontario"
              className="block bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5 hover:border-[#42E5F7] transition-colors"
            >
              <div className="type-caption text-[#FFFFFF] mb-2">Guide</div>
              <div className="font-bold text-[15px] text-[#FFFFFF] mb-1">
                Closing costs in Ontario
              </div>
              <p className="type-spec text-[13px] text-[#D9D9D9]">
                The reviewed cost checklist — land transfer tax, legal fees,
                levies and what builders cap.
              </p>
            </Link>
            <Link
              href="/tools/deposit-schedule"
              className="block bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5 hover:border-[#42E5F7] transition-colors"
            >
              <div className="type-caption text-[#FFFFFF] mb-2">Free tool</div>
              <div className="font-bold text-[15px] text-[#FFFFFF] mb-1">
                Deposit schedule builder
              </div>
              <p className="type-spec text-[13px] text-[#D9D9D9]">
                Turn a builder&apos;s deposit milestones into a dated,
                dollar-by-dollar payment calendar.
              </p>
            </Link>
          </div>
          <p className="type-spec text-[13px] text-[#9A9CA8] mt-8 leading-relaxed">
            Still deciding?{' '}
            <Link href="/talk-to-sam" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">
              Talk to a Findle Expert
            </Link>{' '}
            — a real person checks the shortlist against the builder&apos;s
            current price list before you sign anything.
          </p>
        </section>
      </div>
      <Footer />
    </main>
  );
}
