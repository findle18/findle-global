// Shared helper for live Auth probes (client-app, provider-side, agent-side).
//
// RULE — 2026-11-25 Supabase bounce incident:
// Live tests NEVER call anon `signUp` against a hosted Supabase project.
// The client-app and provider-side probes created throwaway users with
// fabricated `...@gmail.com` addresses. Every sign-up fired a real
// confirmation email from Supabase's default sender, Gmail hard-bounced
// it (550, unknown recipient), and — on this project's tiny Auth volume
// (5 confirmation emails ever sent) — that produced a ~60% bounce rate
// and Supabase's "Email Sending Privileges at risk" warning (Nov 25,
// 9:29 PM EST, minutes after the third bounce). The probe users were
// then left behind unconfirmed, because with confirmation on, sign-up
// returns no session and the self-delete step never runs.
//
// Throwaway probe users are therefore created with the service-role
// admin API (`email_confirm: true`) on the undeliverable
// `@example.invalid` domain (RFC 2606 — can never receive mail, so no
// Auth email is ever sent), signed in with a password to obtain a
// session, and deleted with the admin API in `afterAll`. Live Auth
// probes SKIP (loudly, with a console message) when
// `SUPABASE_SERVICE_ROLE_KEY` is not set — they never fall back to
// anon sign-up.
//
// Each throwaway gets its OWN client: supabase-js stores one session
// per client, so signing a second user in on a shared client silently
// replaces the first user's session and every later query runs as the
// wrong user (RLS 42501 on owner inserts). Fixed 2026-11-26 after the
// first patched run failed exactly that way.
//
// Run live probes with the service key exported in the shell, e.g.:
//   SUPABASE_SERVICE_ROLE_KEY=<from the secret store> npm test -- tests/client-app.test.ts
// Unit tests are unaffected: they run with or without any Supabase env.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface ThrowawayAuthUser {
  /** Anon client signed in as the throwaway user. */
  client: SupabaseClient;
  id: string;
  token: string;
  email: string;
}

/** True when the URL is a local Supabase stack (Mailpit catches mail there). */
export function isLocalSupabaseUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  } catch {
    return false;
  }
}

/**
 * Create a confirmed throwaway Auth user WITHOUT sending any email.
 * `svc` must be a service-role client; `anon` an anon-key client used
 * for the password sign-in that yields the session.
 */
export async function makeConfirmedThrowaway(opts: {
  svc: SupabaseClient;
  anon: SupabaseClient;
  tag: string;
}): Promise<ThrowawayAuthUser> {
  const { svc, anon, tag } = opts;
  // Own client per throwaway: supabase-js holds one session per client,
  // so reusing the shared `anon` client would let the second sign-in
  // replace the first user's session. supabaseUrl/supabaseKey are
  // protected on the class, hence the cast — values are read, never logged.
  const { supabaseUrl, supabaseKey } = anon as unknown as {
    supabaseUrl: string;
    supabaseKey: string;
  };
  const userClient = createClient(supabaseUrl, supabaseKey);
  // @example.invalid is reserved (RFC 2606) and undeliverable by design:
  // even a code path that tried to send mail here could never bounce to
  // a real mailbox. `email_confirm: true` also means GoTrue sends no
  // confirmation email for this user.
  const email = `${tag}-${Date.now()}@example.invalid`;
  const password = `Tmp-${crypto.randomUUID().slice(0, 12)}!`;
  const { data, error } = await svc.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !data?.user) {
    throw new Error(`admin.createUser ${tag}: ${error?.message}`);
  }
  const { data: signIn, error: signInErr } = await userClient.auth.signInWithPassword({
    email,
    password,
  });
  if (signInErr || !signIn.session || !signIn.user) {
    // Roll back the created user so a failed probe leaves nothing behind.
    await svc.auth.admin.deleteUser(data.user.id).catch(() => undefined);
    throw new Error(`sign-in for ${tag} failed: ${signInErr?.message || 'no session'}`);
  }
  return { client: userClient, id: data.user.id, token: signIn.session.access_token, email };
}

/** Delete a throwaway user via the admin API. Logs, never throws. */
export async function deleteThrowawayUser(svc: SupabaseClient, id: string): Promise<void> {
  const { error } = await svc.auth.admin.deleteUser(id);
  if (error) {
    console.warn(`[live-auth-probe] admin.deleteUser ${id.slice(0, 8)}… failed: ${error.message}`);
  }
}
