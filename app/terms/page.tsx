"use client";

import { AiOutlineClose } from 'react-icons/ai';

// Phase 1 item 1.6 (Nov 25, 2026) — Terms of Use for Findle Global.
// DRAFT legal text: Sam / counsel must review and approve before it is
// treated as final. Plain-English, honest about what Findle is and is
// not: a technology platform, NOT a licensed brokerage and NOT a bank or
// mortgage brokerage. Brokerage services are provided by Sam Sharma,
// REALTOR®, Century 21 Property Zone Realty Inc., Brokerage. No licence
// numbers, registration claims or guarantees are invented here. Per
// Sam's standing rule, no broker compensation terms appear anywhere
// on findle.global.

export default function TermsOfUse() {
  return (
    <div className="min-h-screen bg-[#060D36] text-[#D9D9D9] font-sans py-20">
      <div className="max-w-3xl mx-auto px-6 relative">

        {/* Cross Button */}
        <button
          onClick={() => window.history.back()}
          className="absolute -top-10 right-0 p-2 text-[#9A9CA8] hover:text-[#FFFFFF] transition-colors"
          aria-label="Close"
        >
          <AiOutlineClose size={28} />
        </button>

        {/* Header */}
        <header className="mb-12 mt-8">
          <h1 className="text-4xl font-bold text-[#FFFFFF] mb-4">Terms of Use</h1>
          <p className="text-[#9A9CA8] text-sm tracking-widest uppercase">Last Updated: November 25, 2026</p>
        </header>

        {/* Content */}
        <article className="space-y-8 leading-relaxed text-[#D9D9D9]">
          <section>
            <h2 className="text-xl font-semibold text-[#FFFFFF] mb-3">1. Introduction</h2>
            <p>These Terms of Use (&ldquo;Terms&rdquo;) govern your use of findle.global (&ldquo;Findle Global&rdquo;, &ldquo;Findle&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;, &ldquo;our&rdquo;). By using this website, you agree to these Terms and to our Privacy Policy. If you do not agree, please do not use the website. We have written these Terms in plain language on purpose — if anything is unclear, contact us at connect@findle.global before you rely on it.</p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-[#FFFFFF] mb-3">2. Who We Are</h2>
            <p>Findle is owned and operated by Sam Sharma Realty and publishes information about new-build (pre-construction) projects in Ontario. Owner: Sam Sharma Realty. Brokerage services on this website are provided by Sam Sharma, REALTOR&reg;, Century 21 Property Zone Realty Inc., Brokerage, 5 Montpelier Street, Unit 313, Brampton, ON L6Y 6H4 (RECO licence 9628895). Findle is also <strong>not a bank, lender, or mortgage brokerage</strong> — we do not lend money, approve mortgages, or give mortgage advice.</p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-[#FFFFFF] mb-3">3. What Findle Does</h2>
            <p>Findle provides:</p>
            <ul className="list-disc pl-5 space-y-2 mt-2">
              <li><strong>Project information</strong> — listings, pricing, deposit structures, floor plans and availability for new-build projects, as published by builders and developers.</li>
              <li><strong>Ask Findle</strong> — AI-assisted answers that search our project records to help you shortlist homes. Answers are a starting point, not advice.</li>
              <li><strong>Project updates</strong> — notice of launches, floor plans and pricing for projects you register interest in; availability is confirmed with the builder.</li>
              <li><strong>Finance introductions</strong> — if you ask for one, we introduce you to a licensed mortgage professional. Only your contact details and the mortgage service and property type you asked about are shared — never your financial details. An introduction is not a mortgage application and implies no approval.</li>
              <li><strong>Tools and guides</strong> — deposit and cash-needed calculators, comparisons and buyer guides to help you plan.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-[#FFFFFF] mb-3">4. Accuracy — No Guarantee on Pricing or Availability</h2>
            <p>Project prices, deposit amounts, incentives, availability and launch dates are published by builders and developers and can change without notice. A price shown as &ldquo;from&rdquo; is a starting price for the project, not the price of every home in it. Deposit figures are as published by the builder for that project. We work to keep information current and to mark what is not yet verified, but <strong>we do not guarantee that any price, deposit, incentive or availability shown here is current, complete or correct</strong>. Always confirm pricing, deposits, availability and terms directly with the builder or with Sam Sharma before making a decision. Nothing on this website is a promise that a home, price or incentive will be available to you.</p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-[#FFFFFF] mb-3">5. Your Responsibilities</h2>
            <ul className="list-disc pl-5 space-y-2">
              <li>Give accurate contact details when you enquire, register, or request a call, and keep them up to date.</li>
              <li>Use the website for lawful purposes only. Do not misuse it, attempt to access systems you are not authorised for, copy or scrape project data in bulk, or submit false, misleading or harmful information.</li>
              <li>Do not rely on Ask Findle answers, calculators or guides as legal, financial, tax or mortgage advice — speak to a qualified professional for advice about your own situation.</li>
              <li>You are responsible for anything you submit through a form or chat, and for keeping your account credentials private if you create an account.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-[#FFFFFF] mb-3">6. MLS&reg; Listing Data (IDX/VOW)</h2>
            <p>Where MLS&reg; listing data is shown on this website under an approved Internet Data Exchange (IDX) or Virtual Office Website (VOW) agreement, it is provided for your <strong>personal, non-commercial use only</strong>. You may not copy, redistribute, republish, or use listing data for any commercial purpose. Listing information is deemed reliable but is not guaranteed accurate or complete, and each listing credits its listing brokerage. Nothing on this website is intended to solicit buyers or sellers currently under written agreement.</p>
            <p>Sold and historical listing data, where available, is provided through the VOW only to <strong>registered users who sign in and accept these Terms</strong>; it is not displayed publicly. By registering for VOW access you agree to use sold and historical data for your own personal purposes only, not to redistribute it, and to keep your account credentials private. We may suspend VOW access for misuse.</p>
            <p>Listing data is intended only for consumers with a bona fide interest in buying, selling or leasing real estate. An IDX display is not a complete reflection of all properties available through the MLS&reg; System, and display permissions for each listing are honoured. Where an approved feed is active, listing information is refreshed at least every 24 hours and each listing credits its listing brokerage. Scraping, automated collection, republishing, or providing listing data to an artificial-intelligence system is prohibited. Access to sold or historical data through the VOW reflects a lawful broker-consumer relationship with Sam Sharma, REALTOR&reg;, Century 21 Property Zone Realty Inc., Brokerage, for that data access; it does not by itself create a representation agreement.</p>
            <p>The trademarks MLS&reg;, Multiple Listing Service&reg; and REALTOR&reg; are owned or controlled by The Canadian Real Estate Association (CREA) and identify professional services provided by REALTOR&reg; members of CREA.</p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-[#FFFFFF] mb-3">7. Intellectual Property</h2>
            <p>The Findle name, logo, website design and original content on this website belong to Findle Global or its licensors. Project images, floor plans, renderings and builder names belong to their respective builders and developers. You may view and print pages for your own personal, non-commercial use. You may not copy, reproduce, republish or distribute site content for commercial purposes without our written permission.</p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-[#FFFFFF] mb-3">8. Marketing Messages and Your Consent</h2>
            <p>We only send you marketing messages — such as market updates, new listings and launch alerts — if you have opted in by ticking the marketing box on a form. Marketing consent is always separate from the consent to contact you about a specific request you made, and it is never pre-ticked. <strong>You may withdraw your marketing consent at any time</strong> by using the unsubscribe link in any marketing email, or by emailing connect@findle.global. Withdrawing marketing consent does not stop us replying to a request you have already made. Our Privacy Policy explains what we collect and how we use it.</p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-[#FFFFFF] mb-3">9. Limitation of Liability</h2>
            <p>This website and its tools are provided &ldquo;as is&rdquo;, without warranties of any kind. To the fullest extent permitted by law, Findle Global is not liable for any loss or damage arising from your use of the website, from a builder changing a price, deposit, incentive or availability, from the accuracy of third-party information shown here, or from decisions you make based on information on this website. Nothing in these Terms limits liability that cannot be limited under Ontario law.</p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-[#FFFFFF] mb-3">10. Changes to These Terms</h2>
            <p>We may update these Terms from time to time. The updated version will be posted on this page with a new &ldquo;Last Updated&rdquo; date. If you continue to use the website after a change, you accept the updated Terms.</p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-[#FFFFFF] mb-3">11. Governing Law</h2>
            <p>These Terms are governed by the laws of Ontario and the laws of Canada applicable in Ontario. Any dispute will be resolved in the courts of Ontario.</p>
          </section>

          <section className="bg-[#0E144E]/70 border border-[#263C6D] p-6 rounded-lg mt-10">
            <h3 className="text-[#FFFFFF] font-bold mb-2">Questions?</h3>
            <p>Findle Global</p>
            <p className="text-[#FFFFFF] font-sans">connect@findle.global</p>
            <p className="text-[#FFFFFF] font-sans">905-805-4955</p>
          </section>
        </article>

      </div>
    </div>
  );
}
