"use client";

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';

// C2 (Phase C): the cooling-off answer is now a condensed 40–60-word form
// written from lib/cooling-off.ts, so the COOLING_OFF_SHORT_ANSWER import
// is gone. FAQPage JSON-LD below is auto-generated from faqData.

const faqData = [
  {
    section: "Buying basics",
    questions: [
      {
        q: "What is a pre-construction home?",
        a: "A pre-construction home is a new home bought directly from a builder before it is built. You choose a floor plan and finishes from the builder's price list, sign an Agreement of Purchase and Sale, and pay deposits in stages while construction proceeds. You move in at occupancy or closing, years after signing, not at purchase.",
        readMore: { label: "Buying pre-construction, step by step", href: "/guide#what-is-pre-construction-and-how-is-it-different-from-resale" },
      },
      {
        q: "What is Findle Global?",
        a: "Findle Global, Ontario's pre-construction marketplace, lists new-home projects across Ontario so buyers can compare builders, prices, and deposit terms in one place. It is a proptech platform, not a brokerage, and it does not sell homes or represent buyers or sellers. Browsing projects and registering interest are free.",
        readMore: { label: "How Findle works", href: "/guide" },
      },
      {
        q: "Is Findle Global a real estate brokerage?",
        a: "No. Findle Global is a proptech platform, not a real estate brokerage. It does not sell properties directly, represent buyers or sellers, or take part in negotiations. It gives you project information, deposit schedules, and price ranges so you can compare options, then connect with a licensed agent or lawyer before you sign anything.",
        readMore: { label: "What Findle does and does not do", href: "/guide" },
      },
      {
        q: "What is VIP registration?",
        a: "Registration means joining a builder's interest list before a project launches to the public. Registered buyers often get early access to floor plans, pricing, and unit selection, plus launch-day invitations. It is not a purchase and it costs nothing on Findle. You still need a lawyer to review the agreement before you sign.",
        readMore: { label: "Registration and launch access", href: "/guide" },
      },
    ],
  },
  {
    section: "Deposits & money",
    questions: [
      {
        q: "How much deposit do I need for a pre-construction home?",
        a: "There is no standard Ontario deposit. Builders set the amount in your Agreement of Purchase and Sale, and it is part of your down payment, not an extra cost. Across the 51 Findle projects that publish deposit terms, the median stated total is $100,000, ranging from $10,000 to $350,000. Your lawyer should confirm the exact figure before you sign.",
        readMore: { label: "Deposit totals in Findle's records", href: "/research/ontario-deposit-tracker" },
      },
      {
        q: "How does a staged deposit schedule work?",
        a: "Most published schedules split the deposit into instalments over the construction period, commonly $20,000 at signing, then further amounts at 30, 60, 90, 120, and 180 days. In Findle's records, 36 of 51 projects with deposit information show a staged structure, and none show a single lump sum. Missing an instalment can breach your agreement, so calendar every due date.",
        readMore: { label: "How staged deposit schedules work", href: "/learn/pre-construction-deposit-schedules" },
      },
      {
        q: "Who holds my deposit money?",
        a: "Deposits are generally held in trust by the builder's lawyer, not by the builder. Tarion also backstops deposit protection: up to $60,000 for a freehold home priced at $600,000 or less, 10% up to $100,000 above that, and $20,000 for a condominium unit. Confirm the current limits with Tarion and your lawyer before relying on them.",
        readMore: { label: "Tarion deposit protection limits", href: "/guide#what-does-tarion-warranty-cover" },
      },
      {
        q: "What happens to my deposit if the deal doesn't close?",
        a: "If you cancel a new condominium inside the 10-day cooling-off period, your deposit must be returned. After that window, walking away is a breach of your agreement, and you risk losing your deposit and facing further legal exposure. If the builder fails to complete, Tarion deposit protection may cover part of your deposit, within its limits.",
        readMore: { label: "Cancelling and deposit protection", href: "/guide#what-is-the-10-day-cooling-off-period-and-does-it-apply-to-freehold-homes" },
      },
    ],
  },
  {
    section: "Taxes & rebates",
    questions: [
      {
        q: "What is the Ontario enhanced HST rebate, and who qualifies?",
        a: "For agreements signed April 1, 2026 to March 31, 2027, buyers can receive up to $130,000 in HST relief, the full 13% HST on homes up to $1 million. It combines Ontario's Enhanced New Housing Rebate, up to $80,000, and the federal Ontario New Home Affordability Payment, up to $50,000. All buyers may qualify, not only first-time buyers.",
        readMore: { label: "The $130,000 enhanced HST relief", href: "/guide#what-hst-rebates-apply-to-a-new-home" },
      },
      {
        q: "What is the federal first-time buyer GST/HST rebate?",
        a: "Under Bill C-4, eligible first-time buyers can receive up to $50,000, 100% of the 5% federal part of HST on a new home up to $1 million, phasing out to zero at $1.5 million. Applications are open. First-time buyer has a specific CRA definition, so check it against your own history before counting on this rebate.",
        readMore: { label: "Federal first-time buyer rebate", href: "/guide#what-hst-rebates-apply-to-a-new-home" },
      },
      {
        q: "What is the Ontario HST rebate — first-time buyer and standard?",
        a: "Ontario rebates the 8% provincial part of HST for eligible first-time buyers, up to $80,000 on a new home up to $1 million. The standard rebate is different: 75% of the provincial part, up to $24,000. The streams overlap by design and do not add together, so your lawyer and tax adviser should confirm which stream your purchase falls under.",
        readMore: { label: "Ontario HST rebates explained", href: "/guide#what-hst-rebates-apply-to-a-new-home" },
      },
      {
        q: "How much land transfer tax will I pay, and is there a first-time buyer refund?",
        a: "Ontario land transfer tax is charged in marginal brackets, from 0.5% to 2.5%, and Toronto adds its own municipal land transfer tax on top. Eligible first-time buyers can claim up to $4,000 back from Ontario and up to $4,475 from Toronto, a combined $8,475. Claim at registration, or apply to the relevant authority within 18 months of the transfer.",
        readMore: { label: "Land transfer tax and first-time refunds", href: "/guide#what-closing-costs-should-i-expect" },
      },
      {
        q: "What does 'net of HST rebate' mean in a listing price?",
        a: "It means the rebate is already reflected in the price. The rebate is assigned to the builder and credited in the net price, so there is no further rebate coming at closing. Never subtract another rebate from a net price, or you will count the same relief twice. Your Agreement of Purchase and Sale states which way your purchase works.",
        readMore: { label: "Net prices and HST rebates", href: "/guide#what-hst-rebates-apply-to-a-new-home" },
      },
    ],
  },
  {
    section: "Warranty & legal",
    questions: [
      {
        q: "What does the Tarion warranty cover?",
        a: "Tarion administers Ontario's mandatory new-home warranty: 1 year for workmanship and materials, 2 years for water penetration and major systems, and 7 years for major structural defects. Coverage runs from the date of possession and is limited to $400,000 for a freehold home and $300,000 for a condominium unit. Delayed closing compensation of up to $7,500 may apply.",
        readMore: { label: "Tarion warranty coverage periods", href: "/guide#what-does-tarion-warranty-cover" },
      },
      {
        q: "Do I need to register my freehold purchase with Tarion?",
        a: "From April 1, 2026, buyers of new freehold homes must give Tarion notice of the purchase within 45 days of signing the agreement. Buyers who register on time qualify for maximum deposit coverage; late or unregistered buyers fall under a separate fund capped at $15 million per year. All buyers keep the full construction warranty either way.",
        readMore: { label: "The 45-day Tarion notice for freehold buyers", href: "/guide#what-does-tarion-warranty-cover" },
      },
      {
        q: "What is the cooling-off period — for a condo vs a freehold home?",
        a: "For a new condominium bought from a developer, Ontario law gives you a 10-day rescission right under the Condominium Act, 1998, s. 73, by written notice. A new freehold home has no statutory cooling-off period today. A statutory 10-day freehold cooling-off period starts January 1, 2028, under O. Reg. 290/26, for agreements signed on or after that date.",
        readMore: { label: "Cooling-off periods, condo and freehold", href: "/guide#what-is-the-10-day-cooling-off-period-and-does-it-apply-to-freehold-homes" },
      },
      {
        q: "What are development charges and levies?",
        a: "Development charges are one-time municipal fees for growth infrastructure, often passed through to buyers at closing in cash. They vary by city and unit type: roughly $52,700 to $137,850 per unit in Toronto, $56,200 to $139,000 in Mississauga, and $60,000 to $154,100 in Brampton. Check whether your agreement caps them, because many projects publish no cap.",
        readMore: { label: "Development charges by city", href: "/guide#what-closing-costs-should-i-expect" },
      },
    ],
  },
  {
    section: "Occupancy & closing",
    questions: [
      {
        q: "What is interim occupancy, and how is it different from final closing?",
        a: "Interim occupancy applies to pre-construction condominiums: when your unit is ready to live in but the condominium corporation has not been registered, you move in and pay the builder a monthly occupancy fee. You do not own the unit and your mortgage has not started. Final closing happens later, once the building is registered and title transfers to you.",
        readMore: { label: "Interim occupancy vs final closing", href: "/guide#what-is-interim-occupancy-and-what-are-occupancy-fees" },
      },
      {
        q: "What is the occupancy fee, and what does it cover?",
        a: "The monthly occupancy fee is capped at three amounts: interest on the unpaid balance of the purchase price, an estimate for municipal taxes, and the projected monthly condo fee. It pays no principal, so the amount you owe stays the same. If actual taxes come in lower, the excess tax portion must be refunded when the deed is delivered.",
        readMore: { label: "How the occupancy fee is calculated", href: "/guide#what-is-interim-occupancy-and-what-are-occupancy-fees" },
      },
      {
        q: "What happens if occupancy or closing is delayed?",
        a: "If occupancy or closing is delayed, Tarion delayed-closing compensation of up to $7,500 may apply, under the rules in your agreement and its Tarion addendum. The warranty periods run from the date of possession, so the clock is already running during interim occupancy. Ask your lawyer what delay notice and proof your builder requires.",
        readMore: { label: "Delayed closing compensation", href: "/guide#what-does-tarion-warranty-cover" },
      },
      {
        q: "What closing costs are due in cash at final closing?",
        a: "At final closing, title transfers, your mortgage funds, and land transfer tax and remaining closing costs are due in cash. Those costs include legal fees and development charges your agreement passes through, which your mortgage does not cover. A freehold home has one closing date; a condo has interim occupancy first, then final closing after registration.",
        readMore: { label: "Closing costs at final closing", href: "/guide#what-closing-costs-should-i-expect" },
      },
    ],
  },
  {
    section: "Assignments",
    questions: [
      {
        q: "What is an assignment sale?",
        a: "An assignment is a transfer of your Agreement of Purchase and Sale to another buyer before final closing. You are selling the contract, not the home. The new buyer steps into your price, deposit schedule, and closing obligations, and the builder closes the sale with them. The assignee must arrange their own financing and qualify for a mortgage at closing.",
        readMore: { label: "Assignment sales explained", href: "/guide#what-is-an-assignment" },
      },
      {
        q: "Can I always assign my pre-construction contract?",
        a: "No, assignment is a permission, not a right. Your Agreement of Purchase and Sale governs: most builders require their consent, may charge a fee, and may set conditions or refuse. Only a few verified projects offer free assignment, so check the assignment clause with your lawyer before you sign, not when you want out. Your deposits stay with the contract.",
        readMore: { label: "Builder consent and assignment fees", href: "/guide#what-is-an-assignment" },
      },
      {
        q: "How is an assignment taxed?",
        a: "Since May 7, 2022, all assignment sales of new housing are taxable for GST/HST, with deposit reimbursement excluded only if stated in writing in the assignment agreement. Profit is taxed as business income if you held the right for less than 365 days under the flipping rule. Get tax advice before you assign.",
        readMore: { label: "Assignment tax: HST and the flipping rule", href: "/guide#what-is-an-assignment" },
      },
    ],
  },
  {
    section: "Mortgages",
    questions: [
      {
        q: "Do I need a mortgage pre-approval before buying pre-construction?",
        a: "Yes, get a realistic pre-approval early, but treat it as a diagnostic, not a guarantee. A standard rate hold lasts only 90 to 120 days, and your lender re-verifies your income, employment, and debts at final closing, which can be years after signing. Re-run your numbers with a mortgage professional six to nine months before your projected closing date.",
        readMore: { label: "Pre-approval for pre-construction", href: "/guide#do-i-need-a-mortgage-pre-approval" },
      },
      {
        q: "What is the mortgage stress test?",
        a: "Lenders qualify you at the higher of your contract rate plus 2% or 5.25%, under OSFI Guideline B-20 for uninsured mortgages. The same formula applies to insured mortgages under federal mortgage-insurance rules. OSFI reviews the 2% buffer and the 5.25% floor at least annually. The test does not apply to an uninsured straight switch at renewal.",
        readMore: { label: "The stress test, in plain terms", href: "/guide#do-i-need-a-mortgage-pre-approval" },
      },
      {
        q: "When does my mortgage start — during interim occupancy or at closing?",
        a: "Your mortgage does not start during interim occupancy. You pay the builder a monthly occupancy fee instead, and the mortgage funds only at final closing, once the condominium is registered and title transfers. That is why your lender re-checks your income and debts at closing, years after your original pre-approval. Keep your credit and employment steady until then.",
        readMore: { label: "Mortgages and interim occupancy", href: "/guide#what-is-interim-occupancy-and-what-are-occupancy-fees" },
      },
      {
        q: "Is my deposit part of my down payment, and what cash do I still need at closing?",
        a: "Your deposit is part of your down payment, not an extra cost, and it is paid in stages before closing. At closing you still need cash for land transfer tax, legal fees, and any development charges your agreement passes through. Plan for those costs separately, because your mortgage does not cover them. Ask your lawyer for a closing estimate first.",
        readMore: { label: "Deposits, down payments, and closing cash", href: "/guide#how-do-deposit-structures-work" },
      },
    ],
  },
  {
    section: "Using Findle",
    questions: [
      {
        q: "How do I search Findle for a pre-construction project?",
        a: "Use the project directory to filter Ontario projects by city, price, home type, and status, from Selling Now to Coming Soon. Each project page shows the starting price, builder, and any deposit terms the builder has published. Save projects you like and register interest to hear about launches first.",
        readMore: { label: "Browse the project directory", href: "/directory" },
      },
      {
        q: "How reliable are the prices on Findle?",
        a: "Treat Findle prices as a starting point, not a verified quote. Of 696 projects with a parseable starting price on December 1, 2026, only 12 belong to portal-verified projects checked against a builder price list. The other prices come from builder portals and web research. Confirm the current price with the builder before you rely on it.",
        readMore: { label: "How Findle prices are checked", href: "/research/ontario-price-ranges" },
      },
      {
        q: "What does the Deposit Tracker show?",
        a: "The Deposit Tracker shows deposit terms for the 51 Findle projects that publish them, as of December 1, 2026. The median stated total is $100,000, ranging from $10,000 to $350,000, and 70.6% show a staged structure. Toronto has no deposit data, so a missing schedule means unpublished, not no deposit.",
        readMore: { label: "Ontario Deposit Tracker", href: "/research/ontario-deposit-tracker" },
      },
      {
        q: "Who can I talk to about a project or a builder's terms?",
        a: "If you want help comparing projects or checking a builder's terms, talk to Sales at Sam Sharma Realty (Century 21 Property Zone Realty Inc., Brokerage). They can walk through deposit schedules, closing costs, and launch timing with you. Use the Talk to Sales page to book a call, or email connect@findle.global with your question.",
        readMore: { label: "Talk to Sales", href: "/talk-to-sam" },
      },
    ],
  },
];

