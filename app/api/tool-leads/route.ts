import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { checkRateLimit, rateLimitedResponse } from '../../../lib/rate-limit';
import { gibberishNameScore } from '../../../lib/finance-spam-guard';
import { TOOL_CONSENT_TEXT, validateToolLead } from '../../../lib/seo-phase3';
import { consentLedgerFields, insertWithConsentFallback } from '../../../lib/consent-capture';

export const dynamic = 'force-dynamic';

// Phase 3 tool capture (preview, Dec 15, 2026). Consent-stored CRM lead,
// source-tagged tool:*. NO sends: alert emails are parked last (Sam,
// Dec 14) — this route never emails, texts or notifies. Spam (honeypot /
// gibberish) is silent: ok response, no row, no notify/reject.
export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 10, windowMs: 60_000, keyPrefix: 'api/tool-leads:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
  const result = validateToolLead(
    {
      tool: typeof body.tool === 'string' ? body.tool : '',
      name: body.name, email: body.email, phone: body.phone,
      city: body.city, extra: body.extra,
      consent: body.consent, contactConsent: body.contactConsent,
      marketingConsent: body.marketingConsent, website: body.website,
    },
    gibberishNameScore,
  );
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  if (result.spam) return NextResponse.json({ ok: true, gated: true });
  const { lead } = result;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';
  if (!url || !key) return NextResponse.json({ error: 'Temporarily unavailable.' }, { status: 503 });
  const anon = createClient(url, key);
  const nowDate = new Date();
  const now = nowDate.toISOString();
  // Phase 2: flags from the split boxes only — marketing is no longer
  // set true by the combined box.
  const { error } = await insertWithConsentFallback(
    {
      full_name: lead.name,
      email: lead.email,
      phone: lead.phone,
      source: lead.source,
      stage: 'New',
      intent: 'buy',
      requested_action: `Phase 3 tool signup (${lead.source}) — sending gated, consent stored`,
      areas: lead.city,
      contact_consent: lead.contactConsent,
      marketing_consent: lead.marketingConsent,
      consent_at: now,
      ...consentLedgerFields({ source: lead.source, contactConsent: lead.contactConsent, marketingConsent: lead.marketingConsent, hasPhone: Boolean(lead.phone), now: nowDate }),
      notes: [
        `Tool: ${lead.source}`,
        `City of interest: ${lead.city}`,
        lead.extra ? `Detail: ${lead.extra}` : null,
        `Consent: service=${lead.contactConsent ? 'yes' : 'no'}; marketing=${lead.marketingConsent ? `yes ("${TOOL_CONSENT_TEXT}")` : 'no'} at ${now}`,
        'Sending gated/dry-run: no alert email until Sam enables sending (parked last, Dec 14). Duplicate check on email/phone in CRM before follow-up.',
      ].filter(Boolean).join('\n'),
      next_action: 'Review tool signup; sending gated',
    },
    async (row) => {
      const { error } = await anon.from('leads').insert(row);
      return { error };
    },
  );
  if (error) return NextResponse.json({ error: 'Could not save your signup — please try again.' }, { status: 500 });
  return NextResponse.json({ ok: true, gated: true }, { status: 201 });
}
