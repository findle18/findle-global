'use client';

import { canonicalCitySlug } from '../../lib/city-slugs';
import Link from 'next/link';
import Image from 'next/image';
import { AiFillInstagram, AiFillLinkedin, AiFillYoutube, AiFillFacebook, AiOutlineTwitter } from 'react-icons/ai';
import { NIDHI_WHATSAPP_URL } from '../../lib/finance-provider';
import BrokerageIdentity from './BrokerageIdentity';

export default function Footer() {
  return (
    <footer className="relative z-10 mt-20 bg-white text-[#667085]">
      {/* Champagne hairline — token colour (design-tokens.css) */}
      <div className="h-[2px] bg-gradient-to-r from-transparent via-[var(--findle-cyan)] to-transparent" />

      {/* Trust bar */}
      <div className="border-b border-[#E5E7EB]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex flex-col sm:flex-row flex-wrap items-center justify-center gap-2 sm:gap-6 text-[11px] tracking-[0.18em] uppercase text-[#667085]">
            <span>SSL Secured</span>
            <span className="hidden sm:inline text-[#D0D5DD]">|</span>
            <span>Sourced listings · missing details labelled</span>
            <span className="hidden sm:inline text-[#D0D5DD]">|</span>
            <span>Pre-Construction Specialists</span>
            <span className="hidden sm:inline text-[#D0D5DD]">|</span>
            <span>Global Reach, Local Expertise</span>
          </div>
        </div>
      </div>

      {/* Main footer grid */}
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[1.1fr_0.8fr_0.8fr_0.8fr_1.3fr] gap-10">
          {/* Brand */}
          <div className="space-y-6">
            <div>
              <div className="flex items-center gap-3 mb-2">
                {/* Official Findle mark (light variant) — enlarged 44px → 66px
                    (2026-11-11 retheme); margin-cropped via zoom, file as-is. */}
                <span className="block h-[66px] w-[66px] rounded-xl overflow-hidden shrink-0">
                  <Image
                    src="/images/findle-logo-light.jpg"
                    alt="Findle Global"
                    width={132}
                    height={132}
                    className="h-full w-full object-cover scale-[1.55]"
                  />
                </span>
                <span className="type-brand">
                  Findle Global
                </span>
              </div>
              <p className="text-[11px] tracking-[0.22em] text-[#0E7490] uppercase mb-4">
                Discover Tomorrow, Today
              </p>
              <p className="text-[13px] text-[#667085] leading-relaxed max-w-sm">
                Canada&apos;s pre-construction marketplace. Ontario resale MLS® and rentals kept separate. We connect buyers, investors, and
                agents to new developments — before they go public.
              </p>
            </div>
          </div>

          {/* Explore */}
          <div className="space-y-4">
            <h2 className="text-[12px] tracking-[0.2em] text-[#101828] uppercase font-bold border-b border-[#E5E7EB] pb-3">
              Explore
            </h2>
            <ul className="space-y-2.5">
              {[
                { label: 'All Listings', href: '/directory' },
                { label: 'Coming Soon', href: '/directory?status=coming-soon' },
                { label: 'Pre-Con Condos', href: '/pre-construction/condos' },
                { label: 'Pre-Con Towns', href: '/pre-construction/townhomes' },
                { label: 'FindleGPT', href: '/ask' },
                { label: 'My Move', href: '/my-move' },
                { label: 'Finance hub', href: '/finance' },
                { label: 'City guides', href: '/cities' },
                { label: 'Builders & developers', href: '/developers' },
                { label: 'Buyer guides', href: '/guides' },
                { label: 'Monthly payment calculator', href: '/finance/monthly-payment' },
                { label: 'Affordability calculator', href: '/finance/affordability' },
                { label: 'Test My Purchase', href: '/finance/test-my-purchase' },
                // Direct WhatsApp with Nidhi (2026-11-26, Sam) — her only
                // number is 437-580-0999; see NIDHI_WHATSAPP_URL.
                { label: 'Chat with Nidhi on WhatsApp', href: NIDHI_WHATSAPP_URL },
                { label: 'Closing cash needed', href: '/tools/pre-construction-cash-needed' },
              ].map((item) => (
                <li key={item.label}>
                  {item.href.startsWith('http') ? (
                    <a href={item.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center min-h-[44px] text-[#667085] hover:text-[#0E7490] transition-colors text-[12px]">
                      {item.label}
                    </a>
                  ) : (
                    <Link href={item.href} className="inline-flex items-center min-h-[44px] text-[#667085] hover:text-[#0E7490] transition-colors text-[12px]">
                      {item.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>

          {/* Top Markets */}
          <div className="space-y-4">
            <h2 className="text-[12px] tracking-[0.2em] text-[#101828] uppercase font-bold border-b border-[#E5E7EB] pb-3">
              Top Markets
            </h2>
            <ul className="space-y-2">
              {['Toronto', 'Mississauga', 'Brampton', 'Vaughan', 'Markham', 'Oakville', 'Milton', 'Barrie'].map((city) => (
                <li key={city}>
                  <Link href={`/cities/${canonicalCitySlug(city)}`} className="inline-flex items-center min-h-[44px] text-[#667085] hover:text-[#0E7490] transition-colors text-[12px]">
                    {city}, ON
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Company */}
          <div className="space-y-4">
            <h2 className="text-[12px] tracking-[0.2em] text-[#101828] uppercase font-bold border-b border-[#E5E7EB] pb-3">
              Company
            </h2>
            <ul className="space-y-2.5">
              {[
                { label: 'About', href: '/about' },
                { label: "Buyer's Guide", href: '/guide' },
                { label: 'Blog', href: '/blogs' },
                { label: 'Home Report', href: '/home-evaluation' },
                { label: 'Deposit Schedule Builder', href: '/tools/deposit-schedule' },
                { label: 'FAQ', href: '/faq' },
                { label: 'Are You For Real? — Start reading free', href: '/book' },
                { label: 'Contact', href: '/contact' },
                { label: 'Privacy', href: '/privacy' },
                { label: 'Terms', href: '/terms' },
              ].map((item) => (
                <li key={item.label}>
                  <Link href={item.href} className="inline-flex items-center min-h-[44px] text-[#667085] hover:text-[#0E7490] transition-colors text-[12px]">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          {/* Contact Us — brokerage / owner identity lives here
              (Sam, Dec 10, 2026), not at the top of the homepage. */}
          <div className="space-y-4">
            <h2 className="text-[12px] tracking-[0.2em] text-[#101828] uppercase font-bold border-b border-[#E5E7EB] pb-3">
              Contact Us
            </h2>
            <ul className="space-y-2.5">
              <li>
                <a href="tel:+19058054955" className="inline-flex items-center min-h-[44px] text-[#667085] hover:text-[#0E7490] transition-colors text-[12px]">905-805-4955</a>
              </li>
              <li>
                <a href="mailto:connect@findle.global" className="inline-flex items-center min-h-[44px] text-[#667085] hover:text-[#0E7490] transition-colors text-[12px]">connect@findle.global</a>
              </li>
              <li>
                <Link href="/contact" className="inline-flex items-center min-h-[44px] text-[#667085] hover:text-[#0E7490] transition-colors text-[12px]">Contact</Link>
              </li>
            </ul>
            <BrokerageIdentity variant="footer" />
          </div>
        </div>

        {/* Available in — full-width row so all three countries sit on one
            even line (it wrapped in the narrow brand column, Nov 27). */}
        <div className="mt-12 pt-8 border-t border-[#E5E7EB] flex flex-col sm:flex-row flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[12px]">
          <span className="text-[11px] tracking-[0.2em] uppercase text-[#667085]">Available In</span>
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            <span className="whitespace-nowrap text-[#101828]">Canada</span>
            <span className="text-[#D0D5DD]">|</span>
            <span className="whitespace-nowrap text-[#98A2B3]">UAE <span className="ml-1 text-[9px] text-[#0E7490]">SOON</span></span>
            <span className="text-[#D0D5DD]">|</span>
            <span className="whitespace-nowrap text-[#98A2B3]">UK <span className="ml-1 text-[9px] text-[#0E7490]">SOON</span></span>
          </div>
        </div>

        {/* Social */}
        <div className="mt-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            {[
              { label: 'Instagram', icon: <AiFillInstagram size={18} />, href: 'https://www.instagram.com/findle.global/' },
              { label: 'LinkedIn', icon: <AiFillLinkedin size={18} />, href: 'https://www.linkedin.com/company/findle-global/' },
              { label: 'YouTube', icon: <AiFillYoutube size={18} />, href: 'https://www.youtube.com/@FindleGlobal' },
              { label: 'Facebook', icon: <AiFillFacebook size={18} />, href: 'https://www.facebook.com/profile.php?id=61579885229639' },
              { label: 'X', icon: <AiOutlineTwitter size={18} />, href: 'https://twitter.com/FindleGlobal' },
            ].map((s) => (
              <a
                key={s.label}
                href={s.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={s.label}
                className="w-11 h-11 flex items-center justify-center rounded-full border border-[#E5E7EB] text-[#667085] hover:border-[#42E5F7] hover:text-[#0E7490] transition-all"
              >
                {s.icon}
              </a>
            ))}
          </div>
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="min-h-[44px] px-3 py-2 inline-flex items-center text-[11px] tracking-[0.18em] uppercase text-[#667085] hover:text-[#0E7490] transition-colors"
          >
            ↑ Back to top
          </button>
        </div>
      </div>

      {/* Legal */}
      <div className="border-t border-[#E5E7EB] bg-white">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="text-[11px] text-[#98A2B3]">
              © 2026 Findle Global Inc. All rights reserved.
            </div>
            <div className="text-[11px] text-[#98A2B3]">
              Sam Sharma, REALTOR&reg; · Century 21 Property Zone Realty Inc., Brokerage ·
              5 Montpelier Street, Unit 313, Brampton, ON L6Y 6H4 · RECO licence 9628895
            </div>
          </div>
          <p className="text-[11px] text-[#98A2B3] leading-relaxed">
            Brokerage services on this website are provided by Sam Sharma, REALTOR&reg;, Century 21
            Property Zone Realty Inc., Brokerage. Findle is owned and operated by Sam Sharma Realty;
            brokerage services are provided by Sam Sharma under the brokerage above. MLS&reg; listing data, where shown
            under an approved IDX/VOW agreement, is for personal, non-commercial use only, is deemed
            reliable but not guaranteed, and credits the listing brokerage; sold and historical data
            is available only to registered users who sign in and accept the VOW terms in our Terms
            of Use, and is not shown publicly. Not intended to solicit buyers or sellers currently
            under written agreement. Listing data is for consumers with a bona fide interest in buying, selling or leasing real estate and is not a complete reflection of all MLS® listings. All pre-construction project details — pricing, availability, floor plans,
            incentives — are sourced from developer and builder partners and subject to change
            without notice. Always conduct independent due diligence and consult a licensed real
            estate professional registered with RECO before making purchase decisions.
          </p>
        </div>
      </div>
    </footer>
  );
}
