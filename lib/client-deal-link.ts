// Findle Experts — Client app, Phase 1 (2026-11-25).
//
// Server-only resolver for the client ↔ deal-file link.
//
// HOW THE LINK WORKS (read the Phase 0 schema first — do not guess):
//   deals.lead_id -> leads.id, and leads carries BOTH `user_id` (the
//   signed-in account, when the lead was created signed in) and `email`.
//   A deal belongs to the signed-in client when EITHER matches:
//     leads.user_id = auth.uid()  OR  lower(leads.email) = lower(user email)
//   The email leg matters because most leads predate accounts: Sam's CRM
//   leads were created from site/WhatsApp forms with an email and a NULL
//   user_id. Matching on email alone would be unsafe if the client could
//   choose the email — they cannot: the email comes from the verified
//   Supabase Auth session (auth.getUser), never from request input.
//
// WHY AN API ROUTE, NOT DIRECT RLS:
//   deals / deal_deposits / deal_documents are admin-only under RLS
//   (Phase 0, `admin_all_*` policies) — a client cannot read them
//   directly, by design. This resolver runs with the service-role key
//   (server only) AFTER verifying the caller's JWT, and returns a
//   SANITIZED view: project, unit, status, price + basis, key dates,
//   deposit schedule, and documents. It NEVER returns deals.notes
//   (internal notes), other clients' rows, or any agent-side data.
//   Deal documents live in the private `deal-documents` bucket; the
//   route mints short-lived signed download URLs (1 hour) per file.

import { serviceRoleClient } from './supabase';
import { dealObligations, depositTotals, torontoToday, type Deal, type DealDeposit, type DealDocument, type Obligation } from './deals';

/** The client-safe view of one deal — notes deliberately absent. */
export interface ClientDealView {
  id: string;
  projectTitle: string;
  unit: string | null;
  status: string;
  purchasePriceCents: number | null;
  priceBasis: string;
  depositTotalCents: number | null;
  offerDate: string | null;
  irrevocableAt: string | null;
  conditionDeadline: string | null;
  firmDate: string | null;
  closingDate: string | null;
  deposits: (DealDeposit & { paidSoFarCents: number })[];
  scheduledCents: number;
  paidCents: number;
  outstandingCents: number;
  sumMismatch: boolean;
  documents: { id: string; name: string; mimeType: string | null; sizeBytes: number | null; uploadedAt: string; downloadUrl: string | null }[];
  obligations: Obligation[];
  /** Derived closing checklist — computed from the file itself, never invented. */
  checklist: { label: string; done: boolean; detail: string }[];
}

export interface ClientDealFile {
  linked: boolean;
  /** Why no file is linked (honest empty state, never a guess). */
  reason: string | null;
  deals: ClientDealView[];
}

function buildChecklist(deal: Deal, deposits: DealDeposit[], totals: ReturnType<typeof depositTotals>, docCount: number): ClientDealView['checklist'] {
  const allDepositsPaid = deposits.length > 0 && totals.outstandingCents === 0;
  const firm = deal.status === 'Firm' || deal.status === 'Closed';
  return [
    {
      label: 'Deposits paid in full',
      done: allDepositsPaid,
      detail: deposits.length === 0
        ? 'No deposit schedule on file yet.'
        : `${deposits.filter((d) => d.paid_on || d.paid_amount_cents != null).length} of ${deposits.length} instalments marked paid.`,
    },
    {
      label: 'Conditions met / deal firm',
      done: firm,
      detail: deal.condition_deadline
        ? `Condition deadline ${deal.condition_deadline}.`
        : 'No condition deadline on file.',
    },
    {
      label: 'Closing date set',
      done: deal.closing_date != null,
      detail: deal.closing_date ? `Closing ${deal.closing_date}.` : 'No closing date on file yet.',
    },
    {
      label: 'Documents on file',
      done: docCount > 0,
      detail: docCount > 0 ? `${docCount} document${docCount === 1 ? '' : 's'} on file.` : 'No documents uploaded yet — upload yours below.',
    },
  ];
}

