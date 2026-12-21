import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isValidPhoneNumber } from 'libphonenumber-js';
import { checkRateLimit, rateLimitedResponse } from '../../../lib/rate-limit';
import { parseProjectId } from '../../../lib/project-resolver';
import { offCatalogueProjectFor } from '../../../lib/help-me-choose';
import { validateEmail } from '@/lib/email-validation';

// POST /api/help-me-choose-lead — "Ask Sam to confirm" (2026-11-26).
//
// Mirrors POST /api/service-request exactly: server-enforced service
// consent (400, no row), separate optional marketing consent, 10/min/IP
// rate limit, 24h duplicate guard (409), one service_requests row
// (request_type help_me_choose, listing_ids + listing_titles + message =
// the buyer's question + map_context jsonb with units + comparison
// snapshot labelled with basis/verification state) mirrored into leads
// (source help_me_choose) so it surfaces in app/admin/crm. Off-catalogue
// Ask-Sam (BYO offer for a project outside Findle's catalogue) may send
// 0 listingIds when the project title is carried in both the snapshot
// and the question; everything else about the flow is identical.
//
// Both ids are validated through lib/project-resolver.ts; demo ids are
// rejected. Prices/deposits in the snapshot are stored only as shown,
// labelled with their basis/verification state — never invented.
// Success is returned ONLY after the request is saved.
// Test only with @example.invalid synthetic data (lead-notify cron skips
// those domains); never insert a live-status test row and leave it.

function anonClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
  );
}

function pickString(raw: unknown): string | null {
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}

