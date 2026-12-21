import { NextResponse } from 'next/server';
import { randomUUID, randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { parseProjectId } from '../../../lib/project-resolver';
import { extractDepositInstalments } from '../../../lib/qr-assistant';
import { serviceRoleClient } from '../../../lib/supabase';

// Reservation checklist API (2026-11-26) — "My reservation checklist".
//
// Pre-signature buyer checklist. NOT built on deals (post-signature
// semantics): its own tables (migration 20261126_qr_assistant). Guest
// access is by share token; reads go through the SECURITY DEFINER
// function get_reservation_checklist_by_token. Item updates are applied
// server-side with the service-role client after the token is verified
// (no anon UPDATE policy exists on the items table by design).
//
// Item kinds: deposit, document_review, appointment, occupancy, closing.
// Per item: date, amount, responsible person, contact, source (+ date).
// Occupancy dates are visibly labelled estimates; where no document
// establishes a deadline the item says "Confirm date" instead of
// showing a guessed one. A revised date keeps previous AND updated
// values on a revision row (reviewed=false until the buyer reviews it).

function anonClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
  );
}

function pickString(raw: unknown): string | null {
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const projectIdRaw = pickString(body?.projectId ?? body?.project_id);
    if (!projectIdRaw) return NextResponse.json({ error: 'A project is required.' }, { status: 400 });
    const parsed = parseProjectId(projectIdRaw);
    if (parsed.kind === 'demo' || parsed.kind === 'unknown' || !parsed.bareUuid) {
      return NextResponse.json({ error: `"${projectIdRaw}" is not a recognised project id.` }, { status: 400 });
    }
    const anon = anonClient();
    const { data: project } = await anon
      .from('c21_portal_listings')
      .select('id, title, deposit_list, highlights')
      .eq('id', parsed.bareUuid)
      .single();
    if (!project) return NextResponse.json({ error: 'Project not found.' }, { status: 404 });

    // Guest insert via the anon client (anon INSERT policy, no SELECT):
    // the id + share token are generated in the route and the rows are
    // inserted without a read-back — the same RETURNING trap the HMC
    // upload route hit (anon has no SELECT policy, so .select() fails
    // with 42501). No service-role key is needed to create a checklist.
    const checklistId = randomUUID();
    const shareToken = randomBytes(18).toString('hex');
    const { error: cErr } = await anon
      .from('reservation_checklists')
      .insert({ id: checklistId, share_token: shareToken, project_id: parsed.bareUuid, title: `My reservation checklist — ${project.title}` });
    if (cErr) throw cErr;
    const checklist = { id: checklistId, share_token: shareToken };

    const items: Record<string, unknown>[] = [];
    const extracted = extractDepositInstalments(project.deposit_list || []);
    if (extracted) {
      extracted.inputs.forEach((inst, i) => {
        items.push({
          checklist_id: checklist.id,
          kind: 'deposit',
          label: `Deposit ${i + 1} — ${inst.label} — $${Math.round((inst.amountCents ?? 0) / 100).toLocaleString('en-CA')}`,
          due_date: null,
          date_is_estimate: false,
          date_needs_confirmation: true,
          amount_cents: inst.amountCents ?? null,
          responsible_person: 'Buyer',
          source: 'Royal Pine price list, Nov 24, 2026 (as published on the Findle record)',
          source_date: '2026-11-24',
          sort: i,
        });
      });
    } else {
      items.push({
        checklist_id: checklist.id,
        kind: 'deposit',
        label: 'Confirm the deposit schedule with the builder',
        due_date: null,
        date_is_estimate: false,
        date_needs_confirmation: true,
        source: 'Findle project record — no deposit schedule published',
        sort: 0,
      });
    }
    const base = items.length;
    items.push(
      {
        checklist_id: checklist.id,
        kind: 'document_review',
        label: 'Review the builder price list and floor plans',
        due_date: null,
        date_is_estimate: false,
        date_needs_confirmation: true,
        source: 'Builder documents on file for this project',
        sort: base,
      },
      {
        checklist_id: checklist.id,
        kind: 'appointment',
        label: 'Book a sales-centre appointment',
        due_date: null,
        date_is_estimate: false,
        date_needs_confirmation: true,
        responsible_person: 'Sam Sharma',
        contact: '905-805-4955',
        sort: base + 1,
      },
      {
        checklist_id: checklist.id,
        kind: 'occupancy',
        label: 'Occupancy — estimated completion 2028',
        due_date: null,
        date_is_estimate: true,
        date_needs_confirmation: true,
        source: 'Findle project record (builder highlight as published)',
        sort: base + 2,
      },
      {
        checklist_id: checklist.id,
        kind: 'closing',
        label: 'Closing date',
        due_date: null,
        date_is_estimate: false,
        date_needs_confirmation: true,
        source: 'Not established — confirm with the builder before signing',
        sort: base + 3,
      },
    );
    const { error: iErr } = await anon.from('reservation_checklist_items').insert(items);
    if (iErr) throw iErr;
    return NextResponse.json({ received: true, token: checklist.share_token });
  } catch (e: unknown) {
    console.error('Reservation checklist error:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not start the checklist' }, { status: 500 });
  }
}

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get('token') || '';
  if (!token) return NextResponse.json({ error: 'token is required' }, { status: 400 });
  const anon = anonClient();
  const { data, error } = await anon.rpc('get_reservation_checklist_by_token', { p_token: token });
  if (error) return NextResponse.json({ error: 'Could not load the checklist' }, { status: 500 });
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return NextResponse.json({ error: 'Checklist not found.' }, { status: 404 });
  return NextResponse.json(row);
}

