import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  HOME_REPORT_DISCLAIMERS,
  homeReportEstimate,
  parseHomeReportFacts,
  type HomeReportFacts,
  type HomeReportResult,
} from '../../../lib/home-report';
import { freshnessCutoff } from '../../../lib/mls-freshness';
import { checkRateLimit, rateLimitedResponse } from '../../../lib/rate-limit';
import { MLS_DISCLAIMER } from '../../../lib/proptx';

export const dynamic = 'force-dynamic';

// Home Report (Dec 19, 2026): result BEFORE contact.
// - mode:'estimate' — no name/email/phone, NO lead is created. Asking-
//   price range only when >=8 comparable ACTIVE IDX listings exist
//   (existing Findle Estimate CMA logic); otherwise not-enough-data,
//   no number. Asking is never market value / closed price; sold/VOW
//   data is never read here (sign-in only, /api/mls/sold).
// - legacy lead mode (consent:true) — kept for MLS detail CMA form.
//   Home Report page submits its optional REALTOR review to
//   /api/service-request (24h duplicate guard = idempotent submit).

function sbClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

const unavailable: HomeReportResult = {
  estimate: null,
  compsFound: 0,
  reason:
    'Not enough verified data right now — comparable listings could not be checked. ' +
    'No number is shown rather than inventing one.',
  comps: [],
};

async function estimateFor(facts: HomeReportFacts): Promise<HomeReportResult> {
  const sb = sbClient();
  if (!sb) return unavailable;
  const cutoff = await freshnessCutoff(sb, ['sale']);
  let q = sb
    .from('mls_listings')
    .select('listing_key,listing_id,address,city,list_price,beds,baths,building_area_total,property_sub_type,list_office_name,latitude,longitude,postal_code,city_region,synced_at')
    .eq('status', 'Active')
    .eq('listing_kind', 'sale')
    .ilike('city', facts.city.replace(/[%_]/g, ''))
    .gt('list_price', 50000);
  if (cutoff) q = q.gte('synced_at', cutoff);
  const { data, error } = await q.order('modification_ts', { ascending: false }).limit(300);
  if (error) return unavailable;
  return homeReportEstimate(facts, data ?? []);
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 20, windowMs: 60_000, keyPrefix: 'api/home-evaluation:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const b = await req.json().catch(() => null);
  const facts = parseHomeReportFacts(b);

  if (b?.mode === 'estimate') {
    if (!facts) {
      return NextResponse.json(
        {
          ok: false,
          estimate: null,
          compsFound: 0,
          reason:
            'Not enough verified data: address, city, home type, beds and baths are needed ' +
            'before any range can be checked. No number is shown.',
          disclaimers: HOME_REPORT_DISCLAIMERS,
        },
        { status: 400 },
      );
    }
    const result = await estimateFor(facts);
    return NextResponse.json({
      ok: true,
      basis: 'asking',
      estimate: result.estimate,
      compsFound: result.compsFound,
      reason: result.reason,
      comps: result.comps,
      disclaimers: HOME_REPORT_DISCLAIMERS,
      mlsDisclaimer: MLS_DISCLAIMER,
    });
  }

  if (!facts || !b?.name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email ?? '') || b.consent !== true) {
    return NextResponse.json(
      { error: 'Address, city, home facts, name, valid email and contact consent are required.' },
      { status: 400 },
    );
  }
  const sb = sbClient();
  if (!sb) return NextResponse.json({ error: 'Could not send. Call Sales at 905-805-4955.' }, { status: 500 });
  const result = await estimateFor(facts);
  const range = result.estimate;
  const { error } = await sb.from('leads').insert({
    full_name: String(b.name).slice(0, 160),
    email: b.email,
    phone: b.phone || null,
    source: 'home_evaluation',
    stage: 'New',
    intent: 'sell',
    requested_action: 'Free CMA',
    contact_consent: true,
    consent_at: new Date().toISOString(),
    target_property: `${facts.unit ? `Unit ${facts.unit}, ` : ''}${facts.address}, ${facts.city}`,
    notes:
      `Home Report / CMA request: ${facts.type} ${facts.beds} bed ${facts.baths} bath ${facts.sqft ?? ''} sqft, ` +
      `condition ${facts.condition ?? ''}, timeline ${facts.timeline ?? ''}. ` +
      (range
        ? `Asking-price range $${range.low}-$${range.high} from ${range.compsUsed} comparable active listings (asking, not closed/market value). `
        : 'Range withheld — not enough comparable active listings. ') +
      'Equity/proceeds unknown, not included. Branded CMA follow-up. Not an appraisal.',
    next_action: 'Prepare branded CMA',
  });
  if (error) return NextResponse.json({ error: 'Could not send. Call Sales at 905-805-4955.' }, { status: 500 });
  return NextResponse.json({
    ok: true,
    range: range ? { low: range.low, high: range.high, comps: range.compsUsed, basis: 'asking' } : null,
    message: range
      ? `Asking-price range $${range.low.toLocaleString('en-CA')}–$${range.high.toLocaleString('en-CA')} from ${range.compsUsed} comparable active listings in ${facts.city}. Asking prices are not closed sale prices or market value, and this is not an appraisal. Sales will prepare your free branded CMA.`
      : 'Range withheld — not enough comparable active listings to be honest. Sales will prepare your free branded CMA.',
  });
}
