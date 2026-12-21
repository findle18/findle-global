// app/finance/nidhi/page.tsx — Nidhi Sharma's broker page (Phase 2,
// spec §9). Public, server-rendered, one H1.
//
// Facts come only from lib/finance-provider.ts (verified 2026-11-06).
// Performance figures from her creative were pulled Dec 17, 2026 until
// a dated source and Mortgage Alliance approval are filed.
// No review count, no testimonial, no rate — never invented.
//
// Booking + review links come from the mortgage_brokers row, read
// server-side. Both are EMPTY until Nidhi supplies them: no booking
// button and no review link render until then — never an invented URL.
// The WhatsApp CTA (NIDHI_WHATSAPP_URL) + her only number 437-580-0999
// are the fallback contact.
import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import Footer from '../../components/Footer';
import {
  FINANCE_PROVIDER,
  NIDHI_BOOKING_URL,
  NIDHI_WHATSAPP_URL,
  RELATIONSHIP_DISCLOSURE,
} from '../../../lib/finance-provider';
import FinanceViewTracker from '../../components/finance/FinanceViewTracker';
import { serviceRoleClient } from '../../../lib/supabase';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Nidhi Sharma — Mortgage Agent | Findle',
  description:
    'Nidhi Sharma, Mortgage Agent Level 2 at Mortgage Alliance (FSRA Brokerage Licence #10530) — first homes, renewals, refinances and investment mortgages.',
  alternates: { canonical: 'https://www.findle.global/finance/nidhi' },
  openGraph: {
    title: 'Nidhi Sharma — Mortgage Agent | Findle',
    description:
      'Nidhi Sharma, Mortgage Agent Level 2 at Mortgage Alliance (FSRA Brokerage Licence #10530) — first homes, renewals, refinances and investment mortgages.',
    url: 'https://www.findle.global/finance/nidhi',
    type: 'profile',
    siteName: 'Findle',
  },
};

const SERVICES = [...FINANCE_PROVIDER.services, 'Commercial'];

/**
 * The broker row's public links. select('*') on purpose: the Phase 2
 * migration adds review_url, and a named-column select would fail
 * until it lands. Missing columns simply read as null.
 */
async function getBrokerLinks(): Promise<{ bookingUrl: string | null; reviewUrl: string | null }> {
  const empty = { bookingUrl: null, reviewUrl: null };
  const sb = serviceRoleClient();
  if (!sb) return empty;
  const { data, error } = await sb
    .from('mortgage_brokers')
    .select('*')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error || !data) return empty;
  const row = data as Record<string, unknown>;
  const clean = (v: unknown) =>
    typeof v === 'string' && /^https?:\/\/\S+$/.test(v.trim()) ? v.trim() : null;
  return { bookingUrl: clean(row.booking_url), reviewUrl: clean(row.review_url) };
}

