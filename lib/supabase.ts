import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { createBrowserClient } from '@supabase/ssr';
import type { CookieOptions } from '@supabase/ssr';

// Placeholder fallback (speed/broken Dec 16): Preview env has no Supabase
// vars, and createClient('') throws at import -> whole build fails
// collecting page data. Placeholder lets build/render fail soft (queries
// error, pages show honest empty states); production env always set.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn("Database credentials missing initialization check parameters.");
}

// Global cache setup prevents hot-reloading from instantiating duplicate listeners
const globalForSupabase = globalThis as unknown as {
  supabase: SupabaseClient<any> | undefined;
};

// ---------------------------------------------------------------------------
// Browser session storage — admin-login fix 2026-11-06 (root cause).
//
// proxy.ts gates /admin/* on the PRESENCE of a Supabase auth cookie
// (sb-<project-ref>-auth-token). The previous browser client was a plain
// createClient(), whose default storage is localStorage: a successful
// signInWithPassword wrote the session to localStorage and NEVER set a
// cookie, so every navigation to /admin/add-listing was bounced back to
// /admin/login with no error — even though Supabase Auth had accepted the
// sign-in (last_sign_in_at updated server-side). Verified live with a
// synthetic admin user: localStorage had the session, cookies were empty.
//
// The browser client is therefore createBrowserClient() from
// @supabase/ssr, which persists the session in cookies, so the edge gate
// sees it. Server-side callers (route handlers such as /api/geo, which
// import this module) get the plain createClient() fallback — there is no
// document/cookie jar there and no admin gate depends on it.
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Remember me (Dec 1, 2026) — the /sign-in page offers a "Remember me"
// checkbox. The browser client persists the session in cookies
// (@supabase/ssr ignores auth.storage); the library's default cookie
// lifetime is 400 days, i.e. today's sessions already survive a browser
// restart. Checked keeps that 400-day persistent cookie; unchecked writes
// the session cookie WITHOUT a Max-Age, so the browser drops it on close
// (session-only). The choice is applied in the custom setAll below, so it
// governs later token refreshes too, not just the sign-in write. It is
// stored in localStorage so a later visit (and the next sign-in's
// checkbox default) remembers it. Default when nothing is stored:
// checked — today's behaviour, unchanged.
// ---------------------------------------------------------------------------
const REMEMBER_ME_KEY = 'findle-remember-me';
let rememberMeChoice: boolean | null = null;

export function getRememberMe(): boolean {
  if (rememberMeChoice !== null) return rememberMeChoice;
  if (typeof window !== 'undefined') {
    try {
      const stored = window.localStorage.getItem(REMEMBER_ME_KEY);
      if (stored === '0') rememberMeChoice = false;
      else if (stored === '1') rememberMeChoice = true;
    } catch {
      // Storage unavailable — fall through to the default below.
    }
  }
  if (rememberMeChoice === null) rememberMeChoice = true;
  return rememberMeChoice;
}

export function setRememberMe(persistent: boolean): void {
  rememberMeChoice = persistent;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(REMEMBER_ME_KEY, persistent ? '1' : '0');
    } catch {
      // Storage unavailable — the in-memory choice still applies.
    }
  }
}

// Session-token cookies carry the Supabase session
// (sb-<project-ref>-auth-token, chunked .0/.1). The PKCE code-verifier
// cookie (...-code-verifier) is short-lived by design and is left at the
// library default.
function isSessionTokenCookie(name: string): boolean {
  return name.includes('-auth-token') && !name.endsWith('-code-verifier');
}

function serializeBrowserCookie(
  name: string,
  value: string,
  options: CookieOptions,
): string {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  // Session must read identically on www + bare domain (Dec 3, 2026):
  // host-only cookies made signed-in users look signed out when they
  // crossed hosts. Pin Path=/, SameSite=Lax, Domain=.findle.global
  // on the production hosts only (preview/localhost stay host-only).
  parts.push(`Path=${options.path || '/'}`);
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  if (host === 'findle.global' || host.endsWith('.findle.global')) {
    parts.push('Domain=.findle.global');
  } else if (options.domain) {
    parts.push(`Domain=${options.domain}`);
  }
  if (options.maxAge !== undefined && options.maxAge > 0) {
    parts.push(`Max-Age=${options.maxAge}`);
  }
  if (options.expires instanceof Date) {
    parts.push(`Expires=${options.expires.toUTCString()}`);
  }
  if (options.sameSite) {
    // SerializeOptions allows true ('Strict') or 'lax' | 'strict' | 'none'.
    const ss = options.sameSite === true ? 'Strict' : String(options.sameSite);
    parts.push(`SameSite=${ss.charAt(0).toUpperCase()}${ss.slice(1)}`);
  } else {
    parts.push('SameSite=Lax');
  }
  if (options.secure) parts.push('Secure');
  return parts.join('; ');
}

