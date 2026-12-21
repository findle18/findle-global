// D4 (site-fix brief, 2026-12-01) — OG image for /faq.
// Static title card; copy is verbatim from the page's existing metadata
// (app/faq/layout.tsx). No metadata edit needed: the layout sets no
// openGraph.images, so this file applies cleanly.

import { ImageResponse } from 'next/og';
import { OG_SIZE, OgTitleCard, loadLogoSrc, loadOgFonts } from '../../lib/og/og-shared';

export const alt = 'Findle — Pre-Construction FAQ for Ontario Buyers';
export const size = OG_SIZE;
export const contentType = 'image/png';

export default async function Image() {
  const [fonts, logoSrc] = await Promise.all([loadOgFonts(), loadLogoSrc()]);
  return new ImageResponse(
    <OgTitleCard
      logoSrc={logoSrc}
      eyebrow="FINDLE GLOBAL · FAQ"
      title="Pre-Construction FAQ"
      titleSize={72}
      descriptor="Answers on deposits, HST rebates up to $130,000, Tarion warranty and assignments for Ontario pre-construction buyers."
    />,
    { ...OG_SIZE, fonts },
  );
}
