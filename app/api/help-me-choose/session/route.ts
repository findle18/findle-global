import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';
import { newShareToken } from '../../../../lib/help-me-choose';
import { parseProjectId } from '../../../../lib/project-resolver';

// /api/help-me-choose/session — read-only share links for a comparison.
//
// POST creates a comparison_sessions row (anon INSERT policy; the row is
// readable ONLY by share token through the SECURITY DEFINER function
// get_comparison_session_by_token — there is no anon SELECT policy).
// The snapshot stores exactly the figures shown, labelled with basis /
// verification state. Contact details and private upload contents are
// NEVER stored here. Share URLs are noindex with canonical to the bare
// /compare route (app/compare/layout.tsx).
// GET ?token=… returns the session (or 404 when expired/unknown).

function anonClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
  );
}

function pickSnapshot(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if (Array.isArray(rec.homes)) out.homes = rec.homes.slice(0, 3);
  if (typeof rec.cashCents === 'number') out.cashCents = rec.cashCents;
  if (typeof rec.moveIn === 'string') out.moveIn = rec.moveIn;
  if (typeof rec.mustHave === 'string') out.mustHave = rec.mustHave;
  if (typeof rec.summary === 'string') out.summary = rec.summary;
  if (Array.isArray(rec.units)) out.units = rec.units.slice(0, 6);
  // Sheets in a share snapshot carry file name + sheet date + readability
  // + extracted prices ONLY — never the private Storage path. Previous
  // sheets are carried too, so a sheet-vs-sheet conflict survives in
  // the shared record.
  const sheetEntry = (s: unknown) => {
    if (!s || typeof s !== 'object') return null;
    const sheet = s as Record<string, unknown>;
    return {
      fileName: typeof sheet.fileName === 'string' ? sheet.fileName : null,
      sheetDate: typeof sheet.sheetDate === 'string' ? sheet.sheetDate : null,
      state: typeof sheet.state === 'string' ? sheet.state : null,
      readability: typeof sheet.readability === 'string' ? sheet.readability : 'unchecked',
      unreadablePages: Array.isArray(sheet.unreadablePages)
        ? (sheet.unreadablePages as unknown[]).map((p) => {
            if (!p || typeof p !== 'object') return null;
            const pg = p as Record<string, unknown>;
            return {
              page: typeof pg.page === 'number' ? pg.page : null,
              reason: typeof pg.reason === 'string' ? pg.reason : null,
            };
          }).filter(Boolean)
        : [],
      documentId: typeof sheet.documentId === 'string' ? sheet.documentId : null,
      extractedPrices: Array.isArray(sheet.extractedPrices)
        ? (sheet.extractedPrices as unknown[]).map((m) => {
            if (!m || typeof m !== 'object') return null;
            const mention = m as Record<string, unknown>;
            return typeof mention.cents === 'number'
              ? {
                  cents: mention.cents,
                  label: typeof mention.label === 'string' ? mention.label : null,
                  page: typeof mention.page === 'number' ? mention.page : null,
                  excerpt: typeof mention.excerpt === 'string' ? mention.excerpt : null,
                }
              : null;
          }).filter(Boolean)
        : [],
      contentSheetDate: typeof sheet.contentSheetDate === 'string' ? sheet.contentSheetDate : null,
    };
  };
  if (Array.isArray(rec.sheets)) {
    out.sheets = rec.sheets.slice(0, 4).map(sheetEntry).filter(Boolean);
  }
  if (Array.isArray(rec.previousSheets)) {
    out.previousSheets = rec.previousSheets.slice(0, 4).map(sheetEntry).filter(Boolean);
  }
  if (typeof rec.basis === 'string') out.basis = rec.basis;
  if (typeof rec.verification === 'string') out.verification = rec.verification;
  return out;
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/help-me-choose/session:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  try {
    const body = await req.json();
    const listingIdsRaw: unknown = body?.listingIds;
    const listingTitlesRaw: unknown = body?.listingTitles;
    const question = typeof body?.question === 'string' ? body.question.trim() || null : null;
    const snapshot = pickSnapshot(body?.snapshot);
    if (!Array.isArray(listingIdsRaw) || listingIdsRaw.length < 1 || listingIdsRaw.length > 3) {
      return NextResponse.json({ error: 'Choose one to three projects to compare.' }, { status: 400 });
    }
    const bareIds: string[] = [];
    for (const raw of listingIdsRaw) {
      const parsed = parseProjectId(typeof raw === 'string' ? raw : '');
      if (parsed.kind === 'demo' || parsed.kind === 'unknown' || !parsed.bareUuid) {
        return NextResponse.json({ error: 'Demo or unrecognised project ids cannot be shared.' }, { status: 400 });
      }
      bareIds.push(parsed.bareUuid);
    }
    const titles = Array.isArray(listingTitlesRaw)
      ? listingTitlesRaw.filter((t): t is string => typeof t === 'string').slice(0, 3)
      : [];
    const token = newShareToken();
    const { error } = await anonClient().from('comparison_sessions').insert({
      share_token: token,
      listing_ids: bareIds,
      listing_titles: titles,
      snapshot: snapshot ?? {},
      question,
      status: 'open',
    });
    if (error) throw error;
    return NextResponse.json({ token, url: `/compare?share=${token}` });
  } catch (e: unknown) {
    console.error('Help me choose session error:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not create a share link' }, { status: 500 });
  }
}

export async function GET(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/help-me-choose/session:get' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const token = new URL(req.url).searchParams.get('token') || '';
  if (!token) return NextResponse.json({ error: 'A share token is required.' }, { status: 400 });
  try {
    const { data, error } = await anonClient().rpc('get_comparison_session_by_token', { p_token: token });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) return NextResponse.json({ error: 'This comparison link has expired or does not exist.' }, { status: 404 });
    return NextResponse.json({ session: row });
  } catch (e: unknown) {
    console.error('Help me choose session read error:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not open this comparison link' }, { status: 500 });
  }
}
