import type { Metadata, Viewport } from "next";
import "./globals.css";
import { getListingCount } from "../lib/counts";
import LazySiteTracker from "./components/LazySiteTracker";
import CookieBanner from "./components/CookieBanner";
import ConsentAnalytics from "./components/ConsentAnalytics";
import ConversionTracker from "./components/ConversionTracker";
import PwaInstall from "./components/PwaInstall";
import { companyJsonLd } from "../lib/company-schema";

// Fonts: Google Fonts CSS link in <head> below (Dec 21, 2026:
// next/font/google breaks Turbopack build; webpack build OOMs on Vercel).
// CSS variables defined in globals.css :root. Batch 3: Inter 800
// dropped — Geist (max 700) wins font matching for font-sans and
// Inter is fallback-only, so the 800 face was never selected.

// Root metadata is live: the project count comes from getListingCount()
// (lib/counts.ts — the one canonical count query) so OG/Twitter
// descriptions can never go stale the way a hardcoded total did.
// When the count query fails, the count phrase is omitted entirely —
// never a hardcoded fallback number.
export async function generateMetadata(): Promise<Metadata> {
  const count = await getListingCount();
  const countText = count !== null ? `${count}+ ` : '';
  const description = `Findle Global, Canada's pre-construction marketplace — real prices, deposits and closing dates across ${countText}new-build projects. Plain questions. Straight answers.`;
  return {
    metadataBase: new URL("https://www.findle.global"),
    title: "Pre-Construction Condos, Towns & Homes in Canada | Findle",
    description,
    // SEO Phase 1a (2026-11-07): meta keywords removed — search engines
    // ignore them and the audit requires removal.
    openGraph: {
      type: "website",
      siteName: "Findle Global",
      description,
      images: [{ url: "/og-share.jpg", width: 1200, height: 630, alt: "Findle — Ask about any pre-con project in Canada" }],
    },
    twitter: {
      card: "summary_large_image",
      description,
      images: ["/og-share.jpg"],
    },
    // Sam (Dec 21, 2026): every public page is explicitly index,follow.
    // This root default is inherited by public routes; private segments
    // and 404s override it with their own robots metadata (Next replaces
    // the robots field wholesale on merge, so no contradictory second
    // tag is emitted — same override pattern app/not-found.tsx already
    // uses for noindex,follow).
    robots: { index: true, follow: true },
    manifest: '/manifest.webmanifest',
    appleWebApp: {
      capable: true,
      statusBarStyle: 'default',
      title: 'Findle',
    },
    icons: {
      apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
    },
  };
}

