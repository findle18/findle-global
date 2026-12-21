'use client';
// Tracked mortgage CTA row (Finance improvement preview, Dec 12, 2026).
// Every mortgage action rings/messages/books Nidhi directly — never
// Findle's or Sam's number. Clicks emit coarse funnel events only
// (source/surface labels; no contact or financial values).
import Link from 'next/link';
import { trackSiteEvent } from '../trackSiteEvent';
import {
  FINANCE_PROVIDER,
  NIDHI_BOOKING_URL,
  NIDHI_PHONE_TEL,
  NIDHI_WHATSAPP_URL,
} from '../../../lib/finance-provider';

export default function FinanceCtaRow({
  surface,
  introHref = '/finance#mortgage-help',
  compact = false,
}: {
  surface: string;
  introHref?: string;
  compact?: boolean;
}) {
  const base = compact
    ? 'rounded-full px-5 py-3 text-[13px] font-bold text-center transition-colors'
    : 'rounded-full px-6 py-3.5 text-[14px] font-bold text-center transition-colors';
  return (
    <div className="flex flex-wrap gap-3" aria-label="Talk to Nidhi Sharma">
      <a
        href={NIDHI_BOOKING_URL}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() =>
          trackSiteEvent({
            event: 'finance_booked_click',
            metadata: { source: surface, surface },
          })
        }
        className={`${base} bg-[#060D36] hover:bg-[#101828]`}
        style={{ color: '#FFFFFF' }}
      >
        Book a call with Nidhi
      </a>
      <a
        href={NIDHI_WHATSAPP_URL}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() =>
          trackSiteEvent({
            event: 'finance_cta_click',
            metadata: { source: surface, surface, action: 'whatsapp' },
          })
        }
        className={`${base} bg-[#42E5F7] text-[#060D36] hover:bg-[#7DEEF9]`}
      >
        WhatsApp Nidhi
      </a>
      <a
        href={NIDHI_PHONE_TEL}
        onClick={() =>
          trackSiteEvent({
            event: 'finance_cta_click',
            metadata: { source: surface, surface, action: 'call' },
          })
        }
        className={`${base} bg-white border border-[#E5E7EB] text-[#101828] hover:border-[#42E5F7]`}
      >
        Call {FINANCE_PROVIDER.phone}
      </a>
      <Link
        href={introHref}
        onClick={() =>
          trackSiteEvent({
            event: 'finance_cta_click',
            metadata: { source: surface, surface, action: 'introduction' },
          })
        }
        className={`${base} bg-white border border-[#E5E7EB] text-[#101828] hover:border-[#42E5F7]`}
      >
        Request introduction
      </Link>
    </div>
  );
}
