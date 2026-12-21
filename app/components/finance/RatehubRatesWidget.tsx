"use client";

import { useEffect, useRef } from "react";

// Ratehub partner mortgage rate-comparison widget (ProductTableMortgages).
//
// Snippet supplied by Sam Nov 27, 2026, copied from the Ratehub Partners
// Portal (aff_id 1115, province ON). The attributes below are verbatim
// from the portal snippet — do not change them without a fresh snippet
// from Sam.
//
// The loader is injected on mount instead of rendering a raw <script>
// tag in JSX: React 19 hoists JSX script tags, which breaks loaders
// that locate themselves in the DOM. Appending the element by effect
// preserves the snippet's exact behaviour.
const SNIPPET_ATTRS: Record<string, string> = {
  src: "https://www.ratehub.ca/scripts/rh-widget-loader.js",
  "rh-widget-key": "ProductTableMortgages",
  "rh-loader-version": "v2",
  "rh-aff-id": "1115",
  "rh-frame-title": "Ratehub.ca's mortgage comparison tool",
  "rh-widget-id": "6b0a20c98eaf6ac9d0eb38c4",
  "rh-initial-province-code": "ON",
};

export default function RatehubRatesWidget() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const script = document.createElement("script");
    Object.entries(SNIPPET_ATTRS).forEach(([key, value]) => {
      script.setAttribute(key, value);
    });
    host.appendChild(script);
    return () => {
      script.remove();
    };
  }, []);

  return (
    <div
      ref={hostRef}
      aria-label="Live mortgage rates from Ratehub.ca"
      className="min-h-[120px]"
    />
  );
}
