// app/components/SignInPill.tsx — the guest "Sign in" pill used by the
// homepage header slot and as the Suspense fallback.
//
// Byte-identical to the pill the homepage rendered before the navigation
// work (same styles, same size): the guest header does not change.
// After mount the href preserves an active homepage search across
// sign-in (plan J1): the homepage keeps its search in the URL, so the
// pill returns to it — exactly what the client-side pill did before.
'use client';

import { useEffect, useState } from 'react';

export default function SignInPill() {
  const [next, setNext] = useState('/');
  useEffect(() => {
    const q = window.location.search;
    if (q) setNext(`/${q}`);
  }, []);

  return (
    <a
      href={`/sign-in?src=header&next=${encodeURIComponent(next)}`}
      style={{
        background: '#fff',
        color: '#101828',
        border: '1px solid #D1D5DB',
        borderRadius: 999,
        padding: '8px 10px',
        fontSize: 13,
        textDecoration: 'none',
        minHeight: 40,
        display: 'inline-flex',
        alignItems: 'center',
        whiteSpace: 'nowrap',
        flexShrink: 0,
      }}
    >
      Sign in / Join
    </a>
  );
}
