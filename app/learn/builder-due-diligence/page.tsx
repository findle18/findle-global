import LearnSchema from '../../components/LearnSchema';
import Link from 'next/link';
import Footer from '../../components/Footer';
import type { Metadata } from 'next';
import {
  COOLING_OFF_CONDO,
  COOLING_OFF_FREEHOLD_FROM_2028,
} from '../../../lib/cooling-off';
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
  title: 'Builder Due Diligence: Checking a Builder Before You Sign | Findle',
  description:
    'How to check a builder before signing a pre-construction agreement: licence and Tarion enrolment, warranty coverage, track record, the documents, and the red flags.',
  openGraph: { images: [{ url: '/og-share.jpg', width: 1200, height: 630, alt: 'Findle Learn' }] },
  alternates: { canonical: 'https://www.findle.global/learn/builder-due-diligence' },
};

const HCRA_DIRECTORY = 'https://obd.hcraontario.ca';

export default function BuilderDueDiligenceGuidePage() {
  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF] font-sans selection:bg-[#151C67]/30">
        <LearnSchema title={'Builder Due Diligence: Checking a Builder Before You Sign | Findle'} description={'How to check a builder before signing a pre-construction agreement: licence and Tarion enrolment, warranty coverage, track record, the documents, and the red flags.'} path={'/learn/builder-due-diligence'} />
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <DraftNotice note="This guide explains how to check a builder. It has not yet been reviewed by a qualified professional (real-estate lawyer). It is published for review only. Do not rely on it for a purchase decision — confirm licence, enrolment, and warranty details with the HCRA, Tarion, and your lawyer. Findle does not rate or score builders." />

        <header className="mb-12 border-b border-[#263C6D] pb-8">
          <p className="text-[10px] tracking-[0.3em] uppercase text-[#FFFFFF] mb-4">Findle Learn · Builder due diligence</p>
          <h1 className="text-3xl sm:text-5xl font-black uppercase tracking-[-0.03em] leading-tight">
            Builder due diligence
          </h1>
          <p className="mt-4 text-base sm:text-lg text-[#D9D9D9] leading-relaxed">
            Three checks before you sign: is the builder licensed, is the home covered
            by the warranty, and does the contract say what you think it says.
          </p>
          <GuideMeta />
        </header>

        <section className="mb-12 rounded-2xl border border-[#42E5F7]/30 bg-[#0E144E]/70 p-6 sm:p-8">
          <h2 className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] mb-3">The short answer</h2>
          <p className="text-base leading-relaxed">
            Before you sign a pre-construction agreement, verify three things in
            writing. First, the builder is licensed by the Home Construction Regulatory
            Authority (HCRA) and the home is enrolled with Tarion — check both in the
            public Ontario Builder Directory. Second, understand what the warranty
            covers and what it does not. Third, read the agreement, the price list, and
            the deposit terms — and have a lawyer review them. Findle does not score
            builders; this guide tells you what to check and where to check it.
          </p>
        </section>

        <nav className="mb-16 rounded-2xl border border-[#263C6D] bg-[#0E144E]/70 p-6 sm:p-8 text-xs">
          <h2 className="text-xs uppercase tracking-[0.2em] text-[#D9D9D9] mb-4">On this page</h2>
          <ol className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[#FFFFFF]">
            <li><a href="#licence" className="hover:underline">1. Licence and Tarion enrolment</a></li>
            <li><a href="#warranty" className="hover:underline">2. What the warranty covers</a></li>
            <li><a href="#track" className="hover:underline">3. Track record</a></li>
            <li><a href="#documents" className="hover:underline">4. The documents</a></li>
            <li><a href="#redflags" className="hover:underline">5. Red flags</a></li>
            <li><a href="#example" className="hover:underline">6. Worked example — North Gate Trails</a></li>
            <li><a href="#projects" className="hover:underline">7. Projects to compare</a></li>
            <li><a href="#limits" className="hover:underline">8. Limitations &amp; what is unverified</a></li>
            <li><a href="#sources" className="hover:underline">9. Sources</a></li>
          </ol>
        </nav>

        <div className="space-y-16 text-[#D9D9D9] text-base leading-relaxed">
          <section id="licence">
            <h2 className={headingClass}>1. Licence and Tarion enrolment</h2>
            <p className="mb-4">
              In Ontario, builders and vendors of new homes must be licensed by the Home
              Construction Regulatory Authority (HCRA), and eligible new homes must be
              enrolled with Tarion for warranty coverage. Both are legal requirements,
              not optional credentials — and both are publicly searchable.
            </p>
            <p className="mb-4">
              Check the builder in the{' '}
              <a href={HCRA_DIRECTORY} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">
                Ontario Builder Directory (HCRA)
              </a>{' '}
              before you sign. Search by company name. The listing shows licence status,
              how long the builder has been licensed, the number of homes built, and —
              importantly — any conditions on the licence, disciplinary history, or
              convictions. It also shows chargeable conciliations and certain claims
              Tarion has paid.
            </p>
            <p className="mb-4">
              Confirm the entity matches. This is the step people miss: verify that the
              licensed company name matches the legal entity on your contract. The vendor
              named in the agreement — for example, Estates of Northgate Inc. on North
              Gate Trails, or Teston Homes Limited on UpTown Woodbridge — is the entity
              that matters, not the marketing name on the hoarding. Ask the builder for
              the licence number in writing; a licensed builder will provide it without
              hesitation.
            </p>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> the directory check takes minutes and costs
              nothing. Do it before the lawyer review, not after signing.
            </p>
          </section>

          <section id="warranty">
            <h2 className={headingClass}>2. What the warranty covers</h2>
            <p className="mb-4">
              Tarion administers Ontario&apos;s mandatory new-home warranty under the
              Ontario New Home Warranties Plan Act.{' '}
              <Cite href={SOURCES.tarion} label="Tarion" />
              {' '}Coverage runs in three windows from the possession date: one year for
              defects in workmanship and materials and Building Code compliance; two
              years for water penetration, electrical, plumbing and heating systems, and
              exterior cladding; and seven years for major structural defects.
            </p>
            <p className="mb-4">
              Before possession, the warranty also backs deposit protection and delayed
              closing or occupancy compensation. The deposit-protection limits and the
              compensation amounts depend on the home type, the price, and the date the
              agreement was signed — this guide does not state dollar figures for them,
              because the published figures differ by source and by agreement date.
              Confirm the current limits with Tarion for your purchase.
            </p>
            <p className="mb-4">
              One step buyers miss: since April 1, 2026, buyers of new freehold homes
              are expected to notify Tarion of their purchase within 45 days of signing
              the agreement to qualify for the maximum deposit coverage. Registration
              uses the Home ID on the Warranty Information Sheet attached to your
              agreement. The rule changed in 2026 and parts of it are being phased in —
              confirm the current requirement with Tarion and your lawyer, and do not
              skip the notice step.
            </p>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> the warranty is statutory, but it is not
              automatic in every detail. Enrolment, notice, and claim deadlines all have
              conditions — read them.
            </p>
          </section>

          <section id="track">
            <h2 className={headingClass}>3. Track record</h2>
            <p className="mb-4">
              A builder&apos;s history is public in the same directory: how long they have
              been licensed, how many homes they have built, and whether Tarion has paid
              claims or recorded chargeable conciliations against them. A chargeable
              conciliation means the builder and a homeowner disagreed about whether an
              item was covered, Tarion inspected it, and the item was found to be
              covered. A pattern of them is information, not a verdict — ask the builder
              about it.
            </p>
            <p className="mb-4">
              Years in business and homes built are the simplest track-record facts, and
              builders state them themselves. Lakeview Homes, the builder of North Gate
              Trails, cites 40+ years and 15,000+ homes. Fieldgate Homes, the builder of
              UpTown Woodbridge, cites 70+ years. Those figures are the builder&apos;s
              own claims, verified only as stated on their materials — treat them as a
              starting point, and cross-check them against the directory and the
              builder&apos;s completed communities.
            </p>
            <p className="mb-4">
              Also check the builder&apos;s completed projects in person where you can.
              A finished community shows the build quality, the landscaping, and whether
              the promised amenities exist — none of which a rendering can prove.
            </p>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> Findle does not rate builders and this guide
              does not score them. The directory, the warranty record, and the finished
              communities are the evidence — weigh them yourself.
            </p>
          </section>

          <section id="documents">
            <h2 className={headingClass}>4. The documents</h2>
            <p className="mb-4">
              Before signing, you should have in hand: the Agreement of Purchase and Sale
              (APS); the builder&apos;s price list for your unit type, with the price
              basis stated (net of HST rebate, incl. HST, or excl. HST); the floor plans;
              and, for a condo, the disclosure statement and the Condominium Buyer&apos;s
              Guide. The APS is the contract — the price list and the sales brochure are
              not.
            </p>
            <p className="mb-4">
              Check the deposit terms in the APS: the amounts, the dates, and the payee.
              Deposit cheques are typically made out to the builder&apos;s lawyer in
              trust — for example, Estates of Northgate Inc. on North Gate Trails,
              Teston Homes Limited on UpTown Woodbridge, and Chaitons LLP, In Trust on
              Meadowvale Brooks. If the payee is the builder directly rather than a
              lawyer or trustee in trust, ask your lawyer about it before you sign.
            </p>
            <p className="mb-4">
              Check what is missing, too. Assignment terms, development-charge treatment,
              and occupancy dates were unpublished for most of the 20 projects Findle
              verified in November 2026. A term that is not in the APS is not a promise
              — treat it as an open question for your lawyer, not as a yes.
            </p>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> the documents you have before signing are
              the whole deal. If a term matters to you and it is not written down, it
              does not exist yet.
            </p>
          </section>

          <section id="redflags">
            <h2 className={headingClass}>5. Red flags</h2>
            <ul className="list-disc pl-6 space-y-2 mb-4">
              <li>
                <strong>Not licensed, or not enrolled with Tarion.</strong> Check the
                directory. A builder who is vague about Tarion or the HCRA is a serious
                red flag.
              </li>
              <li>
                <strong>The licensed entity does not match the contract.</strong> If the
                vendor on the APS is a different company from the licensed builder, ask
                why — in writing.
              </li>
              <li>
                <strong>Deposits payable to the builder directly</strong> rather than to a
                lawyer or trustee in trust.
              </li>
              <li>
                <strong>No written price list</strong> for your unit type, or a price
                quoted without a stated basis (net / incl. / excl. HST).
              </li>
              <li>
                <strong>Pressure to sign without a lawyer review</strong>, or a cooling-off
                claim for a freehold home. {COOLING_OFF_CONDO}{' '}
                {COOLING_OFF_FREEHOLD_FROM_2028}{' '}
                <Cite href={SOURCES.condoAct} label="Condominium Act, 1998, s. 73" />{' '}
                <Cite href={SOURCES.hcraDirectives} label="HCRA Directives & Advisories" />
              </li>
              <li>
                <strong>Key terms missing from the APS</strong> — assignment, development
                charges, occupancy dates — with only verbal assurances to fill the gap.
              </li>
            </ul>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> any one of these is a reason to pause and ask
              your lawyer. Two or more is a reason to walk away until they are answered.
            </p>
          </section>

          <section id="example">
            <h2 className={headingClass}>6. Worked example — North Gate Trails</h2>
            <div className={`${panelClass} mb-6`}>
              <h3 className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] mb-3">
                Worked example — North Gate Trails, Ajax (real listing, verified Nov 3, 2026)
              </h3>
              <p className="text-sm mb-4">
                <ProjectLink project="northGateTrails" /> (Lakeview Homes) — freehold towns
                from $559,990 and detached from $799,990, net of HST. What due diligence
                looks like on a real project:
              </p>
              <ul className="text-sm list-disc pl-6 space-y-2 mb-4">
                <li>
                  <strong>Licence and entity:</strong> vendor Estates of Northgate Inc.;
                  builder Lakeview Homes, citing 40+ years and 15,000+ homes. Confirm both
                  in the Ontario Builder Directory and confirm the vendor entity matches
                  the APS.
                </li>
                <li>
                  <strong>Documents verified:</strong> builder price lists dated November 3,
                  2026 for all six collections; deposit payee Estates of Northgate Inc.;
                  capped closing costs $7,000+HST (back-to-back towns) / $8,000+HST
                  (towns) / $8,500+HST (detached) in the builder&apos;s FAQ; tentative
                  closings from October 2027.
                </li>
                <li>
                  <strong>Still unpublished:</strong> assignment terms — not in the FAQ or
                  the price lists. A buyer who wants to assign would have to ask the
                  builder, and the answer is not on file.
                </li>
                <li>
                  <strong>Price basis:</strong> all prices net of HST for qualifying
                  purchasers. The enhanced HST relief is already reflected — never add a
                  further rebate on top.
                </li>
              </ul>
              <p className="text-sm">
                The point of the example is not that North Gate Trails passes or fails —
                it is that due diligence is a checklist with answers, not a feeling. The
                verified items are on file; the unpublished item is named, not assumed.
              </p>
            </div>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> run the same checklist on every project, and
              write down what is verified and what is unpublished. The gaps are where the
              risk sits.
            </p>
          </section>

          <section id="projects">
            <h2 className={headingClass}>7. Projects to compare</h2>
            <p className="mb-4">
              Real listings with verified documents, as checked November 5–6, 2026.
              Prices change — confirm with the builder before relying on them.
            </p>
            <ul className="space-y-3 text-sm">
              <li>
                <ProjectLink project="northGateTrails" /> — Lakeview Homes (40+ years);
                price lists dated Nov 3, 2026; payee Estates of Northgate Inc.; capped
                closing costs.
              </li>
              <li>
                <ProjectLink project="uptownWoodbridge" /> — Fieldgate Homes (70+ years);
                price list Oct 28, 2026; payee Teston Homes Limited; standard and
                accelerated deposit schedules.
              </li>
              <li>
                <ProjectLink project="fiveOaks" /> — Caivan; grand-opening price package
                Oct 2026; payee Caivan (Lions Valley) Inc.; grand-opening bonuses expired
                Oct 25, 2026.
              </li>
              <li>
                <ProjectLink project="derryLane" /> — Ballymore; portal price lists Oct 13,
                2026; payee Ballymore (Uptown Meadowvale) Corp.; $150/mo POTL (towns).
              </li>
            </ul>
          </section>

          <section id="limits">
            <h2 className={headingClass}>8. Limitations &amp; what is unverified</h2>
            <ul className="list-disc pl-6 space-y-2 text-sm">
              <li>
                <strong>Findle does not rate or score builders.</strong> This guide gives
                you the checks; it does not give a verdict on any builder.
              </li>
              <li>
                <strong>Deposit-protection limits and delayed-closing compensation
                figures are not stated here.</strong> Published figures differ by source,
                home type, price, and agreement date. Confirm the current figures with
                Tarion for your purchase.
              </li>
              <li>
                <strong>The 45-day freehold notice rule</strong> changed in 2026 and parts
                are being phased in. This guide describes the step; confirm the current
                requirement with Tarion and your lawyer.
              </li>
              <li>
                <strong>A January 1, 2028 freehold cooling-off start date</strong> —{' '}
                {COOLING_OFF_FREEHOLD_FROM_2028} An
                earlier 2027 start date was reported in secondary sources before HCRA revised
                the implementation date. Do not state the 2027 date as fact.{' '}
                <Cite href={SOURCES.hcraDirectives} label="HCRA Directives & Advisories" />{' '}
                <Cite href={SOURCES.oReg290} label="O. Reg. 290/26" />
              </li>
              <li>
                <strong>Builder track-record figures</strong> (years in business, homes
                built) are the builders&apos; own claims as stated on their materials.
                Cross-check them in the directory.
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
                <span className="text-[#9A9CA8]"> — administrator of the Ontario New Home Warranties Plan Act; 1/2/7-year warranty; deposit protection and delayed-closing framework.</span>
              </li>
              <li>
                <a href={HCRA_DIRECTORY} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">Ontario Builder Directory (HCRA)</a>
                <span className="text-[#9A9CA8]"> — public directory of licensed builders and vendors; licence status, history, chargeable conciliations, claims.</span>
              </li>
              <li>
                <a href={SOURCES.condoAct} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">Condominium Act, 1998 (Ontario)</a>
                <span className="text-[#9A9CA8]"> — s. 73 rescission (condo-only).</span>
              </li>
              <li>
                <span className="font-semibold text-[#FFFFFF]">Findle F02 verification log (Nov 5–6, 2026)</span>
                <span className="text-[#9A9CA8]"> — North Gate Trails, UpTown Woodbridge, Five Oaks, and Derry Lane price lists, payees, and capped closing costs verified against builder documents dated Oct 13 – Nov 3, 2026.</span>
              </li>
              <li>
                <span className="font-semibold text-[#FFFFFF]">Findle F03 source map (Nov 5, 2026)</span>
                <span className="text-[#9A9CA8]"> — Tarion as administrator of the Ontario New Home Warranties Plan Act (G-09); cooling-off scope (G-06).</span>
              </li>
            </ul>
            <p className="mt-6 text-xs text-[#9A9CA8] leading-relaxed">
              Related Findle reading:{' '}
              <Link href="/learn/pre-construction-buying-process-ontario" className="font-semibold text-[#FFFFFF] underline">The pre-construction buying process in Ontario</Link>
              {' '}·{' '}
              <Link href="/learn/pre-construction-delays-checklist" className="font-semibold text-[#FFFFFF] underline">Pre-construction delays — what to do when closing slips</Link>
              {' '}·{' '}
              <Link href="/learn/assignment-sales-ontario" className="font-semibold text-[#FFFFFF] underline">Assignment sales in Ontario</Link>
            </p>
          </section>
        </div>

        <div className="mt-16">
          <GuideNextStep />
        </div>

        <p className="mt-10 text-xs text-[#9A9CA8] leading-relaxed">
          This guide is educational and is not legal advice. Speak with a real-estate
          lawyer before signing an agreement. Figures checked November 6, 2026.
        </p>
      </div>
      <Footer />
    </main>
  );
}
