// app/mortgage/commissions/page.tsx — commission tracker across the
// broker's client files: KPI totals, a status filter, and one row per
// commission (client, lender, mortgage amount, rate, commission,
// status, funded/paid dates). Broker-only; an admin (no broker row)
// sees AGGREGATE totals only — no client names, no per-file rows.
//
// Rules: the rate is entered by the broker per file — there is NO
// default rate, a null rate shows "Not set", never $0. Every
// expected (unpaid) figure is labelled "Estimate only".
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createServerClient } from '@supabase/ssr';
import {
  getAdminMortgageCounts,
  getBrokerCommissionTotals,
  getBrokerForUser,
  isFindleAdmin,
  listMortgageClients,
  listMortgageCommissions,
} from '../../../lib/mortgage-crm';
import {
  MORTGAGE_COMMISSION_STATUS_LABELS,
  formatCommissionCents,
  formatRateBps,
} from '../../../lib/mortgage-commission';
import { DataTable, EmptyState, KpiCard, NovaButton } from '../../components/nova-kit/NovaKit';

async function serverSupabase() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Server Components cannot set cookies (see mortgage layout).
          }
        },
      },
    },
  );
}

function formatDay(iso: string | null): string {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (!y || !m || !d) return iso.slice(0, 10);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

function formatMoney(cents: number): string {
  return `$${Math.round(cents / 100).toLocaleString('en-CA')}`;
}

function KpiGlyph({ d }: { d: string }) {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'expected', label: 'Expected' },
  { key: 'paid', label: 'Paid' },
  { key: 'clawback', label: 'Clawback' },
  { key: 'void', label: 'Void' },
] as const;

