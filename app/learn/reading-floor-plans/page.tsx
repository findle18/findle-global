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

// Draft guide — legal content pending qualified review.
// Index,follow (Sam, Dec 21, 2026 — index everything) with self-canonical.
export const metadata: Metadata = {
  title: 'Reading Floor Plans: What the Plan Tells You (and What It Does Not) | Findle',
  description:
    'How to read a pre-construction floor plan: dimensions and what "approx." means, ceiling heights, what is included vs an upgrade, and what the rendering does not show.',
  openGraph: { images: [{ url: '/og-share.jpg', width: 1200, height: 630, alt: 'Findle Learn' }] },
  alternates: { canonical: 'https://www.findle.global/learn/reading-floor-plans' },
};

export default function ReadingFloorPlansGuidePage() {
  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF] font-sans selection:bg-[#151C67]/30">
        <LearnSchema title={'Reading Floor Plans: What the Plan Tells You (and What It Does Not) | Findle'} description={'How to read a pre-construction floor plan: dimensions and what "approx." means, ceiling heights, what is included vs an upgrade, and what the rendering does not show.'} path={'/learn/reading-floor-plans'} />
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <DraftNotice note="This guide explains how to read floor plans. It has not yet been reviewed by a qualified professional (real-estate lawyer). It is published for review only. Do not rely on it for a purchase decision — the agreement governs, and measurement methods must be confirmed with the builder and your lawyer." />

        <header className="mb-12 border-b border-[#263C6D] pb-8">
          <p className="text-[10px] tracking-[0.3em] uppercase text-[#FFFFFF] mb-4">Findle Learn · Reading floor plans</p>
          <h1 className="text-3xl sm:text-5xl font-black uppercase tracking-[-0.03em] leading-tight">
            Reading floor plans
          </h1>
          <p className="mt-4 text-base sm:text-lg text-[#D9D9D9] leading-relaxed">
            A floor plan is a sales document. The agreement governs. Learn to read the
            dimensions, the inclusions, and — most importantly — what is missing.
          </p>
          <GuideMeta />
        </header>

        <section className="mb-12 rounded-2xl border border-[#42E5F7]/30 bg-[#0E144E]/70 p-6 sm:p-8">
          <h2 className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] mb-3">The short answer</h2>
          <p className="text-base leading-relaxed">
            Read a floor plan in three passes. First, the numbers: bedrooms, bathrooms,
            and the square footage — and whether that figure is the unit&apos;s area or
            a range across models. Second, the inclusions: what is standard and what is
            an upgrade, and what the price list says is included. Third, what is not
            there: ceiling heights, exact finishes, furniture to scale, the lot, and
            the neighbours. If a number matters to you and it is not on the plan, ask
            the builder for it in writing — and ask your lawyer which figure the
            agreement relies on.
          </p>
        </section>

        <nav className="mb-16 rounded-2xl border border-[#263C6D] bg-[#0E144E]/70 p-6 sm:p-8 text-xs">
          <h2 className="text-xs uppercase tracking-[0.2em] text-[#D9D9D9] mb-4">On this page</h2>
          <ol className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[#FFFFFF]">
            <li><a href="#dimensions" className="hover:underline">1. Dimensions and &ldquo;approx.&rdquo;</a></li>
            <li><a href="#layout" className="hover:underline">2. Beds, baths, and layout</a></li>
            <li><a href="#ceilings" className="hover:underline">3. Ceiling heights and windows</a></li>
            <li><a href="#included" className="hover:underline">4. Included vs upgrade</a></li>
            <li><a href="#rendering" className="hover:underline">5. What the rendering does not show</a></li>
            <li><a href="#example" className="hover:underline">6. Worked example — Derry Lane</a></li>
            <li><a href="#projects" className="hover:underline">7. Projects to compare</a></li>
            <li><a href="#limits" className="hover:underline">8. Limitations &amp; what is unverified</a></li>
            <li><a href="#sources" className="hover:underline">9. Sources</a></li>
          </ol>
        </nav>

        <div className="space-y-16 text-[#D9D9D9] text-base leading-relaxed">
          <section id="dimensions">
            <h2 className={headingClass}>1. Dimensions and &ldquo;approx.&rdquo;</h2>
            <p className="mb-4">
              Square footage on a floor plan is approximate. The figure on the plan is
              the builder&apos;s measurement, and builders measure differently — the
              area may or may not include the garage, the basement, or exterior walls,
              and the method is not always stated on the plan itself.
            </p>
            <p className="mb-4">
              The other trap is the range. A listing that says &ldquo;1,630–2,274 sq
              ft&rdquo; is describing every model in a collection, not the unit you are
              buying. The smallest model and the largest model can be a thousand square
              feet apart. Ask for the area of your specific model and lot — and ask
              which figure the agreement uses, because the agreement is what governs.
            </p>
            <p className="mb-4">
              Room dimensions work the same way. A bedroom shown as 11&apos; × 12&apos;
              is approximate, and the plan does not show where the closet, the door
              swing, or the window eats into the usable space. Measure the rooms that
              matter to you against furniture you actually own, not against the
              furniture drawn on the plan.
            </p>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> &ldquo;approx.&rdquo; means the number is
              not contractual. The agreement&apos;s figure is the one that counts — ask
              your lawyer which measurement method it relies on.
            </p>
          </section>

          <section id="layout">
            <h2 className={headingClass}>2. Beds, baths, and layout</h2>
            <p className="mb-4">
              Start with the counts: bedrooms, bathrooms, and storeys. Then look at how
              the rooms connect. A three-bedroom plan with the primary bedroom on a
              different floor from the other bedrooms lives differently from one with
              all bedrooms together. A stacked townhouse with bedrooms on two floors is
              not the same home as a three-storey town with bedrooms on one.
            </p>
            <p className="mb-4">
              Check the practical rooms, not just the headline ones: where the laundry
              is, whether there is a main-floor powder room, whether the kitchen opens
              to the living space or closes off from it, and where the entrance lands.
              These are the details that decide whether a plan works day to day — and
              they are the details renderings gloss over.
            </p>
            <p className="mb-4">
              Verified ranges from Findle&apos;s November 2026 checks: North Gate Trails
              runs 3–5 bedrooms across its towns and detached homes; Derry Lane
              back-to-back towns are 2–3 bedrooms; Avenue Towns in Markham are 2- and
              3-bedroom stacked towns; UpTown Woodbridge runs 3–5 bedrooms across its
              collections. A range is not a model — confirm the count for your unit.
            </p>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> count the rooms, then trace the routes
              between them. The plan&apos;s flow is the part you will live with.
            </p>
          </section>

          <section id="ceilings">
            <h2 className={headingClass}>3. Ceiling heights and windows</h2>
            <p className="mb-4">
              Ceiling height is often stated on the plan or the price list — and often
              not. If it is not stated, ask. A 9-foot main floor and an 8-foot main
              floor are different rooms, and the difference does not show on a
              two-dimensional plan.
            </p>
            <p className="mb-4">
              Windows are drawn as gaps in the wall, not as light. A rendering shows a
              bright room; the plan shows where the glass is. Check the window sizes and
              positions against the lot: a large window facing a neighbour&apos;s wall is
              not the same as one facing a park, and the plan will not tell you which
              one your unit gets.
            </p>
            <p className="mb-4">
              Ceiling heights were not published for the verified projects in this
              guide&apos;s examples. That is itself the lesson: if the height matters to
              you, get it in writing from the builder before you sign — do not assume it
              from a rendering.
            </p>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> height and light are not on the plan unless
              the builder put them there. Ask, and get the answer in writing.
            </p>
          </section>

          <section id="included">
            <h2 className={headingClass}>4. Included vs upgrade</h2>
            <p className="mb-4">
              The floor plan shows the layout. The price list and the features sheet show
              what is included. The two documents answer different questions, and the
              gap between them is where upgrade costs hide.
            </p>
            <p className="mb-4">
              Verified inclusions from Findle&apos;s November 2026 checks: North Gate
              Trails includes a 5-appliance package, oak staircase, air conditioning,
              tall kitchen cabinets, and quartz or granite counters, plus $5,000 in
              design dollars on towns and $10,000–$15,000 in decor dollars on detached
              homes. UpTown Woodbridge offers a $5,000 Decor Centre credit for an
              accelerated deposit schedule, and a further $5,000 credit for an additional
              $50,000 deposit within 60 days. Abacot Hill includes $20,000–$50,000 in
              decor dollars by collection. What is standard and what is an upgrade varies
              by builder and by collection — read the features sheet for your unit, not
              the marketing brochure for the community.
            </p>
            <p className="mb-4">
              Decor dollars and design dollars are credits at the builder&apos;s design
              centre, not cash. Ask what they cover, what they do not cover, and what
              happens to any unused balance.
            </p>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> the plan shows the rooms. The features sheet
              shows what is in them. Read both, and price the upgrades before you sign.
            </p>
          </section>

          <section id="rendering">
            <h2 className={headingClass}>5. What the rendering does not show</h2>
            <ul className="list-disc pl-6 space-y-2 mb-4">
              <li>
                <strong>Furniture to scale.</strong> Renderings use small furniture and
                wide angles. Measure your own furniture against the room dimensions.
              </li>
              <li>
                <strong>Finishes.</strong> The counters, floors, and fixtures in a
                rendering are often upgrades. The standard finishes are on the features
                sheet.
              </li>
              <li>
                <strong>The lot.</strong> Grading, drainage, the driveway, and the
                distance to the street are not on the floor plan. Ask for the site plan
                and the lot grading.
              </li>
              <li>
                <strong>The neighbours.</strong> What is built — or planned — next door,
                behind, and across the street. The rendering shows your home in
                isolation; the community is not isolated.
              </li>
              <li>
                <strong>Exact unit position.</strong> In a stacked town or condo, the
                floor plan may not show whether your unit faces the street, the courtyard,
                or the parking. Ask for the unit&apos;s orientation and floor.
              </li>
            </ul>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> a rendering is a promise of a feeling, not a
              specification. The specification is in the plan, the features sheet, and
              the agreement.
            </p>
          </section>

          <section id="example">
            <h2 className={headingClass}>6. Worked example — Derry Lane</h2>
            <div className={`${panelClass} mb-6`}>
              <h3 className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] mb-3">
                Worked example — Derry Lane, Mississauga (real listing, verified Oct 13, 2026)
              </h3>
              <p className="text-sm mb-4">
                <ProjectLink project="derryLane" /> (Ballymore) — back-to-back towns net{' '}
                <strong>$794,990–$829,990</strong>; street towns net $904,990–$1,009,990;
                semis net $1,049,990–$1,059,990; 30&apos; detached net $1,249,990–$1,289,990.
                Sizes run <strong>1,630–2,274 sq ft</strong> across the project (smallest:
                back-to-back towns at 1,630; largest: street towns at 2,274). Back-to-back
                towns are 2–3 bedrooms; street, rear-lane, semis, and detached are 3
                bedrooms. Towns carry a $150/mo POTL fee. Closings: towns July 2028,
                semis/detached fall 2027.
              </p>
              <p className="text-sm mb-4">
                What the numbers tell you: the 1,630 sq ft figure belongs to the smallest
                back-to-back town, and the 2,274 sq ft figure belongs to the largest
                street town. A buyer looking at a back-to-back town is buying at the
                bottom of that range, not the middle. The 2–3 bedroom range on the
                back-to-back towns means some models have two bedrooms and some have
                three — confirm which one your unit is.
              </p>
              <p className="text-sm">
                What is NOT published for Derry Lane: the exact square footage of a
                specific unit, ceiling heights, and the included finishes beyond the
                verified price list. A buyer who wants those numbers must ask the builder
                — and get the answers in writing before signing.
              </p>
            </div>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> the listing gives you the range. The plan
              for your unit gives you the number. Do not buy the range.
            </p>
          </section>

          <section id="projects">
            <h2 className={headingClass}>7. Projects to compare</h2>
            <p className="mb-4">
              Real listings with verified size and bedroom ranges, as checked November
              5–6, 2026. Prices change — confirm with the builder before relying on them.
            </p>
            <ul className="space-y-3 text-sm">
              <li>
                <ProjectLink project="derryLane" /> — 1,630–2,274 sq ft; 2–3 bedrooms;
                towns from $794,990 net. The worked example in §6.
              </li>
              <li>
                <ProjectLink project="northGateTrails" /> — 1,393–3,008 sq ft across the
                project; 3–5 bedrooms; towns from $559,990 net.
              </li>
              <li>
                <ProjectLink project="uptownWoodbridge" /> — 1,389–3,606 sq ft; 3–5
                bedrooms; towns from $699,990 incl. HST, net of rebate.
              </li>
              <li>
                <ProjectLink project="fiveOaks" /> — towns from $799,106 net; bed counts
                and square footage per model not published — ask the sales centre.
              </li>
            </ul>
          </section>

          <section id="limits">
            <h2 className={headingClass}>8. Limitations &amp; what is unverified</h2>
            <ul className="list-disc pl-6 space-y-2 text-sm">
              <li>
                <strong>Measurement methods are not stated in this guide.</strong> How a
                builder measures square footage — and which figure the agreement relies
                on — must be confirmed with the builder and your lawyer. The qualified
                reviewer should check this section.
              </li>
              <li>
                <strong>Per-model square footage is unpublished for most verified
                projects.</strong> This guide uses project-wide ranges and says so. The
                North Gate Trails 1,393–3,008 sq ft range is project-wide, not the range
                for any single model.
              </li>
              <li>
                <strong>Ceiling heights are unpublished</strong> for the verified projects
                in this guide&apos;s examples. Do not assume a height from a rendering.
              </li>
              <li>
                <strong>Included finishes vary by collection.</strong> The inclusions
                named here come from the verified price lists and features sheets for the
                projects named; they do not apply to other projects or collections.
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
                <span className="font-semibold text-[#FFFFFF]">Findle F02 verification log (Nov 5–6, 2026)</span>
                <span className="text-[#9A9CA8]"> — Derry Lane sizes and beds (portal price lists Oct 13, 2026); North Gate Trails 1,393–3,008 sq ft and 3–5 bedrooms (builder price lists Nov 3, 2026); UpTown Woodbridge 1,389–3,606 sq ft and 3–5 bedrooms (price list Oct 28, 2026); Avenue Towns 2,100–2,600 sq ft, 2–3 bedrooms (CondosDeal); Five Oaks per-model beds/sqft unpublished.</span>
              </li>
              <li>
                <span className="font-semibold text-[#FFFFFF]">Findle F03 source map (Nov 5, 2026)</span>
                <span className="text-[#9A9CA8]"> — the agreement as the governing document; disclosure statement and Condominium Buyer&apos;s Guide for condo purchases.</span>
              </li>
              <li>
                <a href={SOURCES.condoAct} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">Condominium Act, 1998 (Ontario)</a>
                <span className="text-[#9A9CA8]"> — disclosure statement requirements for new condominiums.</span>
              </li>
            </ul>
            <p className="mt-6 text-xs text-[#9A9CA8] leading-relaxed">
              Related Findle reading:{' '}
              <Link href="/learn/pre-construction-buying-process-ontario" className="font-semibold text-[#FFFFFF] underline">The pre-construction buying process in Ontario</Link>
              {' '}·{' '}
              <Link href="/learn/freehold-vs-condo-townhouse" className="font-semibold text-[#FFFFFF] underline">Freehold vs. condo townhouse</Link>
              {' '}·{' '}
              <Link href="/learn/builder-due-diligence" className="font-semibold text-[#FFFFFF] underline">Builder due diligence</Link>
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
