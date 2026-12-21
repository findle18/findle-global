// CRM Phase 5 deals/builders actions. Team members only, except builder
// portal submissions which a crm_builder_users login may make for its own
// builder record only. DRY-RUN / PENDING-REVIEW ONLY server-side: no send
// to buyers/builders, no e-sign send (gated OFF, no provider connected),
// no builder update ever auto-publishes. Client live/send flags ignored.
import { NextResponse } from 'next/server';
import { authedClient, serviceRoleClient } from '../../../../lib/supabase';
import { PHASE5_MARKER } from '../../../../lib/crm-phase5';
import {
  addCommission, addDeposit, addWatch, changeUnitPrice, createDeal,
  deleteDealDocument, markCommissionPaid, markDepositPaid, releaseUnit,
  reviewBuilderUpdate, scanCommissionOverdue, scanDepositReminders,
  setDocumentStatus, setUnitStatus, setWorksheetStatus, signedDocumentUrl,
  submitBuilderUpdate, uploadDealDocument, type Actor, type BuilderActor,
} from '../../../../lib/crm-phase5-engine';

async function authUser(req: Request) {
  if (!req.headers.get('authorization')) return null;
  const { data } = await authedClient(req).auth.getUser();
  return data?.user || null;
}

async function requireTeamMember(req: Request): Promise<Actor | null> {
  const user = await authUser(req);
  if (!user) return null;
  const svc = serviceRoleClient();
  if (!svc) return null;
  const { data: member } = await svc.from('crm_team_members')
    .select('user_id, role, vertical').eq('user_id', user.id).maybeSingle();
  return member ? { userId: user.id, role: member.role, vertical: member.vertical } : null;
}

async function requireBuilderUser(req: Request): Promise<BuilderActor | null> {
  const user = await authUser(req);
  if (!user) return null;
  const svc = serviceRoleClient();
  if (!svc) return null;
  const { data: row } = await svc.from('crm_builder_users')
    .select('builder_id').eq('user_id', user.id).maybeSingle();
  return row?.builder_id ? { userId: user.id, builderId: row.builder_id } : null;
}

const reply = (r: unknown) =>
  NextResponse.json(r, {
    status: r && typeof r === 'object' && 'error' in r
      ? ((r as unknown as { status: number }).status || 500) : 200,
  });

export async function GET(req: Request) {
  const actor = await requireTeamMember(req);
  if (!actor) return NextResponse.json({ error: 'Team sign-in required.' }, { status: 401 });
  return NextResponse.json({
    marker: PHASE5_MARKER, role: actor.role, vertical: actor.vertical,
    live_sends: false, release_alerts: 'dry_run_records_only',
    deposit_reminders: 'dry_run_records_only',
    esign: 'gated_off_no_provider',
    builder_portal: 'pending_review_only_never_auto_publish',
    commission: 'private_crm_only',
  });
}

