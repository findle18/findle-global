// D4 (site-fix brief, 2026-12-01) — OG image for /guide.
// Static title card; copy is verbatim from the page's existing metadata
// (app/guide/layout.tsx). No metadata edit needed: the layout sets no
// openGraph.images, so this file applies cleanly.

import { ImageResponse } from 'next/og';
import { OG_SIZE, OgTitleCard, loadLogoSrc, loadOgFonts } from '../../lib/og/og-shared';

export const alt = 'Findle — Ontario Pre-Construction Buyer Guide (2026)';
export const size = OG_SIZE;
export const contentType = 'image/png';

export default async function Image() {
  const [fonts, logoSrc] = await Promise.all([loadOgFonts(), loadLogoSrc()]);
  return new ImageResponse(
    <OgTitleCard
      logoSrc={logoSrc}
      eyebrow="FINDLE GLOBAL · GUIDE"
      title="Ontario Pre-Construction Buyer Guide"
      titleSize={64}
      descriptor="Buying a new home in Ontario? Deposits, Tarion warranty, HST rebates, cooling-off rules and closing costs — explained plainly so you can sign with confidence."
    />,
    { ...OG_SIZE, fonts },
  );
}
