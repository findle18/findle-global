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
import {
  COOLING_OFF_CONDO,
  COOLING_OFF_FREEHOLD_FROM_2028,
  COOLING_OFF_FREEHOLD_TODAY,
} from '../../../lib/cooling-off';

// Draft guide — legal/financial content pending qualified review.
// Index,follow (Sam, Dec 21, 2026 — index everything) with self-canonical.
export const metadata: Metadata = {
  title: 'Freehold vs. Condo Townhouse in Ontario | Findle',
  description:
    'What freehold and condo ownership actually mean in Ontario: who owns what, monthly fees, who maintains what, and why the cooling-off rule is condo-only.',
  openGraph: { images: [{ url: '/og-share.jpg', width: 1200, height: 630, alt: 'Findle Learn' }] },
  alternates: { canonical: 'https://www.findle.global/learn/freehold-vs-condo-townhouse' },
};

export default function FreeholdVsCondoGuidePage() {
  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF] font-sans selection:bg-[#151C67]/30">
        <LearnSchema title={'Freehold vs. Condo Townhouse in Ontario | Findle'} description={'What freehold and condo ownership actually mean in Ontario: who owns what, monthly fees, who maintains what, and why the cooling-off rule is condo-only.'} path={'/learn/freehold-vs-condo-townhouse'} />
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <DraftNotice />

        <header className="mb-12 border-b border-[#263C6D] pb-8">
          <p className="text-[10px] tracking-[0.3em] uppercase text-[#FFFFFF] mb-4">Findle Learn · Ownership</p>
          <h1 className="text-3xl sm:text-5xl font-black uppercase tracking-[-0.03em] leading-tight">
            Freehold vs. condo townhouse
          </h1>
          <p className="mt-4 text-base sm:text-lg text-[#D9D9D9] leading-relaxed">
            Two townhouses can look identical from the street and work completely
            differently as purchases. The difference is not the building — it is what you
            own, what you pay every month, and who fixes what.
          </p>
          <GuideMeta />
        </header>

        <section className="mb-12 rounded-2xl border border-[#42E5F7]/30 bg-[#0E144E]/70 p-6 sm:p-8">
          <h2 className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] mb-3">The short answer</h2>
          <p className="text-base leading-relaxed">
            Freehold means you own the lot and the building: no monthly fee to a
            condominium corporation, and all maintenance is yours. Condo means you own a
            unit plus a share of the common elements, and a corporation — run by a board
            elected by owners — maintains the shared parts and collects a monthly fee to
            pay for them, including a reserve fund.{' '}
            <Cite href={SOURCES.condoAct} label="Condominium Act, 1998" />
            {' '}Neither is better in general. The right choice depends on how much
            maintenance you want to do yourself, how much monthly cost you will accept,
            and what the specific project charges.
          </p>
        </section>

        <nav className="mb-16 rounded-2xl border border-[#263C6D] bg-[#0E144E]/70 p-6 sm:p-8 text-xs">
          <h2 className="text-xs uppercase tracking-[0.2em] text-[#D9D9D9] mb-4">On this page</h2>
          <ol className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[#FFFFFF]">
            <li><a href="#meaning" className="hover:underline">1. What the words mean</a></li>
            <li><a href="#compare" className="hover:underline">2. Side by side</a></li>
            <li><a href="#fees" className="hover:underline">3. Monthly fees, honestly</a></li>
            <li><a href="#maintenance" className="hover:underline">4. Who maintains what</a></li>
            <li><a href="#cooling-off" className="hover:underline">5. Cooling-off: condo-only</a></li>
            <li><a href="#occupancy" className="hover:underline">6. Interim occupancy: condo-only</a></li>
            <li><a href="#example" className="hover:underline">7. Worked example — two real towns</a></li>
            <li><a href="#tradeoffs" className="hover:underline">8. Trade-offs</a></li>
            <li><a href="#projects" className="hover:underline">9. Projects to compare</a></li>
            <li><a href="#limits" className="hover:underline">10. Limitations &amp; what is unverified</a></li>
            <li><a href="#sources" className="hover:underline">11. Sources</a></li>
          </ol>
        </nav>

        <div className="space-y-16 text-[#D9D9D9] text-base leading-relaxed">
          <section id="meaning">
            <h2 className={headingClass}>1. What the words mean</h2>
            <p className="mb-4">
              <strong className="text-[#FFFFFF]">Freehold.</strong> You own the land and
              the building on it, outright. There is no condominium corporation, no
              declaration, and no monthly fee to a corporation. Your costs are your own:
              property tax, insurance, utilities, and every repair.
            </p>
            <p className="mb-4">
              <strong className="text-[#FFFFFF]">Condo.</strong> You own your unit, and a
              share of the common elements — the land, structure, hallways, roof, and
              shared systems — together with the other owners, through a condominium
              corporation. The corporation is governed by a declaration and by-laws and
              run by a board of directors elected by owners. It maintains the common
              elements, holds a reserve fund for major repairs, and collects a monthly
              fee from every unit.{' '}
              <Cite href={SOURCES.condoAct} label="Condominium Act, 1998, ss. 84–94" />
            </p>
            <p className="mb-4">
              <strong className="text-[#FFFFFF]">POTL (parcel of tied land).</strong> A
              middle case that confuses buyers: the home itself is freehold, but the lot
              is tied to a common-elements condominium corporation, so you pay a monthly
              fee for the shared elements (typically roads and shared services) without
              paying a condo fee on the unit itself. The structure is set out in the
              common-elements condominium provisions of the Act.{' '}
              <Cite href={SOURCES.condoAct} label="Condominium Act, 1998, Part X" />
            </p>
            <p className="mb-4">
              A townhouse can be any of the three. &ldquo;Townhouse&rdquo; describes the
              shape of the home; freehold, condo, and POTL describe who owns what. Always
              ask which one a listing is — the marketing rarely says it clearly.
            </p>
          </section>

          <section id="compare">
            <h2 className={headingClass}>2. Side by side</h2>
            <div className="overflow-x-auto mb-6">
              <table className="w-full text-left text-sm border-collapse border border-[#263C6D]">
                <thead>
                  <tr className="bg-[#0E144E] text-[#FFFFFF] text-xs">
                    <th className="border border-[#263C6D] p-3">Factor</th>
                    <th className="border border-[#263C6D] p-3">Freehold</th>
                    <th className="border border-[#263C6D] p-3">Condo</th>
                    <th className="border border-[#263C6D] p-3">POTL town</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#263C6D]">
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">What you own</td>
                    <td className="border border-[#263C6D] p-3">The lot and the building</td>
                    <td className="border border-[#263C6D] p-3">Your unit + a share of the common elements</td>
                    <td className="border border-[#263C6D] p-3">The home (freehold) on a lot tied to a common-elements condo</td>
                  </tr>
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Monthly fee to a corporation</td>
                    <td className="border border-[#263C6D] p-3">None</td>
                    <td className="border border-[#263C6D] p-3">Condo fee, set by the corporation budget</td>
                    <td className="border border-[#263C6D] p-3">POTL fee for shared elements (no unit condo fee)</td>
                  </tr>
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Exterior &amp; roof</td>
                    <td className="border border-[#263C6D] p-3">Yours to maintain and pay for</td>
                    <td className="border border-[#263C6D] p-3">Corporation maintains (common elements)</td>
                    <td className="border border-[#263C6D] p-3">Yours, except the shared elements the fee covers</td>
                  </tr>
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Rules you live under</td>
                    <td className="border border-[#263C6D] p-3">Municipal by-laws only</td>
                    <td className="border border-[#263C6D] p-3">Declaration, by-laws, and rules of the corporation</td>
                    <td className="border border-[#263C6D] p-3">Common-elements condo declaration, for the shared parts</td>
                  </tr>
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Cooling-off on a new purchase</td>
                    <td className="border border-[#263C6D] p-3">No statutory cooling-off until Jan 1, 2028 (see §5)</td>
                    <td className="border border-[#263C6D] p-3">10-day rescission right (see §5)</td>
                    <td className="border border-[#263C6D] p-3">No statutory cooling-off until Jan 1, 2028 (freehold home — see §5)</td>
                  </tr>
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Interim occupancy</td>
                    <td className="border border-[#263C6D] p-3">Does not apply — single closing</td>
                    <td className="border border-[#263C6D] p-3">Applies — occupancy fee, then final closing</td>
                    <td className="border border-[#263C6D] p-3">Does not apply — single closing</td>
                  </tr>
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Warranty</td>
                    <td className="border border-[#263C6D] p-3" colSpan={3}>
                      Tarion administers Ontario&apos;s mandatory new-home warranty for both freehold and condo new homes.{' '}
                      <Cite href={SOURCES.tarion} label="Tarion" />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section id="fees">
            <h2 className={headingClass}>3. Monthly fees, honestly</h2>
            <p className="mb-4">
              A condo fee pays for the common elements and the reserve fund — the money
              set aside for major repairs like a roof or elevator. The fee is set by the
              corporation&apos;s budget, and it can change. A fee that looks low on a new
              building can rise once the first reserve-fund study lands.{' '}
              <Cite href={SOURCES.condoAct} label="Condominium Act, 1998, ss. 93–94" />
            </p>
            <p className="mb-4">
              A POTL fee is smaller but not zero. The one verified example on Findle is{' '}
              <ProjectLink project="derryLane" /> (Ballymore Homes, Mississauga): towns
              carry a <strong>$150 per month POTL fee</strong>, verified against the
              builder&apos;s October 13, 2026 portal price lists. That is $1,800 a year,
              on top of property tax, insurance, and utilities — and it is a fee, not a
              builder incentive.
            </p>
            <p className="mb-4">
              Freehold has no monthly fee to a corporation — but that does not mean no
              monthly cost. Property tax, insurance, and utilities apply to every home,
              and a freehold owner funds every repair out of pocket, including the big
              ones a condo reserve fund would cover. No condo fee amount is published for
              the condo projects in this guide: confirm the fee in the disclosure
              statement before you compare monthly costs.
            </p>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> compare total monthly carrying cost, not just
              the headline price. A cheaper condo with a high fee can cost more per month
              than a pricier freehold.
            </p>
          </section>

          <section id="maintenance">
            <h2 className={headingClass}>4. Who maintains what</h2>
            <p className="mb-4">
              <strong className="text-[#FFFFFF]">Freehold:</strong> everything is yours —
              roof, exterior, windows, driveway, landscaping, snow clearing, and every
              system inside. You choose the contractor and the timing, and you pay the
              bill.
            </p>
            <p className="mb-4">
              <strong className="text-[#FFFFFF]">Condo:</strong> you maintain the inside of
              your unit; the corporation maintains the common elements — structure, roof,
              hallways, elevators, shared systems — and enforces the declaration and
              rules. You give up some control over the exterior in exchange for not
              doing the work yourself.{' '}
              <Cite href={SOURCES.condoAct} label="Condominium Act, 1998, ss. 89–91" />
            </p>
            <p className="mb-4">
              <strong className="text-[#FFFFFF]">POTL:</strong> you maintain the home
              itself; the fee covers the shared elements only. Read the declaration to
              see exactly which parts are shared — &ldquo;shared&rdquo; usually means roads
              and services, not your roof.
            </p>
            <p className="mb-4">
              Insurance follows the same split, in general terms: a freehold owner insures
              the whole home, while a condo owner typically insures the unit&apos;s contents
              and improvements and the corporation insures the building. Confirm the exact
              split with your insurer and the corporation&apos;s insurance — do not assume
              it from this guide.
            </p>
          </section>

          <section id="cooling-off">
            <h2 className={headingClass}>5. Cooling-off: condo-only</h2>
            <p className="mb-4">
              {COOLING_OFF_CONDO}{' '}
              <Cite href={SOURCES.condoAct} label="Condominium Act, 1998, s. 73" />
            </p>
            <p className="mb-4">
              {COOLING_OFF_FREEHOLD_TODAY} That includes freehold townhouses and POTL towns. This is the single most common
              misunderstanding in the freehold-versus-condo choice, and the reason a
              lawyer should review the APS before you sign, not after.
            </p>
            <p className="mb-4">
              {COOLING_OFF_FREEHOLD_FROM_2028}{' '}
              <Cite href={SOURCES.hcraDirectives} label="HCRA Directives & Advisories" />{' '}
              <Cite href={SOURCES.oReg290} label="O. Reg. 290/26" />
            </p>
          </section>

          <section id="occupancy">
            <h2 className={headingClass}>6. Interim occupancy: condo-only</h2>
            <p className="mb-4">
              Interim occupancy exists only for condominiums. It is the phase between the
              unit being habitable and the condominium being registered: you may move in
              and pay the builder a monthly occupancy fee — interest on the unpaid
              balance, estimated property taxes, and projected condo fees — but you do not
              own the unit and pay no mortgage yet, because title has not transferred.{' '}
              <Cite href={SOURCES.condoAct} label="Condominium Act, 1998, ss. 80–81" />
            </p>
            <p className="mb-4">
              Freehold and POTL homes do not have interim occupancy. They close once:
              title transfers, your mortgage funds, and you pay land transfer tax and
              closing costs on the same day. That makes the freehold closing simpler to
              plan — but it also means there is no &ldquo;move in early and sort the
              mortgage later&rdquo; phase.
            </p>
          </section>

          <section id="example">
            <h2 className={headingClass}>7. Worked example — two real towns</h2>
            <p className="mb-4">
              Same buyer, same city, same month — two verified listings, two ownership
              structures. Prices as checked November 5–6, 2026; confirm with the builder
              before relying on them.
            </p>
            <div className={`${panelClass} mb-6`}>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse border border-[#263C6D]">
                  <thead>
                    <tr className="bg-[#0E144E] text-[#FFFFFF] text-xs">
                      <th className="border border-[#263C6D] p-3">Factor</th>
                      <th className="border border-[#263C6D] p-3">Derry Lane — POTL towns</th>
                      <th className="border border-[#263C6D] p-3">Five Oaks — freehold towns</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#263C6D]">
                    <tr>
                      <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Project</td>
                      <td className="border border-[#263C6D] p-3"><ProjectLink project="derryLane" /> — Ballymore Homes, Mississauga</td>
                      <td className="border border-[#263C6D] p-3"><ProjectLink project="fiveOaks" /> — Caivan, Oakville</td>
                    </tr>
                    <tr>
                      <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Price (net of HST rebate)</td>
                      <td className="border border-[#263C6D] p-3">Back-to-back towns $794,990–$829,990</td>
                      <td className="border border-[#263C6D] p-3">Freehold towns from $799,106</td>
                    </tr>
                    <tr>
                      <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Monthly fee to a corporation</td>
                      <td className="border border-[#263C6D] p-3">$150/mo POTL ($1,800/year)</td>
                      <td className="border border-[#263C6D] p-3">$0 — no corporation</td>
                    </tr>
                    <tr>
                      <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Deposits</td>
                      <td className="border border-[#263C6D] p-3">Towns 5 × $20,000 ($100,000) to 210 days</td>
                      <td className="border border-[#263C6D] p-3">Milestones not published — ask the sales centre</td>
                    </tr>
                    <tr>
                      <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Closing</td>
                      <td className="border border-[#263C6D] p-3">Towns July 2028; single closing</td>
                      <td className="border border-[#263C6D] p-3">Ashford towns Sept 2028; single closing</td>
                    </tr>
                    <tr>
                      <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Cooling-off</td>
                      <td className="border border-[#263C6D] p-3">None (freehold home)</td>
                      <td className="border border-[#263C6D] p-3">None (freehold home)</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="text-sm mt-4">
                The headline prices are within $5,000 of each other at the low end. The
                real difference is $1,800 a year in POTL fees at Derry Lane against $0 at
                Five Oaks — and who maintains the shared elements. Neither is the
                &ldquo;cheaper&rdquo; choice without knowing the rest of the carrying cost:
                property tax, insurance, and utilities differ by municipality and by home.
              </p>
            </div>
          </section>

          <section id="tradeoffs">
            <h2 className={headingClass}>8. Trade-offs</h2>
            <p className="mb-4">
              <strong className="text-[#FFFFFF]">Freehold fits</strong> if you want full
              control over the home and the lot, no monthly corporation fee, and no
              declaration telling you what you can change outside — and you are willing
              to maintain everything yourself and fund the big repairs.
            </p>
            <p className="mb-4">
              <strong className="text-[#FFFFFF]">Condo fits</strong> if you would rather
              pay a monthly fee than maintain the exterior, roof, and shared systems
              yourself — and you accept the corporation&apos;s rules, the fee, and the
              10-day rescission window as the trade for that.
            </p>
            <p className="mb-4">
              <strong className="text-[#FFFFFF]">POTL fits</strong> if you want a freehold
              home but are comfortable with a small monthly fee for shared roads and
              services. Read the declaration first: the fee buys shared elements, not
              maintenance of your home.
            </p>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> &ldquo;best&rdquo; depends on the buyer, not
              the building. Compare the same buyer&apos;s total monthly cost and
              maintenance appetite — not the headline price alone.
            </p>
          </section>

          <section id="projects">
            <h2 className={headingClass}>9. Projects to compare</h2>
            <p className="mb-4">
              Real listings, ownership as verified November 5–6, 2026.
            </p>
            <ul className="space-y-3 text-sm">
              <li>
                <ProjectLink project="derryLane" /> — POTL towns, $150/mo fee, net from
                $794,990. The verified POTL example.
              </li>
              <li>
                <ProjectLink project="fiveOaks" /> — freehold towns from $799,106 (net of HST
                rebate); singles from $1,549,990.
              </li>
              <li>
                <ProjectLink project="northGateTrails" /> — all freehold, towns from $559,990
                and detached from $799,990 (net of HST).
              </li>
              <li>
                <ProjectLink project="condos360" /> — condo in Wateridge Village, Ottawa
                (Mattamy Homes); pricing TBA.
              </li>
              <li>
                <ProjectLink project="ogUrbanTowns" /> — condo towns from $399,990; occupancy
                April 2028; 10% deposit within 180 days.
              </li>
            </ul>
          </section>

          <section id="limits">
            <h2 className={headingClass}>10. Limitations &amp; what is unverified</h2>
            <ul className="list-disc pl-6 space-y-2 text-sm">
              <li>
                <strong>No condo fee amount is published</strong> for the condo projects in
                this guide. Monthly condo fees vary by project and are set in the
                corporation&apos;s budget — confirm the fee in the disclosure statement.
              </li>
              <li>
                <strong>The Derry Lane $150/mo POTL fee</strong> is the only verified
                monthly-fee figure used here (builder price lists, Oct 13, 2026). It is an
                example, not a typical fee.
              </li>
              <li>
                <strong>Assignment terms</strong> were unpublished for 8 of the 20 projects
                Findle verified in November 2026. This guide does not state assignment
                rules; ask your lawyer what your APS allows.
              </li>
              <li>
                <strong>Insurance splits</strong> in §4 are general descriptions. Confirm the
                exact split between your policy and the corporation&apos;s policy with your
                insurer.
              </li>
              <li>
                <strong>Development-charge treatment</strong> was unpublished for several
                verified projects. It is not stated in this guide.
              </li>
              <li>
                This guide covers Ontario only. It is educational and is not mortgage, tax,
                or legal advice.
              </li>
            </ul>
          </section>

          <section id="sources" className="border-t border-[#263C6D] pt-8 text-sm">
            <h2 className="text-xl font-bold uppercase tracking-tight text-[#FFFFFF] mb-4">Sources</h2>
            <ul className="space-y-2">
              <li>
                <a href={SOURCES.condoAct} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">Condominium Act, 1998 (Ontario)</a>
                <span className="text-[#9A9CA8]"> — s. 73 rescission (condo-only); ss. 80–81 interim occupancy; ss. 84–94 common expenses and reserve fund; ss. 89–91 maintenance; Part X common-elements condominium corporations.</span>
              </li>
              <li>
                <a href={SOURCES.tarion} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">Tarion</a>
                <span className="text-[#9A9CA8]"> — Ontario&apos;s new-home warranty administrator (freehold and condo).</span>
              </li>
              <li>
                <span className="font-semibold text-[#FFFFFF]">Findle F02 verification log (Nov 5–6, 2026)</span>
                <span className="text-[#9A9CA8]"> — Derry Lane $150/mo POTL, deposits, and closings verified against Ballymore portal price lists (Oct 13, 2026); Five Oaks prices and closings verified against Caivan portal documents (Oct 2026).</span>
              </li>
            </ul>
            <p className="mt-6 text-xs text-[#9A9CA8] leading-relaxed">
              Related Findle reading:{' '}
              <Link href="/learn/pre-construction-buying-process-ontario" className="font-semibold text-[#FFFFFF] underline">The pre-construction buying process in Ontario</Link>
              {' '}·{' '}
              <Link href="/guide" className="font-semibold text-[#FFFFFF] underline">Pre-Construction Buyer Guide (2026)</Link>
              {' '}·{' '}
              <Link href="/blogs/how-to-qualify-for-a-preconstruction-property-loan-in-canada-2026" className="font-semibold text-[#FFFFFF] underline">How to Qualify for a Preconstruction Property Loan</Link>
            </p>
          </section>
        </div>

        <div className="mt-16">
          <GuideNextStep>
            <p className="leading-relaxed text-white/90">
              Compare a freehold and a condo town side by side with real numbers: open{' '}
              <ProjectLink project="derryLane">Derry Lane</ProjectLink>
              {' '}and{' '}
              <ProjectLink project="fiveOaks">Five Oaks</ProjectLink>
              {', '}then{' '}
              <Link href="/talk-to-sam" className="font-semibold text-white underline decoration-[#42E5F7] decoration-2 underline-offset-2">
                talk to a Findle Expert
              </Link>{' '}
              about which ownership structure fits your budget and your appetite for maintenance.
            </p>
          </GuideNextStep>
        </div>

        <p className="mt-10 text-xs text-[#9A9CA8] leading-relaxed">
          This guide is educational and is not mortgage, tax, or legal advice. Speak with a
          licensed mortgage professional and a real-estate lawyer before making decisions.
          Figures checked November 6, 2026.
        </p>
      </div>
      <Footer />
    </main>
  );
}
