'use client';
// Small client leaf for the server-rendered cookie banner (PR1):
// only the Accept/Decline handlers are client-side. On mount, if
// consent already exists (returning visitor whose banner was in the
// static HTML), hide the banner — the inline pre-paint script in
// app/layout.tsx normally hides it before first paint via
// html[data-consent], this is the belt-and-braces path.
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { readConsent, writeConsent, type ConsentValue } from '../../lib/consent';

export default function CookieBannerActions() {
  const pathname = usePathname();
  useEffect(() => {
    // Never overlay CRM/admin chrome (covered mobile CRM tab bar).
    if (pathname && (pathname.startsWith('/crm') || pathname.startsWith('/admin'))) {
      document.getElementById('findle-cookie-banner')?.remove();
      return;
    }
    const c = readConsent();
    if (c) {
      document.documentElement.dataset.consent = c;
      document.getElementById('findle-cookie-banner')?.remove();
    }
  }, [pathname]);
  const choose = (v: ConsentValue) => {
    writeConsent(v);
    document.getElementById('findle-cookie-banner')?.remove();
  };
  return (
    <span className="flex shrink-0 items-center gap-2">
      <button onClick={() => choose('granted')} className="rounded-full bg-[#060d36] text-white px-3 py-2 text-[13px] font-semibold min-h-[44px]">Accept</button>
      <button onClick={() => choose('declined')} className="rounded-full border border-[rgba(6,13,54,0.2)] px-3 py-2 text-[13px] font-semibold min-h-[44px]">Decline</button>
      <a href="/privacy" className="text-sm font-semibold underline underline-offset-2 min-h-[44px] inline-flex items-center">Details</a>
    </span>
  );
}
