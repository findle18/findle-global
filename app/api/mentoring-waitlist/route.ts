import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { checkRateLimit, rateLimitedResponse } from '../../../lib/rate-limit';
import { consentLedgerFields, insertWithConsentFallback } from '../../../lib/consent-capture';
import { MENTORING_TRACK_LABELS, validateMentoringWaitlist } from '../../../lib/mentoring';

export const dynamic = 'force-dynamic';

// Agent Mentoring Programme waitlist (Dec 25, 2026). Captures a CRM lead
// with source=mentoring_waitlist. No enrolment, no pricing, no charge,
// no send — cohort/pricing stay gated until Sam decides. Spam silent.
export async function POST(req: Request) {
  const rl = checkRateLimit(req, {
    limit: 5,
    windowMs: 60_000,
    keyPrefix: 'api/mentoring-waitlist:post',
  });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  const v = validateMentoringWaitlist(body);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  if (v.spam) return NextResponse.json({ ok: true });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';
  const anon = createClient(url, key);
  const now = new Date();
  const trackLabel = MENTORING_TRACK_LABELS[v.track];
  const { error } = await insertWithConsentFallback(
    {
      full_name: v.name,
      email: v.email,
      source: 'mentoring_waitlist',
      stage: 'New',
      intent: 'agent_mentoring_waitlist',
      requested_action: `Join mentoring waitlist (${trackLabel}) — coming soon, no charge`,
      contact_consent: v.contactConsent,
      marketing_consent: v.marketingConsent,
      consent_at: now.toISOString(),
      ...consentLedgerFields({
        source: 'mentoring_waitlist',
        contactConsent: v.contactConsent,
        marketingConsent: v.marketingConsent,
        now,
      }),
      notes: `Mentoring waitlist: ${trackLabel}${v.brokerage ? ` · brokerage: ${v.brokerage}` : ''}. Coming soon — no cohort date, price or card taken, nothing to buy yet. Consent: service=${v.contactConsent ? 'yes' : 'no'}; marketing=${v.marketingConsent ? 'yes' : 'no'} (${now.toISOString()}).`,
      next_action: 'Mentoring waitlist — notify when cohort opens',
    },
    async (row) => {
      const { error } = await anon.from('leads').insert(row);
      return { error };
    },
  );
  if (error)
    return NextResponse.json(
      { error: 'Could not save your waitlist spot — please try again.' },
      { status: 500 },
    );
  return NextResponse.json({ ok: true }, { status: 201 });
}
