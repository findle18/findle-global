import { NextResponse } from 'next/server';
import { requireAdminUser, serviceRoleClient } from '../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';
import { PILOT_PROJECT_IDS } from '../../../../lib/finance-pilot';
import { financeInstantAlertStatus } from '../../../../lib/finance-conversion';

// GET /api/admin/finance — admin-only read model for /admin/finance.
// Exists because the finance tables are RLS own-rows: an admin's anon
// client can only ever see their own rows, so the admin page cannot
// list other users' plans without this privileged read. Admin is proven
// with the caller's Bearer JWT (requireAdminUser: app_metadata.role =
// 'admin'); reads go through the service-role client server-side only.
//
// Returns NO financial values: plans carry id / owner / name / project
// / updated_at only (inputs, snapshot and checklist are never sent).
// Intro requests carry contact fields + service / property type + consent
// record because this endpoint is admin-only, the same treatment as the
// existing CRM. Provider identity is public verified config
// (lib/finance-provider.ts): Nidhi Sharma, Mortgage Alliance Company of
// Canada Inc., FSRA Brokerage Licence #10530.

export async function GET(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/admin/finance' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const check = await requireAdminUser(req);
  if ('error' in check) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }
  const sb = serviceRoleClient();
  if (!sb) {
    return NextResponse.json(
      { error: 'Finance storage is temporarily unavailable.' },
      { status: 503 },
    );
  }
  try {
    const [plansRes, introsRes, depositsRes] = await Promise.all([
      sb
        .from('finance_plans')
        .select('id, owner_id, name, project_id, updated_at')
        .order('updated_at', { ascending: false })
        .limit(50),
      sb
        .from('finance_intro_requests')
        .select(
          'id, owner_id, plan_id, contact_name, contact_email, contact_phone, recipient, service, property_type, contact_consent, marketing_consent, consent_at, status, submission_id, created_at, project_slug, project_title, source, delivered_at, delivery_error, delivery_attempts, last_delivery_attempt_at, buyer_confirmation_status, buyer_confirmation_at, buyer_confirmation_error',
        )
        .order('created_at', { ascending: false })
        .limit(50),
      sb
        .from('c21_portal_listings')
        .select('id, deposit_list')
        .in('id', PILOT_PROJECT_IDS),
    ]);
    if (plansRes.error) throw plansRes.error;
    let introRows: any[] = introsRes.data ?? [];
    if (introsRes.error) {
      const fallback = await sb
        .from('finance_intro_requests')
        .select(
          'id, owner_id, plan_id, contact_name, contact_email, contact_phone, recipient, service, property_type, contact_consent, marketing_consent, consent_at, status, submission_id, created_at, delivered_at, delivery_error',
        )
        .order('created_at', { ascending: false })
        .limit(50);
      if (fallback.error) throw fallback.error;
      introRows = fallback.data ?? [];
    }
    if (depositsRes.error) throw depositsRes.error;

    const planCount = (plansRes.data ?? []).length;
    const { count: totalPlans } = await sb
      .from('finance_plans')
      .select('id', { count: 'exact', head: true });
    const { count: totalIntros } = await sb
      .from('finance_intro_requests')
      .select('id', { count: 'exact', head: true });

    const depositPresence = (depositsRes.data ?? []).map((row: { id: string; deposit_list: unknown }) => ({
      id: row.id,
      depositItems: Array.isArray(row.deposit_list) ? row.deposit_list.length : 0,
    }));

    return NextResponse.json({
      counts: {
        plans: totalPlans ?? planCount,
        introRequests: totalIntros ?? introRows.length,
      },
      recentPlans: plansRes.data ?? [],
      introRequests: introRows,
      pilotDepositPresence: depositPresence,
      // Gate state only (env names, never values): instant sends stay
      // off unless enabled + Resend configured; sweep is the fallback.
      instantAlerts: financeInstantAlertStatus(),
    });
  } catch {
    return NextResponse.json({ error: 'Could not load finance admin data.' }, { status: 500 });
  }
}
