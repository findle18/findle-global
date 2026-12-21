// GET /api/mortgage/broker — the broker's own settings (display
// name + booking link + Google review link). PATCH — set the booking
// link and/or the review link (their own row only). Broker-only. The
// booking link is the Calendly free-tier link Nidhi supplies; the
// review link is her Google Business Profile review URL; both empty
// until she supplies them. No Calendly account is created here.
//
// Phase 2 note: review_url lives on mortgage_brokers via the Phase 2
// migration (backend agent). lib/mortgage-messages.ts is backend-owned,
// so this route reads/writes review_url directly with the service-role
// client until that lib carries it — same validation shape as the
// booking link. If the column has not landed yet, GET reports
// reviewUrl: null and PATCH reviewUrl fails honestly instead of
// inventing a value.
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { getBrokerForUser } from '../../../../lib/mortgage-crm';
import { getBrokerSettings, updateBrokerBookingUrl } from '../../../../lib/mortgage-messages';
import { serviceRoleClient } from '../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

const HTTP_URL_RE = /^https?:\/\/\S+$/;

async function readReviewUrl(brokerId: string): Promise<string | null> {
  const sb = serviceRoleClient();
  if (!sb) return null;
  const { data, error } = await sb
    .from('mortgage_brokers')
    .select('review_url')
    .eq('id', brokerId)
    .maybeSingle();
  // Column missing (migration not landed) or no row: no review link.
  if (error || !data) return null;
  return ((data as Record<string, unknown>).review_url as string | null) ?? null;
}

async function writeReviewUrl(brokerId: string, url: string | null): Promise<void> {
  const cleaned = (url ?? '').trim() || null;
  if (cleaned !== null && !HTTP_URL_RE.test(cleaned)) {
    throw new Error('Review link must be a full http(s) URL.');
  }
  const sb = serviceRoleClient();
  if (!sb) throw new Error('Broker settings are unavailable right now.');
  const { error } = await sb
    .from('mortgage_brokers')
    .update({ review_url: cleaned })
    .eq('id', brokerId);
  if (error) {
    if (/review_url/i.test(error.message)) {
      throw new Error('The review link cannot be saved yet — the broker review-link field is not ready (migration pending).');
    }
    throw new Error(`Could not save the review link: ${error.message}`);
  }
}

async function brokerFromCookies() {
  const cookieStore = await cookies();
  const sb = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Swallow when cookies cannot be set from this handler.
          }
        },
      },
    },
  );
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return null;
  const broker = await getBrokerForUser(user.id);
  if (!broker) return null;
  return { user, broker };
}

export async function GET() {
  const auth = await brokerFromCookies();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in as a mortgage broker.' }, { status: 401 });
  }
  const settings = await getBrokerSettings(auth.broker.brokerId);
  const reviewUrl = await readReviewUrl(auth.broker.brokerId);
  return NextResponse.json({ broker: { ...settings, reviewUrl } });
}

export async function PATCH(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/mortgage/broker:patch' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const auth = await brokerFromCookies();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in as a mortgage broker.' }, { status: 401 });
  }
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const url = body.bookingUrl === null ? null : typeof body.bookingUrl === 'string' ? body.bookingUrl : undefined;
  const reviewUrl =
    body.reviewUrl === null ? null : typeof body.reviewUrl === 'string' ? body.reviewUrl : undefined;
  if (url === undefined && reviewUrl === undefined) {
    return NextResponse.json({ error: 'bookingUrl or reviewUrl is required (null clears it).' }, { status: 400 });
  }
  try {
    let settings = url === undefined ? await getBrokerSettings(auth.broker.brokerId) : await updateBrokerBookingUrl(auth.broker.brokerId, url);
    let currentReviewUrl = await readReviewUrl(auth.broker.brokerId);
    if (reviewUrl !== undefined) {
      await writeReviewUrl(auth.broker.brokerId, reviewUrl);
      currentReviewUrl = (reviewUrl ?? '').trim() || null;
    }
    return NextResponse.json({ broker: { ...settings, reviewUrl: currentReviewUrl } });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Could not save the broker settings.' },
      { status: 400 },
    );
  }
}
