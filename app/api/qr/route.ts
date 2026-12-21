import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { supabase } from '../../../lib/supabase';
import { projectAbsoluteUrl } from '../../../lib/project-url';
import { parseQrPlacement } from '../../../lib/qr-assistant';

// GET /api/qr?slug=<slug>&src=qr-sign|qr-brochure — downloadable
// print-quality QR code for a project (2026-11-26).
//
// The QR encodes the stable branded URL projectAbsoluteUrl() —
// https://www.findle.global/projects/{slug} — plus the placement param
// (?src=qr-sign / ?src=qr-brochure). Two codes, one landing page; the
// placement is carried to the lead via leads.campaign, never in
// leads.source. No short-link table, no third-party shortener.
// PNG, 1024px, high error correction (print-safe), dark on white.

export async function GET(req: Request) {
  const url = new URL(req.url);
  const slug = (url.searchParams.get('slug') || '').trim();
  const placement = parseQrPlacement(url.searchParams.get('src'));
  if (!slug) {
    return NextResponse.json({ error: 'slug is required' }, { status: 400 });
  }
  if (!placement) {
    return NextResponse.json(
      { error: 'src must be qr-sign or qr-brochure' },
      { status: 400 },
    );
  }
  const { data, error } = await supabase
    .from('c21_portal_listings')
    .select('id, slug, title')
    .eq('slug', slug)
    .single();
  if (error || !data) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  }
  const target = `${projectAbsoluteUrl({ slug: data.slug, id: data.id })}?src=${placement}`;
  try {
    const png = await QRCode.toBuffer(target, {
      type: 'png',
      width: 1024,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: { dark: '#060D36', light: '#FFFFFF' },
    });
    const buf = Buffer.from(png);
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Content-Disposition': `attachment; filename="findle-qr-${slug}-${placement}.png"`,
        'Cache-Control': 'public, max-age=86400',
      },
    });
  } catch (e: unknown) {
    console.error('QR generation error:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not generate QR code' }, { status: 500 });
  }
}
