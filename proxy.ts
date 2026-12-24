// Findle.global edge gate — QA Stage 3+4 (P1-7).
//
// NOTE (Next.js 16): the `middleware` file convention is deprecated and
// renamed to `proxy` in this Next version (see
// node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md),
// so the gate lives in proxy.ts, not middleware.ts.
//
// This is a presence-only first line of defence: it redirects to
// /admin/login when no Supabase auth cookie is present at all. It CANNOT
// verify the admin role at the edge (no JWT verification here) — the role
// check (app_metadata.role === 'admin', P0-1) still runs server-side in
// every admin page (lib/supabase.ts isAdmin) and admin API route
// (requireAdminUser). An attacker with a valid non-admin session cookie
// still gets a 403 / redirect from those gates, never data.
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { canonicalCitySlug, KNOWN_CITY_SLUGS } from './lib/city-slugs';

// B1 (Phase B, 2026-11-30) — city clean URLs. Sam's decision: city pages
// STAY at /cities/<city>; every old /directory?city= URL 301s there in a
// single hop. Canonicalisation decision (documented — the brief leaves
// the combined-filter behaviour to the implementer):
//   - The city key is matched case-insensitively (?city=, ?City=, ?CITY=)
//     and the value is normalised (decoding, case, %20/+/underscores,
//     merged duplicates — bradford -> bradford-west-gwillimbury, king
//     city -> king, stouffville -> whitchurch-stouffville, etobicoke ->
//     toronto — see lib/city-slugs.ts).
//   - The redirect applies when the URL's filters are expressible as a
//     city view: city alone, or city + ?status= (the city page honours
//     ?status= — see app/cities/[city]/page.tsx), plus an ignorable
//     ?page=. That covers all 91 old sitemap URLs and the brief's
//     combined example (?city=x&status=y -> /cities/x?status=y).
//   - Any OTHER filter param (q, price, beds, type, developer, sort,
//     occ, deposit, bounds, view) means the URL is a filtered directory
//     view, not a city URL: it keeps working on /directory exactly as
//     today (smart search, directory filters), and its canonical is the
//     city page (app/directory/page.tsx generateMetadata). Nothing is
//     dropped silently — the buyer keeps every filter they set.
//   - Unknown city values (no rows, not in the known list) -> /directory
//     (bare, 200) rather than a redirect to a 404 city page.
//   - /directory without ?city= passes through untouched, as do the
//     tool prefill (?city= on /tools/deposit-search) and homepage search
//     state (/?city=) — those are app state, not city URLs, and this
//     proxy only matches /directory.
function cityRedirect(req: NextRequest): NextResponse | null {
  const { searchParams } = req.nextUrl;
  let cityRaw: string | null = null;
  let statusRaw: string | null = null;
  for (const [key, value] of searchParams.entries()) {
    const k = key.toLowerCase();
    if (k === 'city' && cityRaw === null) cityRaw = value;
    else if (k === 'status' && statusRaw === null) statusRaw = value;
    else if (k === 'page') continue; // ignorable — the city page has no pages
    else return null; // another filter param: a directory view, keep working
  }
  if (cityRaw === null || cityRaw.trim() === '') return null;
  const slug = canonicalCitySlug(cityRaw);
  const url = req.nextUrl.clone();
  if (!KNOWN_CITY_SLUGS.has(slug)) {
    // Unknown city: land on the bare directory, never on a 404.
    url.pathname = '/directory';
    url.search = '';
    return NextResponse.redirect(url, 301);
  }
  url.pathname = `/cities/${slug}`;
  // Preserve only a recognised ?status= filter.
  const status = (statusRaw || '').trim().toLowerCase().replace(/\s+/g, '-');
  const knownStatuses = new Set(['selling', 'coming-soon', 'registration', 'sold-out', 'on-hold', 'cancelled']);
  url.search = knownStatuses.has(status) ? `?status=${status}` : '';
  return NextResponse.redirect(url, 301);
}

