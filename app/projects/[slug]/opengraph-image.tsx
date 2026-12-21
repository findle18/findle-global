// D4 (site-fix brief, 2026-12-01) — dynamic OG image for /projects/[slug].
//
// 1200×630 via next/og. Two branches, both Futuristic White:
//  - rendering branch (only when D8 allows: Findle-hosted photo, not a
//    generic placeholder URL): photo left (660px), text panel right.
//  - branded branch (90% of rows): full-bleed branded card, never a
//    hotlinked image, never a stretched placeholder graphic.
// Never throws: a missing slug or any fetch/render failure returns the
// generic branded card, so og:image is never a broken URL.
//
// Precedence note (Next 16.2.7, resolve-metadata.js mergeStaticMetadata):
// this file applies ONLY because the page's generateMetadata no longer
// sets openGraph.images — see app/projects/[slug]/page.tsx (D4).

import { cache } from 'react';
import { ImageResponse } from 'next/og';
import { supabase } from '../../../lib/supabase';
import { projectImageAlt } from '../../../lib/project-image';
import {
  OG_SIZE,
  OG_TOKENS,
  OgEyebrow,
  OgShell,
  OgStatusPill,
  fetchOgPhotoSrc,
  formatFromPrice,
  loadLogoSrc,
  loadOgFonts,
  renderingEligible,
  truncateWords,
} from '../../../lib/og/og-shared';

export const size = OG_SIZE;
export const contentType = 'image/png';
export const revalidate = 3600;
// force-dynamic: this route renders per slug on demand. Without it Next
// SSG-prerenders only the ids generateImageMetadata returns at build
// time (just 'generic' — build has no slug), and every real slug 404s.

interface ProjectLite {
  title: string;
  city: string | null;
  developer: string | null;
  price_text: string | null;
  image_url: string | null;
  selling_status: string | null;
}

const fetchProjectLite = cache(async (slug: string): Promise<ProjectLite | null> => {
  if (!slug) return null;
  const { data, error } = await supabase
    .from('c21_portal_listings')
    .select('title, city, developer, price_text, image_url, selling_status')
    .eq('slug', slug)
    .single();
  if (error || !data) return null;
  return data as unknown as ProjectLite;
});

// Per-slug og:image:alt (static `export const alt` is one string for all
// 848 projects). params may arrive as a plain object or a Promise in
// v16 — awaiting either is safe. At build time Next invokes this with no
// params during page-data collection, so a missing slug returns the
// generic alt instead of querying.
export async function generateImageMetadata({
  params,
}: {
  params: Promise<{ slug: string }> | { slug: string };
}) {
  const { slug } = await params;
  if (!slug) {
    return [
      {
        id: 'generic',
        alt: 'New pre-construction homes in Ontario',
        size: OG_SIZE,
        contentType: 'image/png',
      },
    ];
  }
  const project = await fetchProjectLite(slug);
  const alt = project
    ? projectImageAlt({ title: project.title, city: project.city, developer: project.developer })
    : 'New pre-construction homes in Ontario';
  return [{ id: slug, alt, size: OG_SIZE, contentType: 'image/png' }];
}

function GenericCard({ logoSrc }: { logoSrc: string }) {
  return (
    <OgShell logoSrc={logoSrc}>
      <OgEyebrow>FINDLE GLOBAL</OgEyebrow>
      <div
        style={{
          display: 'flex',
          fontFamily: 'Inter Tight',
          fontWeight: 700,
          fontSize: 72,
          lineHeight: 1.05,
          color: OG_TOKENS.ink,
          marginTop: 24,
        }}
      >
        Pre-Construction Homes in Ontario
      </div>
      <div
        style={{
          display: 'flex',
          fontSize: 28,
          lineHeight: 1.4,
          color: OG_TOKENS.faint,
          marginTop: 24,
          maxWidth: 980,
        }}
      >
        Browse pre-construction homes and condos across Ontario — real prices, deposits and closing
        dates.
      </div>
    </OgShell>
  );
}

