'use client';

// Homepage auto-sliding carousel (Sam, Dec 16, 2026): one horizontal row,
// advances right-to-left one card per interval (hot 3s, cities 4s,
// my listings 5s — staggered so rows never move together), loops, swipe/drag
// manually. Pauses on hover, touch, focus and when the tab is hidden;
// prefers-reduced-motion gets no auto-slide. One row tall = less space
// than the old top-to-bottom grids.
import { useEffect, useRef, useState, type ReactNode } from 'react';

export default function AutoCarousel({
  label,
  className,
  intervalMs = 3000,
  auto = true,
  children,
}: {
  label: string;
  className?: string;
  // Sam Dec 18/19 decision: restore all carousel speeds
  // (Hot 3s/Specials 4s/Power 5s/City 6s, My Listings 5s);
  // keep visible Pause/Play + prefers-reduced-motion.
  auto?: boolean;
  // Per-section speed (Sam, Dec 16: stagger 3s/4s/5s so rows never
  // move at the same time and confuse the eye).
  intervalMs?: number;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const paused = useRef(false);
  const [userPaused, setUserPaused] = useState(false);
  const userPausedRef = useRef(false);
  const onScreen = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!auto) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const step = () => {
      if (paused.current || userPausedRef.current || document.hidden || !onScreen.current) return; // offscreen rows don't scroll/decode
      const card = el.firstElementChild as HTMLElement | null;
      if (!card) return;
      const gap = parseFloat(getComputedStyle(el).columnGap || '14') || 14;
      const amount = card.offsetWidth + gap;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 4) return;
      if (el.scrollLeft >= max - 4) {
        el.scrollTo({ left: 0, behavior: 'smooth' });
      } else {
        el.scrollBy({ left: amount, behavior: 'smooth' });
      }
    };
    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((es) => { onScreen.current = es.some((e) => e.isIntersecting); }, { rootMargin: '120px' })
      : null;
    if (io && el instanceof Element) io.observe(el); else onScreen.current = true;
    const id = window.setInterval(step, intervalMs);
    return () => { window.clearInterval(id); io?.disconnect(); };
  }, [intervalMs, auto]);

  const pause = () => { paused.current = true; };
  const resume = () => { paused.current = false; };

  return (
    <>
    {auto && (
      <button
        type="button"
        aria-label={userPaused ? `Play ${label}` : `Pause ${label}`}
        aria-pressed={userPaused}
        onClick={() => { const v = !userPaused; setUserPaused(v); userPausedRef.current = v; }}
        style={{ minHeight: 44, padding: '8px 14px', borderRadius: 999, border: '1px solid #d7e5ec', background: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}
      >
        {userPaused ? '▶ Play' : '⏸ Pause'}
      </button>
    )}
    <div
      ref={ref}
      className={`sh-carousel${className ? ` ${className}` : ''}`}
      role="region"
      aria-label={label}
      tabIndex={0}
      onMouseEnter={pause}
      onMouseLeave={resume}
      onTouchStart={pause}
      onTouchEnd={resume}
      onFocus={pause}
      onBlur={resume}
    >
      {children}
    </div>
    </>
  );
}