export default function FAQPage() {
  const router = useRouter();
  const [openIndex, setOpenIndex] = useState<string | null>(null);

  const toggle = (id: string) => setOpenIndex(openIndex === id ? null : id);

  // F05: FAQPage schema drawn from the same faqData below — no invented
  // questions or answers.
  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqData.flatMap((s) =>
      s.questions.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: { '@type': 'Answer', text: item.a },
      })),
    ),
  };

  return (
    <div className="min-h-screen bg-white text-[#101828] font-sans">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />

      <main className="relative max-w-3xl mx-auto px-6 py-20">
        
        {/* Exit Control */}
        <div className="mb-12">
          <button 
            onClick={() => router.back()}
            className="type-label flex items-center gap-2 uppercase tracking-[0.2em] hover:text-[#060D36] transition-all"
          >
            <span className="text-lg">←</span> Exit
          </button>
        </div>

        <header className="mb-16">
          <h1 className="type-page-title mb-4">Pre-Construction FAQ: Ontario Buyers&apos; Questions Answered</h1>
          <p className="text-[#475467]">Findle Global, Ontario&apos;s pre-construction marketplace, answers the questions Ontario buyers ask most about deposits, taxes, warranty, occupancy, assignments, and mortgages.</p>
          <p className="text-[13px] text-[#6B7280] mt-3">Last reviewed: December 1, 2026</p>
        </header>

        {/* FAQ Accordion */}
        <div className="space-y-8">
          {faqData.map((section, sIdx) => (
            <div key={sIdx}>
              {/* C2: section headings are H2 categories now. Questions stay
                  accordion <button>s — a button cannot contain an <h3>, so
                  questions are not literal H3s (structural deviation, see
                  the Phase C pack). */}
              <h2 className="type-label uppercase tracking-[0.2em] text-[#101828] mb-4">{section.section}</h2>
              <div className="space-y-2">
                {section.questions.map((item, qIdx) => {
                  const id = `${sIdx}-${qIdx}`;
                  return (
                    <div key={qIdx} className="border border-[#E5E7EB] rounded-lg overflow-hidden bg-white shadow-sm">
                      <button 
                        onClick={() => toggle(id)}
                        className="w-full text-left p-4 flex justify-between items-center hover:bg-[#F9FAFB] transition-all"
                      >
                        <span className="font-semibold text-[#101828]">{item.q}</span>
                        <span className="text-[#101828]">{openIndex === id ? '−' : '+'}</span>
                      </button>
                      {/* F05: answers render in the initial HTML even when
                          collapsed (hidden until opened) — same visible
                          design, answers accessible to users and crawlers. */}
                      <div
                        hidden={openIndex !== id}
                        className="p-4 pt-0 text-[#475467] leading-relaxed border-t border-[#E5E7EB]"
                      >
                        <p>{item.a}</p>
                        {/* C2: "Read more" link per question. Not part of the
                            FAQPage JSON-LD (answers only) — schema untouched. */}
                        {item.readMore && (
                          <p className="mt-3">
                            <a href={item.readMore.href} className="font-semibold text-[#0E7490] hover:underline">
                              Read more: {item.readMore.label} →
                            </a>
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Footer Contact — C2: primary CTA is the guide; email stays. */}
        <div className="mt-20 border-t border-[#E5E7EB] pt-12 text-center">
          <p className="type-label mb-4">Still have questions?</p>
          <p className="mb-4">
            <a href="/guide" className="inline-block bg-[#060D36] text-white font-semibold px-6 py-3 rounded-lg hover:bg-[#151C67] transition-colors">Read the guide →</a>
          </p>
          <p>
            <a href="/talk-to-sam" className="text-[#0E7490] hover:underline">Talk to Sales</a>
            {' '}·{' '}
            <a href="mailto:connect@findle.global" className="text-[#0E7490] hover:underline">connect@findle.global</a>
          </p>
        </div>
      </main>
    </div>
  );
}