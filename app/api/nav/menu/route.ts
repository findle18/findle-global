// GET /api/nav/menu — the signed-in user's role-filtered account menu
// (navigation scenario plan, 2026-11-28, §2.4 rule 3).
//
// Roles are resolved HERE, on the server, from the session cookies —
// never from a client-side flag. Guests get { items: null } and see the
// plain "Sign in" pill. Signed-in users get exactly the items their
// roles allow (same builder as the SiteNavbar account menu, so the
// homepage header and the navbar can never drift apart).
//
// Why an API route instead of a server-rendered slot in app/page.tsx:
// a Suspense slot around cookies() opts the whole homepage into
// dynamic rendering (Next 16 without cacheComponents: Suspense streams
// but does NOT keep the ISR shell — measured: homepage went from
// X-Vercel-Cache HIT / public to MISS / private, no-cache). The
// homepage is the one ISR page (revalidate 3600); the menu fetch keeps
// it static while the items still come only from the server. The
// client-side session flag only decides whether the (empty until the
// server answers) menu button shows — never which links appear.
import { NextResponse } from 'next/server';
import { getNavRoles } from '../../../../lib/nav-roles';
import { buildAccountMenuItems } from '../../../../lib/nav-menu';

export const dynamic = 'force-dynamic';

export async function GET() {
  const roles = await getNavRoles();
  if (!roles) return NextResponse.json({ items: null });
  return NextResponse.json({
    items: buildAccountMenuItems(roles),
    email: roles.email,
  });
}