export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    const token = pickString(body?.token);
    const itemId = pickString(body?.itemId);
    const action = pickString(body?.action);
    if (!token || !itemId || !action) {
      return NextResponse.json({ error: 'token, itemId and action are required.' }, { status: 400 });
    }
    const anon = anonClient();
    const { data: rpcData } = await anon.rpc('get_reservation_checklist_by_token', { p_token: token });
    const row = Array.isArray(rpcData) ? rpcData[0] : rpcData;
    if (!row) return NextResponse.json({ error: 'Checklist not found.' }, { status: 404 });
    const items = (row.items as { id: string }[]) || [];
    if (!items.some((i) => i.id === itemId)) {
      return NextResponse.json({ error: 'Item does not belong to this checklist.' }, { status: 400 });
    }
    const svc = serviceRoleClient();
    if (!svc) return NextResponse.json({ error: 'Checklist update is unavailable right now.' }, { status: 503 });

    if (action === 'complete' || action === 'reopen') {
      const done = action === 'complete';
      const { error } = await svc
        .from('reservation_checklist_items')
        .update({ done, done_at: done ? new Date().toISOString() : null })
        .eq('id', itemId);
      if (error) throw error;
      return NextResponse.json({ received: true, done });
    }
    if (action === 'question') {
      const question = pickString(body?.question);
      if (!question) return NextResponse.json({ error: 'A question is required.' }, { status: 400 });
      const { error } = await svc
        .from('reservation_checklist_items')
        .update({ question, question_status: 'pending' })
        .eq('id', itemId);
      if (error) throw error;
      return NextResponse.json({ received: true, note: 'Flagged for Sam — it shows in the admin checklist inbox.' });
    }
    if (action === 'revise-date') {
      const dueDate = pickString(body?.dueDate);
      const source = pickString(body?.source) ?? 'Buyer update';
      if (!dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
        return NextResponse.json({ error: 'A valid date (YYYY-MM-DD) is required.' }, { status: 400 });
      }
      const { data: item } = await svc
        .from('reservation_checklist_items')
        .select('due_date')
        .eq('id', itemId)
        .single();
      const previous = item?.due_date ? String(item.due_date) : null;
      if (previous === dueDate) {
        return NextResponse.json({ received: true, note: 'That is already the date on file.' });
      }
      const { error: rErr } = await svc.from('reservation_checklist_revisions').insert({
        item_id: itemId,
        field: 'due_date',
        previous_value: previous,
        updated_value: dueDate,
        source,
        reviewed: false,
      });
      if (rErr) throw rErr;
      const { error: uErr } = await svc
        .from('reservation_checklist_items')
        .update({ due_date: dueDate, date_needs_confirmation: false })
        .eq('id', itemId);
      if (uErr) throw uErr;
      return NextResponse.json({
        received: true,
        note: 'Date updated — the previous date is kept beside it until you review the change.',
      });
    }
    if (action === 'review-revision') {
      const revisionId = pickString(body?.revisionId);
      if (!revisionId) return NextResponse.json({ error: 'revisionId is required.' }, { status: 400 });
      const { error } = await svc
        .from('reservation_checklist_revisions')
        .update({ reviewed: true })
        .eq('id', revisionId)
        .eq('item_id', itemId);
      if (error) throw error;
      return NextResponse.json({ received: true });
    }
    return NextResponse.json({ error: `Unknown action "${action}".` }, { status: 400 });
  } catch (e: unknown) {
    console.error('Reservation checklist update error:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not update the checklist' }, { status: 500 });
  }
}