// 2026-11-27 (TV forced-dark fix): Sam's office TV browser force-darkened
// the white homepage to navy. This app has no dark mode — declare light-only
// so browsers that auto-darken pages leave the site white. Root layout, so
// it covers every route, including the navy-by-design /sign-in and /my
// shells (their navy is intentional styling, not browser darkening).
// NOTE: Next's ColorSchemeEnum spells it "only light" (the spec value),
// not "light only".
export const viewport: Viewport = {
  themeColor: '#FFFFFF',
  colorScheme: 'only light',
  // PWA (Dec 23, 2026): draw under the notch in standalone mode;
  // safe-area padding lives in globals.css + PwaInstall.
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
    >
      <head>
        {/* Client error beacon (Dec 23, 2026): log pageview, JS/resource
            errors, SW controller state and link taps to /api/client-log
            so Sam's phone failure is captured, not guessed. */}
        <script dangerouslySetInnerHTML={{ __html: "try{var __cl=function(t,d){try{var b=JSON.stringify({t:t,url:location.href,sw:!!(navigator.serviceWorker&&navigator.serviceWorker.controller),d:d||'',ts:Date.now()});if(navigator.sendBeacon)navigator.sendBeacon('/api/client-log',b);else fetch('/api/client-log',{method:'POST',body:b,keepalive:true}).catch(function(){});}catch(_){}};window.__cl=__cl;__cl('pageview',document.referrer);window.addEventListener('error',function(e){__cl('error',(e.message||'')+' @ '+(e.filename||'')+':'+(e.lineno||'')+' '+(e.target&&e.target.src||e.target&&e.target.href||''))},true);window.addEventListener('unhandledrejection',function(e){__cl('rejection',String(e.reason&&e.reason.message||e.reason||''))});document.addEventListener('click',function(e){try{var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(a)__cl('click',a.href);}catch(_){}},true);}catch(e){}" }} />
        {/* SW self-heal (Dec 23, 2026): the v1/v2 service workers broke
            navigations in Sam's iOS in-app browser ("page couldn't
            load"). This inline script runs before any JS chunk: it
            unregisters every worker and deletes every cache — and
            NEVER reloads. The previous version reloaded immediately
            when a worker controlled the page, before the async
            unregister finished, so the reload navigation itself went
            through the broken worker and failed ("couldn't load",
            then a manual reload worked). The server HTML that just
            loaded is already good; unregistering in the background
            makes the NEXT navigation worker-free with no reload.
            No worker is registered anywhere now.
            First-tap guard (Dec 23, PR17): Sam's browser still failed
            the FIRST tap into every section after PR16. The current
            page stays controlled by the leftover worker even after
            unregister() resolves, so a client-side (RSC) tap loads
            chunks through the worker's stale cache-first handler and
            Next falls back to a hard navigation through the worker —
            "couldn't load". PR17 intercepted only while a worker
            controlled the page; Sam still hit "couldn't load"
            elsewhere Dec 23 (controller already null, stale RSC/chunk
            state remains), so EVERY same-origin link tap now
            hard-navigates (location.assign) sitewide — no RSC tap
            anywhere. Modifier/middle clicks, target!=_self,
            download, and hash-only links are respected. If a worker
            still controls the page, wait for unregister + cache
            clear first. Dec 23 city pages (/cities/toronto,
            /cities/vancouver) still failed even on reload while a
            worker controlled the page: unregister alone does not
            drop the controller, and the reload/tap navigation is
            answered by the old worker's cache. Heal now update()s
            first (pulls the no-store kill switch, which deletes
            caches + self-unregisters), and a controlled tap
            navigates with ?_sw=1 so the old cache-first handler
            misses and the network serves fresh HTML.
            router.push() has no anchor to intercept,
            so a failed non-prefetch RSC fetch (the push navigation
            request) falls back to hard-navigating its URL. */}
        <script dangerouslySetInnerHTML={{ __html: "try{var sw=('serviceWorker' in navigator)?navigator.serviceWorker:null;var heal=Promise.all([sw?sw.getRegistrations().then(function(rs){return Promise.all(rs.map(function(r){return r.update().catch(function(){}).then(function(){return new Promise(function(res){setTimeout(res,600)})}).then(function(){return r.unregister()})}))}).catch(function(){}):null,window.caches?caches.keys().then(function(ks){return Promise.all(ks.map(function(k){return caches.delete(k)}))}).catch(function(){}):null]);if(!window.__findleHardNav){window.__findleHardNav=1;document.addEventListener('click',function(e){try{if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;var t=e.target;var a=(t&&t.closest)?t.closest('a[href]'):null;if(!a||a.hasAttribute('download'))return;if(a.target&&a.target!=='_self')return;var raw=a.getAttribute('href');if(!raw||raw.charAt(0)==='#')return;var u=new URL(a.href,location.href);if(u.origin!==location.origin)return;if(u.pathname===location.pathname&&u.search===location.search&&u.hash)return;if(u.href===location.href)return;e.preventDefault();e.stopPropagation();if(sw&&sw.controller){var done=false;var go=function(){if(!done){done=true;u.searchParams.set('_sw','1');location.assign(u.href)}};heal.then(go);setTimeout(go,4000);}else{location.assign(u.href);}}catch(_){}},true);var of=window.fetch;if(of&&!window.__findleRscGuard){window.__findleRscGuard=1;window.fetch=function(input,init){var url='';try{url=typeof input==='string'?input:(input&&input.url)||String(input);}catch(_){}var isRsc=url.indexOf('_rsc=')!==-1;var pre=false;try{var h=(init&&init.headers)||(input&&input.headers);if(h){if(typeof h.get==='function')pre=!!h.get('next-router-prefetch');else if(Array.isArray(h))pre=h.some(function(x){return String(x[0]).toLowerCase()==='next-router-prefetch'});else pre=!!(h['Next-Router-Prefetch']||h['next-router-prefetch']);}}catch(_){}var p=of.apply(this,arguments);if(isRsc&&!pre){var hard=function(){try{var u=new URL(url,location.href);if(u.origin!==location.origin)return;u.searchParams.delete('_rsc');u.searchParams.delete('_fresh');var cur=new URL(location.href);cur.searchParams.delete('_fresh');if(u.pathname!==cur.pathname&&u.href!==cur.href)location.assign(u.href);}catch(_){}};p=p.then(function(r){if(!r.ok)hard();return r;},function(err){hard();throw err;});}return p;};}}}catch(e){}" }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* SEO round 2: company JSON-LD in <head> first HTML. */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(companyJsonLd).replace(/</g, '\\u003c'),
          }}
        />
        <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700&family=Geist:wght@400;500;600;700&family=Inter+Tight:wght@400;500;600&family=Inter:wght@400;600&family=Source+Code+Pro:wght@400;500&family=Source+Serif+4:wght@400;600&family=Space+Grotesk:wght@400;500&display=swap" rel="stylesheet" />
      </head>
      <body className="min-h-full flex flex-col bg-white text-[#101828]">
        {/* Chrome structure (fixed 2026-11-12): this root layout is the
            bare document shell ONLY. The SiteNavbar + ChatWidget live in
            app/components/SiteChrome.tsx, rendered by each segment layout
            (app/<segment>/layout.tsx) and by not-found.tsx. The homepage
            has no segment layout: it is the Demo 2 redesign with its own
            header/footer and no ChatWidget (brief §2). The previous design
            gated the chrome here through a client usePathname() check
            (RootChrome); the gate failed in runtime ISR regeneration and
            the homepage was served with BOTH headers — see SiteChrome.tsx. */}
        {/* PR1: pre-paint consent check — returning visitors never
            see the server-rendered banner (CSS hides it). */}
        <script dangerouslySetInnerHTML={{ __html: "try{var m=document.cookie.match(/(?:^|;\\s*)findle-cookie-consent=(granted|declined)/);if(m)document.documentElement.dataset.consent=m[1];}catch(e){}" }} />
        {children}
        <CookieBanner />
        <PwaInstall />
        <LazySiteTracker />
        <ConsentAnalytics />
        <ConversionTracker />
        {/* PR1: GA4 only after Accept — see ConsentAnalytics. */}
      </body>
    </html>
  );
}
