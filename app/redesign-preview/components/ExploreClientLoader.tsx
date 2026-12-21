// Client wrapper so the Explore wiring can be code-split: next/dynamic
// with ssr:false is only allowed inside a Client Component. The chunk is
// not even downloaded until #explore is near the viewport (perf-fix
// step 7) — the loader waits for proximity before importing, and
// ExploreClient itself waits again before wiring. It renders nothing:
// the pins and list rows stay server-rendered.
'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';

const ExploreClient = dynamic(() => import('./ExploreClient'), { ssr: false });

export default function ExploreClientLoader() {
  const [near, setNear] = useState(false);
  useEffect(() => {
    // Perf-fix: on phones the map MUST be clustered from the start — the
    // pins are otherwise an illegible blob and fail tap-target checks
    // before any scroll happens (Lighthouse audits without scrolling).
    // So mobile loads the chunk eagerly; desktop keeps the lazy gate.
    if (matchMedia('(max-width: 767px)').matches) {
      setNear(true);
      return;
    }
    const ex = document.querySelector('.rd-preview [data-explore]');
    if (!ex) return;
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(
        ([e]) => {
          if (e.isIntersecting) {
            setNear(true);
            io.disconnect();
          }
        },
        { rootMargin: '800px 0px' },
      );
      if (ex instanceof Element) io.observe(ex);
      return () => io.disconnect();
    }
    setNear(true);
  }, []);
  return near ? <ExploreClient /> : null;
}
