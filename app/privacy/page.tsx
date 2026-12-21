"use client";

// Phase 5 privacy policy published Dec 20, 2026 (Sam go): matches Phase 1-4
// consent capture, unsubscribe/suppression, and send-gate behaviour.
// No retention periods invented; deletion on request / as required by law.

import { AiOutlineClose } from 'react-icons/ai';

export default function PrivacyPolicy() {
  return (
    <div className="min-h-screen bg-[#060D36] text-[#D9D9D9] font-sans py-20">
      <div className="max-w-3xl mx-auto px-6 relative">
        <button
          onClick={() => window.history.back()}
          className="absolute -top-10 right-0 p-2 text-[#9A9CA8] hover:text-[#FFFFFF] transition-colors"
          aria-label="Close"
        >
          <AiOutlineClose size={28} />
        </button>
        <header className="mb-12 mt-8">
          <h1 className="text-4xl font-bold text-[#FFFFFF] mb-4">Privacy Policy</h1>
          <p className="text-[#9A9CA8] text-sm tracking-widest uppercase">Last Updated: December 20, 2026</p>
        </header>
        <article className="space-y-8 leading-relaxed text-[#D9D9D9]">
          <section>
            <h2 className="text-xl font-semibold text-[#FFFFFF] mb-3">1. Who We Are</h2>
            <p>Findle Global (&quot;Findle&quot;, &quot;we&quot;) operates findle.global: Canada-wide pre-construction project discovery, plus Ontario resale MLS® listings and rentals shown separately. Real estate services connected with Findle are provided through Sam Sharma Realty, Century 21 Property Zone Realty Inc., 5 Montpelier Street, Unit 313, Brampton, ON L6Y 6H4.</p><p className="mt-2">Privacy contact: Findle Global Privacy Office, <strong>connect@findle.global</strong>.</p>
          </section>
          <section>
            <h2 className="text-xl font-semibold text-[#FFFFFF] mb-3">2. What We Collect</h2>
            <ul className="list-disc pl-5 space-y-2">
<li>Name, email, phone — when you enquire, register VIP interest, request a call, join a waitlist, apply as an agent/provider, or create an account</li>
<li>City, property preferences, budget range, timeline, and the project or listing you asked about</li>
<li>Consent records: what you agreed to, the wording version, source form, channel (email/SMS/WhatsApp), and timestamp</li>
<li>Ask Findle questions — sent to our AI providers (Groq; Google Gemini as fallback) to interpret the search. We do not save chat history on our servers. Contact details shared in chat are stored as a lead only if you agree in chat to be contacted</li>
<li>Saved homes, comparisons, account preferences, finance-plan drafts — in your browser as a guest; in your account when signed in</li>
<li>Mortgage-introduction requests — only when you ask and consent (section 5)</li>
<li>Messages you send us by email, SMS, or WhatsApp, and delivery/opt-out records</li>
</ul><p className="mt-2 text-sm italic">Cookies: essential cookies keep you signed in. Google Analytics loads only if you click Accept on the cookie notice; declining means it never loads. First-party activity cookies only with consent; declining stops that tracking.</p>
          </section>
          <section>
            <h2 className="text-xl font-semibold text-[#FFFFFF] mb-3">3. Consent — Service vs Marketing (Separate)</h2>
            <p>Our forms use separate, unticked boxes:</p><ul className="list-disc pl-5 space-y-2 mt-2">
<li><strong>Service consent (required for the request):</strong> we may contact you about the specific thing you asked for (project, call, waitlist, account, introduction)</li>
<li><strong>Marketing consent (optional):</strong> market updates and new listings by email. Refusing marketing never blocks the service you requested</li>
</ul><p className="mt-2">We record consent source, wording version, channel, and time. Before any commercial message is sent, our system checks recorded consent and suppression lists; messages without the required consent are blocked and the block is logged.</p>
          </section>
          <section>
            <h2 className="text-xl font-semibold text-[#FFFFFF] mb-3">4. SMS and WhatsApp</h2>
            <p>We message by SMS/WhatsApp only where you gave consent for that channel or messaged us first. Reply <strong>STOP</strong> (also ARRET/ARRÊT, UNSUBSCRIBE, CANCEL, END, QUIT by SMS) to opt out; we record the suppression and do not reply to the STOP. WhatsApp STOP phrases work the same way. Opting out of marketing does not cancel service messages about a request you made; tell us if you want those stopped too.</p>
          </section>
          <section>
            <h2 className="text-xl font-semibold text-[#FFFFFF] mb-3">5. Who We Share With</h2>
            <p>We do not sell or license personal information. We share only:</p><ul className="list-disc pl-5 space-y-2 mt-2">
<li><strong>Builder/developer partners</strong> — when you register interest in their project</li>
<li><strong>Mortgage professional</strong> — only on your consented introduction request: contact details + service/property type to Nidhi Sharma, Mortgage Agent Level 2, Mortgage Alliance Company of Canada Inc. (FSRA Brokerage Licence #10530). Never your financial details</li>
<li><strong>Service providers</strong> who process information only to provide the service: Supabase (database and accounts, us-east-1, USA), Vercel (website hosting), Resend (email delivery), Twilio (SMS), Meta (WhatsApp Business messaging), Groq / Google Gemini (Ask Findle search interpretation), Google Analytics (only after cookie Accept), and OpenFreeMap (map tiles). Some providers process information outside Canada, including in the USA</li>
<li><strong>Legal authorities</strong> if required by law</li>
<li><strong>Successor entity</strong> on merger or acquisition, with notice</li>
</ul>
          </section>
          <section>
            <h2 className="text-xl font-semibold text-[#FFFFFF] mb-3">6. Withdrawal / Unsubscribe</h2>
            <p>Every marketing email carries one-click unsubscribe. Unsubscribing stops marketing email and records a suppression so it stays stopped; service messages about your own requests may continue (section 4). You may withdraw any consent at any time via connect@findle.global. Withdrawal does not affect processing already done.</p>
          </section>
          <section>
            <h2 className="text-xl font-semibold text-[#FFFFFF] mb-3">7. Retention</h2>
            <p>We keep personal information only as long as needed for the purpose it was collected, to prove consent or opt-out, or as required by law. You may request deletion at any time via connect@findle.global; we will delete or anonymize it unless we must keep it for a legal or consent-proof reason, and we will tell you if so. Guest browser data stays until you clear your browser.</p>
          </section>
          <section>
            <h2 className="text-xl font-semibold text-[#FFFFFF] mb-3">8. Security and Breach Notice</h2>
            <p>Access is restricted by role and internal access is need-to-know. If a breach creates a real risk of significant harm, we will notify affected individuals and the Privacy Commissioner of Canada as PIPEDA requires, and keep a breach record.</p>
          </section>
          <section>
            <h2 className="text-xl font-semibold text-[#FFFFFF] mb-3">9. Your Rights</h2>
            <p>Under PIPEDA you may request access, correction, or deletion of your personal information: connect@findle.global. We respond within 30 days.</p>
          </section>
          <section>
            <h2 className="text-xl font-semibold text-[#FFFFFF] mb-3">10. Changes</h2>
            <p>We will post changes here with a new date.</p>
          </section>
          <section className="bg-[#0E144E]/70 border border-[#263C6D] p-6 rounded-lg mt-10">
            <h3 className="text-[#FFFFFF] font-bold mb-2">Questions?</h3>
            <p>Findle Global Privacy Office</p>
            <p className="text-[#FFFFFF] font-sans">connect@findle.global</p>
            <p>5 Montpelier Street, Unit 313, Brampton, ON L6Y 6H4</p>
          </section>
        </article>
      </div>
    </div>
  );
}
