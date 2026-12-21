// Password-reset recovery landing (Dec 1, 2026).
//
// ROOT CAUSE: the reset email's link is supposed to land on
// /auth/callback?next=/reset-password (see app/forgot-password), but Sam
// reported it lands on the Findle homepage instead — with no reset form.
// The Supabase Auth redirect allowlist holds only the bare callback URLs
// (https://findle.global/auth/callback, https://www.findle.global/...),
// and GoTrue falls back to the Site URL (the homepage) when the
// requested redirect_to is not an exact allowlist match — the
// ?next=/reset-password query string breaks the match. A recovery email
// sent from the Supabase dashboard also uses the Site URL. Either way the
// user lands here, and nothing on / previously handled a recovery token,
// so the reset died on the homepage (the session WAS established —
// last_sign_in_at updated — the user just never saw a reset form).
//
// This component runs on the homepage only (the Site URL) and rescues
// that landing:
//   - ?code=... (PKCE) -> forward to /auth/callback, which exchanges the
//     code and sends the user to /reset-password.
//   - #access_token=...&type=recovery (hash/implicit) -> carry the hash
//     to /reset-password, whose client picks the session up from it and
//     shows the new-password form (or its "invalid link" state).
//   - ?error=... / #error=... (expired or already-used link) -> send the
//     user to /forgot-password to request a fresh link.
// Normal visits (no code/hash/error) render nothing and do nothing.
'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function RecoveryRedirect() {
  const router = useRouter();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.slice(1));

    if (params.get('error') || hash.get('error')) {
      router.replace('/forgot-password');
      return;
    }

    const code = params.get('code');
    if (code) {
      // Full navigation so the /auth/callback route handler runs fresh.
      window.location.replace(
        `/auth/callback?next=/reset-password&code=${encodeURIComponent(code)}`,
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
