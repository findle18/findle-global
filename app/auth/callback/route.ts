// app/auth/callback/route.ts — Supabase email-confirmation callback
// (Issue 3, Nov 10, 2026).
//
// ROOT CAUSE (found Nov 10, 2026): there was NO callback route at all.
// signUp() passed no emailRedirectTo, and Supabase Auth's Site URL was
// still http://localhost:3000, so the confirmation link pointed at a
// localhost address that does nothing on a user's machine ("link arrives
// but doesn't work"). Even with the Site URL fixed, the link carries a
// PKCE `code` that nothing in the app exchanged for a session.
//
// This route closes the loop: Supabase redirects here with ?code=…,
// we exchange it for a session (cookies set by @supabase/ssr), then send
// the user to the `next` destination they came from (default /my-move).
// `next` is validated to a same-site path to block open redirects.
//
// DASHBOARD SETTING STILL REQUIRED (not code — Sam's call): Supabase
// Auth → Site URL must be https://findle.global (today localhost:3000)
// and Redirect URLs must allowlist https://findle.global/auth/callback.
// Without that, Supabase keeps building localhost links and this route
// is never reached.
import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { composeWelcomeEmail } from '../../../lib/project-alerts';
import { sendAlertEmail } from '../../../lib/project-alerts-server';

/** Same-site path only (must start with / and not with //). */
function safeNext(raw: string | null): string {
  if (!raw) return '/my';
  if (raw.startsWith('/') && !raw.startsWith('//') && !raw.includes('\\')) return raw;
  return '/my';
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const next = safeNext(url.searchParams.get('next'));
  const origin = url.origin;

  if (!code) {
    // No PKCE code: nothing to exchange (expired link, or a legacy hash
    // link — the fragment never reaches the server, so the browser
    // client on /sign-in picks a hash session up itself). Send the user
    // back to sign-in with an explanation, preserving their destination.
    const signIn = new URL('/sign-in', origin);
    signIn.searchParams.set('mode', 'signin');
    signIn.searchParams.set('next', next);
    signIn.searchParams.set('auth', 'confirm-failed');
    return NextResponse.redirect(signIn);
  }

  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Route handlers can set cookies; the try/catch is the
            // @supabase/ssr documented pattern for Server Components.
          }
        },
      },
    },
  );

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    // Dec 23, 2026: the browser client auto-exchanges ?code= on the
    // homepage (detectSessionInUrl) before RecoveryRedirect forwards
    // here, so this second exchange fails with an already-used code
    // even though a valid session now exists. If the caller already
    // has a session, honour `next` instead of confirm-failed.
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) return NextResponse.redirect(new URL(next, origin));
    } catch { /* fall through to confirm-failed */ }
    const signIn = new URL('/sign-in', origin);
    signIn.searchParams.set('mode', 'signin');
    signIn.searchParams.set('next', next);
    signIn.searchParams.set('auth', 'confirm-failed');
    return NextResponse.redirect(signIn);
  }

  // Signup Phase 2: brand-new account (link/Google/password-confirm)
  // gets the gated welcome email + optional profile screen, then
  // returns to `next`. Welcome sends ONLY when alert gates are on.
  try {
    const { data: { user } } = await supabase.auth.getUser();
    const createdMs = user?.created_at ? Date.parse(user.created_at) : 0;
    const isNew = user && Date.now() - createdMs < 15 * 60 * 1000 && !user.user_metadata?.profile_done;
    if (isNew && user.email) {
      await sendAlertEmail({
        to: user.email, idempotencyKey: `welcome:${user.id}`,
        mail: composeWelcomeEmail({
          caslAddress: process.env.MKT_CASL_MAILING_ADDRESS?.trim() || '',
          unsubscribeUrl: `${origin}/unsubscribe`,
        }),
      }).catch(() => null);
      const profile = new URL('/sign-in', origin);
      profile.searchParams.set('profile', '1');
      profile.searchParams.set('next', next);
      return NextResponse.redirect(profile);
    }
  } catch { /* never break confirmation */ }

  // D7 (navigation plan, 2026-11-28): a broker confirming by email with
  // no explicit destination lands on her workspace (/mortgage), not the
  // client default (/my-move). The check reads the broker's OWN row
  // (RLS allows self-read); the /mortgage layout gate still enforces.
  // Fail soft: a lookup failure must never break email confirmation —
  // the user still lands on `next`.
  if (!url.searchParams.get('next')) {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        const { data: broker } = await supabase
          .from('mortgage_brokers')
          .select('id')
          .eq('user_id', user.id)
          .eq('status', 'active')
          .maybeSingle();
        if (broker) return NextResponse.redirect(new URL('/mortgage', origin));
      }
    } catch {
      // Fall through to `next`.
    }
  }

  return NextResponse.redirect(new URL(next, origin));
}
