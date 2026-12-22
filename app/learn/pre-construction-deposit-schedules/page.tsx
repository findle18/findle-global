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
    title: 'Pre-Construction Deposit Schedules in Ontario | Findle',
    description:
      'How staged pre-construction deposits work in Ontario: standard vs accelerated schedules, who holds the money, and how to plan the cash — with real builder examples.',
    openGraph: { images: [{ url: '/og-share.jpg', width: 1200, height: 630, alt: 'Findle Learn' }] },
  alternates: { canonical: 'https://www.findle.global/learn/pre-construction-deposit-schedules' },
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

export default function DepositSchedulesPage() {
  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF] font-sans selection:bg-[#151C67]/30">
        <LearnSchema title={'Pre-Construction Deposit Schedules in Ontario | Findle'} description={'How staged pre-construction deposits work in Ontario: standard vs accelerated schedules, who holds the money, and how to plan the cash — with real builder examples.'} path={'/learn/pre-construction-deposit-schedules'} />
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
            Pre-Construction Deposit Schedules in Ontario
          </h1>
          <p className="text-lg text-[#D9D9D9]">
            When the money is due, who holds it, and how to plan for it — before you sign.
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
            A deposit schedule is the staged payment plan in your Agreement of Purchase
            and Sale: instead of one lump sum, you pay the deposit in instalments over
            the construction period — typically totalling 15–20% of the purchase price,
            though the exact total and timing are set by each builder. Deposits are part
            of your down payment, not an extra cost on top of it — but they are also not
            the full cash you will need. Closing costs, taxes and adjustments are due
            separately at final closing.
          </p>
        </section>

        <div className="space-y-14 leading-relaxed">
          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              What a deposit schedule is — and what it isn&apos;t
            </h2>
            <p className="mb-4 text-sm sm:text-base">
              When you buy pre-construction, you sign the Agreement of Purchase and Sale
              (APS) long before the home exists. The deposit schedule in that agreement
              sets out how much you pay, when each instalment is due, and who the cheques
              are payable to. The amounts are fixed in the contract: missing an
              instalment is a breach of the agreement, not a payment you can move at
              will.
            </p>
            <p className="mb-4 text-sm sm:text-base">
              Two things the schedule is not. First, it is not the full cash needed to
              buy the home — your mortgage covers the balance at final closing, and
              closing costs (land transfer tax, legal fees, development charges and
              other adjustments) are paid separately, in cash, at closing. Second, it is
              not a savings plan you design yourself: the builder sets the milestones,
              and the schedule differs from project to project.
            </p>
            <p className="text-sm sm:text-base">
              Deposits are generally held in trust by the builder&apos;s lawyer, and
              Tarion — the administrator of Ontario&apos;s new-home warranty — backstops
              deposit protection up to $60,000 for a freehold home priced at $600,000 or
              less, and 10% of the price up to a maximum of $100,000 above that; for a
              condominium unit the limit is $20,000. Confirm the current registration
              requirements with Tarion before relying on these limits.{' '}
              <Cite href="https://www.ontario.ca/laws/statute/98c19" label="Condominium Act, 1998 (deposit trust rules)" />
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              How a staged schedule works
            </h2>
            <p className="mb-4 text-sm sm:text-base">
              Most Ontario builders stage deposits over 150–210 days from signing, in
              five to seven instalments. The first is due with the offer; the rest fall
              at 30, 60, 90, 120, 150 and 180 days, depending on the project. A real
              example, from Lakeview Homes&apos; November 3, 2026 price lists for North
              Gate Trails in Ajax:
            </p>
            <div className="overflow-x-auto rounded-xl border border-[#263C6D] bg-[#0E144E]/70 mb-4">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[#FFFFFF] border-b border-[#263C6D]">
                    <th className="p-3">Home type</th>
                    <th className="p-3">Total deposit</th>
                    <th className="p-3">How it is staged</th>
                  </tr>
                </thead>
                <tbody className="text-[#D9D9D9]">
                  <tr className="border-b border-[#263C6D]">
                    <td className="p-3">Back-to-back towns</td>
                    <td className="p-3 font-semibold">$70,000</td>
                    <td className="p-3">7 × $10,000, signing to 180 days</td>
                  </tr>
                  <tr className="border-b border-[#263C6D]">
                    <td className="p-3">Dual-frontage &amp; street towns</td>
                    <td className="p-3 font-semibold">$80,000</td>
                    <td className="p-3">5 × $10,000 + 2 × $15,000, to 180 days</td>
                  </tr>
                  <tr className="border-b border-[#263C6D]">
                    <td className="p-3">30&apos; detached</td>
                    <td className="p-3 font-semibold">$100,000</td>
                    <td className="p-3">$10K + $15K + $15K + $20K × 3, to 150 days</td>
                  </tr>
                  <tr>
                    <td className="p-3">37&apos; detached</td>
                    <td className="p-3 font-semibold">$120,000</td>
                    <td className="p-3">$10K + $20K × 3 + $25K × 2, to 150 days</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-sm sm:text-base">
              Cheques are payable to Estates of Northgate Inc. The same project caps
              closing costs at $7,000 + HST for back-to-back towns, $8,000 + HST for
              other towns, and $8,500 + HST for detached homes — a cap on closing costs,
              not a reduction of the deposit.{' '}
              <Link href="/projects/north-gate-trails-ajax" className="text-[#FFFFFF] font-semibold underline decoration-[#42E5F7] underline-offset-2">
                See North Gate Trails on Findle
              </Link>
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              Standard vs accelerated: the UpTown Woodbridge example
            </h2>
            <p className="mb-4 text-sm sm:text-base">
              Some builders offer a faster schedule in exchange for an incentive. At
              Fieldgate Homes&apos; UpTown Woodbridge (price list October 28, 2026), the
              standard deposit is staged to 180 days: $80,000 for back-to-back towns,
              $90,000 for 20&apos; rear-lane towns, $110,000 for 26&apos; singles, $120,000
              for 32&apos; singles, $150,000 for 38&apos; singles and $170,000 for 42&apos;
              singles, payable to Teston Homes Limited.
            </p>
            <p className="mb-4 text-sm sm:text-base">
              The accelerated option compresses the 32&apos; singles deposit to 60 days —
              $20,000 at signing, $55,000 at 30 days and $55,000 at 60 days, for a
              $130,000 total instead of $120,000 — and earns a $5,000 Decor Centre
              credit. Putting a further $50,000 down within 60 days earns another $5,000
              credit. The trade is real: you pay $10,000 more, four months earlier, for
              $5,000 of decor credit. Whether that is worth it depends on what the cash
              would otherwise earn and whether you can afford the compressed timeline —
              it is not free money.
            </p>
            <p className="text-sm sm:text-base">
              <Link href="/projects/uptown-woodbridge-vaughan" className="text-[#FFFFFF] font-semibold underline decoration-[#42E5F7] underline-offset-2">
                See UpTown Woodbridge on Findle
              </Link>
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              Worked example: planning the cash for a North Gate Trails 37&apos; detached
            </h2>
            <p className="mb-4 text-sm sm:text-base">
              Take the 37&apos; detached at North Gate Trails, priced from $999,990 net of
              HST (November 3, 2026 price list). The deposit is $120,000: $10,000 at
              signing, then $20,000 at each of three milestones and $25,000 at each of
              two more, all within 150 days. That is $120,000 out of your account in the
              first five months — before construction is anywhere near finished, and
              roughly two years before the tentative closings starting October 2027.
            </p>
            <p className="mb-4 text-sm sm:text-base">
              The cash plan does not stop at $120,000. At final closing you will also
              need land transfer tax (on a $999,990 purchase, $16,474.80 under
              Ontario&apos;s graduated brackets — see our closing-costs guide for the
              calculation), legal fees, and any amounts not covered by the builder&apos;s
              $8,500 + HST closing-cost cap. Your mortgage does not fund until title
              transfers, so every one of those dollars must be in your account on
              closing day.
            </p>
            <p className="text-sm sm:text-base">
              Map each instalment to a calendar date the day you sign, keep the money
              in an account you can draw on without penalty, and do not assume a later
              instalment can be deferred — the APS sets the dates, and your lawyer
              should confirm what happens if one is missed.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              The cooling-off window — and what happens after it
            </h2>
            <p className="mb-4 text-sm sm:text-base">
              {COOLING_OFF_CONDO} You can cancel for any reason within those 10 calendar
              days, and your deposit must be returned.{' '}
              <Cite href="https://www.ontario.ca/laws/statute/98c19" label="Condominium Act, 1998, s. 73" />
            </p>
            <p className="text-sm sm:text-base">
              {COOLING_OFF_FREEHOLD_TODAY} {COOLING_OFF_FREEHOLD_FROM_2028}{' '}
              <Cite href="https://www.hcraontario.ca/conduct-requirements/hcra-directives-advisories/" label="HCRA Directives & Advisories" />{' '}
              <Cite href="https://www.ontario.ca/laws/regulation/260290" label="O. Reg. 290/26" />{' '}
              Use the 10 days on a condo purchase to have a lawyer review the agreement — and treat a freehold deposit as firm from
              the day you sign.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-2xl font-bold mb-4 border-l-2 border-[#42E5F7] pl-4">
              Limitations — what this guide does not cover
            </h2>
            <ul className="space-y-2 text-sm sm:text-base list-disc ml-5">
              <li>
                Deposit structures vary by project and change without notice. The figures
                above are from builder price lists dated October–November 2026 and may
                already have changed — always confirm against the price list attached to
                your own agreement.
              </li>
              <li>
                Assignment terms — whether you can transfer your agreement to another
                buyer before closing, and on what fees — were unpublished for most of the
                projects we verified, including North Gate Trails and UpTown Woodbridge.
                Do not assume an assignment is possible.
              </li>
              <li>
                This guide is general information, not legal, mortgage or tax advice.
                Whether you qualify for a mortgage at closing is tested at the higher of
                your contract rate plus 2% or 5.25%, and insured mortgages generally
                require gross debt service at or below 39% and total debt service at or
                below 44%.{' '}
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
                — Lakeview Homes, Ajax. Staged deposits $70,000–$120,000; tentative
                closings from October 2027.
              </li>
              <li>
                <Link href="/projects/uptown-woodbridge-vaughan" className="text-[#FFFFFF] font-semibold underline decoration-[#42E5F7] underline-offset-2">
                  UpTown Woodbridge
                </Link>{' '}
                — Fieldgate Homes, Vaughan. Standard deposits $80,000–$170,000; 60-day
                accelerated option with decor credits.
              </li>
              <li>
                <Link href="/projects/og-urban-towns-mississauga" className="text-[#FFFFFF] font-semibold underline decoration-[#42E5F7] underline-offset-2">
                  OG Urban Towns
                </Link>{' '}
                — Brightstone, Mississauga. 10% deposit within 180 days (per the
                builder&apos;s October 30, 2026 broker email).
              </li>
              <li>
                <Link href="/projects/derry-lane-mississauga" className="text-[#FFFFFF] font-semibold underline decoration-[#42E5F7] underline-offset-2">
                  Derry Lane
                </Link>{' '}
                — Ballymore Homes, Mississauga. Towns 5 × $20,000; semis and detached
                5 × $25,000.
              </li>
            </ul>
          </section>

          <section className="rounded-2xl border border-[#42E5F7]/40 bg-[#0E144E]/70 p-6 sm:p-8">
            <h2 className="font-serif text-xl font-bold mb-3">Your next step</h2>
            <p className="text-sm sm:text-base mb-4">
              Take the deposit schedule from the price list of the project you are
              considering and map every instalment to a calendar date with the amounts
              beside it. Our deposit tool does exactly that:
            </p>
            <Link
              href="/tools/deposit-schedule"
              className="inline-block rounded-full bg-[#151C67] px-6 py-3 text-sm font-bold text-white hover:bg-[#151C67]/90"
            >
              Build your deposit schedule →
            </Link>
            <p className="mt-4 text-sm">
              Then read the companion guide:{' '}
              <Link href="/learn/pre-construction-closing-costs-ontario" className="text-[#FFFFFF] font-semibold underline decoration-[#42E5F7] underline-offset-2">
                Pre-Construction Closing Costs in Ontario
              </Link>
            </p>
          </section>
        </div>

        <footer className="mt-16 pt-8 border-t border-[#263C6D] text-center">
          <p className="text-[#FFFFFF] font-bold mb-2 text-sm">FINDLE GLOBAL</p>
          <p className="text-[#9A9CA8] text-xs">
            General information only — not legal, mortgage or tax advice. Figures checked
            Nov 5–6, 2026 against builder price lists and portals; confirm against your
            own agreement before you rely on them.
          </p>
        </footer>
      </div>
      <Footer />
    </main>
  );
}
