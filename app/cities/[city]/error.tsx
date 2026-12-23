'use client';

// Dec 23, 2026: city pages loaded once, then went blank on Sam's phone.
// Mirrored-prod headless capture (Brampton/Mississauga/Vaughan/Toronto,
// fresh + seeded localStorage + scroll) shows NO hydration/page error in
// current production — the city client islands (CityProjectGrid,
// FavoriteButton, WhatsAppAlertOptIn, AuthHeaderSlot) read storage only
// in effects/handlers with safe parsers. The blank is the stale-profile
// path: cached HTML/chunks from a previous deployment fail during
// hydration, and with only the root boundary the whole body (header
// included) is replaced, then its _fresh recovery replace() can read as
// blank white in the iOS in-app browser.
//
// This segment boundary keeps the root layout (header/nav) alive, never
// auto-reloads (no loop), and gives a plain recovery: reload fresh, or
// go to the directory. A city client crash can no longer blank the page.
import { useEffect } from 'react';

export default function CityError({
  error,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main style={{ maxWidth: 560, margin: '0 auto', padding: '64px 20px', textAlign: 'center' }}>
      <h1 style={{ fontSize: 28, margin: '0 0 12px' }}>This city page couldn’t load</h1>
      <p style={{ opacity: 0.8, margin: '0 0 24px' }}>
        Something interrupted loading. Reloading usually fixes it.
      </p>
      <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => {
            const url = new URL(window.location.href);
            url.searchParams.delete('_fresh');
            url.searchParams.set('_fresh', String(Date.now()));
            window.location.replace(url.href);
          }}
          style={{
            padding: '12px 28px',
            borderRadius: 999,
            border: 'none',
            background: '#07102b',
            color: '#fff',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Reload
        </button>
        <a
          href="/directory"
          style={{
            padding: '12px 28px',
            borderRadius: 999,
            border: '1px solid #07102b',
            color: '#07102b',
            fontWeight: 700,
            textDecoration: 'none',
          }}
        >
          Browse all projects
        </a>
      </div>
    </main>
  );
}
