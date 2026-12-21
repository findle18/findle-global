// D4 (site-fix brief, 2026-12-01) — dynamic OG image for /cities/[city].
//
// 1200×630 via next/og: city name + live totals + lowest exact price.
// Never throws: a missing city or any failure returns the generic card.
// Precedence note (Next 16.2.7): this file applies ONLY because the
// page's generateMetadata no longer sets openGraph.images — see
// app/cities/[city]/page.tsx (D4).

import { ImageResponse } from 'next/og';
import { fetchCityPageData } from '../../../lib/city-page';
import {
  OG_SIZE,
  OgTitleCard,
  formatDollars,
  loadLogoSrc,
  loadOgFonts,
} from '../../../lib/og/og-shared';

export const size = OG_SIZE;
export const contentType = 'image/png';
export const revalidate = 3600;
// force-dynamic: this route renders per city on demand. Without it Next
// SSG-prerenders only the ids generateImageMetadata returns at build
// time (just 'generic' — build has no city), and every real city 404s.

// Per-city og:image:alt. params may arrive plain or as a Promise in v16.
// At build time Next invokes this with no params during page-data
// collection, so a missing city returns the generic alt instead of
// querying (fetchCityPageData would throw on undefined.trim()).
export async function generateImageMetadata({
  params,
}: {
  params: Promise<{ city: string }> | { city: string };
}) {
  const { city } = await params;
  if (!city) {
    return [
      {
        id: 'generic',
        alt: 'Findle — Pre-construction homes in Ontario',
        size: OG_SIZE,
        contentType: 'image/png',
      },
    ];
  }
  const data = await fetchCityPageData(city);
  const alt = data
    ? `Findle — Pre-construction homes in ${data.cityName}${data.province === 'Alberta' ? ', Alberta' : ''}`
    : 'Findle — Pre-construction homes in Ontario';
  return [{ id: city, alt, size: OG_SIZE, contentType: 'image/png' }];
}

export default async function Image({
  params,
}: {
  params: Promise<{ city: string }>;
}) {
  const { city } = await params;
  const [fonts, logoSrc] = await Promise.all([loadOgFonts(), loadLogoSrc()]);
  const generic = (
    <OgTitleCard
      logoSrc={logoSrc}
      eyebrow="FINDLE GLOBAL"
      title="Pre-Construction Homes in Ontario"
      titleSize={72}
      descriptor="Browse pre-construction homes and condos across Ontario — real prices, deposits and closing dates."
    />
  );
  if (!city) {
    return new ImageResponse(generic, { ...OG_SIZE, fonts });
  }
  try {
    const data = await fetchCityPageData(city);
    if (!data) {
      return new ImageResponse(generic, { ...OG_SIZE, fonts });
    }
    const province = data.province === 'Alberta' ? 'ALBERTA' : 'ONTARIO';
    const selling = data.statusCounts.SELLING ?? 0;
    const priceLine =
      data.lowestPrice !== null ? `From ${formatDollars(data.lowestPrice)}` : null;
    return new ImageResponse(
      <OgTitleCard
        logoSrc={logoSrc}
        eyebrow={`FINDLE GLOBAL · ${province}`}
        title={data.cityName}
        titleSize={84}
        statsLine={`${data.total} projects · ${selling} selling now`}
        priceLine={priceLine}
      />,
      { ...OG_SIZE, fonts },
    );
  } catch {
    return new ImageResponse(
      <OgTitleCard
        logoSrc={logoSrc}
        eyebrow="FINDLE GLOBAL"
        title="Pre-Construction Homes in Ontario"
        titleSize={72}
        descriptor="Browse pre-construction homes and condos across Ontario — real prices, deposits and closing dates."
      />,
      { ...OG_SIZE, fonts },
    );
  }
}