export default async function NidhiBrokerPage() {
  const { bookingUrl: brokerBookingUrl, reviewUrl } = await getBrokerLinks();
  const bookingUrl = brokerBookingUrl || NIDHI_BOOKING_URL;

  return (
    <main className="min-h-screen bg-[#FBF6EC] text-[#1C1917] antialiased">
      <FinanceViewTracker surface="finance-nidhi" />
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <p className="text-[12px] font-bold tracking-widest uppercase text-[#57534E] mb-4">
          <Link href="/finance" className="underline underline-offset-2">Findle Finance</Link>
          {' / Nidhi Sharma'}
        </p>
        <h1 className="text-4xl sm:text-5xl font-black tracking-tight leading-tight mb-4">
          Nidhi Sharma
        </h1>
        <p className="text-lg text-[#57534E] leading-relaxed max-w-3xl mb-10">
          {FINANCE_PROVIDER.representativeRole} at {FINANCE_PROVIDER.brokerageLegalName} (trading as{' '}
          {FINANCE_PROVIDER.brokerageTradingName}), FSRA Brokerage Licence #{FINANCE_PROVIDER.brokerageLicence}.
          Mortgage introductions through Findle go exclusively to Nidhi.
        </p>

        <div className="grid md:grid-cols-[280px_1fr] gap-8 bg-white border border-[#E7DCC3] rounded-3xl shadow-sm p-6 sm:p-8">
          <div>
            <Image
              src="/images/nidhi/nidhi-portrait-2026-11-27.jpg"
              alt="Nidhi Sharma, Mortgage Agent Level 2, Mortgage Alliance"
              width={480}
              height={600}
              priority
              className="rounded-2xl object-cover w-full"
            />
            <p className="font-bold text-[18px] mt-4">Nidhi Sharma</p>
            <p className="text-[13px] text-[#57534E] leading-relaxed">
              Mortgage Agent, Level 2 · Mortgage Alliance Company of Canada Inc.
              <br />
              FSRA Brokerage Licence #10530
            </p>
          </div>

          <div>
            <h2 className="text-2xl font-bold mb-3">Hi, I&apos;m Nidhi.</h2>
            <p className="text-[15px] text-[#57534E] leading-relaxed mb-4">
              Your first home, your renewal, a refinance or your next investment. Request an
              introduction and I&apos;ll contact you about a mortgage
              for your plan. You&apos;ll receive Mortgage Alliance&apos;s own disclosure documents before
              proceeding, and your mortgage professional will explain how they are compensated.
            </p>
            <p className="text-[14px] text-[#57534E] leading-relaxed mb-6">
              {SERVICES.join(' · ')}
            </p>

            <p className="text-[14px] text-[#57534E] leading-relaxed mb-8">
              First homes, renewals, refinances and investment mortgages — advice
              directly from a licensed mortgage agent, introduced through Findle
              Finance with your consent.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              {bookingUrl ? (
                <a
                  href={bookingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-6 py-3 rounded-xl bg-[#1C1917] text-white font-bold text-sm hover:bg-black transition-colors"
                >
                  Book a call →
                </a>
              ) : null}
              <a
                href={NIDHI_WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="px-6 py-3 rounded-xl bg-[#25D366] text-white font-bold text-sm hover:opacity-90 transition-opacity"
              >
                WhatsApp Nidhi
              </a>
              <a href={`tel:+1${FINANCE_PROVIDER.phone.replace(/\D/g, '')}`} className="px-6 py-3 rounded-xl border border-[#E7DCC3] font-bold text-sm hover:border-[#1C1917] transition-colors">
                {FINANCE_PROVIDER.phone}
              </a>
            </div>
            <p className="text-[13px] text-[#57534E] mt-4">
              Prefer email? Write to{' '}
              <a href={`mailto:${FINANCE_PROVIDER.email}`} className="font-bold underline underline-offset-2">
                {FINANCE_PROVIDER.email}
              </a>
              . {FINANCE_PROVIDER.address}
            </p>
          </div>
        </div>

        <section aria-label="Reviews" className="mt-10 bg-white border border-[#E7DCC3] rounded-3xl shadow-sm p-6 sm:p-8">
          <h2 className="text-xl font-bold mb-2">Google reviews</h2>
          <p className="text-[14px] text-[#57534E] leading-relaxed mb-4">
            Nidhi&apos;s own creative shows a 5.0 Google rating (November 27, 2026). Check the
            current rating and review count on Google before relying on it.
          </p>
          {reviewUrl ? (
            <a
              href={reviewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block px-6 py-3 rounded-xl bg-[#1C1917] text-white font-bold text-sm hover:bg-black transition-colors"
            >
              Leave a Google review →
            </a>
          ) : null}
        </section>

        <section aria-label="What Findle Finance is" className="mt-10">
          <h2 className="text-xl font-bold mb-2">What Findle Finance is — and what it isn&apos;t</h2>
          <p className="text-[14px] text-[#57534E] leading-relaxed">
            Findle Finance is Findle&apos;s mortgage-introduction service. It connects
            you with one licensed mortgage agent — Nidhi Sharma — for purchases, renewals,
            refinances and commercial mortgage questions. Findle does not shop, compare,
            negotiate or recommend mortgages or lenders. It does not plan your purchase or estimate your closing costs — for that, use
            the{' '}
            <Link href="/finance" className="font-bold underline underline-offset-2">
              Findle Finance hub
            </Link>
            . Nothing here is a mortgage commitment or a rate quote.
          </p>
          <p className="text-[14px] text-[#57534E] leading-relaxed mt-3">{RELATIONSHIP_DISCLOSURE}</p>
        </section>
      </div>
      <Footer />
    </main>
  );
}
