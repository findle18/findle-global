import type { NextConfig } from "next";

// QA Stage 3+4 (P1-7): security headers + typescript.ignoreBuildErrors
// REMOVED — type errors must be fixed, not hidden. CSP is deliberately
// "lite": Next.js needs 'unsafe-inline' for styles (Tailwind/Leaflet) and
// inline scripts it emits, so the policy constrains sources rather than
// pretending to be strict. Leaflet tiles come from tile.openstreetmap.org;
// the app talks to *.supabase.co and its own API routes. No third-party
// frames are ever embedded (frame-ancestors 'none' + X-Frame-Options DENY).
// img-src allows any HTTPS image: project photos come from dozens of
// builder/portal/CDN hosts and an allowlist breaks every new host. Images
// are passive content; scripts, styles and connections stay locked down.
// (2026-11-05: img-src was 'self'-only and silently blocked EVERY external
// project photo — the site showed only placeholders/broken icons.)
const nextConfig: NextConfig = {
  // SEO round 2: blocking metadata for EVERY user agent (documented
  // /.*/ form in node_modules/next/dist/docs htmlLimitedBots.md), so
  // title/description/canonical/robots are inside <head> in the first
  // HTML response — no streamed metadata for browsers or bots.
  htmlLimitedBots: /.*/, 
  // Build resilience (2026-12-17): static generation queries Supabase
  // (root metadata count + page data). When the DB throttles (Disk IO
  // budget), default parallel workers hammer it and every page blows
  // the 60s static timeout — production deploy dpl_5dsBq24qNgHFL3Gkch6BY9JNCY1C
  // failed that way. Fewer workers + a longer per-page timeout let the
  // build ride out a throttle instead of amplifying it.
  staticPageGenerationTimeout: 180,
  experimental: { cpus: 4, globalNotFound: true },
  // BYO offer reader (2026-11-26): pdfjs-dist + tesseract.js run
  // server-side only and load worker/wasm files from their own package
  // directories — Turbopack-bundling them breaks the pdf.js fake-worker
  // import (pdf.worker.mjs not emitted into server chunks), so both stay
  // external and load from node_modules at runtime.
  serverExternalPackages: ['pdfjs-dist', 'tesseract.js-core'],
  // BYO offer reader (2026-11-26): Vercel's file tracing (nft) does NOT
  // follow the dynamic/runtime loads these two packages do — pdfjs's
  // fake-worker import (pdf.worker.mjs) and tesseract.js-core's .wasm
  // blobs are loaded by path at runtime, so the lambda shipped WITHOUT
  // them and every PDF extract 500'd with "Cannot find module ...
  // pdf.worker.mjs" (proven on preview dpl_FgpHEaiSUcaTYggQ4otys2QeUuWR).
  // Force-include them for the extract route; they land in the lambda
  // at the same node_modules/... path the packages expect. Only the
  // LSTM cores are needed (OCR runs in-process with OEM LSTM_ONLY —
  // the tesseract.js worker path was abandoned after five probes
  // proved its Emscripten factory aborts on a build-time __dirname;
  // see lib/byo-offer-extract.ts).
  outputFileTracingIncludes: {
    '/api/byo-offer/extract': [
      './node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs',
      './node_modules/tesseract.js-core/tesseract-core-lstm.js',
      './node_modules/tesseract.js-core/tesseract-core-lstm.wasm',
      './node_modules/tesseract.js-core/tesseract-core-simd-lstm.js',
      './node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm',
      './node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.js',
      './node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm',
      // Bundled OCR traineddata (see lib/byo-offer-extract.ts): a data
      // file, never traced by nft, so it is force-included or the lambda
      // has no eng model at all.
      './lib/byo-offer-tessdata/eng.traineddata.gz',
    ],
    // CRM tutorial video (Dec 15): gated stream from assets/ (not
    // public/ — no direct URL); force-include in the route lambda.
    '/api/crm/tutorial-video': [
      './assets/crm-tutorial/findle-crm-tutorial.mp4',
      './assets/crm-tutorial/poster.jpg',
    ],
  },
  // SEO Phase 1a (2026-11-07): next/image for every <img> on the site.
  // Project photos come from ~90 builder/portal/CDN hosts and new hosts
  // arrive with every new listing, so an enumerated allowlist would break
  // every new host (the same reason the CSP img-src allows any https:).
  // A wildcard remotePattern keeps the same trust posture as the CSP:
  // the optimizer fetches public images only and never forwards auth
  // headers. SafeImage's onError fallback still covers any optimizer
  // failure (source 404, non-image content), so a bad source degrades
  // to the branded placeholder, never a broken icon.
  images: {
    // 2026-11-19 (image audit): Vercel's free-tier Image Optimization
    // quota is exhausted (5,000 transformations + 100,000 cache writes,
    // hit 100% on 2026-11-17). Every UNCACHED transformation now returns
    // HTTP 402 "OPTIMIZED_IMAGE_REQUEST_PAYMENT_REQUIRED" — 745 of 773
    // project photos audited as source-healthy but live-broken for this
    // reason alone (qa-audit/image-audit-2026-11-19.csv). Until the
    // Vercel plan is upgraded, bypass the optimizer entirely: next/image
    // serves each source URL as-is (builder CDN / S3 / Supabase / local
    // static files), so a healthy source always displays. Trade-off:
    // no AVIF/WebP conversion or responsive resizing until optimization
    // is re-enabled. To restore the optimizer after a plan upgrade,
    // remove `unoptimized` (remotePatterns + formats below stay valid).
    unoptimized: true,
    // 2026-12-01 (image-usage cuts): latent caps that only take effect if
    // the optimizer is ever re-enabled — no-ops while `unoptimized` is
    // true. One format instead of two, two widths instead of the default
    // eight device + seven image sizes, one allowed quality, 31-day cache
    // TTL so a cached variant is not revalidated (each STALE revalidation
    // bills a transformation + a cache write). Before: up to 8 widths x 2
    // formats x any quality per photo; after: at most 2 widths x 1 format
    // x q75.
    formats: ["image/webp"],
    deviceSizes: [640, 1200],
    imageSizes: [128, 256],
    qualities: [75],
    minimumCacheTTL: 2678400,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**",
        pathname: "**",
      },
    ],
  },
  // Defect fix 2026-11-05: /listings 404s — the nav label "Listings" points
  // to /directory (the canonical listings URL, also in the sitemap), but
  // /listings is a plausible/bookmarked URL. Redirect it permanently instead
  // of serving a 404; no /listings route exists and none is needed.
  async redirects() {
    return [
      // F04: the canonical host is https://www.findle.global. The bare host
      // (http and https) 301s to www, preserving path + query. www itself
      // is never redirected, and preview/local hosts never match.
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'findle.global' }],
        destination: 'https://www.findle.global/:path*',
        permanent: true,
      },
      { source: '/listings', destination: '/directory', permanent: true },
      // Rent door is /rentals; /rent is the plausible short URL (404 Dec 23, 2026).
      { source: '/rent', destination: '/rentals', permanent: true },
      { source: '/tools/hst-calculator', destination: '/tools/hst-rebate-calculator', statusCode: 301 },
      { source: '/agents/samsharma', destination: '/agents/sam-sharma', statusCode: 301 },
      // Speed Dec 16: public demo/dev experiment routes removed.
      { source: '/demo', destination: '/', permanent: true },
      { source: '/dev/:path*', destination: '/', permanent: true },
      { source: '/listings/:path*', destination: '/directory', permanent: true },
      // Stage 3 go-live (2026-11-11): the Demo 2 redesign IS the homepage
      // now (app/page.tsx). The old preview URL consolidates to /
      // permanently so there is exactly one homepage.
      { source: '/redesign-preview', destination: '/', permanent: true },
      { source: '/redesign-preview/:path*', destination: '/', permanent: true },
      // Dec 2, 2026 (Sam: "it is a homepage"): the cinematic page IS
      // the homepage now (app/page.tsx). /cinematic consolidates to /
      // permanently so shared links land on the homepage.
      { source: '/cinematic', destination: '/', permanent: true },
      { source: '/cinematic/:path*', destination: '/', permanent: true },
      // Phase A / L01 (2026-11-10): project pages linked the wrong
      // builder slug /developers/tridel-homes (404). The profile lives
      // at /developers/tridel; redirect the old slug there.
      { source: '/developers/tridel-homes', destination: '/developers/tridel', permanent: true },
      // CRM v2 (2026-12-17, Sam: remove old, replace): /crm is the only
      // CRM. The old Release 2 admin CRM is deleted; its URLs land on v2.
      { source: '/admin/crm/queue', destination: '/crm/tasks', permanent: true },
      { source: '/admin/crm', destination: '/crm', permanent: true },
      { source: '/admin/crm/:path*', destination: '/crm', permanent: true },
      // 2026-11-11: Homestead Meadows duplicate merged (Sam approved) —
      // the Georgina-slug row ($1,014,990, stale) was retired into the
      // Keswick-slug row ("From $824,990", Ballymore pricing Nov 10).
      { source: '/projects/homestead-meadows-georgina', destination: '/projects/homestead-meadows-keswick', permanent: true },
      // 2026-11-13: Classic Drive duplicate merged (Sam approved) —
      // the Branthaven-Homes-slug row ("Pricing TBA", duplicate) was
      // retired into the Branthaven-slug row ($1,579,900).
      { source: '/projects/classic-drive-brampton-branthaven-homes', destination: '/projects/classic-drive-brampton-branthaven', permanent: true },
      // 2026-11-13: Vallybrooke (Barrie) duplicate merged (Sam approved) —
      // evidence showed one Tiffany Park project in Woodbridge ingested
      // twice; the Barrie-slug row was retired into the Vaughan row,
      // enriched with the broker price-list specs.
      { source: '/projects/vallybrooke-townhomes-barrie', destination: '/projects/valley-brooke-townhomes-vaughan', permanent: true },
      // 2026-11-16: Northgate Trails duplicate merged (Sam approved) —
      // the daily launch tracker re-inserted the project under the
      // one-word spelling; the Nov 4 row ("North Gate Trails") survives,
      // repriced to the builder's Nov 3 list: from $559,990 net.
      { source: '/projects/northgate-trails-ajax', destination: '/projects/north-gate-trails-ajax', permanent: true },
      // 2026-11-22 (P1 audit merges): three more duplicate pairs retired —
      // the stale ALL-CAPS portal rows (1515 PARKWAY $300,000 "ACTIVE",
      // CARDING HOUSE $400,000, GREENWICH CONDOS $430,000) were retired
      // into the verified rows (Sam approved); the old URLs consolidate
      // permanently so the conflicting prices stop splitting signals.
      { source: '/projects/1515-parkway-pickering', destination: '/projects/1515-pickering-parkway-pickering', permanent: true },
      { source: '/projects/carding-house-oakville', destination: '/projects/carding-house-towns-oakville', permanent: true },
      { source: '/projects/greenwich-condos-oakville', destination: '/projects/the-greenwich-condos-oakville', permanent: true },
      // 2026-11-27 (Phase 3 audit): Maya duplicate merged — one LIV
      // Communities community at 11613 Bramalea Rd ingested twice
      // (same builder, beds, sq ft, 16 plans). "Maya Towns" ($619,990,
      // no address) retired into "Maya Urban Towns" ($599,990, the
      // builder's name); audit records re-pointed to the survivor, no
      // saved items or deals referenced either row.
      { source: '/projects/maya-towns-brampton', destination: '/projects/maya-urban-towns-brampton', permanent: true },
      // 2026-12-15: Sora duplicate merged (Sam approved) — the stale
      // "Sora at the glade" row ($724,990, 2+1 bed) was retired into
      // "Sora at The Glade Towns" (from $724,900, 3 bed, Fusion Homes
      // Nov 2026 price list); no saved items/deals/units referenced it.
      { source: '/projects/sora-at-the-glade-guelph', destination: '/projects/sora-at-the-glade-towns-guelph', permanent: true },
      // 2026-11-22 (P1 audit): the journal hub is /blogs; the singular
      // /blog served a hard 404. Redirect it (and anything under it) to
      // the hub. /blog-1, /blog-2, /blog-3 are separate routes and do
      // not match these patterns.
      { source: '/blog', destination: '/blogs', permanent: true },
      { source: '/blog/:path*', destination: '/blogs', permanent: true },
      // 2026-11-22 (P2 audit): Brampton — Findle's #1 market — had no
      // city landing page at all (/brampton, /city/brampton and
      // /cities/brampton all 404'd; the only city view was the
      // /directory?city= filter). The real page now lives at
      // /cities/brampton (app/cities/[city]); the two plausible short
      // URLs consolidate to it permanently.
      { source: '/brampton', destination: '/cities/brampton', permanent: true },
      { source: '/city/brampton', destination: '/cities/brampton', permanent: true },
      // 2026-11-27 (homepage = My Findle, Sam's decision): the My Findle
      // experience IS the homepage now (app/page.tsx). /my-findle
      // consolidates to / permanently so there is exactly one canonical
      // homepage and no duplicate content. Query strings pass through
      // the redirect (Next docs: redirects preserve query values), so a
      // guest save-resume link /my-findle?resume=<token> lands on
      // /?resume=<token> and the client resume flow still completes.
      // The /my-findle route file stays as a fallback that only serves
      // if these two lines are removed.
      { source: '/my-findle', destination: '/', permanent: true },
      { source: '/my-findle/:path*', destination: '/', permanent: true },
      // My Findle unified build (2026-11-26): /my is the canonical My
      // Findle home (saved_homes is the canonical saved store); the
      // legacy /my-move dashboard consolidates to it. Sam-reversible:
      // remove these two lines to restore /my-move. NOTE: /auth/callback
      // still defaults ?next= to /my-move when none is given — the
      // redirect carries it to /my, so post-login landing is unchanged
      // in effect (lands on /my).
      { source: '/my-move', destination: '/my', permanent: true },
      { source: '/my-move/:path*', destination: '/my', permanent: true },
      // Phase B (2026-11-30, B3): mixed-case renames — one hop, 301.
      // /FindleFinance -> /finance/mortgages (mortgage service, D4) and
      // /marketInsights -> /home-valuation (valuation form). Every case
      // variant of the old paths redirects too; the new paths have no
      // uppercase letters. Blog links to /marketInsights (blog-1/blog-2,
      // out of scope for this phase) land here via the same 301.
      // NOTE: Next.js permanent:true emits 308, and the Redirect type
      // forbids combining permanent with statusCode — the brief requires
      // literal 301s, so these four use statusCode: 301 WITHOUT
      // permanent (verified on preview, Nov 30).
      { source: '/FindleFinance', destination: '/finance/mortgages', statusCode: 301 },
      { source: '/findlefinance', destination: '/finance/mortgages', statusCode: 301 },
      { source: '/marketInsights', destination: '/home-evaluation', statusCode: 301 },
      { source: '/marketinsights', destination: '/home-evaluation', statusCode: 301 },
      // Dec 19, 2026 (Sam audit): /home-evaluation (Home Report) is
      // the one canonical sell/valuation page; /home-valuation
      // consolidates to it permanently, query preserved.
      { source: '/home-valuation', destination: '/home-evaluation', statusCode: 301 },
      { source: '/home-valuation/:path*', destination: '/home-evaluation', statusCode: 301 },
      // SEO round 2 (Dec 21, 2026): literal 301s, one hop.
      // Dec 22, 2026 audit: /cities/st.-albert/projects redirected to
      // /cities/st-albert/projects, which 404s (no such landing combo).
      // Land it on the city hub; must precede the generic rule below.
      { source: '/cities/st.-albert/projects', destination: '/cities/st-albert', statusCode: 301 },
      { source: '/cities/st-albert/projects', destination: '/cities/st-albert', statusCode: 301 },
      { source: '/cities/st.-albert', destination: '/cities/st-albert', statusCode: 301 },
      { source: '/cities/st.-albert/:path*', destination: '/cities/st-albert/:path*', statusCode: 301 },
      { source: '/cities/lévis', destination: '/cities/levis', statusCode: 301 },
      { source: '/cities/lévis/:path*', destination: '/cities/levis/:path*', statusCode: 301 },
      { source: '/cities/l%C3%A9vis', destination: '/cities/levis', statusCode: 301 },
      { source: '/cities/l%C3%A9vis/:path*', destination: '/cities/levis/:path*', statusCode: 301 },
      { source: '/blog-1', destination: '/blogs/is-pre-construction-worth-it-2026', statusCode: 301 },
      { source: '/blog-2', destination: '/blogs/best-cities-in-ontario-for-real-estate-investment-2026', statusCode: 301 },
      { source: '/blog-3', destination: '/blogs/how-to-qualify-for-a-preconstruction-property-loan-in-canada-2026', statusCode: 301 },
      { source: '/blogs/toronto-pre-con-8-new-projects-to-know-2', destination: '/blogs/toronto-pre-con-8-more-new-projects-december-2026', statusCode: 301 },
      // Dec 22, 2026 broken-link audit (Sam: "Fix all"): plausible
      // legacy variants that 404'd. /blogs/blog-N mirrors /blog-N;
      // /projects/<slug>/truth lands on the real /truth/<slug> route;
      // /cities/st.-albert/projects is handled above, before the
      // generic st.-albert/:path* rule.
      { source: '/blogs/blog-1', destination: '/blogs/is-pre-construction-worth-it-2026', statusCode: 301 },
      { source: '/blogs/blog-2', destination: '/blogs/best-cities-in-ontario-for-real-estate-investment-2026', statusCode: 301 },
      { source: '/blogs/blog-3', destination: '/blogs/how-to-qualify-for-a-preconstruction-property-loan-in-canada-2026', statusCode: 301 },
      { source: '/projects/:slug/truth', destination: '/truth/:slug', statusCode: 301 },

    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              // Google Maps removed (Nov 29, 2026): ExploreMap /
              // lib/explore-maps and the homepage map are deleted, so
              // maps.googleapis.com, maps.gstatic.com and
              // *.googleapis.com no longer appear in any directive.
              // (next/font/google still uses fonts.googleapis.com /
              // fonts.gstatic.com — those stay, see style-src/font-src.)
              // CAPTCHA (Nov 26, 2026): Turnstile (challenges.cloudflare.com)
              // and hCaptcha (js.hcaptcha.com / hcaptcha.com) need their
              // scripts + challenge iframes allowed. The widget only loads
              // when a site key is configured (lib/captcha.ts), so these
              // origins sit idle until Sam supplies keys — but without
              // them the widget would be blocked by this CSP on day one.
              // Ratehub partner widget (Nov 27, 2026): the loader script,
              // its iframe and its data calls come from ratehub.ca /
              // *.ratehub.ca — without these the widget is blocked by
              // this CSP. Snippet supplied by Sam from the Partners Portal
              // (aff_id 1115, ProductTableMortgages, ON).
              // 'unsafe-eval' in development only: React Refresh evaluates
              // module code with eval, so without it `next dev` hydration
              // dies with an EvalError and real hydration mismatches are
              // invisible locally (QA Dec 18). Production CSP is unchanged.
              `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''} https://challenges.cloudflare.com https://js.hcaptcha.com https://hcaptcha.com https://*.hcaptcha.com https://www.ratehub.ca https://*.ratehub.ca https://www.googletagmanager.com https://maps.googleapis.com`,
              "frame-src 'self' https://challenges.cloudflare.com https://hcaptcha.com https://*.hcaptcha.com https://www.ratehub.ca https://*.ratehub.ca",
              "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
              "img-src 'self' data: blob: https: https://tile.openstreetmap.org https://*.tile.openstreetmap.org",
              // OpenFreeMap (Nov 29, 2026): the /directory map (NpMap,
              // MapLibre GL JS) fetches its style JSON, TileJSON, vector
              // tiles, glyphs and sprite via fetch/XHR from
              // tiles.openfreemap.org — without this origin in connect-src
              // the browser blocks the style fetch and the map falls back
              // with "Map style could not load".
              "connect-src 'self' https://www.google-analytics.com https://*.google-analytics.com https://*.supabase.co wss://*.supabase.co https://challenges.cloudflare.com https://hcaptcha.com https://*.hcaptcha.com https://www.ratehub.ca https://*.ratehub.ca https://tiles.openfreemap.org https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://maps.googleapis.com https://maps.gstatic.com",
              "font-src 'self' data: https://fonts.gstatic.com",
              "media-src 'self'",
              "worker-src 'self' blob:",
              "object-src 'none'",
              "base-uri 'self'",
              "frame-ancestors 'none'",
              "form-action 'self' https://formspree.io",
            ].join("; "),
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // SEO Phase 1a (2026-11-07): HSTS. The canonical host is
          // https://www.findle.global and Vercel serves HTTPS everywhere,
          // so a two-year max-age with includeSubDomains is safe here.
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(self)",
          },
        ],
      },
      {
        // SW kill switch must never be served stale: a stuck browser's
        // update check has to see the no-fetch worker immediately.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/:path(images|assets|videos)/:file*",
        headers: [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=604800" }],
      },
      {
        source: "/:file(findle2.png|fallback-navy.jpg|og-share.jpg)",
        headers: [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=604800" }],
      },
    ];
  },
};

export default nextConfig;
