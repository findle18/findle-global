import type { Metadata } from 'next';
import Link from 'next/link';
import { PROVIDER_LISTING_TIER_PRICING, PROVIDER_PAY_PER_INTRO_PRICING } from '../../lib/providers';

export const metadata: Metadata = {
  title: 'Providers — Findle',
  description: 'Apply to list your service on Findle, or manage your provider listing.',
  alternates: { canonical: 'https://www.findle.global/providers' },
};

export default function ProvidersIndexPage() {
  return (
    <main className="mx-auto max-w-xl px-4 py-10 text-white">
      <h1 className="text-[26px] font-bold">Providers on Findle</h1>
      <p className="mt-1 text-[14px] text-white/70">
        Mortgage, legal, moving, home-service, inspection and insurance providers, listed for buyers at the
        moment they need them. Every listing is labelled — a featured listing is advertising.
      </p>
      <section className="mt-6 space-y-4">
        <Link href="/providers/apply" className="block rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <h2 className="text-[18px] font-bold text-[#42E5F7]">Apply to list your business →</h2>
          <p className="mt-1 text-[14px] text-white/70">
            Business name, category, service area, contact and licence number. Applications are reviewed by an
            admin before anything is published.
          </p>
        </Link>
        <Link href="/providers/me" className="block rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <h2 className="text-[18px] font-bold text-[#42E5F7]">My provider dashboard →</h2>
          <p className="mt-1 text-[14px] text-white/70">
            Your listing profile, enquiry inbox, monthly report and complaint status.
          </p>
        </Link>
        <Link href="/my/providers" className="block rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <h2 className="text-[18px] font-bold text-[#42E5F7]">Browse the providers directory →</h2>
          <p className="mt-1 text-[14px] text-white/70">See the listings buyers see, with their labels.</p>
        </Link>
      </section>
      <p className="mt-6 text-[13px] text-white/60">
        Listing tiers: {PROVIDER_LISTING_TIER_PRICING}. Pay-per-introduction (future):{' '}
        {PROVIDER_PAY_PER_INTRO_PRICING}. No payment is taken now.
      </p>
    </main>
  );
}
