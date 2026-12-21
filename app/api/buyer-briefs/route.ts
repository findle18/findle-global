import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isValidPhoneNumber } from 'libphonenumber-js';
import { checkRateLimit, rateLimitedResponse } from '../../../lib/rate-limit';
import { newShareToken } from '../../../lib/help-me-choose';
import { validateEmail } from '@/lib/email-validation';

// POST /api/buyer-briefs — create a "Let builders find me" brief (2026-11-27).
//
// Guest-creatable (anon INSERT policy on buyer_briefs — no anon SELECT).
// The brief's contact details + raw chat live on the brief row ONLY and
// are NEVER returned by any rep-facing read. A leads mirror row
// (source 'buyer_brief') is written so Sam's CRM sees it — with a
// synthetic @example.invalid address the lead-notify cron skips it.
// GET ?token=… returns the buyer's own decision view through the
// SECURITY DEFINER get_buyer_brief_by_token (no direct table read).

function anonClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
  );
}

const pickString = (raw: unknown): string | null =>
  typeof raw === 'string' && raw.trim() ? raw.trim() : null;

function pickStringArray(raw: unknown, max = 10): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((x): x is string => typeof x === 'string' && x.trim() !== '').slice(0, max);
}

function pickTranches(raw: unknown): { amountCents: number; availableDate: string | null; label: string }[] {
  if (!Array.isArray(raw)) return [];
  const out: { amountCents: number; availableDate: string | null; label: string }[] = [];
  for (const item of raw.slice(0, 6)) {
    if (!item || typeof item !== 'object') continue;
    const t = item as Record<string, unknown>;
    const amountCents = typeof t.amountCents === 'number' ? Math.round(t.amountCents) : null;
    if (amountCents === null || amountCents < 0) continue;
    const availableDate =
      typeof t.availableDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.availableDate)
        ? t.availableDate
        : null;
    out.push({
      amountCents,
      availableDate,
      label: typeof t.label === 'string' && t.label.trim() ? t.label.trim().slice(0, 40) : 'Cash',
    });
  }
  return out;
}

