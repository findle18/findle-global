// Server-only Owner Console helpers. Sender refuses unless the owner
// gate is fully on; test sends go ONLY to Sam and are labelled TEST.
import { homeReportEstimate, type HomeReportFacts, type HomeReportResult } from './home-report';
import { freshnessCutoff } from './mls-freshness';
import {
  ownerReportGateStatus, mergeSellerTags, stripSellerTags,
  type ComposedOwnerEmail, type SellerSignals,
} from './owner-console';

export const OWNER_TEST_RECIPIENT = 'realty@samsharma.homes';

export async function ownerEstimateFor(db: any, facts: HomeReportFacts): Promise<HomeReportResult> {
  const cutoff = await freshnessCutoff(db, ['sale']);
  let q = db
    .from('mls_listings')
    .select('listing_key,listing_id,address,city,list_price,beds,baths,building_area_total,property_sub_type,list_office_name,latitude,longitude,postal_code,city_region,synced_at')
    .eq('status', 'Active')
    .eq('listing_kind', 'sale')
    .ilike('city', facts.city.replace(/[%_]/g, ''))
    .gt('list_price', 50000);
  if (cutoff) q = q.gte('synced_at', cutoff);
  const { data, error } = await q.order('modification_ts', { ascending: false }).limit(300);
  if (error) {
    return { estimate: null, compsFound: 0, comps: [],
      reason: 'Not enough verified data right now — comparable listings could not be checked. No number is shown.' };
  }
  return homeReportEstimate(facts, data ?? []);
}

export async function sendOwnerReportEmail(opts: {
  to: string; mail: ComposedOwnerEmail; idempotencyKey: string;
  env?: Record<string, string | undefined>; testOnly?: boolean;
}): Promise<{ sent: boolean; reason?: string }> {
  const env = opts.env ?? process.env;
  if (opts.testOnly && opts.to !== OWNER_TEST_RECIPIENT)
    return { sent: false, reason: 'test sends only go to Sam' };
  const gates = ownerReportGateStatus(env);
  if (!gates.sendingEnabled && !opts.testOnly)
    return { sent: false, reason: gates.blockers.join('; ') };
  if (!env.RESEND_API_KEY) return { sent: false, reason: 'RESEND_API_KEY not configured' };
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': opts.idempotencyKey.slice(0, 256),
    },
    body: JSON.stringify({
      from: 'Findle <connect@findle.global>', reply_to: 'connect@findle.global',
      to: [opts.to], subject: opts.mail.subject, text: opts.mail.text, headers: opts.mail.headers,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) return { sent: false, reason: `Resend responded ${res.status}` };
  return { sent: true };
}

/** Tag the CRM contact matching this email (if one exists). No contact
 *  is created here and nobody is emailed by tagging. */
export async function tagSellerIntent(
  db: any, email: string, sig: SellerSignals, strip = false,
): Promise<boolean> {
  const { data } = await db.from('crm_contacts')
    .select('id,tags').contains('emails', [email.toLowerCase()]).limit(1);
  const contact = data?.[0];
  if (!contact) return false;
  const tags = strip ? stripSellerTags(contact.tags) : mergeSellerTags(contact.tags, sig);
  const { error } = await db.from('crm_contacts').update({ tags }).eq('id', contact.id);
  return !error;
}
