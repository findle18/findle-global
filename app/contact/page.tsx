"use client";

import { useState } from 'react';
import { AiFillInstagram, AiFillLinkedin, AiFillYoutube, AiFillFacebook, AiOutlineTikTok, AiOutlineWhatsApp } from 'react-icons/ai';
import { useRouter } from 'next/navigation';
import ConsentLinks from '../components/ConsentLinks';
import BrokerageIdentity from '../components/BrokerageIdentity';

// Contact page — submits to Findle's own /api/service-request
// (requestType "callback"), the same intake as Talk to Findle Expert.
// It writes a service_requests row + a CRM lead (source='talk_to_sam',
// stage='Contact requested'), which the 15-min lead-notify job emails
// to Sam. No third-party form service is involved.
//
// Previously this page used Formspree (@formspree/react), which submits
// via fetch to https://formspree.io — an origin NOT in the site CSP's
// connect-src, so the browser blocked every submit and the page showed
// no error (the silent failure Sam hit on 2026-11-07). Formspree is
// gone from this page; the package stays installed because the Five
// Oaks page still posts a plain HTML form to formspree.io (form-action
// in the CSP covers that native submit).

const WA_LINK =
  'https://wa.me/14374320003?text=' +
  encodeURIComponent('Hi Findle, I have a question about a pre-construction home.');

const ROLES = ['Buyer', 'Investor', 'Agent', 'Builder'] as const;

