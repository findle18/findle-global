// Server-rendered cookie banner (PR1 perf/compliance, Dec 19, 2026).
//
// Why not cookies() from next/headers: reading cookies in the root
// layout opts EVERY route into dynamic rendering (Next docs:
// cookies is a request-time API), which would kill the homepage's
// hourly ISR and make LCP worse — the opposite of this PR's goal.
// Instead the banner is static server HTML (fixed, one line, never
// the LCP element), and a tiny inline pre-paint script in
// app/layout.tsx sets html[data-consent] from the consent cookie so
// returning visitors never see it (CSS below hides it pre-paint).
// Only Accept/Decline handlers are client-side (CookieBannerActions).
import CookieBannerActions from './CookieBannerActions';

export default function CookieBanner() {
  return (
    <div
      id="findle-cookie-banner"
      className="fixed bottom-4 inset-x-4 sm:left-auto sm:right-4 sm:max-w-md z-50 rounded-3xl sm:rounded-full bg-white border border-[rgba(6,13,54,0.12)] shadow-2xl px-4 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1"
      role="dialog"
      aria-label="Cookie notice"
    >
      <p className="text-[13px] leading-snug text-[#101828] flex-1 min-w-[150px]">
        Findle uses cookies to improve your experience.
      </p>
      <CookieBannerActions />
    </div>
  );
}
