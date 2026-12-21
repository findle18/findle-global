"use client";

import { useRouter } from 'next/navigation';

// C1 (Phase C): full 2,500–4,000-word pillar rewrite. The client-side
// document.title override is removed — the layout metadata (59-char title
// with "Ontario") is the source of truth. Facts verified Dec 1, 2026:
// facts-research.md (official sources) + findle-data.md (Findle's own
// records, Dec 1, 2026). Cooling-off follows lib/cooling-off.ts — freehold
// 10-day right starts Jan 1, 2028 (O. Reg. 290/26, verified on ontario.ca
// Dec 1, 2026; the regulation's own amendment note changes the Jan 1, 2027
// date in s. 2(1) to Jan 1, 2028). HST enhanced-relief deadline is
// Mar 31, 2027 — no Dec 3, 2026 deadline exists in any official source.
// Deposit figures are scoped "from the projects that publish one" (51 of
// 847); no condo dollar schedule exists in Findle's records; the
// "typically 15–20%" claim is NOT repeated (Findle data: modal 10%).

export default function GuidePage() {
  const router = useRouter();

  return (
    <div className="min-h-screen bg-[#060D36] text-[#D9D9D9] font-sans selection:bg-[#151C67]/30">
      <div className="max-w-4xl mx-auto px-6 py-12">

        {/* Navigation & Back Button */}
        <div className="flex justify-between items-center mb-16">
          <button
            onClick={() => router.back()}
            className="flex items-center gap-2 text-[#9A9CA8] hover:text-[#FFFFFF] transition-all"
          >
            <span className="w-10 h-10 rounded-full border border-[#263C6D] flex items-center justify-center hover:border-[#42E5F7] transition-colors">
              ←
            </span>
            <span className="text-xs uppercase tracking-widest font-bold">Back</span>
          </button>
        </div>

        {/* Hero Section */}
        <header className="mb-12 text-center">
          <h2 className="text-[10px] tracking-[0.3em] uppercase text-[#FFFFFF] mb-4">Findle Global</h2>
          <h1 className="text-4xl md:text-6xl font-bold text-[#FFFFFF] mb-6">Ontario Pre-Construction Buyer Guide (2026)</h1>
          <p className="text-sm text-[#9A9CA8]">Last reviewed: December 1, 2026</p>
        </header>

        {/* Opening answer — 50 words */}
        <p className="text-[17px] leading-relaxed text-[#FFFFFF] mb-6">
          Buying pre-construction in Ontario means signing a contract for a home that is not built yet, then paying deposits in stages while construction runs. This guide explains deposits, cooling-off rights, Tarion warranty, interim occupancy, closing costs, HST rebates, assignments and mortgages in plain language, using sources and Findle Global records.
        </p>
        <p className="text-[15px] leading-relaxed mb-12">
          Findle Global, Ontario&apos;s pre-construction marketplace, tracks new-home projects across the province. This guide is general education, not legal or financial advice — confirm anything that affects your money with your own lawyer before you sign.
        </p>

        {/* Table of contents */}
        <nav aria-label="Guide contents" className="mb-16 p-6 bg-[#0E144E]/30 border border-[#263C6D] rounded-2xl">
          <h2 className="text-lg text-[#FFFFFF] font-bold mb-4">Contents</h2>
          <ul className="space-y-2 text-[15px]">
            <li><a href="#what-is-pre-construction-and-how-is-it-different-from-resale" className="text-[#42E5F7] hover:underline">What is pre-construction, and how is it different from resale?</a></li>
            <li><a href="#how-do-deposit-structures-work" className="text-[#42E5F7] hover:underline">How do deposit structures work?</a></li>
            <li><a href="#what-is-the-10-day-cooling-off-period-and-does-it-apply-to-freehold-homes" className="text-[#42E5F7] hover:underline">What is the 10-day cooling-off period, and does it apply to freehold homes?</a></li>
            <li><a href="#what-does-tarion-warranty-cover" className="text-[#42E5F7] hover:underline">What does Tarion warranty cover?</a></li>
            <li><a href="#what-is-interim-occupancy-and-what-are-occupancy-fees" className="text-[#42E5F7] hover:underline">What is interim occupancy, and what are occupancy fees?</a></li>
            <li><a href="#what-closing-costs-should-i-expect" className="text-[#42E5F7] hover:underline">What closing costs should I expect?</a></li>
            <li><a href="#what-hst-rebates-apply-to-a-new-home" className="text-[#42E5F7] hover:underline">What HST rebates apply to a new home?</a></li>
            <li><a href="#what-is-an-assignment" className="text-[#42E5F7] hover:underline">What is an assignment?</a></li>
            <li><a href="#do-i-need-a-mortgage-pre-approval" className="text-[#42E5F7] hover:underline">Do I need a mortgage pre-approval?</a></li>
            <li><a href="#what-are-the-risks" className="text-[#42E5F7] hover:underline">What are the risks?</a></li>
            <li><a href="#checklist-before-you-sign" className="text-[#42E5F7] hover:underline">Checklist: before you sign</a></li>
            <li><a href="#glossary" className="text-[#42E5F7] hover:underline">Glossary</a></li>
          </ul>
        </nav>

        {/* Full Content */}
        <div className="space-y-16 leading-relaxed">

          <section id="what-is-pre-construction-and-how-is-it-different-from-resale">
            <h2 className="text-2xl text-[#FFFFFF] font-bold mb-6 border-l-2 border-[#42E5F7] pl-4">What is pre-construction, and how is it different from resale?</h2>
            <div className="space-y-4 text-[15px]">
              <p>Pre-construction means you buy a home from a builder before it is built, under an Agreement of Purchase and Sale, and you move in months or years later. Resale means you buy an existing home from its current owner, usually closing within 30 to 90 days.</p>
              <p>With pre-construction, you choose from floor plans and finishes that do not exist yet, and you pay deposits in stages instead of one large deposit at signing. The price is fixed in your agreement — but you live with the builder&apos;s timeline, and the finished home may differ in small ways from the model.</p>
              <p>Pre-construction trades that certainty for choice and time. You cannot inspect the finished home before you sign.</p>
              <p>A new home also carries a Tarion-backed warranty and its own HST and land transfer tax rules; a resale home has neither. Compare the full cost of each — price, deposits, closing costs and timing — not just the headline price. The <a href="/research/ontario-price-ranges" className="text-[#FFFFFF] underline underline-offset-2">Ontario price ranges tracker</a> shows starting prices across Findle&apos;s project records. The <a href="/faq" className="text-[#FFFFFF] underline underline-offset-2">frequently asked questions</a> page covers the same topics.</p>
            </div>
          </section>

          <section id="how-do-deposit-structures-work">
            <h2 className="text-2xl text-[#FFFFFF] font-bold mb-6 border-l-2 border-[#42E5F7] pl-4">How do deposit structures work?</h2>
            <div className="space-y-4 text-[15px]">
              <p>A pre-construction deposit is money you pay the builder in stages after signing, held in trust and credited toward your purchase price at closing. From the projects that publish one, the pattern is staged payments over the first several months — not one lump sum, and not a single percentage that fits every project.</p>
              <p>Only 51 of 847 projects publish any deposit information, and only 26 state a total. The median stated total, from the projects that publish one, is $100,000, ranging from $10,000 to $350,000. Most published schedules are dollar amounts, not percentages; where a percentage is stated, 10% is most common, 5% is also common, and 20% appears in only 2 of the 51 rows. Do not plan around &ldquo;deposits are 15 to 20%&rdquo;. Ask the builder for the actual schedule in writing.</p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-[#0E144E]">
                      <th className="border border-[#263C6D] px-3 py-2 text-left text-[#FFFFFF]">Home type</th>
                      <th className="border border-[#263C6D] px-3 py-2 text-left text-[#FFFFFF]">Typical staged total</th>
                      <th className="border border-[#263C6D] px-3 py-2 text-left text-[#FFFFFF]">Common instalment shape</th>
                      <th className="border border-[#263C6D] px-3 py-2 text-left text-[#FFFFFF]">Evidence base</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="border border-[#263C6D] px-3 py-2">Townhome</td>
                      <td className="border border-[#263C6D] px-3 py-2">$70,000–$120,000</td>
                      <td className="border border-[#263C6D] px-3 py-2">$20,000 with offer, then $10,000–$20,000 at 30/60/90/120/150/180 days, usually 5 instalments</td>
                      <td className="border border-[#263C6D] px-3 py-2">22 projects</td>
                    </tr>
                    <tr>
                      <td className="border border-[#263C6D] px-3 py-2">Detached</td>
                      <td className="border border-[#263C6D] px-3 py-2">$100,000–$180,000</td>
                      <td className="border border-[#263C6D] px-3 py-2">$20,000–$30,000 with offer, then $15,000–$30,000 at 30/60/90/120/150/180 days, usually 5–6 instalments, some to 210–390 days</td>
                      <td className="border border-[#263C6D] px-3 py-2">14 projects</td>
                    </tr>
                    <tr>
                      <td className="border border-[#263C6D] px-3 py-2">Condo</td>
                      <td className="border border-[#263C6D] px-3 py-2">No schedule published</td>
                      <td className="border border-[#263C6D] px-3 py-2">No staged dollar schedule exists in Findle&apos;s records; only a 5% deposit with no dollar amounts or instalment schedule</td>
                      <td className="border border-[#263C6D] px-3 py-2">0 condo lines; 3 rows, one Oshawa tower</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p>The exact shape is set by the builder&apos;s agreement, not by law. Confirm every date and amount in the agreement itself, confirm the deposit is held in trust, and make sure you can fund each instalment on its due date. The <a href="/research/ontario-deposit-tracker" className="text-[#FFFFFF] underline underline-offset-2">Ontario deposit tracker</a> shows how few projects publish deposit information. The <a href="/learn/pre-construction-deposit-schedules" className="text-[#FFFFFF] underline underline-offset-2">deposit schedules explainer</a> has more detail.</p>
            </div>
          </section>

          <section id="what-is-the-10-day-cooling-off-period-and-does-it-apply-to-freehold-homes">
            <h2 className="text-2xl text-[#FFFFFF] font-bold mb-6 border-l-2 border-[#42E5F7] pl-4">What is the 10-day cooling-off period, and does it apply to freehold homes?</h2>
            <div className="space-y-4 text-[15px]">
              <p>For a new condominium bought from a developer, Ontario law gives you a 10-day right to cancel the agreement. For a new freehold home, there is no statutory cooling-off period today — a 10-day freehold right starts on January 1, 2028, for agreements signed on or after that date.</p>
              <p>The condo right comes from section 73 of the <a href="https://www.ontario.ca/laws/statute/98c19" target="_blank" rel="noopener" className="text-[#FFFFFF] underline underline-offset-2">Condominium Act, 1998</a>. You or your lawyer must give written notice, received by the developer or its lawyer within 10 days of the latest of: receiving the disclosure statement, the Condominium Buyer&apos;s Guide, or the agreement signed by both sides. Rescind in time and the developer must promptly refund all money received, without penalty, with interest at the prescribed rate.</p>
              <p>Section 74 gives a further 10 days if the disclosure statement changes materially. For freehold homes, the Condominium Act gives no rescission right — it governs condo units. Do not sign a freehold agreement assuming you have 10 days to change your mind. The freehold right starts January 1, 2028 under <a href="https://www.ontario.ca/laws/regulation/260290" target="_blank" rel="noopener" className="text-[#FFFFFF] underline underline-offset-2">O. Reg. 290/26</a>, for agreements entered into on or after that date, excluding vacant-land and tied-land (POTL) homes. Get the agreement and disclosure documents to your lawyer the day you sign.</p>
            </div>
          </section>

          <section id="what-does-tarion-warranty-cover">
            <h2 className="text-2xl text-[#FFFFFF] font-bold mb-6 border-l-2 border-[#42E5F7] pl-4">What does Tarion warranty cover?</h2>
            <div className="space-y-4 text-[15px]">
              <p>Every new home in Ontario built by a licensed builder carries a statutory warranty from the builder, backed by <a href="https://www.tarion.com" target="_blank" rel="noopener" className="text-[#FFFFFF] underline underline-offset-2">Tarion</a>, an independent not-for-profit body under the Ontario New Home Warranties Plan Act. Coverage runs from possession — closing for freehold, interim occupancy for a condo — in one-year, two-year and seven-year parts.</p>
              <p>The one-year warranty covers the home being built properly, free from defects in work and materials, fit for habitation, and compliant with the Ontario Building Code. The two-year warranty covers water penetration, electrical, plumbing and heating defects, cladding, and Building Code violations affecting health and safety. The seven-year warranty covers major structural defects in a load-bearing element.</p>
              <p>Coverage limits: $400,000 for a freehold home, $300,000 for a condo unit. Tarion also protects deposits if the builder goes bankrupt, fundamentally breaches the agreement, or you exercise a right to terminate — for freehold, up to $60,000 at $600,000 or less, and 10% up to $100,000 above that, including upgrades; for a condo, up to $20,000 if the trust-held deposit is not returned, including upgrades. Tarion also pays up to $7,500 for a delayed closing or occupancy.</p>
              <p>One 2026 change matters for freehold buyers. From April 1, 2026, freehold buyers must notify Tarion within 45 days of signing. On-time registration qualifies for maximum deposit coverage; late buyers fall under a separate fund capped at $15 million per year. Tarion defers the coverage consequences to January 1, 2027, but registration is required from April 1, 2026 — diarise it the day you sign. Keep records and photos of anything that looks wrong.</p>
            </div>
          </section>

          <section id="what-is-interim-occupancy-and-what-are-occupancy-fees">
            <h2 className="text-2xl text-[#FFFFFF] font-bold mb-6 border-l-2 border-[#42E5F7] pl-4">What is interim occupancy, and what are occupancy fees?</h2>
            <div className="space-y-4 text-[15px]">
              <p>Interim occupancy means you move into a condo unit before you receive the deed — before title transfers to you. It happens when the unit is ready to live in but the building has not yet been registered as a condominium. You live there and pay a monthly occupancy fee, but you do not yet own the unit.</p>
              <p>The fee is set by section 80 of the <a href="https://www.ontario.ca/laws/statute/98c19" target="_blank" rel="noopener" className="text-[#FFFFFF] underline underline-offset-2">Condominium Act, 1998</a>, and it is a cap, not a price the builder chooses. The monthly fee must not exceed three amounts together: interest, calculated monthly, on the unpaid balance at the prescribed rate; a reasonable monthly estimate for municipal taxes on the unit; and the projected monthly common expense contribution. The prescribed rate is set by regulation and changes over time, so this guide does not quote one — ask your lawyer what applies to your occupancy date.</p>
              <p>The key point is that the occupancy fee pays no principal. None of it reduces the amount you still owe on the home. You are paying interest, taxes and common expenses while you wait for registration, and the full purchase balance is still due at final closing. Taxes are trued up at closing against the amount actually assessed. Before you sign, ask the expected length and monthly fee, and what happens if registration is delayed.</p>
            </div>
          </section>

          <section id="what-closing-costs-should-i-expect">
            <h2 className="text-2xl text-[#FFFFFF] font-bold mb-6 border-l-2 border-[#42E5F7] pl-4">What closing costs should I expect?</h2>
            <div className="space-y-4 text-[15px]">
              <p>Closing costs are the taxes, fees and adjustments you pay on top of the purchase price when title transfers. Some are fixed by law; others vary by lawyer or lender. Budget for them separately from your deposit, which is credited toward the price; closing costs are not.</p>
              <p>Land transfer tax is usually the largest closing cost. Ontario charges it in marginal brackets: 0.5% on the first $55,000, 1.0% to $250,000, 1.5% to $400,000, 2.0% above $400,000, and 2.5% above $2,000,000 for land with one or two single-family residences. First-time buyers get a refund of up to $4,000 — no tax on the first $368,000 for an eligible home.</p>
              <p>Toronto adds its own municipal land transfer tax — 0.5% to 2.5% up to $3,000,000, then 4.40%, 5.45%, 6.50%, 7.55% and 8.60% in bands above $3,000,000, effective April 1, 2026. Toronto&apos;s first-time rebate is up to $4,475, so combined relief there can reach $8,475.</p>
              <p>Development charges fund growth infrastructure — roads, transit, water and sewer, parks, emergency services. The builder generally pays them and often passes them through; your agreement will say how.</p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-[#0E144E]">
                      <th className="border border-[#263C6D] px-3 py-2 text-left text-[#FFFFFF]">Fee type</th>
                      <th className="border border-[#263C6D] px-3 py-2 text-left text-[#FFFFFF]">What it is</th>
                      <th className="border border-[#263C6D] px-3 py-2 text-left text-[#FFFFFF]">Who sets it</th>
                      <th className="border border-[#263C6D] px-3 py-2 text-left text-[#FFFFFF]">Typical range</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="border border-[#263C6D] px-3 py-2">Ontario land transfer tax</td>
                      <td className="border border-[#263C6D] px-3 py-2">Tax on the transfer</td>
                      <td className="border border-[#263C6D] px-3 py-2">Ontario</td>
                      <td className="border border-[#263C6D] px-3 py-2">0.5%–2.5%; $4,475 on $400,000; first-time refund up to $4,000</td>
                    </tr>
                    <tr>
                      <td className="border border-[#263C6D] px-3 py-2">Toronto land transfer tax</td>
                      <td className="border border-[#263C6D] px-3 py-2">Extra Toronto tax, on top of provincial</td>
                      <td className="border border-[#263C6D] px-3 py-2">City of Toronto</td>
                      <td className="border border-[#263C6D] px-3 py-2">0.5%–2.5% to $3M, then 4.40%–8.60% above $3M; rebate up to $4,475</td>
                    </tr>
                    <tr>
                      <td className="border border-[#263C6D] px-3 py-2">Development charges — Toronto</td>
                      <td className="border border-[#263C6D] px-3 py-2">Per-unit charge (City only)</td>
                      <td className="border border-[#263C6D] px-3 py-2">City of Toronto, eff. June 26, 2025</td>
                      <td className="border border-[#263C6D] px-3 py-2">$52,676–$137,846 per unit</td>
                    </tr>
                    <tr>
                      <td className="border border-[#263C6D] px-3 py-2">Development charges — Mississauga</td>
                      <td className="border border-[#263C6D] px-3 py-2">Per-unit charge, all-in</td>
                      <td className="border border-[#263C6D] px-3 py-2">City of Mississauga, Aug 1, 2026–Jan 31, 2027</td>
                      <td className="border border-[#263C6D] px-3 py-2">$56,174.75–$139,019.54 per unit</td>
                    </tr>
                    <tr>
                      <td className="border border-[#263C6D] px-3 py-2">Development charges — Brampton</td>
                      <td className="border border-[#263C6D] px-3 py-2">Per-unit charge, all-in</td>
                      <td className="border border-[#263C6D] px-3 py-2">City of Brampton, Feb 1, 2026 sheet</td>
                      <td className="border border-[#263C6D] px-3 py-2">$59,967.98–$154,121.04 per unit</td>
                    </tr>
                    <tr>
                      <td className="border border-[#263C6D] px-3 py-2">Legal fees</td>
                      <td className="border border-[#263C6D] px-3 py-2">Closing, title search, registration</td>
                      <td className="border border-[#263C6D] px-3 py-2">Your lawyer</td>
                      <td className="border border-[#263C6D] px-3 py-2">Varies — set by your lawyer; confirm before closing</td>
                    </tr>
                    <tr>
                      <td className="border border-[#263C6D] px-3 py-2">Title insurance</td>
                      <td className="border border-[#263C6D] px-3 py-2">Cover for title defects and closing risks</td>
                      <td className="border border-[#263C6D] px-3 py-2">Your insurer, via your lawyer</td>
                      <td className="border border-[#263C6D] px-3 py-2">Varies — set by your lawyer; confirm before closing</td>
                    </tr>
                    <tr>
                      <td className="border border-[#263C6D] px-3 py-2">Mortgage costs</td>
                      <td className="border border-[#263C6D] px-3 py-2">Appraisal, lender fees, mortgage insurance premium</td>
                      <td className="border border-[#263C6D] px-3 py-2">Your lender and insurer</td>
                      <td className="border border-[#263C6D] px-3 py-2">Varies — set by your lender; confirm before closing</td>
                    </tr>
                    <tr>
                      <td className="border border-[#263C6D] px-3 py-2">Adjustments</td>
                      <td className="border border-[#263C6D] px-3 py-2">Pro-rated taxes, common expenses, other items</td>
                      <td className="border border-[#263C6D] px-3 py-2">Your agreement and your lawyer</td>
                      <td className="border border-[#263C6D] px-3 py-2">Varies — set by your agreement; confirm before closing</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p>Toronto&apos;s 40%–60% reduction program needs a provincial agreement first — do not plan on the reduced rates. Ask your lawyer for a written closing-cost estimate before you sign unconditionally.</p>
            </div>
          </section>

          <section id="what-hst-rebates-apply-to-a-new-home">
            <h2 className="text-2xl text-[#FFFFFF] font-bold mb-6 border-l-2 border-[#42E5F7] pl-4">What HST rebates apply to a new home?</h2>
            <div className="space-y-4 text-[15px]">
              <p>New homes in Ontario are subject to 13% HST — 5% federal plus 8% provincial — and several rebates can reduce what you actually pay. Which apply depends on price, first-time status, primary residence, and signing date. Get advice on your own situation — the wrong assumption can cost thousands.</p>
              <p>The standard federal rebate refunds 36% of the GST, or the federal part of the HST, up to $6,300 — full at $350,000 or less, phasing out to $450,000, and none at $450,000 or more. The buyer, or a related person, must use the home as their primary residence and be the first to live in it. Usually the builder credits it at closing; if not, claim from the CRA on Form GST190, generally within two years.</p>
              <p>The new federal first-time buyers&apos; rebate is 100% of the GST, or the federal part of the HST, up to $50,000, on a home at or below $1 million, phasing out to $1.5 million; a $1.25 million home gets $25,000. It tops up the standard rebate; Bill C-4 received royal assent March 13, 2026, and applications are open.</p>
              <p>Ontario&apos;s standard rebate refunds 75% of the 8% provincial portion, up to $24,000, even where the federal rebate is unavailable on price. Ontario&apos;s first-time buyers&apos; rebate is the full 8%, up to $80,000, on a home up to $1 million, effective March 20, 2025.</p>
              <p>The largest figure — up to $130,000 — is a temporary enhanced relief, not the standard rebate: the Ontario Enhanced New Housing Rebate (up to $80,000) plus the Ontario New Home Affordability Payment (up to $50,000), saving the full 13% HST on a home up to $1 million. Ontario&apos;s examples: $500,000 saves $65,000; $1,000,000 saves $130,000; $1,700,000 saves about $69,400; above $1,850,000 only the standard $24,000 applies. It is open to all buyers, not just first-time buyers, provided the home is a primary residence — but only for agreements signed April 1, 2026 to March 31, 2027. That March 31, 2027 date is the deadline; no December 3, 2026 deadline exists in any official source. If both the enhanced and first-time Ontario rebates apply, the 8% portion is capped at $80,000. Investors typically pay HST at closing and claim after a lease is signed. Ask your lawyer to confirm, in writing, which rebates apply to your purchase and who claims them.</p>
            </div>
          </section>

          <section id="what-is-an-assignment">
            <h2 className="text-2xl text-[#FFFFFF] font-bold mb-6 border-l-2 border-[#42E5F7] pl-4">What is an assignment?</h2>
            <div className="space-y-4 text-[15px]">
              <p>An assignment is the sale of your rights and obligations under a purchase agreement with a builder to another buyer, the assignee, before the builder transfers possession or ownership and before anyone has lived in the home. You are selling the contract, not the home itself, because you do not own the home yet.</p>
              <p>Whether you can assign at all depends on your agreement. The builder&apos;s consent requirement and any assignment fee are set by the agreement itself — there is no statutory cap or standard fee. During interim occupancy, the developer may withhold consent to an assignment of the right to occupy, and may charge a reasonable fee for consenting. Read the assignment clause before you sign; some agreements forbid assignment entirely.</p>
              <p>The tax treatment is strict. Since May 7, 2022, all assignment sales of newly constructed or substantially renovated housing are taxable for GST/HST. The taxable amount is what the assignee pays, minus any part stated in writing as reimbursement of a deposit you already paid to the builder; if not stated in writing, the full amount, including the deposit, is taxable.</p>
              <p>Under the flipping rule in force since January 1, 2023, a home — or a right to acquire one — held under 365 consecutive days before disposition is a flipped property: profit is fully taxable as business income, with no 50% capital-gains inclusion and no Principal Residence Exemption, and a loss is deemed nil. Limited life-event exceptions exist. Only one rebate application per home: the assignee may be eligible, the assignor generally is not. Get tax advice before you price an assignment.</p>
            </div>
          </section>

          <section id="do-i-need-a-mortgage-pre-approval">
            <h2 className="text-2xl text-[#FFFFFF] font-bold mb-6 border-l-2 border-[#42E5F7] pl-4">Do I need a mortgage pre-approval?</h2>
            <div className="space-y-4 text-[15px]">
              <p>Yes — get a pre-approval before you sign a pre-construction agreement. A pre-approval tells you how much a lender is likely to lend, on what terms, and whether the purchase fits your budget. Without it, you can sign a contract you cannot finance, and the deposit you have already paid is at risk.</p>
              <p>You sign years before closing, but the lender approves near closing, based on your income, debts, credit and the home&apos;s value then. If the appraisal comes in low, the lender lends against the appraised value and you cover the difference in cash.</p>
              <p>Lenders also test affordability at a higher rate than the one you will pay. Under OSFI Guideline B-20, federally regulated lenders qualify uninsured mortgages at the greater of the contract rate plus 2%, or 5.25% — the same formula for insured mortgages. OSFI reviews the 2% buffer and 5.25% floor at least annually.</p>
              <p>The minimum down payment follows price tiers — use the <a href="/finance/minimum-down-payment" className="text-[#FFFFFF] underline underline-offset-2">minimum down payment calculator</a>: 5% up to $500,000, then 5% plus 10% of the portion above $500,000 up to $1.5 million, and 20% at $1.5 million or more, the same for first-time and repeat buyers. The minimum is a floor, not a recommendation; below 20% down, mortgage insurance is required. Do not take on new debt, change jobs, or co-sign a loan without telling your broker first.</p>
            </div>
          </section>

          <section id="what-are-the-risks">
            <h2 className="text-2xl text-[#FFFFFF] font-bold mb-6 border-l-2 border-[#42E5F7] pl-4">What are the risks?</h2>
            <div className="space-y-4 text-[15px]">
              <p>Pre-construction can be a good way to buy, but the risks are real. The first risk is delay. Construction takes years, and occupancy and closing dates move. Tarion delay compensation is capped at $7,500, which may not cover your actual costs if you are renting or carrying two homes. Budget for a delay of several months.</p>
              <p>The second risk is price. Your purchase price is fixed, but the market value at closing is not. If values fall, the appraisal may come in below your purchase price and your lender will lend against the lower value — you must cover the gap in cash or risk defaulting. Published prices are also not verified: only 12 of the 696 parseable starting prices in Findle&apos;s records belong to portal-verified projects.</p>
              <p>The third risk is the deposit itself. Deposits are large, staged and due on fixed dates, even if your circumstances change. Tarion deposit protection also has limits: $60,000 or 10% up to $100,000 for freehold, and $20,000 for a condo. Assignment tax can erase the profit from selling the contract; interim occupancy fees pay no principal and can run for months; and the fine print — charges, levies, HST, assignment fees, extension rights — is all in the agreement. A price list is not the agreement. Have your own lawyer review the agreement before the cooling-off period ends.</p>
            </div>
          </section>

          <section id="checklist-before-you-sign">
            <h2 className="text-2xl text-[#FFFFFF] font-bold mb-6 border-l-2 border-[#42E5F7] pl-4">Checklist: before you sign</h2>
            <p className="text-[15px] mb-4">Work through these steps in order. They fold in the old Buyer Questionnaire questions — markets, end-use or investment, unit type, timeline, priorities.</p>
            <ol className="list-decimal pl-6 space-y-2 text-[15px]">
              <li>Decide your purpose — end-use, investment, or both — and your top five priorities.</li>
              <li>Choose your markets, cities, unit type, and target closing timeline.</li>
              <li>Get a mortgage pre-approval; confirm down payment, stress-test result, low-appraisal plan.</li>
              <li>Confirm you can fund every deposit instalment on its due date.</li>
              <li>Get the full agreement, disclosure statement and Condominium Buyer&apos;s Guide, and send them to your lawyer the same day.</li>
              <li>Have your lawyer explain cooling-off rights, the assignment clause, deposit limits, development charges, extension rights.</li>
              <li>Confirm which HST rebates apply, who claims them, and the March 31, 2027 enhanced-relief deadline.</li>
              <li>For a condo, ask the expected interim occupancy length and monthly fee.</li>
              <li>Get a written closing-cost estimate from your lawyer.</li>
              <li>Check the builder&apos;s Tarion record; for freehold, diarise the 45-day Tarion notice.</li>
              <li>If investing, get tax advice on rebates, assignment and flipping.</li>
              <li>Sign only when agreement, deposits, financing and closing costs all work on paper; keep copies.</li>
            </ol>
          </section>

          <section id="glossary">
            <h2 className="text-2xl text-[#FFFFFF] font-bold mb-6 border-l-2 border-[#42E5F7] pl-4">Glossary</h2>
            <dl className="grid md:grid-cols-2 gap-4 text-sm">
              <div className="p-4 bg-[#0E144E]/30 rounded-lg"><dt className="text-[#FFFFFF] font-bold">Agreement of Purchase and Sale (APS)</dt><dd className="text-[#9A9CA8]">Your contract with the builder.</dd></div>
              <div className="p-4 bg-[#0E144E]/30 rounded-lg"><dt className="text-[#FFFFFF] font-bold">Assignment</dt><dd className="text-[#9A9CA8]">Selling your rights under a purchase agreement to another buyer before closing.</dd></div>
              <div className="p-4 bg-[#0E144E]/30 rounded-lg"><dt className="text-[#FFFFFF] font-bold">Closing</dt><dd className="text-[#9A9CA8]">The date title transfers to you and the balance is due.</dd></div>
              <div className="p-4 bg-[#0E144E]/30 rounded-lg"><dt className="text-[#FFFFFF] font-bold">Common expenses</dt><dd className="text-[#9A9CA8]">Monthly condo fees for shared building costs and the reserve fund.</dd></div>
              <div className="p-4 bg-[#0E144E]/30 rounded-lg"><dt className="text-[#FFFFFF] font-bold">Condominium Act, 1998</dt><dd className="text-[#9A9CA8]">Ontario&apos;s condo law: disclosure, rescission, interim occupancy.</dd></div>
              <div className="p-4 bg-[#0E144E]/30 rounded-lg"><dt className="text-[#FFFFFF] font-bold">Cooling-off period</dt><dd className="text-[#9A9CA8]">A statutory cancellation period — 10 days for new condos now; for freehold from January 1, 2028.</dd></div>
              <div className="p-4 bg-[#0E144E]/30 rounded-lg"><dt className="text-[#FFFFFF] font-bold">Deposit</dt><dd className="text-[#9A9CA8]">Money paid to the builder in stages, held in trust, credited at closing.</dd></div>
              <div className="p-4 bg-[#0E144E]/30 rounded-lg"><dt className="text-[#FFFFFF] font-bold">Development charges</dt><dd className="text-[#9A9CA8]">Per-unit municipal fees for growth infrastructure, often passed to buyers.</dd></div>
              <div className="p-4 bg-[#0E144E]/30 rounded-lg"><dt className="text-[#FFFFFF] font-bold">Disclosure statement</dt><dd className="text-[#9A9CA8]">The developer&apos;s document on the project, unit, budget and risks.</dd></div>
              <div className="p-4 bg-[#0E144E]/30 rounded-lg"><dt className="text-[#FFFFFF] font-bold">HST rebate</dt><dd className="text-[#9A9CA8]">A refund of part of the HST on a new home — standard, first-time or enhanced.</dd></div>
              <div className="p-4 bg-[#0E144E]/30 rounded-lg"><dt className="text-[#FFFFFF] font-bold">Interim occupancy</dt><dd className="text-[#9A9CA8]">Living in a condo before title transfers; the monthly fee covers no principal.</dd></div>
              <div className="p-4 bg-[#0E144E]/30 rounded-lg"><dt className="text-[#FFFFFF] font-bold">Land transfer tax</dt><dd className="text-[#9A9CA8]">Tax on the property transfer in Ontario, plus a municipal tax in Toronto.</dd></div>
              <div className="p-4 bg-[#0E144E]/30 rounded-lg"><dt className="text-[#FFFFFF] font-bold">Occupancy fee</dt><dd className="text-[#9A9CA8]">The monthly interim-occupancy fee, capped at interest, estimated taxes and common expenses.</dd></div>
              <div className="p-4 bg-[#0E144E]/30 rounded-lg"><dt className="text-[#FFFFFF] font-bold">Stress test</dt><dd className="text-[#9A9CA8]">The lender check qualifying you at contract rate plus 2%, or 5.25%, whichever is greater.</dd></div>
              <div className="p-4 bg-[#0E144E]/30 rounded-lg"><dt className="text-[#FFFFFF] font-bold">Tarion</dt><dd className="text-[#9A9CA8]">The body backing Ontario&apos;s new-home warranty and deposit protection.</dd></div>
            </dl>
          </section>

          {/* Primary CTA */}
          <p className="text-[15px]">
            <strong className="text-[#FFFFFF]">One next step:</strong> browse the{' '}
            <a href="/directory" className="text-[#FFFFFF] underline underline-offset-2">Ontario pre-construction directory</a>{' '}
            to compare projects, then bring this checklist to your lawyer before you sign anything.
          </p>

          {/* Sources */}
          <section>
            <h2 className="text-xl text-[#FFFFFF] font-bold mb-4">Sources</h2>
            <ul className="space-y-2 text-sm">
              <li><a href="https://www.ontario.ca/laws/statute/98c19" target="_blank" rel="noopener" className="text-[#42E5F7] hover:underline">Condominium Act, 1998, ss. 73, 74, 80 — ontario.ca</a></li>
              <li><a href="https://www.ontario.ca/laws/regulation/260290" target="_blank" rel="noopener" className="text-[#42E5F7] hover:underline">O. Reg. 290/26 (freehold cooling-off from Jan 1, 2028) — ontario.ca</a></li>
              <li><a href="https://www.hcraontario.ca/conduct-requirements/hcra-directives-advisories/" target="_blank" rel="noopener" className="text-[#42E5F7] hover:underline">HCRA Directives &amp; Advisories, Nov 2026 — hcraontario.ca</a></li>
              <li><a href="https://www.tarion.com" target="_blank" rel="noopener" className="text-[#42E5F7] hover:underline">Tarion: warranty, deposit protection, 45-day notice — tarion.com</a></li>
              <li><a href="https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/charge-collect-home-construction.html" target="_blank" rel="noopener" className="text-[#42E5F7] hover:underline">CRA: new housing rebate, first-time rebate, assignments, flipping rule — canada.ca</a></li>
              <li><a href="https://www.ontario.ca/page/building-more-homes-faster" target="_blank" rel="noopener" className="text-[#42E5F7] hover:underline">Ontario: HST relief and worked examples — ontario.ca</a></li>
              <li><a href="https://www.ontario.ca/document/land-transfer-tax/calculating-land-transfer-tax" target="_blank" rel="noopener" className="text-[#42E5F7] hover:underline">Ontario: land transfer tax — ontario.ca</a></li>
              <li><a href="https://www.toronto.ca" target="_blank" rel="noopener" className="text-[#42E5F7] hover:underline">City of Toronto: MLTT rates and development charges — toronto.ca</a></li>
              <li><a href="https://www.mississauga.ca" target="_blank" rel="noopener" className="text-[#42E5F7] hover:underline">Mississauga: development charges, Aug 1, 2026–Jan 31, 2027 — mississauga.ca</a></li>
              <li><a href="https://www1.brampton.ca" target="_blank" rel="noopener" className="text-[#42E5F7] hover:underline">Brampton: development charges, Feb 1, 2026 — brampton.ca</a></li>
              <li><a href="https://www.osfi-bsif.gc.ca/en/supervision/financial-institutions/banks/minimum-qualifying-rate-uninsured-mortgages" target="_blank" rel="noopener" className="text-[#42E5F7] hover:underline">OSFI: minimum qualifying rate — osfi-bsif.gc.ca</a></li>
              <li><a href="https://www.findle.global/research/ontario-deposit-tracker" className="text-[#42E5F7] hover:underline">Findle Global: Deposit and Price Ranges Trackers, Dec 1, 2026 — findle.global</a></li>
            </ul>
            <p className="text-[13px] text-[#9A9CA8] mt-6 leading-relaxed">Educational disclaimer: general information about buying pre-construction homes in Ontario — not legal, tax or financial advice, and not an offer to sell any property. Rules, rates and rebate programs change; confirm anything that affects your money with your own lawyer, accountant or mortgage broker before you sign.</p>
          </section>

        </div>

        {/* Footer */}
        <footer className="mt-24 pt-12 border-t border-slate-900 text-center">
          <p className="text-[#FFFFFF] font-bold mb-2">FINDLE GLOBAL</p>
          <p className="text-[#9A9CA8] text-sm italic">Discover Tomorrow Today.</p>
          <p className="text-[#9A9CA8] text-xs mt-4">connect@findle.global | 905-805-4955</p>
        </footer>
      </div>
    </div>
  );
}
