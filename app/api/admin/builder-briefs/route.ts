import { NextResponse } from 'next/server';
import { requireAdminUser, serviceRoleClient } from '../../../../lib/supabase';
import { newShareToken } from '../../../../lib/help-me-choose';
import { businessDaysBetween } from '../../../../lib/let-builders-find-me';

// GET /api/admin/builder-briefs — Sam's pilot dashboard (2026-11-27).
// Auth: Authorization: Bearer <supabase access token> for a user whose
// app_metadata.role === 'admin' (lib/supabase requireAdminUser; never
// user_metadata). Same pattern as /api/admin/help-me-choose.
//
// GET returns: briefs, reps, assignments, replies (+ deposits),
// questions, showings, communities, updates, and pilot metrics.
// Metrics count each brief ONCE: a brief with three replies from one
// builder is still one brief. "Usable offer within two business days"
// needs shared_with_reps_at + the first unit-specific reply; the
// business-day rule is Mon–Fri excluding the Ontario holidays listed
// in lib/let-builders-find-me.ts.
//
// POST actions:
//   create-rep     { builderId, displayName, workEmail?, phone? } — Sam
//                    creates the row + invite token; reps never self-register.
//   assign         { briefId, repId, notes? } — first assignment stamps
//                    shared_with_reps_at and moves the brief to shared_with_reps.
//   withdraw-assignment { assignmentId }
//   record-reply   { briefId, repId, projectId, unitId?, terms, receivedVia }
//                    — Sam enters a reply received by phone/email/in person;
//                    submitted_by_role 'admin_on_behalf', source identified.
//   answer-question { questionId, answer } / forward-question { questionId }
//   mark-showing   { showingId, status }
//   record-community { builderId, name, addressText, city?, homeTypes?, completionDate?, unitsDelivered?, source, sourceCheckedAt? }
//   record-update  { projectId, milestone, updateDate, caption?, source, nextUpdateDate? }
// Live invitations + public rollout stay DISABLED until Sam approves
// them — this route creates invite tokens but sends nothing.

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function pickStr(body: Record<string, unknown>, key: string): string | null {
  const v = body?.[key];
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

export async function GET(req: Request) {
  const auth = await requireAdminUser(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const sb = serviceRoleClient() ?? auth.sb;
  const [briefs, reps, assignments, replies, deposits, questions, showings, communities, updates] =
    await Promise.all([
      sb.from('buyer_briefs').select('*').order('created_at', { ascending: false }).limit(100),
      sb.from('builder_reps').select('*, builders(name)').order('created_at', { ascending: false }).limit(50),
      sb.from('brief_assignments').select('*').order('assigned_at', { ascending: false }).limit(100),
      sb.from('builder_replies').select('*').order('submitted_at', { ascending: false }).limit(200),
      sb.from('reply_deposits').select('*').order('sort', { ascending: true }).limit(500),
      sb.from('brief_questions').select('*').order('created_at', { ascending: false }).limit(100),
      sb.from('brief_showings').select('*').order('created_at', { ascending: false }).limit(100),
      sb.from('builder_communities').select('*, builders(name)').order('created_at', { ascending: false }).limit(100),
      sb.from('project_updates').select('*').order('update_date', { ascending: false }).limit(100),
    ]);
  if (briefs.error) return NextResponse.json({ error: briefs.error.message }, { status: 500 });

  // Pilot metrics (non-demo briefs only; each brief counted once).
  const liveBriefs = (briefs.data ?? []).filter((b: { is_demo?: boolean }) => !b.is_demo);
  const usableByBrief = new Map<string, string>();
  for (const r of replies.data ?? []) {
    if (!r.unit_id || r.status === 'withdrawn') continue;
    const prev = usableByBrief.get(r.brief_id);
    if (!prev || String(r.submitted_at) < prev) usableByBrief.set(r.brief_id, String(r.submitted_at));
  }
  let withinTwoDays = 0;
  let withUsableOffer = 0;
  for (const b of liveBriefs) {
    const first = usableByBrief.get(b.id);
    if (!first) continue;
    withUsableOffer += 1;
    if (b.shared_with_reps_at) {
      const days = businessDaysBetween(new Date(b.shared_with_reps_at), new Date(first));
      if (days <= 2) withinTwoDays += 1;
    }
  }
  const showingBriefIds = new Set((showings.data ?? []).map((s: { brief_id: string }) => s.brief_id));
  const metrics = {
    briefsTotal: liveBriefs.length,
    briefsAwaitingReview: liveBriefs.filter((b: { status: string }) => ['submitted', 'under_review'].includes(b.status)).length,
    briefsShared: liveBriefs.filter((b: { shared_with_reps_at?: string | null }) => b.shared_with_reps_at).length,
    briefsWithUsableOffer: withUsableOffer,
    usableOfferWithinTwoBusinessDays: withinTwoDays,
    briefsWithShowingRequest: showingBriefIds.size,
    offersNeedingClarification: (replies.data ?? []).filter(
      (r: { status: string; price_needs_confirmation?: boolean; deposit_needs_confirmation?: boolean; parking_needs_confirmation?: boolean; occupancy_needs_confirmation?: boolean }) =>
        r.status === 'needs_clarification' ||
        r.price_needs_confirmation || r.deposit_needs_confirmation ||
        r.parking_needs_confirmation || r.occupancy_needs_confirmation,
    ).length,
    followUpReplies: (replies.data ?? []).filter((r: { status: string }) => r.status === 'follow_up').length,
  };

  return NextResponse.json({
    briefs: briefs.data ?? [],
    reps: reps.data ?? [],
    assignments: assignments.data ?? [],
    replies: replies.data ?? [],
    deposits: deposits.data ?? [],
    questions: questions.data ?? [],
    showings: showings.data ?? [],
    communities: communities.data ?? [],
    updates: updates.data ?? [],
    metrics,
    errors: {
      reps: reps.error?.message ?? null,
      replies: replies.error?.message ?? null,
      questions: questions.error?.message ?? null,
    },
  });
}

export async function POST(req: Request) {
  const auth = await requireAdminUser(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const sb = serviceRoleClient() ?? auth.sb;
  try {
    const body = await req.json();
    const action = body?.action;

    if (action === 'create-rep') {
      const builderId = pickStr(body, 'builderId');
      const displayName = pickStr(body, 'displayName');
      if (!builderId || !UUID_RE.test(builderId) || !displayName) {
        return NextResponse.json({ error: 'Builder and rep name are required.' }, { status: 400 });
      }
      const { data: builder, error: bErr } = await sb.from('builders').select('id, name').eq('id', builderId).single();
      if (bErr || !builder) return NextResponse.json({ error: 'Builder not found.' }, { status: 400 });
      const token = newShareToken();
      const { data, error } = await sb.from('builder_reps').insert({
        builder_id: builderId,
        display_name: displayName,
        work_email: pickStr(body, 'workEmail'),
        phone: pickStr(body, 'phone'),
        status: 'invited',
        invite_token: token,
        invited_by: auth.user.email ?? 'Sam',
      }).select('id').single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ repId: data.id, inviteToken: token, inviteUrl: `/reps/${token}`, builderName: builder.name });
    }

    if (action === 'assign') {
      const briefId = pickStr(body, 'briefId');
      const repId = pickStr(body, 'repId');
      if (!briefId || !UUID_RE.test(briefId) || !repId || !UUID_RE.test(repId)) {
        return NextResponse.json({ error: 'Brief and rep are required.' }, { status: 400 });
      }
      const { data: brief, error: brErr } = await sb.from('buyer_briefs').select('id, status, shared_with_reps_at').eq('id', briefId).single();
      if (brErr || !brief) return NextResponse.json({ error: 'Brief not found.' }, { status: 400 });
      if (brief.status === 'withdrawn') return NextResponse.json({ error: 'This brief has been withdrawn.' }, { status: 400 });
      const { error } = await sb.from('brief_assignments').insert({
        brief_id: briefId, rep_id: repId, assigned_by: auth.user.email ?? 'Sam', notes: pickStr(body, 'notes'),
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      if (!brief.shared_with_reps_at) {
        await sb.from('buyer_briefs').update({
          status: 'shared_with_reps', shared_with_reps_at: new Date().toISOString(), updated_at: new Date().toISOString(),
        }).eq('id', briefId);
      }
      return NextResponse.json({ assigned: true });
    }

    if (action === 'withdraw-assignment') {
      const assignmentId = pickStr(body, 'assignmentId');
      if (!assignmentId || !UUID_RE.test(assignmentId)) return NextResponse.json({ error: 'Assignment is required.' }, { status: 400 });
      const { error } = await sb.from('brief_assignments').update({ status: 'withdrawn' }).eq('id', assignmentId);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ withdrawn: true });
    }

    if (action === 'record-reply') {
      const briefId = pickStr(body, 'briefId');
      const repId = pickStr(body, 'repId');
      const projectId = pickStr(body, 'projectId');
      const unitId = pickStr(body, 'unitId');
      const terms = (body?.terms ?? {}) as Record<string, unknown>;
      const receivedVia = pickStr(body, 'receivedVia');
      if (!briefId || !UUID_RE.test(briefId) || !repId || !UUID_RE.test(repId) || !projectId || !UUID_RE.test(projectId)) {
        return NextResponse.json({ error: 'Brief, rep and project are required.' }, { status: 400 });
      }
      if (!['phone', 'email', 'in_person'].includes(receivedVia ?? '')) {
        return NextResponse.json({ error: 'Say how this reply reached you (phone, email, or in person).' }, { status: 400 });
      }
      const { data: rep, error: repErr } = await sb.from('builder_reps').select('id, builder_id, display_name').eq('id', repId).single();
      if (repErr || !rep) return NextResponse.json({ error: 'Rep not found.' }, { status: 400 });
      const { data: brief, error: brErr } = await sb.from('buyer_briefs').select('id, status').eq('id', briefId).single();
      if (brErr || !brief) return NextResponse.json({ error: 'Brief not found.' }, { status: 400 });
      if (brief.status === 'withdrawn') return NextResponse.json({ error: 'This brief has been withdrawn.' }, { status: 400 });
      if (unitId) {
        const { data: unit, error: uErr } = await sb.from('project_units').select('id, project_id, status').eq('id', unitId).single();
        if (uErr || !unit) return NextResponse.json({ error: 'Unit not found.' }, { status: 400 });
        if (unit.project_id !== projectId) return NextResponse.json({ error: 'That unit does not belong to the selected project.' }, { status: 400 });
        if (unit.status !== 'available') return NextResponse.json({ error: 'That unit is no longer available.' }, { status: 400 });
      }
      const num = (key: string) => (typeof terms[key] === 'number' && Number.isFinite(terms[key]) && (terms[key] as number) >= 0 ? Math.round(terms[key] as number) : null);
      const strOrNull = (key: string) => (typeof terms[key] === 'string' && (terms[key] as string).trim() ? (terms[key] as string).trim() : null);
      const { data: reply, error } = await sb.from('builder_replies').insert({
        brief_id: briefId,
        rep_id: repId,
        builder_id: rep.builder_id,
        project_id: projectId,
        unit_id: unitId || null,
        sheet_date: strOrNull('sheetDate') && DATE_RE.test(strOrNull('sheetDate') as string) ? strOrNull('sheetDate') : null,
        price_cents: num('priceCents'),
        price_basis: strOrNull('priceBasis'),
        parking_included: typeof terms.parkingIncluded === 'boolean' ? terms.parkingIncluded : null,
        parking_count: typeof terms.parkingCount === 'number' ? Math.floor(terms.parkingCount as number) : null,
        parking_cost_cents: num('parkingCostCents'),
        occupancy_date: strOrNull('occupancyDate') && DATE_RE.test(strOrNull('occupancyDate') as string) ? strOrNull('occupancyDate') : null,
        occupancy_text: strOrNull('occupancyText'),
        offer_expires_at: strOrNull('offerExpiresAt'),
        price_needs_confirmation: terms.priceNeedsConfirmation === true,
        deposit_needs_confirmation: terms.depositNeedsConfirmation === true,
        parking_needs_confirmation: terms.parkingNeedsConfirmation === true,
        occupancy_needs_confirmation: terms.occupancyNeedsConfirmation === true,
        verification_state: terms.verification === 'sheet_supported' ? 'sheet_supported' : 'rep_stated',
        submitted_by: `Sam Sharma (on behalf of ${rep.display_name})`,
        submitted_by_role: 'admin_on_behalf',
        on_behalf_of_rep_id: repId,
        received_via: receivedVia,
        notes_private: strOrNull('notesPrivate'),
        status: unitId ? 'submitted' : 'follow_up',
      }).select('id').single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      if (Array.isArray(terms.deposits)) {
        const rows = (terms.deposits as Record<string, unknown>[]).slice(0, 12).map((d, i) => ({
          reply_id: reply.id,
          label: typeof d.label === 'string' && d.label.trim() ? d.label.trim().slice(0, 80) : 'Deposit',
          due_date: typeof d.dueDate === 'string' && DATE_RE.test(d.dueDate) ? d.dueDate : null,
          due_days: typeof d.dueDays === 'number' ? Math.floor(d.dueDays) : null,
          amount_cents: typeof d.amountCents === 'number' ? Math.round(d.amountCents) : 0,
          sort: i,
        })).filter((r) => r.amount_cents >= 0);
        if (rows.length > 0) {
          const { error: dErr } = await sb.from('reply_deposits').insert(rows);
          if (dErr) return NextResponse.json({ error: dErr.message, replyId: reply.id }, { status: 500 });
        }
      }
      return NextResponse.json({ replyId: reply.id, kind: unitId ? 'offer' : 'follow_up' });
    }

    if (action === 'answer-question' || action === 'forward-question') {
      const questionId = pickStr(body, 'questionId');
      if (!questionId || !UUID_RE.test(questionId)) return NextResponse.json({ error: 'Question is required.' }, { status: 400 });
      if (action === 'forward-question') {
        const { error } = await sb.from('brief_questions').update({ status: 'forwarded_to_rep' }).eq('id', questionId);
        if (error) return NextResponse.json({ error: error.message }, { status: 500 });
        return NextResponse.json({ forwarded: true });
      }
      const answer = pickStr(body, 'answer');
      if (!answer) return NextResponse.json({ error: 'Write the answer first.' }, { status: 400 });
      const { error } = await sb.from('brief_questions').update({
        status: 'answered', answer_text: answer, answered_by: 'Sam Sharma', answered_by_role: 'admin', answered_at: new Date().toISOString(),
      }).eq('id', questionId);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ answered: true });
    }

    if (action === 'mark-showing') {
      const showingId = pickStr(body, 'showingId');
      const status = pickStr(body, 'status');
      if (!showingId || !UUID_RE.test(showingId) || !['scheduled', 'completed', 'cancelled', 'declined'].includes(status ?? '')) {
        return NextResponse.json({ error: 'Showing and a valid status are required.' }, { status: 400 });
      }
      const { error } = await sb.from('brief_showings').update({ status }).eq('id', showingId);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ updated: true });
    }

    if (action === 'record-community') {
      const builderId = pickStr(body, 'builderId');
      const name = pickStr(body, 'name');
      const addressText = pickStr(body, 'addressText');
      const source = pickStr(body, 'source');
      if (!builderId || !UUID_RE.test(builderId) || !name || !addressText || !source) {
        return NextResponse.json({ error: 'Builder, community name, address and source are required.' }, { status: 400 });
      }
      const { error } = await sb.from('builder_communities').insert({
        builder_id: builderId,
        name,
        address_text: addressText,
        city: pickStr(body, 'city'),
        home_types: Array.isArray(body.homeTypes) ? (body.homeTypes as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 6) : [],
        completion_date: pickStr(body, 'completionDate') && DATE_RE.test(pickStr(body, 'completionDate') as string) ? pickStr(body, 'completionDate') : null,
        units_delivered: typeof body.unitsDelivered === 'number' ? Math.floor(body.unitsDelivered) : null,
        source,
        source_checked_at: pickStr(body, 'sourceCheckedAt') && DATE_RE.test(pickStr(body, 'sourceCheckedAt') as string) ? pickStr(body, 'sourceCheckedAt') : null,
        verified_by: auth.user.email ?? 'Sam',
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ recorded: true });
    }

    if (action === 'record-update') {
      const projectId = pickStr(body, 'projectId');
      const milestone = pickStr(body, 'milestone');
      const updateDate = pickStr(body, 'updateDate');
      const source = pickStr(body, 'source');
      if (!projectId || !UUID_RE.test(projectId) || !['excavation', 'structure', 'topped_off', 'occupancy', 'completion', 'other'].includes(milestone ?? '') || !updateDate || !DATE_RE.test(updateDate) || !source) {
        return NextResponse.json({ error: 'Project, milestone, update date and source are required.' }, { status: 400 });
      }
      const { error } = await sb.from('project_updates').insert({
        project_id: projectId,
        milestone,
        update_date: updateDate,
        caption: pickStr(body, 'caption'),
        source,
        next_update_date: pickStr(body, 'nextUpdateDate') && DATE_RE.test(pickStr(body, 'nextUpdateDate') as string) ? pickStr(body, 'nextUpdateDate') : null,
        verified_at: new Date().toISOString(),
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ recorded: true });
    }

    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (e: unknown) {
    console.error('Admin builder-briefs error:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not complete this action' }, { status: 500 });
  }
}