export default async function MortgageCommissionsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const supabase = await serverSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/sign-in?next=/mortgage/commissions');

  const broker = await getBrokerForUser(user.id);
  const admin = broker ? false : await isFindleAdmin(user.id);
  if (!broker && !admin) redirect('/finance');

  const sp = await searchParams;
  const filter = FILTERS.some((f) => f.key === sp.status) ? (sp.status as (typeof FILTERS)[number]['key']) : 'all';

  // Admin view: aggregates only — no client names, no per-file rows.
  if (!broker) {
    const adminData = await getAdminMortgageCounts();
    const c = adminData.commissions;
    return (
      <main className="nova-content">
        <div className="nova-page-head">
          <div>
            <h1 className="nova-page-title">Commissions</h1>
            <p className="nova-page-sub">Findle admin view — totals only, no client detail.</p>
          </div>
        </div>
        <div className="nova-kpi-grid">
          <KpiCard
            label="Paid total"
            value={formatMoney(c.paidTotalCents)}
            icon={<KpiGlyph d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />}
          />
          <KpiCard
            label="Expected total (estimate only)"
            value={formatMoney(c.expectedTotalCents)}
            icon={<KpiGlyph d="M12 20v-10M18 20V4M6 20v-4" />}
          />
          <KpiCard
            label="Clawback total"
            value={formatMoney(c.clawbackTotalCents)}
            icon={<KpiGlyph d="M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />}
          />
          <KpiCard
            label="Commission records"
            value={c.count}
            icon={<KpiGlyph d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M9 13h6M9 17h6" />}
          />
        </div>
        <section className="nova-card" style={{ padding: 20 }}>
          <p style={{ fontSize: 14, color: '#475569', margin: 0 }}>
            Commission detail lives on each broker&apos;s client files. Admins see totals only — per-file
            commissions, lenders and rates are never shown here.
          </p>
        </section>
      </main>
    );
  }

  const [rows, clients, totals] = await Promise.all([
    listMortgageCommissions(broker.brokerId),
    listMortgageClients(broker.brokerId),
    getBrokerCommissionTotals(broker.brokerId),
  ]);
  const nameById = new Map<string, string>();
  for (const c of clients) {
    nameById.set(c.id, [c.firstName, c.lastName].filter(Boolean).join(' ') || '(No name recorded)');
  }

  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.status, (counts.get(r.status) ?? 0) + 1);
  const visible = filter === 'all' ? rows : rows.filter((r) => r.status === filter);

  return (
    <main className="nova-content">
      <div className="nova-page-head">
        <div>
          <h1 className="nova-page-title">Commissions</h1>
          <p className="nova-page-sub">
            {rows.length === 0
              ? 'No commissions recorded yet.'
              : `${rows.length} commission record${rows.length === 1 ? '' : 's'} across your files. Expected figures are estimates only.`}
          </p>
        </div>
      </div>

      <div className="nova-kpi-grid">
        <KpiCard
          label="Expected total"
          value={formatMoney(totals.expectedTotalCents)}
          icon={<KpiGlyph d="M12 20v-10M18 20V4M6 20v-4" />}
        />
        <KpiCard
          label="Paid total"
          value={formatMoney(totals.paidTotalCents)}
          icon={<KpiGlyph d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />}
        />
        <KpiCard
          label="Clawback total"
          value={formatMoney(totals.clawbackTotalCents)}
          icon={<KpiGlyph d="M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />}
        />
        <KpiCard
          label="Commission records"
          value={totals.count}
          icon={<KpiGlyph d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M9 13h6M9 17h6" />}
        />
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title="No commissions yet"
          description="Add a commission from a client file — lender, mortgage amount and the rate you were given. Nothing is prefilled and no rate is assumed."
          action={<NovaButton href="/mortgage/clients">Go to clients</NovaButton>}
        />
      ) : (
        <section className="nova-card" style={{ padding: 20 }}>
          <div
            style={{
              display: 'flex',
              gap: 4,
              background: '#e8eefc',
              borderRadius: 10,
              padding: 4,
              marginBottom: 16,
              flexWrap: 'wrap',
            }}
            aria-label="Filter by status"
          >
            {FILTERS.map((f) => {
              const count = f.key === 'all' ? rows.length : (counts.get(f.key) ?? 0);
              const active = filter === f.key;
              return (
                <Link
                  key={f.key}
                  href={f.key === 'all' ? '/mortgage/commissions' : `/mortgage/commissions?status=${f.key}`}
                  aria-current={active ? 'true' : undefined}
                  style={{
                    padding: '8px 14px',
                    borderRadius: 8,
                    fontSize: 13,
                    fontWeight: active ? 700 : 500,
                    color: active ? '#0f1e3d' : '#475569',
                    background: active ? '#fff' : 'transparent',
                    boxShadow: active ? '0 1px 3px rgba(15,30,61,0.12)' : 'none',
                  }}
                >
                  {f.label} ({count})
                </Link>
              );
            })}
          </div>
          <DataTable
            columns={[
              { key: 'client', label: 'Client' },
              { key: 'lender', label: 'Lender' },
              { key: 'mortgageAmount', label: 'Mortgage amount', align: 'right' },
              { key: 'rate', label: 'Rate', align: 'right' },
              { key: 'commission', label: 'Commission', align: 'right' },
              { key: 'status', label: 'Status', kind: 'stage' },
              { key: 'funded', label: 'Funded' },
              { key: 'paid', label: 'Paid' },
            ]}
            rows={visible.map((r) => ({
              client: (
                <Link href={`/mortgage/clients/${r.clientId}`} style={{ color: '#2563eb', fontWeight: 600 }}>
                  {nameById.get(r.clientId) ?? '(No name recorded)'}
                </Link>
              ),
              lender: r.lender,
              mortgageAmount: formatMoney(r.mortgageAmountCents),
              rate: formatRateBps(r.rateBps),
              commission:
                r.amountCents === null
                  ? 'Not set'
                  : `${formatCommissionCents(r.amountCents)}${r.status === 'expected' ? ' (est.)' : ''}`,
              status: MORTGAGE_COMMISSION_STATUS_LABELS[r.status as keyof typeof MORTGAGE_COMMISSION_STATUS_LABELS] ?? r.status,
              funded: formatDay(r.fundedDate),
              paid: formatDay(r.paidDate),
            }))}
            emptyText="No commissions with this status."
          />
          <p style={{ fontSize: 12, color: '#64748b', margin: '16px 0 0' }}>
            Expected commissions are estimates only — the rate is what you entered per file, and the amount
            follows from it. To add or change a commission, open the client file.
          </p>
        </section>
      )}
    </main>
  );
}
