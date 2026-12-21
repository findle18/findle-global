// Leases (SIMULATED $499-model flow) + sample invoices.
// GET /leases — the signed-in user's demo leases.
// POST /leases — start a simulated lease from a rental (draft).
// PATCH /leases — flip one simulated checklist flag (signature /
// conditions / verification). All SIMULATED in the preview.
// GET /invoices — the signed-in user's sample invoices.
// POST /invoices — issue the ONE sample invoice for a lease, only after
// all signatures + conditions + verification. Idempotent: the DB function
// + UNIQUE(lease_id) guarantee repeat confirmations return the SAME
// invoice, never a second one.
import { authedUser, json, err } from './_helpers';

const LEASE_FLAGS = new Set([
  'tenant_signed',
  'owner_signed',
  'brokerage_signed',
  'conditions_cleared',
  'verified',
  'status',
]);

export async function leaseGET(req: Request) {
  const { client, user } = await authedUser(req);
  if (!client || !user) return err('Sign in to see your leases', 401);
  const { data, error } = await client
    .from('my_findle_leases')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });
  if (error) return err('Could not load leases', 500);
  return json({ leases: data ?? [] });
}

export async function leasePOST(req: Request) {
  try {
    const { client, user } = await authedUser(req);
    if (!client || !user) return err('Sign in to start a lease', 401);
    const body = await req.json();
    const rentalId = typeof body?.rentalId === 'string' ? body.rentalId : '';
    const rentalTitle = typeof body?.rentalTitle === 'string' ? body.rentalTitle : '';
    const monthlyRentCents =
      typeof body?.monthlyRentCents === 'number' && Number.isFinite(body.monthlyRentCents)
        ? Math.round(body.monthlyRentCents)
        : 0;
    if (!rentalId || !rentalTitle || monthlyRentCents <= 0) return err('Rental and rent required', 400);
    const { data, error } = await client
      .from('my_findle_leases')
      .insert({
        user_id: user.id,
        rental_id: rentalId,
        rental_title: rentalTitle,
        viewing_id: typeof body?.viewingId === 'string' ? body.viewingId : null,
        monthly_rent_cents: monthlyRentCents,
        status: 'draft',
      })
      .select('*')
      .single();
    if (error || !data) return err('Could not start the lease', 500);
    return json({ ok: true, lease: data });
  } catch {
    return err('Bad request', 400);
  }
}

export async function leasePATCH(req: Request) {
  try {
    const { client, user } = await authedUser(req);
    if (!client || !user) return err('Sign in to update a lease', 401);
    const body = await req.json();
    const id = typeof body?.id === 'string' ? body.id : '';
    const updates = body?.updates && typeof body.updates === 'object' ? body.updates : {};
    if (!id) return err('Lease required', 400);
    const clean: Record<string, unknown> = {};
    for (const key of Object.keys(updates)) {
      if (!LEASE_FLAGS.has(key)) continue;
      if (key === 'status') {
        if (['draft', 'sent', 'signed', 'verified', 'invoiced'].includes(String(updates[key]))) {
          clean[key] = updates[key];
        }
      } else if (typeof updates[key] === 'boolean') {
        clean[key] = updates[key];
      }
    }
    if (Object.keys(clean).length === 0) return err('Nothing to update', 400);
    const { data, error } = await client
      .from('my_findle_leases')
      .update(clean)
      .eq('id', id)
      .eq('user_id', user.id)
      .select('*')
      .single();
    if (error || !data) return err('Could not update the lease', 500);
    return json({ ok: true, lease: data });
  } catch {
    return err('Bad request', 400);
  }
}

export async function invoiceGET(req: Request) {
  const { client, user } = await authedUser(req);
  if (!client || !user) return err('Sign in to see your invoices', 401);
  const { data, error } = await client
    .from('my_findle_rental_invoices')
    .select('id, lease_id, invoice_no, amount_cents, tax_cents, total_cents, payer, status, created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });
  if (error) return err('Could not load invoices', 500);
  return json({ invoices: data ?? [] });
}

export async function invoicePOST(req: Request) {
  try {
    const { client, user } = await authedUser(req);
    if (!client || !user) return err('Sign in to issue an invoice', 401);
    const body = await req.json();
    const leaseId = typeof body?.leaseId === 'string' ? body.leaseId : '';
    const payer = typeof body?.payer === 'string' ? body.payer : '';
    if (!leaseId) return err('Lease required', 400);
    if (!['owner', 'brokerage'].includes(payer)) {
      return err('Payer must be the owner or the brokerage', 400);
    }
    if (body?.payerAuthorized !== true) {
      return err('Payer authorization is required before invoicing', 400);
    }
    const { data, error } = await client.rpc('my_findle_issue_invoice', {
      p_lease_id: leaseId,
      p_user_id: user.id,
      p_payer: payer,
    });
    if (error) return err('Could not issue the invoice', 500);
    if (!data?.ok) return err(data?.error ?? 'Lease is not ready to invoice', 409);
    return json({ ok: true, already: !!data.already, invoice_no: data.invoice_no, total_cents: data.total_cents });
  } catch {
    return err('Bad request', 400);
  }
}