export default async function Image({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [fonts, logoSrc] = await Promise.all([loadOgFonts(), loadLogoSrc()]);
  if (!slug) {
    return new ImageResponse(<GenericCard logoSrc={logoSrc} />, { ...OG_SIZE, fonts });
  }
  try {
    const project = await fetchProjectLite(slug);
    if (!project) {
      return new ImageResponse(<GenericCard logoSrc={logoSrc} />, { ...OG_SIZE, fonts });
    }
    const priceLine = formatFromPrice(project.price_text) ?? 'Pricing not yet published';
    const cityLine = [project.city, project.developer].filter(Boolean).join(' · ');

    // Rendering branch — only for Findle-hosted photos (D8).
    if (renderingEligible(project.image_url)) {
      const photoSrc = await fetchOgPhotoSrc(project.image_url as string);
      if (photoSrc) {
        return new ImageResponse(
          (
            <div
              style={{
                width: '100%',
                height: '100%',
                display: 'flex',
                background: OG_TOKENS.bg,
                color: OG_TOKENS.ink,
                fontFamily: 'Inter',
              }}
            >
              <div
                style={{ width: 660, height: 630, display: 'flex', overflow: 'hidden' }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photoSrc}
                  style={{ width: 660, height: 630, objectFit: 'cover', display: 'flex' }}
                  alt=""
                />
              </div>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  width: 540,
                  padding: '48px 40px 40px 40px',
                }}
              >
                <OgEyebrow>
                  FINDLE GLOBAL · {truncateWords((project.city || 'ONTARIO').toUpperCase(), 18)}
                </OgEyebrow>
                <div
                  style={{
                    display: 'flex',
                    fontFamily: 'Inter Tight',
                    fontWeight: 600,
                    fontSize: 52,
                    lineHeight: 1.08,
                    color: OG_TOKENS.ink,
                    marginTop: 24,
                  }}
                >
                  {truncateWords(project.title, 51)}
                </div>
                {cityLine ? (
                  <div
                    style={{
                      display: 'flex',
                      fontSize: 24,
                      color: OG_TOKENS.faint,
                      marginTop: 16,
                    }}
                  >
                    {truncateWords(cityLine, 40)}
                  </div>
                ) : null}
                <div
                  style={{
                    display: 'flex',
                    fontSize: 40,
                    fontWeight: 600,
                    color: OG_TOKENS.ink,
                    marginTop: 24,
                  }}
                >
                  {priceLine}
                </div>
                <div style={{ display: 'flex', marginTop: 24 }}>
                  <OgStatusPill rawStatus={project.selling_status} />
                </div>
                <div style={{ display: 'flex', flex: 1 }} />
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={logoSrc} width={56} height={56} style={{ display: 'flex' }} alt="" />
                </div>
              </div>
            </div>
          ),
          { ...OG_SIZE, fonts },
        );
      }
    }

    // Branded branch — 90% of projects (hotlink / null / placeholder URL).
    return new ImageResponse(
      (
        <OgShell logoSrc={logoSrc}>
          <OgEyebrow>FINDLE GLOBAL · {(project.city || 'ONTARIO').toUpperCase()}</OgEyebrow>
          <div
            style={{
              display: 'flex',
              fontFamily: 'Inter Tight',
              fontWeight: 600,
              fontSize: 64,
              lineHeight: 1.08,
              color: OG_TOKENS.ink,
              marginTop: 24,
            }}
          >
            {truncateWords(project.title, 90)}
          </div>
          {cityLine ? (
            <div
              style={{
                display: 'flex',
                fontSize: 28,
                color: OG_TOKENS.faint,
                marginTop: 20,
              }}
            >
              {truncateWords(cityLine, 60)}
            </div>
          ) : null}
          <div
            style={{
              display: 'flex',
              fontSize: 44,
              fontWeight: 600,
              color: OG_TOKENS.ink,
              marginTop: 28,
            }}
          >
            {priceLine}
          </div>
          <div style={{ display: 'flex', marginTop: 28 }}>
            <OgStatusPill rawStatus={project.selling_status} />
          </div>
        </OgShell>
      ),
      { ...OG_SIZE, fonts },
    );
  } catch {
    return new ImageResponse(<GenericCard logoSrc={logoSrc} />, { ...OG_SIZE, fonts });
  }
}
