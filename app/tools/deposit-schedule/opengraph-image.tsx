// D4 (site-fix brief, 2026-12-01) — OG image for /tools/deposit-schedule.
// Static title card; copy is verbatim from the layout's existing metadata
// (app/tools/deposit-schedule/layout.tsx). No metadata edit needed: the
// layout sets no openGraph.images, so this file applies cleanly.

import { ImageResponse } from 'next/og';
import { OG_SIZE, OgTitleCard, loadLogoSrc, loadOgFonts } from '../../../lib/og/og-shared';

export const alt = 'Findle — Pre-Construction Deposit Schedule Builder';
export const size = OG_SIZE;
export const contentType = 'image/png';

export default async function Image() {
  const [fonts, logoSrc] = await Promise.all([loadOgFonts(), loadLogoSrc()]);
  return new ImageResponse(
    <OgTitleCard
      logoSrc={logoSrc}
      eyebrow="FINDLE GLOBAL · FREE TOOL"
      title="Deposit Schedule Builder"
      titleSize={72}
      descriptor="Build a dated, dollar-by-dollar deposit schedule from your price and the builder's milestones."
    />,
    { ...OG_SIZE, fonts },
  );
}
