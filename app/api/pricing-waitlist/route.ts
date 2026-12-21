import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { checkRateLimit, rateLimitedResponse } from '../../../lib/rate-limit';
import { validateWaitlist } from '../../../lib/crm-workspace';
import { consentLedgerFields, insertWithConsentFallback } from '../../../lib/consent-capture';

export const dynamic = 'force-dynamic';

// Pricing Join waitlist (Dec 15, 2026). Captures a CRM lead with
// source=pricing_waitlist. No charge, no checkout, no send — pricing
// and Stripe stay gated until Sam decides. Spam (honeypot) is silent.
export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 5, windowMs: 60_000, keyPrefix: 'api/pricing-waitlist:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  const v = validateWaitlist(body);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  if (v.spam) return NextResponse.json({ ok: true });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';
  if (!url || !key) return NextResponse.json({ error: 'Waitlist is temporarily unavailable — please try again shortly.' }, { status: 503 });
  const anon = createClient(url, key);
  const now = new Date();
  // Phase 2: flags come from the ticked boxes only — the server no
  // longer writes contact_consent=true by default.
  const { error } = await insertWithConsentFallback(
    {
      full_name: v.name,
      email: v.email,
      source: 'pricing_waitlist',
      stage: 'New',
      intent: 'agent_plan_waitlist',
      requested_action: `Join waitlist (${v.plan}) — pricing to be announced, no charge`,
      contact_consent: v.contactConsent,
      marketing_consent: v.marketingConsent,
      consent_at: now.toISOString(),
      ...consentLedgerFields({ source: 'pricing_waitlist', contactConsent: v.contactConsent, marketingConsent: v.marketingConsent, now }),
      notes: `Pricing waitlist: ${v.plan}. Coming soon — no price quoted, no card taken, nothing to buy yet. Consent: service=${v.contactConsent ? 'yes' : 'no'}; marketing=${v.marketingConsent ? 'yes' : 'no'} (${now.toISOString()}).`,
      next_action: 'Pricing waitlist — notify when pricing is set',
    },
    async (row) => {
      const { error } = await anon.from('leads').insert(row);
      return { error };
    },
  );
  if (error) return NextResponse.json({ error: 'Could not save your waitlist spot — please try again.' }, { status: 500 });
  return NextResponse.json({ ok: true }, { status: 201 });
}