function pickMustHaves(raw: unknown): { text: string; kind: 'preference' | 'deal_breaker' }[] {
  if (!Array.isArray(raw)) return [];
  const out: { text: string; kind: 'preference' | 'deal_breaker' }[] = [];
  for (const item of raw.slice(0, 12)) {
    if (!item || typeof item !== 'object') continue;
    const m = item as Record<string, unknown>;
    if (typeof m.text !== 'string' || !m.text.trim()) continue;
    out.push({
      text: m.text.trim().slice(0, 200),
      kind: m.kind === 'deal_breaker' ? 'deal_breaker' : 'preference',
    });
  }
  return out;
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 10, windowMs: 60_000, keyPrefix: 'api/buyer-briefs:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  try {
    const body = await req.json();
    const name = pickString(body?.contactName);
    const email = pickString(body?.contactEmail);
    const phone = pickString(body?.contactPhone);
    const rawMessage = pickString(body?.rawMessage);
    const contactConsent = body?.contactConsent === true;
    const marketingConsent = body?.marketingConsent === true;

    if (!name || !email) {
      return NextResponse.json({ error: 'Your name and email are required so Sam can reach you.' }, { status: 400 });
    }
    if (!validateEmail(email).ok) {
      return NextResponse.json({ error: 'Please provide a valid email.' }, { status: 400 });
    }
    if (phone && !isValidPhoneNumber(phone, 'CA')) {
      return NextResponse.json({ error: "That phone number doesn't look valid — please check it." }, { status: 400 });
    }
    if (!contactConsent) {
      return NextResponse.json(
        { error: 'Service-contact permission is required — Sam needs to be able to reply about your brief.' },
        { status: 400 },
      );
    }

    const cities = pickStringArray(body?.cities, 5);
    const homeTypes = pickStringArray(body?.homeTypes, 6);
    const bedrooms =
      typeof body?.bedrooms === 'number' && Number.isFinite(body.bedrooms) && body.bedrooms > 0
        ? Math.floor(body.bedrooms)
        : null;
    const priceCeilingCents =
      typeof body?.priceCeilingCents === 'number' && body.priceCeilingCents > 0
        ? Math.round(body.priceCeilingCents)
        : null;
    const cashTranches = pickTranches(body?.cashTranches);
    const mustHaves = pickMustHaves(body?.mustHaves);
    const nearbyPlace = pickString(body?.nearbyPlace);
    const travelMode =
      ['driving', 'transit', 'walking', 'cycling'].includes(String(body?.travelMode ?? ''))
        ? String(body.travelMode)
        : null;
    const moveInWindow = pickString(body?.moveInWindow);
    const preferredProjectIds = pickStringArray(body?.preferredProjectIds, 5);
    const source = pickString(body?.source) ?? 'directory';

    if (cities.length === 0 && homeTypes.length === 0 && bedrooms === null && mustHaves.length === 0) {
      return NextResponse.json({ error: 'Tell us at least one thing about the home you want — a city, a home type, bedrooms, or a must-have.' }, { status: 400 });
    }

    const token = newShareToken();
    const consentAt = new Date().toISOString();
    const { error } = await anonClient().from('buyer_briefs').insert({
      access_token: token,
      status: 'submitted',
      cities,
      nearby_place: nearbyPlace,
      travel_mode: travelMode,
      home_types: homeTypes,
      bedrooms,
      price_ceiling_cents: priceCeilingCents,
      cash_tranches: cashTranches,
      move_in_window: moveInWindow,
      must_haves: mustHaves,
      preferred_project_ids: preferredProjectIds,
      source,
      contact_name: name,
      contact_email: email,
      contact_phone: phone || null,
      raw_message: rawMessage,
      contact_consent: true,
      marketing_consent: marketingConsent,
      consent_at: consentAt,
      submitted_at: consentAt,
    });
    if (error) throw error;

    // CRM mirror (same pattern as /api/help-me-choose-lead): Sam sees the
    // brief in app/admin/crm. The brief criteria stay on buyer_briefs —
    // notes carry a summary only, never the raw chat.
    const notes = [
      `[Brief] Let builders find me — from ${name}`,
      cities.length ? `Cities: ${cities.join(', ')}` : null,
      homeTypes.length ? `Home types: ${homeTypes.join(', ')}` : null,
      bedrooms ? `Bedrooms: ${bedrooms}` : null,
      priceCeilingCents ? `Price ceiling: $${Math.round(priceCeilingCents / 100).toLocaleString('en-CA')}` : null,
      mustHaves.length ? `Must-haves: ${mustHaves.map((m) => `${m.text} (${m.kind === 'deal_breaker' ? 'deal-breaker' : 'preference'})`).join('; ')}` : null,
      `Consent: service=yes (buyer_brief, ${consentAt}); marketing=${marketingConsent ? 'yes' : 'no'}`,
      `Brief link (buyer token — do not share): /briefs/${token}`,
    ].filter(Boolean).join('\n');
    const { error: leadError } = await anonClient().from('leads').insert({
      full_name: name,
      email,
      phone: phone || null,
      buyer_type: 'buyer_brief',
      source: 'buyer_brief',
      status: 'New',
      stage: 'Contact requested',
      intent: 'Let builders find me — buyer brief',
      contact_consent: true,
      marketing_consent: marketingConsent,
      consent_at: consentAt,
      notes,
    });
    if (leadError) throw leadError;

    return NextResponse.json({ token, url: `/briefs/${token}` });
  } catch (e: unknown) {
    console.error('Buyer brief error:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not save your brief' }, { status: 500 });
  }
}

export async function GET(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/buyer-briefs:get' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const token = new URL(req.url).searchParams.get('token') || '';
  if (!token) return NextResponse.json({ error: 'A brief link is required.' }, { status: 400 });
  try {
    const { data, error } = await anonClient().rpc('get_buyer_brief_by_token', { p_token: token });
    if (error) throw error;
    if (!data) return NextResponse.json({ error: 'This brief link has expired or does not exist.' }, { status: 404 });
    return NextResponse.json({ brief: data });
  } catch (e: unknown) {
    console.error('Buyer brief read error:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not open this brief' }, { status: 500 });
  }
}