// document.cookie transport mirroring @supabase/ssr's default, except the
// session-token Max-Age follows the remember-me choice (see above).
// Removals (empty value / Max-Age 0) always pass through untouched.
const browserCookieTransport = {
  getAll: (): { name: string; value: string }[] => {
    if (typeof document === 'undefined') return [];
    return document.cookie
      .split(';')
      .map((c) => c.trim())
      .filter(Boolean)
      .map((c) => {
        const eq = c.indexOf('=');
        return eq === -1
          ? { name: c, value: '' }
          : { name: c.slice(0, eq), value: c.slice(eq + 1) };
      });
  },
  setAll: (
    cookiesToSet: { name: string; value: string; options: CookieOptions }[],
  ): void => {
    const persistent = getRememberMe();
    for (const { name, value, options } of cookiesToSet) {
      const opts: CookieOptions = { ...options };
      if (
        value &&
        (opts.maxAge ?? 0) > 0 &&
        isSessionTokenCookie(name) &&
        !persistent
      ) {
        delete opts.maxAge; // session cookie — dropped when the browser closes
      }
      document.cookie = serializeBrowserCookie(name, value, opts);
    }
  },
};

// Server fetch timeout (2026-12-17): when Supabase throttles (Disk IO
// budget exhausted), queries hang for minutes with no client timeout —
// static generation blew 60s, then 300s, per page and production deploys
// failed/crawled, and live pages like /mls hung past 60s. Fail fast so
// 20s server-side so pages render their honest empty/fallback states
// and builds complete; normal queries finish in well under a second.
// 10s (tightened same day): DB-heavy pages run many sequential queries,
// so 20s each still blew the 180s static timeout during a throttle.
export function timedServerFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const timeout = AbortSignal.timeout(10_000);
  const signal = init?.signal
    ? AbortSignal.any([init.signal, timeout])
    : timeout;
  return fetch(input, { ...init, signal });
}

function buildBrowserClient(): SupabaseClient<any> {
  // MFA recovery codes (Nov 26, 2026): experimental in supabase-js —
  // the flag only enables the client methods; the calls throw a clear
  // error when the Auth server has recovery codes off, and /admin/mfa-setup
  // surfaces that honestly instead of pretending codes exist.
  const authOpts = { auth: { experimental: { recoveryCodes: true } } };
  if (typeof window === 'undefined') {
    return createClient<any>(supabaseUrl, supabaseAnonKey, {
      ...authOpts,
      global: { fetch: timedServerFetch },
    });
  }
  return createBrowserClient<any>(supabaseUrl, supabaseAnonKey, {
    ...authOpts,
    cookies: browserCookieTransport,
  });
}

// No generated Database types exist for this project, so the clients are
// created with Database = any: `.from('leads')` / `.from('c21_portal_listings')`
// builders then accept real payloads instead of resolving insert/update
// arguments to `never` (which tsc surfaced once ignoreBuildErrors was
// removed). RLS still enforces access server-side; this only types the
// client, it does not bypass any policy.
export const supabase =
  globalForSupabase.supabase ?? buildBrowserClient();

if (process.env.NODE_ENV !== 'production') {
  globalForSupabase.supabase = supabase;
}

// ---------------------------------------------------------------------------
// Admin role — QA Stage 3+4 (P0-1).
//
// The admin role lives ONLY in `app_metadata` (set server-side via the
// Supabase Auth Admin API). `user_metadata` is user-editable, so any
// self-registered user could previously set `user_metadata.role = 'admin'`
// and pass every admin gate. NEVER read the role from user_metadata.
// ---------------------------------------------------------------------------

/** True when the user carries the admin role in app_metadata. */
export function isAdmin(user: User | null | undefined): boolean {
  return (user?.app_metadata as { role?: unknown } | undefined)?.role === 'admin';
}

/**
 * Server-side client carrying the caller's JWT (from the Authorization
 * header), for RLS-aware reads/writes as that user.
 */
export function authedClient(req: Request) {
  const auth = req.headers.get('authorization') || '';
  return createClient<any>(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: auth }, fetch: timedServerFetch },
  });
}

/**
 * Server-side service-role client. Bypasses RLS — server use ONLY, never
 * in client components. Returns null when SUPABASE_SERVICE_ROLE_KEY is not
 * configured in the server env; callers must fail honestly (503) in that
 * case instead of silently falling back to the anon key, which RLS would
 * deny anyway for privileged reads/writes.
 */
export function serviceRoleClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  return createClient<any>(supabaseUrl, key, {
    global: { fetch: timedServerFetch },
  });
}

export type AdminCheck =
  | { user: User; sb: ReturnType<typeof authedClient> }
  | { error: string; status: number };

/**
 * Shared admin gate for API routes. Verifies the bearer token with
 * `auth.getUser()` (server-side) and requires `app_metadata.role ===
 * 'admin'`. Never trusts a client-supplied role.
 */
export async function requireAdminUser(req: Request): Promise<AdminCheck> {
  const auth = req.headers.get('authorization');
  if (!auth) return { error: 'Missing Authorization header.', status: 401 };
  const sb = authedClient(req);
  const { data, error } = await sb.auth.getUser();
  if (error || !data?.user) return { error: 'Invalid or expired session.', status: 401 };
  if (!isAdmin(data.user)) return { error: 'Admin role required.', status: 403 };
  return { user: data.user, sb };
}