export async function POST(req: Request) {
  // Document upload arrives as multipart form data (team only).
  if ((req.headers.get('content-type') || '').includes('multipart/form-data')) {
    const actor = await requireTeamMember(req);
    if (!actor) return NextResponse.json({ error: 'Team sign-in required.' }, { status: 401 });
    const form = await req.formData().catch(() => null);
    const file = form?.get('document');
    const dealId = String(form?.get('deal_id') || '');
    if (!dealId || !(file instanceof File)) {
      return NextResponse.json({ error: 'deal_id and document file required.' }, { status: 400 });
    }
    return reply(await uploadDealDocument(actor, {
      dealId, docType: String(form?.get('doc_type') || ''),
      fileName: file.name, bytes: await file.arrayBuffer(),
      contentType: file.type || 'application/pdf',
    }));
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }
  const action = String(body.action || '');
  // body.live / body.send / body.publish are deliberately ignored.

  // Builder portal submission: team preview or the builder's own login.
  if (action === 'builder_update_submit') {
    const actor = (await requireTeamMember(req)) || (await requireBuilderUser(req));
    if (!actor) return NextResponse.json({ error: 'Team or builder sign-in required.' }, { status: 401 });
    return reply(await submitBuilderUpdate(actor, {
      builderId: String(body.builder_id || ''),
      listingId: body.listing_id ? String(body.listing_id) : undefined,
      field: body.field, proposedValue: String(body.proposed_value || ''),
      currentValue: String(body.current_value || ''),
      source: String(body.source || ''), sourceDate: String(body.source_date || ''),
    }));
  }

  const actor = await requireTeamMember(req);
  if (!actor) return NextResponse.json({ error: 'Team sign-in required.' }, { status: 401 });
  const s = (k: string) => String(body[k] || '');
  const n = (k: string) => (typeof body[k] === 'number' ? (body[k] as number) : undefined);

  switch (action) {
    case 'unit_status':
      return reply(await setUnitStatus(actor, { unitId: s('unit_id'), status: body.status }));
    case 'unit_release':
      return reply(await releaseUnit(actor, { unitId: s('unit_id') }));
    case 'unit_price_change':
      return reply(await changeUnitPrice(actor, {
        unitId: s('unit_id'), newPriceCents: body.new_price_cents,
        priceBasis: s('price_basis'), source: s('source'),
      }));
    case 'watch_add':
      return reply(await addWatch(actor, {
        contactId: s('contact_id'),
        unitId: body.unit_id ? s('unit_id') : undefined,
        projectSlug: s('project_slug') || undefined,
      }));
    case 'deal_create':
      return reply(await createDeal(actor, {
        contactId: body.contact_id ? s('contact_id') : undefined,
        projectTitle: s('project_title'), unit: s('unit'),
        unitId: body.unit_id ? s('unit_id') : undefined,
        builderId: body.builder_id ? s('builder_id') : undefined,
        purchasePriceCents: n('purchase_price_cents'),
        depositTotalCents: n('deposit_total_cents'),
        vertical: s('vertical') || undefined,
      }));
    case 'worksheet_status':
      return reply(await setWorksheetStatus(actor, { dealId: s('deal_id'), status: body.status }));
    case 'document_signed_url':
      return reply(await signedDocumentUrl(actor, { documentId: s('document_id') }));
    case 'document_delete':
      return reply(await deleteDealDocument(actor, { documentId: s('document_id') }));
    case 'document_status':
      return reply(await setDocumentStatus(actor, { documentId: s('document_id'), status: body.status }));
    case 'deposit_add':
      return reply(await addDeposit(actor, {
        dealId: s('deal_id'), label: s('label'), dueDate: s('due_date'),
        amountCents: body.amount_cents,
      }));
    case 'deposit_mark_paid':
      return reply(await markDepositPaid(actor, {
        depositId: s('deposit_id'), paidOn: s('paid_on') || undefined,
        paidAmountCents: n('paid_amount_cents'), unmark: body.unmark === true,
      }));
    case 'deposit_reminders_scan':
      return reply(await scanDepositReminders(actor, { asOf: s('as_of') || undefined }));
    case 'builder_update_review':
      return reply(await reviewBuilderUpdate(actor, {
        updateId: s('update_id'), decision: body.decision, note: s('note'),
      }));
    case 'commission_add':
      return reply(await addCommission(actor, {
        dealId: s('deal_id'),
        builderId: body.builder_id ? s('builder_id') : undefined,
        rateBps: n('rate_bps'), amountCents: n('amount_cents'),
        schedule: s('schedule'), dueDate: s('due_date') || undefined,
      }));
    case 'commission_mark_paid':
      return reply(await markCommissionPaid(actor, {
        commissionId: s('commission_id'), paidDate: s('paid_date') || undefined,
        paidAmountCents: n('paid_amount_cents'),
      }));
    case 'commission_overdue_scan':
      return reply(await scanCommissionOverdue(actor, { asOf: s('as_of') || undefined }));
    default:
      return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  }
}