export default function ContactPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    role: '',
    project: '',
    areas: '',
    budget: '',
    timeline: '',
    message: '',
    serviceConsent: false,
    marketingConsent: false,
  });
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const set = (k: string, v: string | boolean) => setForm({ ...form, [k]: v });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!form.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setError('Please add your name and a valid email address.');
      return;
    }
    if (form.phone && form.phone.length !== 10) {
      setError('Please enter a 10-digit phone number, or leave it blank.');
      return;
    }
    if (!form.message.trim()) {
      setError('Please tell us how we can help.');
      return;
    }
    if (!form.serviceConsent) {
      setError('Please confirm Sam Sharma Realty may contact you about this message.');
      return;
    }
    setSending(true);
    try {
      const r = await fetch('/api/service-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone || null,
          requestType: 'callback',
          message: form.message.trim(),
          contactConsent: form.serviceConsent,
          marketingConsent: form.marketingConsent,
          details: {
            role: form.role || undefined,
            project: form.project.trim() || undefined,
            areas: form.areas.trim() || undefined,
            budget: form.budget || undefined,
            timeline: form.timeline || undefined,
          },
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Could not send your message.');
      setDone(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again or chat with us on WhatsApp.');
    } finally {
      setSending(false);
    }
  };

  if (done) {
    return (
      <div className="min-h-screen bg-[#060D36] flex items-center justify-center text-[#FFFFFF] text-center p-8 relative">
        {/* The Cross Button */}
        <button
          onClick={() => router.back()}
          className="absolute top-10 right-10 text-[#9A9CA8] hover:text-[#FFFFFF] transition-all text-2xl"
          aria-label="Close"
        >
          ✕
        </button>

        <div>
          <h2 className="text-3xl font-bold mb-4">MESSAGE RECEIVED</h2>
          <p className="text-[#D9D9D9]">Thank you for reaching out. We will be in touch shortly.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#060D36] text-[#D9D9D9] font-sans">
      <div className="max-w-5xl mx-auto px-6 py-12">

        {/* Hero Section */}
        <header className="py-20 text-center">
          <h2 className="text-[10px] tracking-[0.3em] uppercase text-[#FFFFFF] mb-4">Contact Us</h2>
          <h1 className="text-5xl md:text-7xl font-bold text-[#FFFFFF] mb-6">Contact Findle Global About Ontario Pre-Construction</h1>
          {/* C4 (Phase C): 200+ word intro. Contact details are the D3-confirmed
              ones only (connect@findle.global, 905-805-4955; WhatsApp stays on
              the 437 API number); hours and
              response-time lines are kept verbatim from the live page. No
              street address — none is published anywhere. */}
          <div className="text-lg text-[#D9D9D9] max-w-2xl mx-auto space-y-4 text-left">
            <p>
              Findle Global, Ontario&apos;s pre-construction marketplace — this page is
              the way to reach the team behind it — whether you have a question about a
              project, a problem with the site, or an idea for a partnership.
            </p>
            <p>
              Email us at connect@findle.global, or call 905-805-4955. We are
              available Mon–Fri, 9AM–6PM EST, and we typically respond within 1
              business day. If your question is urgent, WhatsApp is the fastest way to
              reach us during those hours — the button is next to the form.
            </p>
            <p>
              This page is for buyers, investors, agents and builders. If you are
              buying, tell us the project or area you are looking in, your budget and
              your timeline. If you are an agent or a builder, say so in your message
              and tell us what you would like to list or discuss. Builders and agents
              can also read about{' '}
              <a href="/partner" className="text-[#FFFFFF] underline underline-offset-2">partnering with Findle Global</a>.
            </p>
            <p>
              For a quick question about a home, you can also{' '}
              <a href="/ask" className="text-[#FFFFFF] underline underline-offset-2">ask Findle directly</a>,
              or send Sam a request through{' '}
              <a href="/talk-to-sam" className="text-[#FFFFFF] underline underline-offset-2">Talk to Sales</a>,
              or{' '}
              <a href="/directory" className="text-[#FFFFFF] underline underline-offset-2">browse the project directory</a>
              {' '}to see what is listed. For anything else, use the form on this page —
              it goes to the same team, and it is the best place to leave a detailed
              message we can act on.
            </p>
            <p className="text-[13px] text-[#9A9CA8]">Last reviewed: December 1, 2026</p>
          </div>
        </header>

        <div className="grid md:grid-cols-2 gap-16">

          {/* Contact Details */}
          <div className="space-y-12">
            <section>
              <h3 className="text-[#FFFFFF] font-semibold mb-6 flex items-center gap-2">
                <span className="w-1.5 h-1.5 bg-[#151C67] rounded-full" /> Get In Touch
              </h3>
              <div className="space-y-4 text-[#D9D9D9]">
                <p><strong>General:</strong> connect@findle.global</p>
                <p><strong>Partnerships:</strong> connect@findle.global</p>
                <p><strong>Call:</strong> <a href="tel:+19058054955" className="underline decoration-[#42E5F7] underline-offset-2 hover:text-[#FFFFFF]">905-805-4955</a></p>
                <p className="text-xs text-[#9A9CA8] italic">Mon – Fri, 9AM – 6PM EST</p>
              </div>
              {/* Owner / brokerage identity (RECO + PropTx IDX/VOW) */}
              <BrokerageIdentity variant="contact" />
            </section>

            <section>
              <h3 className="text-[#FFFFFF] font-semibold mb-4">Our Markets</h3>
              <p className="text-sm border-l border-[#263C6D] pl-4">Ontario, Canada<br />UAE & UK — Coming Soon</p>
            </section>
          </div>

          {/* Form */}
          <div className="space-y-4">
            {/* WhatsApp — fastest way to reach the team */}
            <a
              href={WA_LINK}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-3 w-full bg-[#151C67] text-white font-bold py-4 rounded-2xl hover:bg-[#060D36] transition-colors shadow-md"
            >
              <AiOutlineWhatsApp className="text-2xl" aria-hidden="true" />
              Chat on WhatsApp
            </a>
            <p className="text-[11px] text-center text-[#9A9CA8] -mt-1">Fastest reply — Mon–Fri, 9AM–6PM EST. Or send the form below.</p>

            <form onSubmit={submit} className="bg-[#0E144E]/50 border border-[#263C6D] p-8 rounded-2xl space-y-6">
              <div className="grid grid-cols-1 gap-4">
                <input
                  type="text"
                  name="name"
                  placeholder="Full Name"
                  required
                  value={form.name}
                  onChange={(e) => set('name', e.target.value)}
                  className="bg-transparent border border-[#263C6D] p-3 rounded-lg focus:border-[#42E5F7] outline-none transition"
                />
                <input
                  type="email"
                  name="email"
                  placeholder="Email Address"
                  required
                  value={form.email}
                  onChange={(e) => set('email', e.target.value)}
                  className="bg-transparent border border-[#263C6D] p-3 rounded-lg focus:border-[#42E5F7] outline-none transition"
                />

                <input
                  type="tel"
                  name="phone"
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="Phone (Optional)"
                  value={form.phone}
                  onChange={(e) => set('phone', e.target.value.replace(/\D/g, '').slice(0, 10))}
                  className="bg-transparent border border-[#263C6D] p-3 rounded-lg focus:border-[#42E5F7] outline-none transition"
                />

                <select
                  name="role"
                  value={form.role}
                  onChange={(e) => set('role', e.target.value)}
                  className="bg-transparent border border-[#263C6D] p-3 rounded-lg focus:border-[#42E5F7] outline-none text-[#D9D9D9]"
                >
                  <option value="">I am a...</option>
                  {ROLES.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>

                {/* Structured fields (Days 8–30): optional, stored via
                    the existing whitelisted details keys. No auto-reply
                    or send behaviour changes. */}
                <input
                  type="text"
                  name="project"
                  placeholder="Project you're asking about (Optional)"
                  value={form.project}
                  onChange={(e) => set('project', e.target.value)}
                  className="bg-transparent border border-[#263C6D] p-3 rounded-lg focus:border-[#42E5F7] outline-none transition"
                />
                <input
                  type="text"
                  name="areas"
                  placeholder="Area / city (Optional)"
                  value={form.areas}
                  onChange={(e) => set('areas', e.target.value)}
                  className="bg-transparent border border-[#263C6D] p-3 rounded-lg focus:border-[#42E5F7] outline-none transition"
                />
                <div className="grid grid-cols-2 gap-4">
                  <select
                    name="budget"
                    value={form.budget}
                    onChange={(e) => set('budget', e.target.value)}
                    className="bg-transparent border border-[#263C6D] p-3 rounded-lg focus:border-[#42E5F7] outline-none text-[#D9D9D9]"
                  >
                    <option value="">Budget (Optional)</option>
                    <option value="Under $500K">Under $500K</option>
                    <option value="$500K–$700K">$500K–$700K</option>
                    <option value="$700K–$900K">$700K–$900K</option>
                    <option value="$900K–$1.2M">$900K–$1.2M</option>
                    <option value="$1.2M+">$1.2M+</option>
                  </select>
                  <select
                    name="timeline"
                    value={form.timeline}
                    onChange={(e) => set('timeline', e.target.value)}
                    className="bg-transparent border border-[#263C6D] p-3 rounded-lg focus:border-[#42E5F7] outline-none text-[#D9D9D9]"
                  >
                    <option value="">Timeline (Optional)</option>
                    <option value="Ready now">Ready now</option>
                    <option value="1–3 months">1–3 months</option>
                    <option value="3–6 months">3–6 months</option>
                    <option value="6–12 months">6–12 months</option>
                    <option value="Just researching">Just researching</option>
                  </select>
                </div>

                <textarea
                  name="message"
                  placeholder="How can we help?"
                  rows={4}
                  required
                  value={form.message}
                  onChange={(e) => set('message', e.target.value)}
                  className="bg-transparent border border-[#263C6D] p-3 rounded-lg focus:border-[#42E5F7] outline-none transition"
                />
              </div>

              {/* Consent: service contact (required) is separate from marketing (optional). */}
              <label className="flex items-start gap-3 text-[13px] text-[#D9D9D9] cursor-pointer leading-relaxed">
                <input
                  type="checkbox"
                  checked={form.serviceConsent}
                  onChange={(e) => set('serviceConsent', e.target.checked)}
                  className="mt-1 accent-[#42E5F7] w-4 h-4"
                />
                <span>
                  <span className="text-[#FFFFFF] font-semibold">Required:</span> I agree Sam Sharma Realty
                  (Century 21 Property Zone Realty Inc.) may contact me about this message.
                </span>
              </label>
              <label className="flex items-start gap-3 text-[13px] text-[#D9D9D9] cursor-pointer leading-relaxed">
                <input
                  type="checkbox"
                  checked={form.marketingConsent}
                  onChange={(e) => set('marketingConsent', e.target.checked)}
                  className="mt-1 accent-[#42E5F7] w-4 h-4"
                />
                <span>
                  <span className="text-[#FFFFFF] font-semibold">Optional:</span> send me
                  market updates and new listings by email. You can unsubscribe anytime.
                  You may withdraw consent at any time.
                </span>
              </label>
              <ConsentLinks />

              {error && (
                <p role="alert" className="text-[13px] text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>
              )}

              <button
                type="submit"
                disabled={sending}
                className="w-full bg-white text-black font-bold py-4 rounded-lg hover:bg-[#151C67] hover:text-[#FFFFFF] transition-all disabled:opacity-50"
              >
                {sending ? 'SENDING...' : 'Send Message'}
              </button>
              <p className="text-[10px] text-center text-[#9A9CA8]">We typically respond within 1 business day.</p>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
