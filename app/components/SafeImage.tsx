'use client';

import { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import { isFindleHostedImageUrl } from '../../lib/project-image';

// Listing images come from builder/portal URLs that can 404 over time.
// A broken image must fall back to the branded placeholder instead of
// showing a broken-image icon on the card.
// SEO Phase 1a (2026-11-07): migrated from plain <img decoding="async"> to next/image —
// the optimizer serves WebP/AVIF with responsive sizes, and remote project
// photos go through /_next/image (same origin, so the CSP img-src rule
// already covers them). Uses `fill`, so the parent MUST be
// position:relative with a defined size (aspect-ratio or fixed height) —
// all call sites satisfy this.
// NOTE: onError alone is not enough — an image that fails before React
// hydrates never fires onError, so after mount we also check the
// already-loaded state (complete && naturalWidth === 0 means broken).
// src may be null (sold-out rows with no photo get no graphic at all —
// Sam's call, Nov 30: "Remove"): SafeImage then renders nothing.
// fallbackSrc overrides the broken-image fallback; null means show
// nothing on error too (sold-out rows whose builder photo 404s).
// Default fallback stays the branded Coming Soon graphic.
export default function SafeImage({
  src,
  alt,
  className,
  loading,
  sizes,
  fallbackSrc,
}: {
  src: string | null;
  alt: string;
  className?: string;
  loading?: 'lazy' | 'eager';
  sizes?: string;
  fallbackSrc?: string | null;
}) {
  const fallback = fallbackSrc === undefined ? '/fallback-navy.jpg' : fallbackSrc;
  // B6 (Phase B, 2026-11-30): a listing photo hosted on a domain Findle
  // does not control (builder/portal/CDN/S3 — see lib/project-image.ts)
  // is NEVER requested: it resolves to the branded placeholder before
  // first paint, server-side included, so the hotlinked URL never
  // reaches the browser. Null src still renders nothing (sold-out rows).
  const resolve = (s: string | null): string | null =>
    s === null ? null : isFindleHostedImageUrl(s) ? s : fallback;
  const [current, setCurrent] = useState<string | null>(() => resolve(src));
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    setCurrent(resolve(src));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);
  useEffect(() => {
    const img = ref.current;
    if (img && img.complete && img.naturalWidth === 0 && current !== fallback) {
      setCurrent(fallback);
    }
  }, [current, fallback]);
  if (current === null) return null;
  const isFallback = current === fallback;
  // 2026-12-01 (image-usage cuts): `unoptimized` is set explicitly here,
  // not just in next.config — project photos are already right-sized JPGs
  // on Findle storage, so they are served as-is and never touch Vercel's
  // Image Optimization. The free tier hit 100% on 2026-12-01 (5,000
  // transformations + 100,000 cache writes); this keeps that usage at zero
  // for the volume path even if the global flag is ever removed.
  return (
    <Image
      ref={ref}
      src={current}
      alt={alt}
      fill
      unoptimized
      sizes={sizes || '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw'}
      loading={loading || 'lazy'}
      priority={loading === 'eager'}
      className={className}
      onError={() => {
        if (!isFallback) setCurrent(fallback);
      }}
      onLoad={(e) => {
        if (!isFallback && e.currentTarget.naturalWidth === 0) {
          setCurrent(fallback);
        }
      }}
    />
  );
}
