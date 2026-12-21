import { NextResponse } from 'next/server';
import { addressScore, parseAddress, parsePastedAddresses, ADDRESS_MATCH_THRESHOLD } from '../../../lib/phase1';
import { svc, readJsonBody, limited, noStore } from '../../../lib/phase1-server';
import { freshnessCutoff } from '../../../lib/mls-freshness';
import { fmtPrice, MLS_DISCLAIMER } from '../../../lib/proptx';

export const dynamic = 'force-dynamic';

// Paste saved addresses -> match against IDX active sale + rental listings
// and pre-construction projects. Deterministic string matching only (no AI,
// no MLS data into any AI system, no VOW/sold table ever read here).
export async function POST(req: Request) {
  const over = limited(req, 'api/address-match', 30);
  if (over) return over;
  const { body, error } = await readJsonBody(req, 16384);
  if (error) return error;
  const addresses = Array.isArray(body?.addresses)
    ? body.addresses.filter((a: unknown) => typeof a === 'string').slice(0, 30).map((a: string) => a.trim().slice(0, 200)).filter(Boolean)
    : parsePastedAddresses(typeof body?.text === 'string' ? body.text : '');
  if (addresses.length === 0) {
    return NextResponse.json({ error: 'Paste at least one saved address, one per line.' }, { status: 400 });
  }
  const sb = svc();
  if (!sb) return NextResponse.json({ error: 'Matching is temporarily unavailable.' }, { status: 503 });

  const cutoff = await freshnessCutoff(sb, ['sale', 'rental']);
  const results = [];
  for (const input of addresses) {
    const parsed = parseAddress(input);
    const matches: any[] = [];
    if (parsed.number && parsed.core.length) {
      // Candidate pull: same street number prefix on address; scored in code.
      let mq = sb.from('mls_listings')
        .select('listing_key,address,city,postal_code,list_price,listing_kind,list_office_name,beds,baths,property_sub_type')
        .eq('status', 'Active');
      if (cutoff) mq = mq.gte('synced_at', cutoff);
      const { data } = await mq.ilike('address', `${parsed.number} %`).limit(60);
      for (const r of data ?? []) {
        const score = addressScore(input, `${r.address ?? ''}, ${r.city ?? ''} ${r.postal_code ?? ''}`);
        if (score >= ADDRESS_MATCH_THRESHOLD) {
          matches.push({
            kind: r.listing_kind === 'rental' ? 'mls_rental' : 'mls_sale',
            refKey: r.listing_key, title: r.address, subtitle: [r.city, r.postal_code].filter(Boolean).join(', '),
            href: `/mls/${encodeURIComponent(r.listing_key)}`,
            priceText: fmtPrice(Number(r.list_price)) + (r.listing_kind === 'rental' ? '/mo' : ''),
            brokerage: r.list_office_name ?? null, score: Math.round(score * 100) / 100,
          });
        }
      }
      const { data: projects } = await sb.from('c21_portal_listings')
        .select('slug,title,address_text,city,price_text,selling_status')
        .ilike('address_text', `${parsed.number} %`).limit(30);
      for (const p of projects ?? []) {
        if (!p.slug || !p.address_text) continue;
        const score = addressScore(input, p.address_text);
        if (score >= ADDRESS_MATCH_THRESHOLD) {
          matches.push({
            kind: 'precon', refKey: p.slug, title: p.title,
            subtitle: [p.address_text, p.selling_status].filter(Boolean).join(' · '),
            href: `/projects/${p.slug}`, priceText: p.price_text ?? null,
            brokerage: null, score: Math.round(score * 100) / 100,
          });
        }
      }
    }
    matches.sort((a, b) => b.score - a.score);
    results.push({ input, matches: matches.slice(0, 4) });
  }
  return NextResponse.json(
    { results, matched: results.filter((r) => r.matches.length).length, disclaimer: MLS_DISCLAIMER },
    { headers: noStore },
  );
}