function pickSnapshot(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  // Whitelist only — a crafted payload cannot smuggle extra fields.
  const out: Record<string, unknown> = {};
  if (Array.isArray(rec.homes)) out.homes = rec.homes.slice(0, 3);
  if (typeof rec.cashCents === 'number') out.cashCents = rec.cashCents;
  if (typeof rec.moveIn === 'string') out.moveIn = rec.moveIn;
  if (typeof rec.mustHave === 'string') out.mustHave = rec.mustHave;
  if (typeof rec.summary === 'string') out.summary = rec.summary;
  if (Array.isArray(rec.units)) out.units = rec.units.slice(0, 6);
  if (Array.isArray(rec.sheets)) out.sheets = rec.sheets.slice(0, 4);
  if (typeof rec.basis === 'string') out.basis = rec.basis;
  if (typeof rec.verification === 'string') out.verification = rec.verification;
  if (typeof rec.offCatalogueProject === 'string') out.offCatalogueProject = rec.offCatalogueProject;
  // QR assistant (2026-11-26): placement (?src=qr-sign / ?src=qr-brochure)
  // + floor plan the buyer asked about. Placement is validated in the
  // handler; only the two known values survive here.
  if (typeof rec.placement === 'string' && (rec.placement === 'qr-sign' || rec.placement === 'qr-brochure')) {
    out.placement = rec.placement;
  }
  if (typeof rec.floorPlan === 'string') out.floorPlan = rec.floorPlan.slice(0, 200);
  return out;
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 10, windowMs: 60_000, keyPrefix: 'api/help-me-choose-lead:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  try {
    const body = await req.json();
    const name = pickString(body?.name);
    const email = pickString(body?.email);
    const phone = pickString(body?.phone);
    const question = pickString(body?.question) ?? pickString(body?.message);
    const contactConsent = body?.contactConsent === true;
    const marketingConsent = body?.marketingConsent === true;
    const listingIdsRaw: unknown = body?.listingIds ?? body?.listing_ids;
    const snapshot = pickSnapshot(body?.snapshot ?? body?.map_context);
    // QR assistant (2026-11-26) — DECISION, documented: a QR scan is its
    // own request_type ('qr_assistant'), NOT 'help_me_choose', so Sam can
    // filter the QR project queue separately from comparisons in
    // app/admin/crm. Same consent, rate limit, 24h duplicate guard,
    // and mirrored-lead shape; placement rides in leads.campaign and
    // map_context.placement — NEVER in leads.source (already polluted
    // with campaign names). The BYO 0-ids allowance below is untouched:
    // it applies to help_me_choose only; a QR request always names its
    // one project.
    const requestTypeRaw = pickString(body?.requestType ?? body?.request_type);
    const placementRaw = pickString(body?.placement) ?? pickString(snapshot?.placement as string | undefined);
    const placement = placementRaw === 'qr-sign' || placementRaw === 'qr-brochure' ? placementRaw : null;
    const isQr = requestTypeRaw === 'qr_assistant' || placement !== null;

    if (!name || !email || !question) {
      return NextResponse.json({ error: 'Name, email and your question are required' }, { status: 400 });
    }
    if (!validateEmail(email).ok) {
      return NextResponse.json({ error: 'Please provide a valid email.' }, { status: 400 });
    }
    if (phone && !isValidPhoneNumber(phone, 'CA')) {
      return NextResponse.json({ error: "That phone number doesn't look valid — please check it." }, { status: 400 });
    }
    if (!contactConsent) {
      return NextResponse.json(
        { error: 'Service-contact permission is required to send a request.' },
        { status: 400 },
      );
    }
    // Off-catalogue Ask-Sam (BYO offer for a project outside Findle's
    // catalogue): 0 listingIds is allowed ONLY when the request names
    // the project title in both the snapshot and the question (see
    // offCatalogueProjectFor). The 1–3 validation is unchanged for
    // linked requests; consent, rate limiting and the 24h duplicate
    // guard below apply identically to both paths.
    const idsArray: unknown[] | null = Array.isArray(listingIdsRaw)
      ? listingIdsRaw
      : listingIdsRaw == null
        ? []
        : null;
    if (idsArray === null || idsArray.length > 3) {
      return NextResponse.json({ error: 'Choose one to three projects to compare.' }, { status: 400 });
    }
    const offCatalogueProject = isQr ? null : offCatalogueProjectFor(question, snapshot);
    if (idsArray.length < 1 && !offCatalogueProject) {
      return NextResponse.json({ error: 'Choose one to three projects to compare.' }, { status: 400 });
    }
    // Validate both ids through the shared resolver; reject demo ids.
    const bareIds: string[] = [];
    for (const raw of idsArray) {
      const parsed = parseProjectId(typeof raw === 'string' ? raw : '');
      if (parsed.kind === 'demo') {
        return NextResponse.json({ error: 'Demo sample listings cannot be compared with live projects.' }, { status: 400 });
      }
      if (parsed.kind === 'unknown' || !parsed.bareUuid) {
        return NextResponse.json({ error: `"${String(raw)}" is not a recognised project id.` }, { status: 400 });
      }
      bareIds.push(parsed.bareUuid);
    }

    const anon = anonClient();
    // Off-catalogue: no ids to resolve — the buyer-entered title is the
    // project. Linked requests resolve titles from the live table
    // (public read); unknown ids fail.
    const titles: string[] = offCatalogueProject && bareIds.length === 0 ? [offCatalogueProject] : [];
    if (bareIds.length > 0) {
      const { data: rows, error: lookupError } = await anon
        .from('c21_portal_listings')
        .select('id, title')
        .in('id', bareIds);
      if (lookupError) throw lookupError;
      const byId = new Map((rows ?? []).map((r: { id: string; title: string }) => [String(r.id).toLowerCase(), r.title]));
      for (const id of bareIds) {
        const t = byId.get(id);
        if (!t) return NextResponse.json({ error: `No project was found for id "${id}". It may have been removed.` }, { status: 400 });
        titles.push(t);
      }
    }

    // 24h duplicate guard (SECURITY DEFINER functions, migrations
    // 20261126_help_me_choose / 20261126_qr_assistant). Fall back to
    // allowing the request if the rpc itself errors — the leads check
    // below is best-effort only because the anon key has no SELECT
    // policy on either table.
    const rpcName = isQr ? 'has_recent_qr_assistant_lead' : 'has_recent_help_me_choose_lead';
    const { data: rpcDupe, error: rpcError } = await anon.rpc(rpcName, { p_email: email });
    if (!rpcError && rpcDupe === true) {
      return NextResponse.json(
        { error: 'You already sent a request in the last 24 hours — Sam\u2019s team has it.' },
        { status: 409 },
      );
    }

    const consentAt = new Date().toISOString();
    const mapContext: Record<string, unknown> = {
      source: isQr ? 'qr-assistant' : 'help-me-choose',
      units: snapshot?.units ?? null,
      comparisonSnapshot: snapshot ?? null,
      offCatalogueProject: offCatalogueProject ?? null,
      placement: placement ?? null,
      floorPlan: snapshot?.floorPlan ?? null,
    };
    const srRow = {
      user_id: null,
      name,
      email,
      phone: phone || null,
      request_type: isQr ? 'qr_assistant' : 'help_me_choose',
      listing_ids: bareIds,
      listing_titles: titles,
      message: question,
      contact_consent: true,
      marketing_consent: marketingConsent,
      status: 'received',
      map_context: mapContext,
    };
    let tracked = false;
    let srId: string | null = null;
    const { error: srError } = await anon.from('service_requests').insert(srRow);
    if (srError) {
      const msg = String(srError.message || '');
      if (/map_context/i.test(msg)) {
        const { map_context: _omit, ...rowWithoutCtx } = srRow as typeof srRow & { map_context?: unknown };
        const retry = await anon.from('service_requests').insert(rowWithoutCtx);
        if (retry.error) {
          // Lead below is still the agent task; do not fail the request.
        } else tracked = true;
      }
      // Guest insert without a SELECT policy cannot read the id back;
      // tracked=true means the row exists for Sam/admins.
    } else {
      tracked = true;
    }

    const notes = [
      `[Request] ${isQr ? 'QR assistant' : 'Help me choose'} — ask Sam to confirm, from ${name}`,
      `Projects: ${titles.join(' vs ')}`,
      `Question: ${question}`,
      placement ? `QR placement: ${placement === 'qr-sign' ? 'Site sign' : 'Brochure'}` : null,
      snapshot?.floorPlan ? `Floor plan: ${String(snapshot.floorPlan)}` : null,
      snapshot?.summary ? `Comparison shown: ${String(snapshot.summary)}` : null,
      snapshot?.basis ? `Basis: ${String(snapshot.basis)}` : null,
      `Consent: service=yes (${isQr ? 'qr_assistant' : 'help_me_choose'}, ${consentAt}); marketing=${marketingConsent ? 'yes' : 'no'}`,
      tracked ? null : 'Tracking: guest request — no client-visible request stored (sign-in required to track in My Move).',
    ].filter(Boolean).join('\n');

    const { error: leadError } = await anon.from('leads').insert({
      full_name: name,
      email,
      phone: phone || null,
      target_property: titles.join(' vs '),
      buyer_type: isQr ? 'qr_assistant' : 'help_me_choose',
      source: isQr ? 'qr_assistant' : 'help_me_choose',
      // Placement rides in the campaign column — never in source.
      campaign: placement,
      status: 'New',
      stage: 'Contact requested',
      intent: isQr ? 'QR assistant — ask Sam to confirm' : 'Help me choose — ask Sam to confirm',
      contact_consent: true,
      marketing_consent: marketingConsent,
      consent_at: consentAt,
      notes,
    });
    if (leadError) throw leadError;

    return NextResponse.json({ received: true, id: srId, tracked });
  } catch (e: unknown) {
    console.error('Help me choose lead error:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not save request' }, { status: 500 });
  }
}
