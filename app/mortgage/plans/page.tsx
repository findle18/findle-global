// app/mortgage/plans/page.tsx — the broker's finance plans
// (lib/finance-store.ts, owner_id = the broker's user id), with the
// linked client where a plan carries one, and a link to open it in
// Test My Purchase. Broker-only; an admin (no broker row) sees the
// access-denied state. Creating / linking a plan happens from the
// client file's Plan tab.
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createServerClient } from '@supabase/ssr';
import { getBrokerForUser, isFindleAdmin, listMortgageClients } from '../../../lib/mortgage-crm';
import { getFinancePlans } from '../../../lib/finance-store';
import { EmptyState, KpiCard, NovaButton } from '../../components/nova-kit/NovaKit';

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

function formatDay(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (!y || !m || !d) return iso.slice(0, 10);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

function formatMoney(cents: unknown): string | null {
  if (typeof cents !== 'number' || !Number.isFinite(cents) || cents <= 0) return null;
  return `$${Math.round(cents / 100).toLocaleString('en-CA')}`;
}

export default async function MortgagePlansPage() {
  const supabase = await serverSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/sign-in?next=/mortgage/plans');

  const broker = await getBrokerForUser(user.id);
  const admin = broker ? false : await isFindleAdmin(user.id);
  if (!broker) {
    return (
      <main className="nova-content">
        <div style={{ maxWidth: 640, paddingTop: 60 }}>
          <EmptyState
            title="Finance plans are broker-only"
            description={
              admin
                ? 'Findle admins see pipeline counts only — plans belong to the broker.'
                : 'This workspace is for mortgage brokers on Findle. If you should have access, ask Sam to set it up.'
            }
            action={<NovaButton href="/mortgage">Back to dashboard</NovaButton>}
          />
        </div>
      </main>
    );
  }

  const plans = await getFinancePlans(user.id);
  const clients = await listMortgageClients(broker.brokerId);
  const nameById = new Map(
    clients.map((c) => [c.id, [c.firstName, c.lastName].filter(Boolean).join(' ') || '(No name recorded)']),
  );
  const linked = plans.filter((p) => typeof (p.inputs as Record<string, unknown>).mortgageClientId === 'string');

  return (
    <main className="nova-content">
      <div className="nova-page-head">
        <div>
          <h1 className="nova-page-title">Finance plans</h1>
          <p className="nova-page-sub">
            {plans.length === 0
              ? 'No finance plans yet.'
              : `${plans.length} plan${plans.length === 1 ? '' : 's'} · ${linked.length} linked to a client file.`}
          </p>
        </div>
      </div>

      <div className="nova-kpi-grid" style={{ marginBottom: 20 }}>
        <KpiCard label="Plans" value={plans.length} />
        <KpiCard label="Linked to clients" value={linked.length} />
        <KpiCard label="Unlinked" value={plans.length - linked.length} />
      </div>

      {plans.length === 0 ? (
        <EmptyState
          title="No finance plans yet"
          description="Create a plan from a client file's Plan tab — it is built from that file's stored figures and linked back here."
          action={<NovaButton href="/mortgage/clients">Go to clients</NovaButton>}
        />
      ) : (
        <section className="nova-card" style={{ padding: 20 }}>
          <ul className="nova-list">
            {plans.map((p) => {
              const inputs = p.inputs as Record<string, unknown>;
              const clientId = typeof inputs.mortgageClientId === 'string' ? inputs.mortgageClientId : null;
              const clientName =
                (typeof inputs.clientName === 'string' && inputs.clientName) ||
                (clientId ? nameById.get(clientId) : undefined);
              const price = formatMoney(inputs.propertyPriceCents);
              return (
                <li key={p.id} className="nova-list__item">
                  <div className="nova-list__body">
                    <div className="nova-list__title">{p.name}</div>
                    <div className="nova-list__sub">
                      Created {formatDay(p.created_at)}
                      {price ? ` · property price ${price}` : ''}
                      {clientName ? (
                        <>
                          {' · linked to '}
                          {clientId ? (
                            <Link href={`/mortgage/clients/${clientId}?tab=plan`} style={{ color: '#2563eb' }}>
                              {clientName}
                            </Link>
                          ) : (
                            clientName
                          )}
                        </>
                      ) : (
                        ' · not linked to a client yet'
                      )}
                    </div>
                  </div>
                  <NovaButton variant="secondary" size="sm" href="/finance/test-my-purchase">
                    Open in Test My Purchase
                  </NovaButton>
                </li>
              );
            })}
          </ul>
          <p style={{ fontSize: 12, color: '#64748b', margin: '16px 0 0' }}>
            Plans are planning estimates only — nothing here is an approval or a pre-approval.
          </p>
        </section>
      )}
    </main>
  );
}
