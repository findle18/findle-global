import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { checkRateLimit, rateLimitedResponse } from '../../../lib/rate-limit';
import { validateEmail } from '../../../lib/email-validation';
import {
  consentLedgerFields,
  isMissingColumnError,
  parseConsent,
} from '../../../lib/consent-capture';

export const dynamic = 'force-dynamic';

// Sign-up consent ledger (Phase 2, Dec 20, 2026): account / agent /
// provider sign-up has no leads row, so the ticked boxes are recorded
// in consent_records (migration 20261220_security_phase2_consent.sql,
// NOT applied without Sam's go) and mirrored into auth user_metadata
// by the sign-up form. Until the migration lands this answers
// { ok: true, recorded: false, pendingMigration: true } — sign-up is
// never blocked by the missing table. No sends.
const SOURCES = [
  'account_signup',
  'agent_signup',
  'agent_profile_request',
  'provider_signup',
  'provider_application',
] as const;

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 10, windowMs: 60_000, keyPrefix: 'api/consent-record:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const source = typeof body.source === 'string' ? body.source : '';
  if (!validateEmail(email).ok) {
    return NextResponse.json({ error: 'Please provide a valid email.' }, { status: 400 });
  }
  if (!SOURCES.includes(source as (typeof SOURCES)[number])) {
    return NextResponse.json({ error: 'Unknown consent source.' }, { status: 400 });
  }
  const { contactConsent, marketingConsent } = parseConsent(body);
  if (!contactConsent) {
    return NextResponse.json(
      { error: 'Service-contact permission is required to create an account.' },
      { status: 400 },
    );
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';
  const anon = createClient(url, key);
  const now = new Date();
  const { error } = await anon.from('consent_records').insert({
    email,
    contact_consent: contactConsent,
    marketing_consent: marketingConsent,
    consent_at: now.toISOString(),
    ...consentLedgerFields({ source, contactConsent, marketingConsent, now }),
  });
  if (error) {
    if (isMissingColumnError(error)) {
      // Table not created yet — metadata copy stands, flag for deploy.
      return NextResponse.json({ ok: true, recorded: false, pendingMigration: true });
    }
    return NextResponse.json({ error: 'Could not record consent.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true, recorded: true }, { status: 201 });
}
