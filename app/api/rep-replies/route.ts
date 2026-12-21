import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { checkRateLimit, rateLimitedResponse } from '../../../lib/rate-limit';

// POST /api/rep-replies — a builder rep submits a reply on an assigned brief.
//
// Server-side enforcement lives in the SECURITY DEFINER function
// submit_builder_reply (migration 20261127_let_builders_find_me): the
// invite token must be live, the brief must be assigned to THIS rep, the
// brief must not be withdrawn, the project must exist, and a named unit
// must belong to that project and be available. This route only
// whitelists + shape-checks the payload before calling it — a crafted
// request cannot bypass the function.
// A reply with no unit is stored as status 'follow_up' (Sam's queue —
// never shown as an offer). A reply WITH a unit is an offer.

function anonClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
  );
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function pickTerms(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const t = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  const str = (key: string) =>
    typeof t[key] === 'string' && t[key].trim() ? t[key].trim() : null;
  const cents = (key: string) => {
    const v = t[key];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return null;
    return Math.round(v);
  };
  const bool = (key: string) => t[key] === true;
  const priceCents = cents('priceCents');
  if (priceCents !== null) out.priceCents = priceCents;
  const basis = str('priceBasis');
  if (basis) out.priceBasis = basis.slice(0, 60);
  const parkingCount = typeof t.parkingCount === 'number' && t.parkingCount >= 0 ? Math.floor(t.parkingCount) : null;
  if (parkingCount !== null) out.parkingCount = parkingCount;
  if (typeof t.parkingIncluded === 'boolean') out.parkingIncluded = t.parkingIncluded;
  const parkingCost = cents('parkingCostCents');
  if (parkingCost !== null) out.parkingCostCents = parkingCost;
  const occDate = str('occupancyDate');
  if (occDate && DATE_RE.test(occDate)) out.occupancyDate = occDate;
  const occText = str('occupancyText');
  if (occText) out.occupancyText = occText.slice(0, 200);
  const expires = str('offerExpiresAt');
  if (expires) out.offerExpiresAt = expires.slice(0, 40);
  out.priceNeedsConfirmation = bool('priceNeedsConfirmation');
  out.depositNeedsConfirmation = bool('depositNeedsConfirmation');
  out.parkingNeedsConfirmation = bool('parkingNeedsConfirmation');
  out.occupancyNeedsConfirmation = bool('occupancyNeedsConfirmation');
  const sheetDate = str('sheetDate');
  if (sheetDate && DATE_RE.test(sheetDate)) out.sheetDate = sheetDate;
  const sheetId = str('priceSheetId');
  if (sheetId && UUID_RE.test(sheetId)) out.priceSheetId = sheetId;
  out.verification = t.verification === 'sheet_supported' ? 'sheet_supported' : 'rep_stated';
  const notes = str('notesPrivate');
  if (notes) out.notesPrivate = notes.slice(0, 1000);
  // Deposits: whitelisted rows only, max 12. A deposit with no due date
  // is kept (unplaceable) — the decision view flags it, never guesses.
  const deposits: Record<string, unknown>[] = [];
  if (Array.isArray(t.deposits)) {
    for (const item of t.deposits.slice(0, 12)) {
      if (!item || typeof item !== 'object') continue;
      const d = item as Record<string, unknown>;
      if (typeof d.amountCents !== 'number' || !Number.isFinite(d.amountCents) || d.amountCents < 0) continue;
      const dueDate = typeof d.dueDate === 'string' && DATE_RE.test(d.dueDate) ? d.dueDate : null;
      const dueDays = typeof d.dueDays === 'number' && Number.isFinite(d.dueDays) ? Math.floor(d.dueDays) : null;
      deposits.push({
        label: typeof d.label === 'string' && d.label.trim() ? d.label.trim().slice(0, 80) : 'Deposit',
        dueDate,
        dueDays,
        amountCents: Math.round(d.amountCents),
      });
    }
  }
  out.deposits = deposits;
  return out;
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 10, windowMs: 60_000, keyPrefix: 'api/rep-replies:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  try {
    const body = await req.json();
    const inviteToken = typeof body?.inviteToken === 'string' ? body.inviteToken.trim() : '';
    const briefId = typeof body?.briefId === 'string' ? body.briefId.trim() : '';
    const projectId = typeof body?.projectId === 'string' ? body.projectId.trim() : '';
    const unitIdRaw = typeof body?.unitId === 'string' ? body.unitId.trim() : '';
    if (!inviteToken || !UUID_RE.test(briefId) || !UUID_RE.test(projectId)) {
      return NextResponse.json({ error: 'Invite link, brief and project are required.' }, { status: 400 });
    }
    const unitId = unitIdRaw && UUID_RE.test(unitIdRaw) ? unitIdRaw : null;
    const terms = pickTerms(body?.terms);
    if (!terms) return NextResponse.json({ error: 'Reply terms are required.' }, { status: 400 });
    if (unitId && (terms.priceCents === undefined || terms.priceCents === null)) {
      return NextResponse.json({ error: 'An offer needs a price — confirm the price or flag it as needing confirmation.' }, { status: 400 });
    }
    const { data, error } = await anonClient().rpc('submit_builder_reply', {
      p_invite_token: inviteToken,
      p_brief_id: briefId,
      p_project_id: projectId,
      p_unit_id: unitId,
      p_terms: terms,
    });
    if (error) {
      const msg = String(error.message || '');
      // Function raises descriptive errors — pass them through (400),
      // never a bare 500 for a validation failure.
      return NextResponse.json({ error: msg || 'Could not save this reply.' }, { status: 400 });
    }
    return NextResponse.json({ replyId: data, kind: unitId ? 'offer' : 'follow_up' });
  } catch (e: unknown) {
    console.error('Rep reply error:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not save this reply' }, { status: 500 });
  }
}
