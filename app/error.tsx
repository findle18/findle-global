'use client';

// Dec 23, 2026: ISR pages (city hubs, /cities) can serve HTML from the
// previous deployment for a few minutes after a deploy. Its lazy chunks
// then fail (ChunkLoadError) and, with no error boundary in the app,
// Next replaced the whole body with "This page couldn't load" while the
// <title> stayed correct — reload served the same cached HTML, so it
// looked permanent. Recover once with a cache-busting hard navigation
// (fresh HTML + fresh chunks); if it still fails, show a plain message
// with a manual reload instead of looping.
//
// Dec 23, 2026 (blank-white follow-up): the once-only guard was
// sessionStorage, which Sam's iOS in-app browser does not reliably
// persist across a replace() navigation — every reload looked like
// the first, so recovery looped and the page stayed blank white.
// The guard now lives in the URL itself: if _fresh is already
// present, this IS the recovery attempt — never auto-reload again,
// show the message. sessionStorage stays as a second guard only.
import { useEffect } from 'react';

const RELOAD_KEY = 'findle-chunk-reload-at';

function isChunkError(error: Error): boolean {
  const text = `${error.name} ${error.message}`;
  return /ChunkLoadError|Loading chunk|Failed to load chunk|dynamically imported module/i.test(text);
}

export default function ErrorPage({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error(error);
    if (!isChunkError(error)) return;
    const url = new URL(window.location.href);
    // Already the recovery attempt — do not loop (blank-white bug).
    if (url.searchParams.has('_fresh')) return;
    try {
      const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
      if (Date.now() - last < 60_000) return;
      sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
    } catch {
      // Storage unavailable (in-app browser): the _fresh URL guard
      // above still bounds recovery to exactly one attempt.
    }
    url.searchParams.set('_fresh', String(Date.now()));
    // Brief delay so the message below paints first — an instant
    // replace on a slow connection reads as a blank white page.
    const t = setTimeout(() => window.location.replace(url.href), 800);
    return () => clearTimeout(t);
  }, [error]);

  return (
    <main style={{ maxWidth: 560, margin: '0 auto', padding: '64px 20px', textAlign: 'center' }}>
      <h1 style={{ fontSize: 28, margin: '0 0 12px' }}>This page couldn’t load</h1>
      <p style={{ opacity: 0.8, margin: '0 0 24px' }}>
        Something interrupted loading. Reloading usually fixes it.
      </p>
      <button
        type="button"
        onClick={() => {
          const url = new URL(window.location.href);
          url.searchParams.delete('_fresh');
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
    </main>
  );
}
