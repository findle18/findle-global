"use client";

// Power of Sale homepage carousel (Sam, Dec 18, 2026): server-rendered
// when the ISR distress load succeeds; if that load timed out and the
// cached homepage has no cards, fetch them client-side from
// /api/foreclosures so the section never sits empty for Sam.
import { useEffect, useState } from "react";
import AutoCarousel from "./AutoCarousel";
import { DistressCard } from "../components/DistressCard";
import type { DistressListing } from "../../lib/foreclosures";

export default function PowerCarousel({ initial }: { initial: DistressListing[] }) {
  const [listings, setListings] = useState<DistressListing[]>(initial);

  useEffect(() => {
    if (initial.length > 0) return;
    let cancelled = false;
    fetch("/api/foreclosures")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && Array.isArray(d?.listings) && d.listings.length) {
          setListings(d.listings);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [initial.length]);

  if (!listings.length) {
    // Batch 1 CLS: reserve Pause-button (44px) + carousel margin (14px)
    // + 540px card height so the client fill never pushes the page down.
    return (
      <div aria-busy="true" style={{ minHeight: 44 + 14 + 540 }}>
        <p className="sh-lead">Today&apos;s power of sale homes are loading — open the live tracker to see them now.</p>
        <div aria-hidden="true" style={{ height: 540, marginTop: 14, borderRadius: 24, background: '#eef4f8' }} />
      </div>
    );
  }
  return (
    <AutoCarousel label="Power of Sale and Foreclosures, auto-sliding" intervalMs={5000}>
      {listings.map((l) => (
        <DistressCard key={l.key} l={l} />
      ))}
    </AutoCarousel>
  );
}
