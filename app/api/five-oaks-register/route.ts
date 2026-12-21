import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { checkRateLimit, rateLimitedResponse } from '../../../lib/rate-limit';
import { validateEmail } from '../../../lib/email-validation';
import { consentLedgerFields, insertWithConsentFallback, parseConsent } from '../../../lib/consent-capture';

export const dynamic = 'force-dynamic';

// Five Oaks priority list (Phase 2, Dec 20, 2026). Replaces the
// external Formspree form, which had no consent checkbox and left no
// DB consent record. Now a Findle form: separate unticked service
// (required) + marketing (optional) boxes, lead row with flags +
// consent_at + ledger fields. No sends. Honeypot spam is silent.
export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 5, windowMs: 60_000, keyPrefix: 'api/five-oaks-register:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  if (typeof body.website === 'string' && body.website.trim()) {
    return NextResponse.json({ ok: true }); // honeypot: silent
  }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
  if (!validateEmail(email).ok) {
    return NextResponse.json({ error: 'Please provide a valid email.' }, { status: 400 });
  }
  const { contactConsent, marketingConsent } = parseConsent(body);
  if (!contactConsent) {
    return NextResponse.json(
      { error: 'Please tick the required box so we may contact you about Five Oaks.' },
      { status: 400 },
    );
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';
  const anon = createClient(url, key);
  const now = new Date();
  const { error } = await insertWithConsentFallback(
    {
      full_name: name || 'Five Oaks priority list',
      email,
      source: 'five_oaks',
      stage: 'New',
      status: 'New',
      intent: 'Five Oaks priority list',
      target_property: 'Five Oaks (Oakville)',
      requested_action: 'Five Oaks priority list — verified launch updates, pricing and floor plans when Caivan releases them',
      contact_consent: contactConsent,
      marketing_consent: marketingConsent,
      consent_at: now.toISOString(),
      ...consentLedgerFields({ source: 'five_oaks', contactConsent, marketingConsent, now }),
      notes: `Five Oaks priority list (Findle form, ex-Formspree). Consent: service=yes; marketing=${marketingConsent ? 'yes' : 'no'} (${now.toISOString()}).`,
      next_action: 'Five Oaks — follow up when Caivan releases details',
    },
    async (row) => {
      const { error } = await anon.from('leads').insert(row);
      return { error };
    },
  );
  if (error) return NextResponse.json({ error: 'Could not save your spot — please try again.' }, { status: 500 });
  return NextResponse.json({ ok: true }, { status: 201 });
}
