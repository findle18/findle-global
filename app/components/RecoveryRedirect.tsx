// Auth landing rescue (Dec 1, 2026; fixed Dec 23, 2026).
//
// Supabase falls back to the Site URL (homepage) when a requested
// redirect_to is not an allowlist match. Dec 23, 2026 root cause:
// Google sign-in used redirectTo=/auth/callback?next=/my, the allowlist
// held only the bare callback and ?next=/reset-password, so Google
// returns landed on /?code=... — and this component assumed EVERY code
// was a password recovery, forwarding Google users to
// /auth/callback?next=/reset-password. The exchange then failed
// (confirm-failed loop, three times in Sam's client log 7:46-7:47 PM).
//
// Fixes, in order of importance:
//   1. Supabase allowlist now includes auth/callback** wildcards and
//      Site URL is https://www.findle.global, so OAuth/email returns
//      reach /auth/callback directly and never land here.
//   2. This rescue no longer assumes recovery: ?type=recovery goes to
//      /reset-password; any other ?code= goes to the destination the
//      sign-in page stored before starting OAuth (findle_auth_next),
//      defaulting to /my.
//   3. Errors: recovery errors go to /forgot-password; other auth
//      errors go back to /sign-in, not the reset flow.
// Hash recovery (#access_token=...&type=recovery) is unchanged.
// Normal visits (no code/hash/error) render nothing and do nothing.
'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

function storedNext(): string {
  try {
    const raw = localStorage.getItem('findle_auth_next');
    localStorage.removeItem('findle_auth_next');
    if (raw && raw.startsWith('/') && !raw.startsWith('//') && !raw.includes('\\')) return raw;
  } catch { /* storage unavailable in some in-app browsers */ }
  return '/my';
}

export default function RecoveryRedirect() {
  const router = useRouter();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const isRecovery = params.get('type') === 'recovery' || hash.get('type') === 'recovery';

    if (params.get('error') || hash.get('error')) {
      router.replace(isRecovery ? '/forgot-password' : '/sign-in?auth=confirm-failed');
      return;
    }

    const code = params.get('code');
    if (code) {
      const next = isRecovery ? '/reset-password' : storedNext();
      // Full navigation so the /auth/callback route handler runs fresh.
      window.location.replace(
        `/auth/callback?next=${encodeURIComponent(next)}&code=${encodeURIComponent(code)}`,
      );
      return;
    }

    if (hash.get('access_token') && hash.get('type') === 'recovery') {
      // Keep the hash: /reset-password's client detects the session
      // from it, then shows the new-password form.
      router.replace(`/reset-password${window.location.hash}`);
    }
  }, [router]);

  return null;
}
