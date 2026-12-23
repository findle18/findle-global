import LearnSchema from '../../components/LearnSchema';
import AlertSubscribeBox from '../../components/AlertSubscribeBox';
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

// Draft guide — tax content pending qualified review.
// Index,follow (Sam, Dec 21, 2026 — index everything) with self-canonical.
export const metadata: Metadata = {
  title: 'New-Home HST Rebates in Ontario: The Three Streams | Findle',
  description:
    'The Ontario enhanced HST relief, the federal first-time buyer GST rebate, and the Ontario first-time buyer provincial rebate — who qualifies, the price tiers, the April 1, 2026 – March 31, 2027 window, and the price-basis rule.',
  openGraph: { images: [{ url: '/og-share.jpg', width: 1200, height: 630, alt: 'Findle Learn' }] },
  alternates: { canonical: 'https://www.findle.global/learn/new-home-hst-rebates-ontario' },
};

export default function HstRebatesGuidePage() {
  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF] font-sans selection:bg-[#151C67]/30">
        <LearnSchema title={'New-Home HST Rebates in Ontario: The Three Streams | Findle'} description={'The Ontario enhanced HST relief, the federal first-time buyer GST rebate, and the Ontario first-time buyer provincial rebate — who qualifies, the price tiers, the April 1, 2026 – March 31, 2027 window, and the price-basis rule.'} path={'/learn/new-home-hst-rebates-ontario'} />
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <DraftNotice note="This guide explains tax rebates. It has not yet been reviewed by a qualified tax adviser. It is published for review only. Do not rely on it for a purchase decision — confirm your eligibility and any amount with your lawyer and tax adviser. Findle's own blog-1 rebate section contradicts itself and is under the same qualified review; this guide does not repeat its figures." />

        <header className="mb-12 border-b border-[#263C6D] pb-8">
          <p className="text-[10px] tracking-[0.3em] uppercase text-[#FFFFFF] mb-4">Findle Learn · HST rebates</p>
          <h1 className="text-3xl sm:text-5xl font-black uppercase tracking-[-0.03em] leading-tight">
            New-home HST rebates in Ontario
          </h1>
          <p className="mt-4 text-base sm:text-lg text-[#D9D9D9] leading-relaxed">
            Three separate rebate streams, one window that closes March 31, 2027 — and
            one rule that matters more than the rest: never add a rebate to a price that
            is already net of it.
          </p>
          <GuideMeta />
        </header>

        <section className="mb-12 rounded-2xl border border-[#42E5F7]/30 bg-[#0E144E]/70 p-6 sm:p-8">
          <h2 className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] mb-3">The short answer</h2>
          <p className="text-base leading-relaxed">
            Ontario buyers in 2026 face three distinct rebate streams. The all-buyer
            enhanced relief (ENHR + ONHAP) is worth up to $130,000 combined for
            agreements signed April 1, 2026 – March 31, 2027. Eligible first-time buyers
            may also qualify for the federal GST rebate (up to $50,000) and the Ontario
            provincial first-time buyer rebate (up to $80,000). The three maxima do not
            add together, and a price quoted &ldquo;net of HST rebate&rdquo; already
            reflects the relief — never add a further rebate on top of a net price.
          </p>
        </section>

        <nav className="mb-16 rounded-2xl border border-[#263C6D] bg-[#0E144E]/70 p-6 sm:p-8 text-xs">
          <h2 className="text-xs uppercase tracking-[0.2em] text-[#D9D9D9] mb-4">On this page</h2>
          <ol className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[#FFFFFF]">
            <li><a href="#streams" className="hover:underline">1. The three streams</a></li>
            <li><a href="#who" className="hover:underline">2. Who qualifies for each</a></li>
            <li><a href="#tiers" className="hover:underline">3. The price tiers</a></li>
            <li><a href="#example" className="hover:underline">4. Worked example — the net-price rule</a></li>
            <li><a href="#after" className="hover:underline">5. What happens after the window</a></li>
            <li><a href="#claiming" className="hover:underline">6. How the rebate is actually claimed</a></li>
            <li><a href="#projects" className="hover:underline">7. Projects to compare</a></li>
            <li><a href="#limits" className="hover:underline">8. Limitations &amp; what is unverified</a></li>
            <li><a href="#sources" className="hover:underline">9. Sources</a></li>
          </ol>
        </nav>

        <div className="space-y-16 text-[#D9D9D9] text-base leading-relaxed">
          <section id="streams">
            <h2 className={headingClass}>1. The three streams</h2>
            <p className="mb-6">
              The confusion in most rebate explainers — including Findle&apos;s own blog-1,
              which states the correct law and its opposite in the same section — comes
              from treating three programs as one. They are not the same program.
            </p>
            <div className="overflow-x-auto mb-6">
              <table className="w-full text-left text-sm border-collapse border border-[#263C6D]">
                <thead>
                  <tr className="bg-[#0E144E] text-[#FFFFFF] text-xs">
                    <th className="border border-[#263C6D] p-3">Stream</th>
                    <th className="border border-[#263C6D] p-3">Who</th>
                    <th className="border border-[#263C6D] p-3">Maximum</th>
                    <th className="border border-[#263C6D] p-3">Window</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#263C6D]">
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Ontario enhanced relief (ENHR + ONHAP)</td>
                    <td className="border border-[#263C6D] p-3">All eligible buyers of new homes</td>
                    <td className="border border-[#263C6D] p-3">Up to $130,000 combined ($80,000 provincial ENHR + $50,000 federal ONHAP)</td>
                    <td className="border border-[#263C6D] p-3">APS Apr 1, 2026 – Mar 31, 2027</td>
                  </tr>
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Federal first-time buyer GST rebate (Bill C-4)</td>
                    <td className="border border-[#263C6D] p-3">Eligible first-time buyers only</td>
                    <td className="border border-[#263C6D] p-3">Up to $50,000 (100% of GST to $1M, phasing out to $1.5M)</td>
                    <td className="border border-[#263C6D] p-3">APS Mar 20, 2025 – before 2031</td>
                  </tr>
                  <tr>
                    <td className="border border-[#263C6D] p-3 font-semibold text-[#FFFFFF]">Ontario first-time buyer provincial rebate</td>
                    <td className="border border-[#263C6D] p-3">Eligible first-time buyers in Ontario</td>
                    <td className="border border-[#263C6D] p-3">Up to $80,000 (100% of the provincial part to $1M)</td>
                    <td className="border border-[#263C6D] p-3">Same eligibility window as the federal first-time buyer rebate</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mb-4">
              The all-buyer enhanced relief is in force retroactive to April 1, 2026:
              Ontario Bill 114 (Royal Assent May 12, 2026) rebates the 8% provincial part
              (ENHR, up to $80,000) and the federal top-up Bill C-26 (Royal Assent June 18,
              2026) covers the 5% federal part (ONHAP, up to $50,000).{' '}
              <Cite href={SOURCES.craFthbRebate} label="CRA, Memorandum 19-3-10" />
            </p>
            <p className="mb-4">
              The federal first-time buyer rebate became law with Bill C-4 (Royal Assent
              March 12, 2026); the CRA has accepted applications since March 17, 2026.{' '}
              <Cite href={SOURCES.craFthbRebate} label="CRA, Memorandum 19-3-10" />
            </p>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> one buyer, one purchase, can sit in more than
              one stream — but the streams overlap by design, and the Ontario New Home
              Affordability Payment is reduced by any federal rebate you are entitled to.
              It fills the gap the federal rebates leave; it does not pay the same tax
              twice.
            </p>
          </section>

          <section id="who">
            <h2 className={headingClass}>2. Who qualifies for each</h2>
            <p className="mb-4">
              <strong>Enhanced relief (all buyers).</strong> The relief is for eligible
              buyers of new homes — not only first-time buyers — who sign an Agreement of
              Purchase and Sale between April 1, 2026 and March 31, 2027. Construction
              must generally begin by December 31, 2028 and be substantially complete by
              December 31, 2031. The home must be for owner occupation or a qualifying
              rental use; the exact use conditions are in the legislation and the CRA
              guidance, and they are the part most often misunderstood — confirm your use
              qualifies with your lawyer and tax adviser.
            </p>
            <p className="mb-4">
              <strong>Federal first-time buyer rebate.</strong> &ldquo;First-time
              buyer&rdquo; has a specific CRA definition — it is not simply &ldquo;never
              bought before.&rdquo; Check the definition against your own history before
              counting on this stream.{' '}
              <Cite href={SOURCES.craFthbWhoCanApply} label="CRA, who can apply" />
            </p>
            <p className="mb-4">
              <strong>Ontario first-time buyer provincial rebate.</strong> This covers the
              provincial part of the HST alongside the federal first-time buyer rebate, for
              the same eligible buyers.
            </p>
            <p className="mb-4">
              <strong>Rental properties.</strong> The enhanced relief also extends to
              qualifying new residential rental properties under the enhanced rental
              program (ENRRPR, provincial, up to $80,000) plus ONHAP (up to $50,000),
              on the same April 1, 2026 – March 31, 2027 window. Investor and
              principal-residence rebate paths differ — a tax adviser must confirm which
              path a purchase falls on.
            </p>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> eligibility turns on your contract, the dates,
              and your use of the home. None of it is decided by the marketing on a price
              list.
            </p>
          </section>

          <section id="tiers">
            <h2 className={headingClass}>3. The price tiers</h2>
            <p className="mb-4">
              The enhanced relief is not a flat 13% on every price. It is tiered by the
              home&apos;s value:
            </p>
            <div className="overflow-x-auto mb-6">
              <table className="w-full text-left text-sm border-collapse border border-[#263C6D]">
                <thead>
                  <tr className="bg-[#0E144E] text-[#FFFFFF] text-xs">
                    <th className="border border-[#263C6D] p-3">Home value</th>
                    <th className="border border-[#263C6D] p-3">Enhanced relief</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#263C6D]">
                  <tr><td className="border border-[#263C6D] p-3">Up to $1,000,000</td><td className="border border-[#263C6D] p-3">Full 13% rebated (up to $130,000)</td></tr>
                  <tr><td className="border border-[#263C6D] p-3">$1,000,000 – $1,500,000</td><td className="border border-[#263C6D] p-3">Capped at $130,000</td></tr>
                  <tr><td className="border border-[#263C6D] p-3">$1,500,000 – $1,850,000</td><td className="border border-[#263C6D] p-3">Declines proportionally to a floor of $24,000</td></tr>
                  <tr><td className="border border-[#263C6D] p-3">Over $1,850,000</td><td className="border border-[#263C6D] p-3">Existing $24,000 maximum only</td></tr>
                </tbody>
              </table>
            </div>
            <p className="mb-4">
              Before 2026, Ontario&apos;s New Housing Rebate phased out entirely once a
              home exceeded $450,000, with a maximum provincial rebate of just $24,000.
              The 2026 enhancement is what lifted the ceiling — and it is temporary.
            </p>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> a $1.2 million home and a $950,000 home do not
              get the same treatment. Know which tier your price falls in before you
              compare two projects.
            </p>
          </section>

          <section id="example">
            <h2 className={headingClass}>4. Worked example — the net-price rule</h2>
            <div className={`${panelClass} mb-6`}>
              <h3 className="text-xs uppercase tracking-[0.2em] text-[#FFFFFF] mb-3">
                Worked example — Five Oaks, Oakville (real listing, verified Oct 2026)
              </h3>
              <p className="text-sm mb-4">
                <ProjectLink project="fiveOaks" /> (Caivan) — freehold towns listed{' '}
                <strong>from $799,106, net of HST rebate</strong>, for eligible
                purchasers. &ldquo;Net of HST rebate&rdquo; means the relief is already
                reflected in the price. Thirteen percent of $799,106 is $103,883.78 — that
                amount is already inside the $799,106. A buyer who subtracted a further
                $103,884 from the price, or who budgeted as if another rebate were coming
                at closing, would be counting the same relief twice.
              </p>
              <p className="text-sm mb-4">
                The tier arithmetic, for comparison: a home at $950,000 (under $1 million)
                qualifies for the full 13%, or $123,500. A home at $1,200,000 (inside the
                $1–$1.5 million band) is capped at $130,000 — the 13% figure, $156,000,
                does not apply. The exact tapered amount for a home between $1.5 million
                and $1.85 million is not computed in this guide; use the CRA/Ontario
                calculator or ask your tax adviser.
              </p>
              <p className="text-sm">
                The same rule governs every verified listing on Findle: <ProjectLink project="northGateTrails" /> towns
                from $559,990 net of HST, <ProjectLink project="soleil" /> towns
                $822,115–$886,717 net of the temporary Ontario enhanced HST rebate,{' '}
                <ProjectLink project="derryLane" /> towns from $794,990 net of HST rebate.
                In each case the listed price already carries the relief for eligible
                purchasers. <ProjectLink project="uptownWoodbridge" /> states its prices
                as &ldquo;incl. HST, net of enhanced Ontario rebate&rdquo; — the same
                treatment, worded differently.
              </p>
            </div>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> &ldquo;net of HST rebate&rdquo; is a price
              basis, not a discount still to come. If the price is net, the rebate is
              already in it.
            </p>
          </section>

          <section id="after">
            <h2 className={headingClass}>5. What happens after the window</h2>
            <p className="mb-4">
              The enhanced relief window closes <strong>March 31, 2027</strong>. Agreements
              signed on or after April 1, 2027 do not get the enhanced relief. The
              pre-2026 Ontario New Housing Rebate and the rental rebate are eliminated for
              purchases on or after April 1, 2027, with transitional rules preserving
              certain transactions entered into by March 31, 2027 — the transition is
              exactly the kind of detail a tax adviser must confirm for your contract.
            </p>
            <p className="mb-4">
              The federal first-time buyer GST rebate runs on a longer window — agreements
              from March 20, 2025 and before 2031 — so it outlives the Ontario
              enhancement. The two windows ending on different dates is another reason the
              streams must be tracked separately.
            </p>
            <p className="mb-4">
              Two more dates ride on the enhanced relief: construction must generally
              begin by December 31, 2028, and the home must be substantially complete by
              December 31, 2031. A project whose construction starts late can lose the
              relief even if the agreement was signed inside the window — ask the builder
              for the construction-start date in writing.
            </p>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> the window is the agreement date, not the
              closing date. Sign inside it, and confirm the construction dates too.
            </p>
          </section>

          <section id="claiming">
            <h2 className={headingClass}>6. How the rebate is actually claimed</h2>
            <p className="mb-4">
              In pre-construction, the rebate is commonly assigned to the vendor — the
              builder — and reflected in the net price. That is why verified listings
              quote net prices: the Vallybrooke price list states &ldquo;Proposed HST
              Rebate will be assigned to the vendor,&rdquo; and Meadowvale Brooks prices
              are net of the estimated rebate on the condition the purchaser qualifies and
              assigns it. Your APS will state how your purchase handles the assignment;
              read that clause and have your lawyer explain it before you sign.
            </p>
            <p className="mb-4">
              If the rebate is not assigned to the builder, you claim it yourself after
              closing — the federal first-time buyer rebate, for example, is claimed
              through the CRA, which has accepted applications since March 17, 2026.{' '}
              <Cite href={SOURCES.craFthbRebate} label="CRA, Memorandum 19-3-10" />
            </p>
            <p className="text-sm text-[#FFFFFF]">
              <strong>Key takeaway:</strong> assigned to the builder, the rebate shows up
              as a lower net price. Claimed yourself, it arrives after closing. Either
              way, it is counted once.
            </p>
          </section>

          <section id="projects">
            <h2 className={headingClass}>7. Projects to compare</h2>
            <p className="mb-4">
              Real listings with verified price bases, as checked November 5–6, 2026.
              Prices change — confirm with the builder before relying on them.
            </p>
            <ul className="space-y-3 text-sm">
              <li>
                <ProjectLink project="fiveOaks" /> — freehold towns from $799,106 (net of HST
                rebate); singles from $1,549,990. The net-price example in §4.
              </li>
              <li>
                <ProjectLink project="northGateTrails" /> — freehold towns from $559,990,
                detached from $799,990 (net of HST). All prices net of HST for qualifying
                purchasers.
              </li>
              <li>
                <ProjectLink project="soleil" /> — freehold towns $822,115–$886,717 (net of HST
                rebate); three quick-move-in homes ready March 2027.
              </li>
              <li>
                <ProjectLink project="derryLane" /> — towns net from $794,990; closings towns
                July 2028.
              </li>
            </ul>
          </section>

          <section id="limits">
            <h2 className={headingClass}>8. Limitations &amp; what is unverified</h2>
            <ul className="list-disc pl-6 space-y-2 text-sm">
              <li>
                <strong>Blog-1&apos;s rebate material is under qualified review.</strong> It
                states the correct law and its opposite in the same section, and its
                &ldquo;$83,000–$108,000+&rdquo; combined-savings figure is unsourced and
                inconsistent with the $130,000 combined relief now available to all eligible
                buyers. This guide deliberately does not use that figure.
              </li>
              <li>
                <strong>Taper arithmetic</strong> for homes between $1.5 million and $1.85
                million is not computed here — the guide states only that the relief
                declines proportionally to a $24,000 floor. Use the CRA/Ontario calculator
                or ask your tax adviser for the exact figure on your price.
              </li>
              <li>
                <strong>First-time buyer definition</strong> is the CRA&apos;s, not this
                guide&apos;s. The linked CRA page sets out who qualifies; confirm your own
                history against it.
              </li>
              <li>
                <strong>Rental-path mechanics</strong> (ENRRPR) are stated only in outline.
                A tax adviser must confirm whether a purchase qualifies as a rental
                property and which rebate path it falls on.
              </li>
              <li>
                <strong>Transitional rules</strong> for transactions entered by March 31,
                2027 are not detailed here. They decide whether a late-closing purchase
                keeps the enhanced relief — confirm them with your lawyer and tax adviser.
              </li>
              <li>
                This guide covers Ontario only. It is educational and is not tax or legal
                advice.
              </li>
            </ul>
          </section>

          <section id="sources" className="border-t border-[#263C6D] pt-8 text-sm">
            <h2 className="text-xl font-bold uppercase tracking-tight text-[#FFFFFF] mb-4">Sources</h2>
            <ul className="space-y-2">
              <li>
                <a href={SOURCES.craFthbRebate} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">CRA — First-time home buyers&apos; GST/HST rebate (Memorandum 19-3-10)</a>
                <span className="text-[#9A9CA8]"> — Bill C-4, Royal Assent Mar 12, 2026; Ontario Enhanced New Housing Rebate referenced.</span>
              </li>
              <li>
                <a href={SOURCES.craFthbWhoCanApply} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] decoration-2 underline-offset-2">CRA — Who can apply (FTHB GST/HST rebate)</a>
                <span className="text-[#9A9CA8]"> — first-time buyer definition and agreement dates.</span>
              </li>
              <li>
                <span className="font-semibold text-[#FFFFFF]">Ontario 2026 Budget; Bill 114, HST Relief Implementation Act (Royal Assent May 12, 2026); Bill C-26 (Royal Assent June 18, 2026); Ontario Regulation 196/26 (June 22, 2026)</span>
                <span className="text-[#9A9CA8]"> — Ontario enhanced HST relief (ENHR up to $80,000 + ONHAP up to $50,000); window Apr 1, 2026 – Mar 31, 2027; tiers to $1.85M. Named in text; no direct Ontario budget URL was verifiable at publication.</span>
              </li>
              <li>
                <span className="font-semibold text-[#FFFFFF]">Findle F02 verification log (Nov 5–6, 2026)</span>
                <span className="text-[#9A9CA8]"> — Five Oaks, North Gate Trails, Soleil, Derry Lane, and UpTown Woodbridge price bases verified against builder price lists dated Oct 2026 – Nov 3, 2026.</span>
              </li>
              <li>
                <span className="font-semibold text-[#FFFFFF]">Findle F03 source map (Nov 5, 2026)</span>
                <span className="text-[#9A9CA8]"> — the blog-1 rebate contradictions (B1-13 vs B1-17) and the unsourced $83,000–$108,000+ figure (B1-16) documented for the qualified reviewer.</span>
              </li>
            </ul>
            <p className="mt-6 text-xs text-[#9A9CA8] leading-relaxed">
              Related Findle reading:{' '}
              <Link href="/blogs/is-pre-construction-worth-it-2026" className="font-semibold text-[#FFFFFF] underline">Is Pre-Construction Worth It in 2026?</Link>
              {' '}·{' '}
              <Link href="/learn/pre-construction-closing-costs-ontario" className="font-semibold text-[#FFFFFF] underline">Pre-construction closing costs in Ontario</Link>
              {' '}·{' '}
              <Link href="/tools/pre-construction-cash-needed" className="font-semibold text-[#FFFFFF] underline">Cash needed before closing</Link>
            </p>
          </section>
        </div>

        <div className="mt-16">
          <AlertSubscribeBox kind="hst_reminder" cta="Remind me"
            heading="Remind me before March 31, 2027" />
        </div>
        <div className="mt-16">
          <GuideNextStep />
        </div>

        <p className="mt-10 text-xs text-[#9A9CA8] leading-relaxed">
          This guide is educational and is not tax or legal advice. Speak with a
          licensed tax adviser and a real-estate lawyer before making decisions.
          Figures checked November 6, 2026.
        </p>
      </div>
      <Footer />
    <p style={{padding:"16px"}}><a href="/blogs/ontario-hst-rebate-deadline-2027">Ontario HST rebate deadline — March 31, 2027</a></p></main>
  );
}
