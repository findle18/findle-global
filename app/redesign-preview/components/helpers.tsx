// Preview-local presentational helpers (Chip, PriceBlock, images, hologram).
'use client';

import Image from 'next/image';
import { useState } from 'react';
import { priceParts, status, statusText, type Project } from '../lib/data';

export function Chip({ p }: { p: Project }) {
  const st = status(p.statusRaw);
  return (
    <span className={`chip chip--${st.key}`}>
      <span className="chip-dot" aria-hidden="true" />
      {/* P1 fix 2026-11-22: badge text is the shared displayStatusText —
          identical to the project page and ListingCard, note included. */}
      {statusText(p.statusRaw)}
    </span>
  );
}

export function PriceBlock({ p, cls = '' }: { p: Project; cls?: string }) {
  const parts = priceParts(p);
  if (!parts) return <p className={`price price--tba ${cls}`}>Pricing TBA</p>;
  return (
    <p className={`price ${cls}`}>
      {parts.lines.map((t, i) => (
        <span key={i} className="price-line">
          {t}
        </span>
      ))}
      {parts.basis ? <span className="price-basis">{parts.basis}</span> : null}
    </p>
  );
}

// next/image with the reference's sizes values; the reference's local
// img/out/*.webp + dims.json pipeline does not exist in the repo, so the
// live image_url is used (brief §8 anticipates this).
export function ProjectImg({
  p,
  sizes,
  eager = false,
  alt,
  className,
}: {
  p: Project;
  sizes: string;
  eager?: boolean;
  alt?: string;
  className?: string;
}) {
  const [src, setSrc] = useState(p.image ?? FALLBACK_IMG);
  if (!p.image) return null;
  return (
    <Image
      className={className}
      src={src}
      alt={alt ?? `Rendering of ${p.name} by ${p.builder}`}
      width={640}
      height={480}
      sizes={sizes}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : undefined}
      // Live-site behaviour (SafeImage): a rendering that fails to load
      // falls back to the branded placeholder instead of a broken image.
      onError={() => {
        if (src !== FALLBACK_IMG) setSrc(FALLBACK_IMG);
      }}
    />
  );
}

// Hologram hover layer (brief §7.4): same rendering, edge-traced in cyan.
export function Holo({ p }: { p: Project }) {
  if (!p.image) return null;
  return (
    <div className="holo" aria-hidden="true">
      {/* plain img: duplicate of the card image, never a separate fetch */}
      <img className="holo-img" src={p.image} alt="" loading="lazy" decoding="async" />
      <span className="holo-scan" />
    </div>
  );
}

export const FALLBACK_IMG = '/fallback-navy.jpg';