// Supabase stores the session in cookies named sb-<project-ref>-auth-token
// (and sb-<project-ref>-auth-token.0/.1 when chunked).
function hasSupabaseSessionCookie(req: NextRequest): boolean {
  for (const name of req.cookies.getAll().map((c) => c.name)) {
    if (name.startsWith('sb-') && name.includes('-auth-token')) return true;
  }
  return false;
}

const CITY_ALIASES: Record<string, string> = {
  etobicoke: 'toronto',
  stouffville: 'whitchurch-stouffville',
  bradford: 'bradford-west-gwillimbury',
  'king-city': 'king',
};

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  // IndexNow key file /{INDEXNOW_KEY}.txt (env only, never in code)
  const ik = (process.env.INDEXNOW_KEY || '').trim();
  if (ik && pathname === `/${ik}.txt`) {
    const url = req.nextUrl.clone(); url.pathname = '/api/indexnow-key'; url.search = '';
    return NextResponse.rewrite(url);
  }
  // Signup Phase 1 (Dec 22): non-key .txt (robots/llms/ads) must never
  // hit the admin gate — serve real file or 404.
  if (pathname.endsWith('.txt')) return NextResponse.next();
  // SEO Phase 3: city alias URLs 301 to the canonical city slug
  // (exact alias segment only; landing subpaths keep their own
  // permanent redirect in the landing page).
  const cityAlias = pathname.match(/^\/cities\/([^/]+)$/);
  if (cityAlias && CITY_ALIASES[cityAlias[1].toLowerCase()]) {
    const url = req.nextUrl.clone();
    url.pathname = `/cities/${CITY_ALIASES[cityAlias[1].toLowerCase()]}`;
    return NextResponse.redirect(url, 301);
  }
  if (pathname.startsWith('/cities/')) return NextResponse.next();
  // B1: /directory?city=... 301s to /cities/<slug> (single hop).
  if (pathname === '/directory') {
    const redirect = cityRedirect(req);
    if (redirect) return redirect;
    return NextResponse.next();
  }
  // CRM v2 (Dec 17, 2026): old admin CRM removed — its URLs land on /crm
  // before any auth gate, so bookmarks never see the old screens/login.
  if (pathname === '/admin/crm' || pathname.startsWith('/admin/crm/')) {
    const url = req.nextUrl.clone();
    url.pathname = pathname === '/admin/crm/queue' ? '/crm/tasks' : '/crm';
    url.search = '';
    return NextResponse.redirect(url, 308);
  }
  if (pathname === '/admin/login') return NextResponse.next();
  if (!hasSupabaseSessionCookie(req)) {
    const url = req.nextUrl.clone();
    if (pathname === '/crm' || pathname.startsWith('/crm/')) {
      // CRM Phase 2: team CRM gate — general sign-in, return to /crm.
      url.pathname = '/sign-in';
      url.search = `?next=${encodeURIComponent(pathname)}`;
    } else {
      // Preserve the admin destination (e.g. /admin/agents approval queue)
      // through login — without ?next= Sam landed in the CRM default and
      // never reached the page he tapped (Dec 24, 2026).
      url.pathname = '/admin/login';
      url.search = `?next=${encodeURIComponent(pathname + req.nextUrl.search)}`;
    }
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // Navigation plan (2026-11-28, step 6): the /crm entries were
  // redundant — /crm 308-redirects to /admin/crm in next.config.ts, and
  // the edge order sent signed-out /crm hits to /admin/login before the
  // redirect ran. Only the admin matcher remains.
  // B1 (Phase B): /directory is matched too, for the ?city= -> /cities/*
  // 301 (cityRedirect above). Nothing else runs on /directory.
  matcher: ['/admin', '/admin/:path*', '/crm', '/crm/:path*', '/directory', '/cities/:city', '/:key.txt'],
};