export async function resolveClientDealFile(user: { id: string; email?: string | null }): Promise<ClientDealFile> {
  const svc = serviceRoleClient();
  if (!svc) {
    return { linked: false, reason: 'Deal files are temporarily unavailable — please try again later.', deals: [] };
  }
  const email = (user.email || '').trim().toLowerCase();
  // Leads for this client: by account id, or by the verified auth email.
  let leadIds: string[] = [];
  if (email) {
    const { data, error } = await svc
      .from('leads')
      .select('id')
      .or(`user_id.eq.${user.id},email.ilike.${email}`);
    if (error) {
      return { linked: false, reason: 'Deal files are temporarily unavailable — please try again later.', deals: [] };
    }
    leadIds = (data || []).map((r: { id: string }) => r.id);
  } else {
    const { data, error } = await svc.from('leads').select('id').eq('user_id', user.id);
    if (error) {
      return { linked: false, reason: 'Deal files are temporarily unavailable — please try again later.', deals: [] };
    }
    leadIds = (data || []).map((r: { id: string }) => r.id);
  }
  if (leadIds.length === 0) {
    return { linked: false, reason: 'No deal file is linked to this account yet.', deals: [] };
  }
  const { data: dealRows, error: dealErr } = await svc
    .from('deals')
    .select('*')
    .in('lead_id', leadIds)
    .order('created_at', { ascending: false });
  if (dealErr) {
    return { linked: false, reason: 'Deal files are temporarily unavailable — please try again later.', deals: [] };
  }
  const deals = (dealRows || []) as Deal[];
  if (deals.length === 0) {
    return { linked: false, reason: 'No deal file is linked to this account yet.', deals: [] };
  }
  const today = torontoToday();
  const views: ClientDealView[] = [];
  for (const deal of deals) {
    const { data: depRows } = await svc
      .from('deal_deposits')
      .select('*')
      .eq('deal_id', deal.id)
      .order('sort', { ascending: true })
      .order('due_date', { ascending: true });
    const deposits = (depRows || []) as DealDeposit[];
    const totals = depositTotals(deposits, deal.deposit_total_cents);
    const { data: docRows } = await svc
      .from('deal_documents')
      .select('*')
      .eq('deal_id', deal.id)
      .order('uploaded_at', { ascending: false });
    const docs = (docRows || []) as DealDocument[];
    const documents: ClientDealView['documents'] = [];
    for (const doc of docs) {
      let downloadUrl: string | null = null;
      try {
        const { data: signed } = await svc.storage
          .from('deal-documents')
          .createSignedUrl(doc.storage_path, 3600);
        downloadUrl = signed?.signedUrl || null;
      } catch {
        downloadUrl = null;
      }
      documents.push({
        id: doc.id,
        name: doc.name,
        mimeType: doc.mime_type,
        sizeBytes: doc.size_bytes,
        uploadedAt: doc.uploaded_at,
        downloadUrl,
      });
    }
    views.push({
      id: deal.id,
      projectTitle: deal.project_title,
      unit: deal.unit,
      status: deal.status,
      purchasePriceCents: deal.purchase_price_cents,
      priceBasis: deal.price_basis,
      depositTotalCents: deal.deposit_total_cents,
      offerDate: deal.offer_date,
      irrevocableAt: deal.irrevocable_at,
      conditionDeadline: deal.condition_deadline,
      firmDate: deal.firm_date,
      closingDate: deal.closing_date,
      deposits: deposits.map((d) => ({
        ...d,
        paidSoFarCents: d.paid_amount_cents != null ? d.paid_amount_cents : d.paid_on ? d.amount_cents : 0,
      })),
      scheduledCents: totals.scheduledCents,
      paidCents: totals.paidCents,
      outstandingCents: totals.outstandingCents,
      sumMismatch: totals.sumMismatch,
      documents,
      obligations: dealObligations(deal, deposits, today),
      checklist: buildChecklist(deal, deposits, totals, docs.length),
    });
  }
  return { linked: true, reason: null, deals: views };
}

/** Verify one deal belongs to the signed-in client (upload gate). */
export async function clientOwnsDeal(user: { id: string; email?: string | null }, dealId: string): Promise<boolean> {
  const file = await resolveClientDealFile(user);
  return file.deals.some((d) => d.id === dealId);
}
