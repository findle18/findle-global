// D4 (site-fix brief, 2026-12-01) — OG image for /pre-construction/townhomes.
// 1200×630 via next/og: title + live totals + lowest exact price.
// Precedence note (Next 16.2.7): this file applies ONLY because the
// page's generateMetadata no longer sets openGraph.images — see
// app/pre-construction/townhomes/page.tsx (D4).

import { ImageResponse } from 'next/og';
import { fetchCategoryPageData } from '../../../lib/category-page';
import {
  OG_SIZE,
  OgTitleCard,
  formatDollars,
  loadLogoSrc,
  loadOgFonts,
} from '../../../lib/og/og-shared';

export const alt = 'Findle — Pre-construction townhomes in Ontario';
export const size = OG_SIZE;
export const contentType = 'image/png';
export const revalidate = 3600;

export default async function Image() {
  const [fonts, logoSrc] = await Promise.all([loadOgFonts(), loadLogoSrc()]);
  const data = await fetchCategoryPageData('town');
  const priceLine =
    data.lowestPrice !== null ? `From ${formatDollars(data.lowestPrice)}` : null;
  return new ImageResponse(
    <OgTitleCard
      logoSrc={logoSrc}
      eyebrow="FINDLE GLOBAL · ONTARIO"
      title="Pre-Construction Townhomes"
      titleSize={72}
      statsLine={`${data.total} projects · ${data.selling} selling now`}
      priceLine={priceLine}
    />,
    { ...OG_SIZE, fonts },
  );
}
