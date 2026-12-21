// D4 (site-fix brief, 2026-12-01) — OG image for /tools/pre-construction-cash-needed.
// Static title card; copy is verbatim from the page's existing metadata
// (app/tools/pre-construction-cash-needed/page.tsx). No metadata edit
// needed: generateMetadata sets no openGraph, so this file applies cleanly.

import { ImageResponse } from 'next/og';
import { OG_SIZE, OgTitleCard, loadLogoSrc, loadOgFonts } from '../../../lib/og/og-shared';

export const alt = 'Findle — Pre-Construction Cash Needed Calculator';
export const size = OG_SIZE;
export const contentType = 'image/png';

export default async function Image() {
  const [fonts, logoSrc] = await Promise.all([loadOgFonts(), loadLogoSrc()]);
  return new ImageResponse(
    <OgTitleCard
      logoSrc={logoSrc}
      eyebrow="FINDLE GLOBAL · FREE TOOL"
      title="Cash Needed Calculator"
      titleSize={72}
      descriptor="Work out the full cash a pre-construction purchase needs before closing: deposit, land transfer tax, legal, development charges and a reserve."
    />,
    { ...OG_SIZE, fonts },
  );
}
