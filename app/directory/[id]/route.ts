import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { supabase } from '../../../lib/supabase';

// SEO Phase 1b (2026-11-07): the old project URLs /directory/c21-<uuid>
// (and the unprefixed /directory/<uuid> form, which used to 308 to the
// c21 form) 301-redirect to the canonical /projects/{slug} URL. One hop,
// no chains: both old forms resolve straight to the slug URL.
//
// A Route Handler (not a page) so the redirect is a true 301 —
// next/navigation's permanentRedirect() emits a 308, and the audit's
// Phase 1b requires 301s. This file replaces the old
// app/directory/[id]/page.tsx; a route.ts cannot coexist with a page.tsx
// at the same segment. Unknown ids 404 (JSON) — there is no page to render
// and no canonical URL for them. Legacy `projects` rows have no slug
// column and the table is empty (0 rows, Nov 2026), so they are not
// resolved here.
export async function GET(
  _req: NextRequest,
  ctx: RouteContext<'/directory/[id]'>
) {
  const { id } = await ctx.params;
  const cleanId = id.replace(/^c21-/, '');
  const { data } = await supabase
    .from('c21_portal_listings')
    .select('slug')
    .eq('id', cleanId)
    .maybeSingle();
  if (!data?.slug) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  }
  // Absolute URL built from the incoming request on purpose:
  // NextResponse.redirect() rejects a bare relative path in a route
  // handler (500s — seen on the first 1b preview), and a hardcoded
  // production host would send preview traffic to production (where
  // /projects/{slug} does not exist until 1b ships) and 404 there.
  // Resolving against req.url keeps the redirect on the host that was
  // crawled; on production that is the canonical
  // https://www.findle.global/projects/{slug} anyway.
  return NextResponse.redirect(new URL(`/projects/${data.slug}`, _req.url), 301);
}
