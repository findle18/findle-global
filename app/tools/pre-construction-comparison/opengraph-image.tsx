// D4 (site-fix brief, 2026-12-01) — OG image for /tools/pre-construction-comparison.
// Static title card; copy is verbatim from the page's existing metadata
// (app/tools/pre-construction-comparison/page.tsx, bare page). No metadata
// edit needed: generateMetadata sets no openGraph, so this file applies
// cleanly. Parameterised (?projects=) views are noindex and return no OG.

import { ImageResponse } from 'next/og';
import { OG_SIZE, OgTitleCard, loadLogoSrc, loadOgFonts } from '../../../lib/og/og-shared';

export const alt = 'Findle — Compare Ontario Pre-Construction Projects';
export const size = OG_SIZE;
export const contentType = 'image/png';

export default async function Image() {
  const [fonts, logoSrc] = await Promise.all([loadOgFonts(), loadLogoSrc()]);
  return new ImageResponse(
    <OgTitleCard
      logoSrc={logoSrc}
      eyebrow="FINDLE GLOBAL · FREE TOOL"
      title="Compare Projects Side by Side"
      titleSize={64}
      descriptor="Compare 2–3 real pre-construction projects side by side — price, deposits, occupancy, assignment and development charges, with unknowns shown, never guessed."
    />,
    { ...OG_SIZE, fonts },
  );
}
