// app/mortgage/page.tsx — mortgage CRM dashboard (Nova kit).
//
// Server component. All numbers come from lib/mortgage-crm.ts:
//   broker → getBrokerDashboard(brokerId): KPIs, files by stage,
//            files added (last 30 days), real conditions-due rows.
//   admin  → getAdminMortgageCounts(): the same KPIs + charts, counts
//            only — NO client names and NO conditions list.
// Nothing is invented: empty data renders Nova empty states, never
// placeholder figures.
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createServerClient } from '@supabase/ssr';
import {
  getAdminMortgageCounts,
  getBrokerDashboard,
  getBrokerForUser,
  isFindleAdmin,
} from '../../lib/mortgage-crm';
import {
  BarChart,
  DonutChart,
  EmptyState,
  KpiCard,
  LineChart,
  NovaButton,
} from '../components/nova-kit/NovaKit';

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

/* ------------------------------------------------------------ helpers */

// Cents → whole dollars, en-CA grouping. No invented figures: the input
// is exactly what getBrokerDashboard / getAdminMortgageCounts returned.
function formatVolumeCents(cents: number): string {
  return `$${Math.round(cents / 100).toLocaleString('en-CA')}`;
}

// 'YYYY-MM-DD' → 'Nov 28, 2026'. Parsed by parts, never via Date, so no
// timezone shift can move the day.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatDay(iso: string): string {
  // dueDate may be a full ISO timestamp; take the date part first.
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return iso.slice(0, 10);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

function formatDayShort(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return iso.slice(0, 10);
  return `${MONTHS[m - 1]} ${d}`;
}

function titleCase(s: string): string {
  return s.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

// Nova categorical palette for stages; unknown stages cycle the palette
// instead of inventing a meaning for them.
const STAGE_PALETTE = ['#2563eb', '#0ea5e9', '#7c3aed', '#f59e0b', '#22c55e', '#db2777', '#0d9488', '#ea580c'];

const STAGE_COLORS: Record<string, string> = {
  lead: '#2563eb',
  application: '#0ea5e9',
  submitted: '#7c3aed',
  conditions: '#f59e0b',
  approval: '#22c55e',
  approved: '#22c55e',
  funded: '#16a34a',
  declined: '#dc2626',
  closed: '#64748b',
};

function stageColor(stage: string, index: number): string {
  const hit = STAGE_COLORS[stage.trim().toLowerCase()];
  if (hit) return hit;
  return STAGE_PALETTE[index % STAGE_PALETTE.length];
}

function torontoToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function KpiGlyph({ d }: { d: string }) {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

type DashboardData = {
  totals: { totalClients: number; activeFiles: number; conditionsDue: number; fundedVolumeCents: number };
  commissions: { expectedTotalCents: number; paidTotalCents: number; clawbackTotalCents: number; count: number };
  byStage: { stage: string; count: number }[];
  last30Days: { date: string; count: number }[];
};

export default async function MortgageDashboardPage() {
  const supabase = await serverSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/sign-in?next=/mortgage');

  const broker = await getBrokerForUser(user.id);
  const admin = broker ? false : await isFindleAdmin(user.id);
  if (!broker && !admin) redirect('/finance');

  // Broker view carries real conditions-due rows; the admin view is
  // counts only by construction — getAdminMortgageCounts returns no rows.
  const brokerData = broker ? await getBrokerDashboard(broker.brokerId) : null;
  const adminData = broker ? null : await getAdminMortgageCounts();
  const dashboard: DashboardData = brokerData ?? adminData!;
  const conditionsDueRows = brokerData ? brokerData.conditionsDue : null;

  const { totals, commissions, byStage, last30Days } = dashboard;
  const today = torontoToday();
  const isEmpty = totals.totalClients === 0;

  const donutData = byStage.map((s, i) => ({
    label: titleCase(s.stage),
    value: s.count,
    color: stageColor(s.stage, i),
  }));
  const barData = byStage.map((s) => ({ label: titleCase(s.stage), value: s.count }));
  const lineData = last30Days.map((d) => ({ label: formatDayShort(d.date), value: d.count }));

  return (
    <main className="nova-content">
      <div className="nova-page-head">
        <div>
          <h1 className="nova-page-title">Dashboard</h1>
          <p className="nova-page-sub">
            {broker
              ? `Welcome back, ${broker.displayName} — your mortgage files at a glance.`
              : 'Findle admin view — counts only, no client detail.'}
          </p>
        </div>
        <div className="nova-page-actions">
          <NovaButton variant="secondary" href="/mortgage/clients">
            View clients
          </NovaButton>
        </div>
      </div>

      {isEmpty ? (
        <div style={{ marginBottom: 20 }}>
          <EmptyState
            title="No mortgage files yet"
            description={
              broker
                ? 'When clients are added, their files, stages and conditions will show up here.'
                : 'No mortgage files exist yet — counts will appear here once brokers add clients.'
            }
            action={<NovaButton href="/mortgage/clients">Go to clients</NovaButton>}
          />
        </div>
      ) : null}

      <div className="nova-kpi-grid">
        <KpiCard
          label="Total files"
          value={totals.totalClients}
          icon={<KpiGlyph d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />}
        />
        <KpiCard
          label="Active files"
          value={totals.activeFiles}
          icon={<KpiGlyph d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />}
        />
        <KpiCard
          label="Conditions due"
          value={totals.conditionsDue}
          icon={<KpiGlyph d="M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />}
        />
        <KpiCard
          label="Funded volume"
          value={formatVolumeCents(totals.fundedVolumeCents)}
          icon={<KpiGlyph d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />}
        />
        <Link href="/mortgage/commissions" style={{ textDecoration: 'none', color: 'inherit', display: 'block' }} aria-label="Open the commission tracker">
          <KpiCard
            label={broker ? 'Expected commissions →' : 'Commissions paid →'}
            value={formatVolumeCents(broker ? commissions.expectedTotalCents : commissions.paidTotalCents)}
            icon={<KpiGlyph d="M12 20v-10M18 20V4M6 20v-4" />}
          />
        </Link>
      </div>

      <div className="nova-grid-2">
        <section className="nova-card" aria-label="Files added, last 30 days">
          <div className="nova-card__head">
            <div>
              <h2 className="nova-card__title">Files added — last 30 days</h2>
              <p className="nova-card__sub">New client files per day.</p>
            </div>
          </div>
          <LineChart data={lineData} />
        </section>

        <section className="nova-card" aria-label="Files by stage">
          <div className="nova-card__head">
            <div>
              <h2 className="nova-card__title">Files by stage</h2>
              <p className="nova-card__sub">Where every active file sits right now.</p>
            </div>
          </div>
          <DonutChart data={donutData} centerLabel="files" />
        </section>
      </div>

      <div className="nova-grid-2">
        <section className="nova-card" aria-label="Files by stage, bar chart">
          <div className="nova-card__head">
            <div>
              <h2 className="nova-card__title">Files by stage</h2>
              <p className="nova-card__sub">Count per stage.</p>
            </div>
          </div>
          <BarChart data={barData} />
        </section>

        {broker && conditionsDueRows ? (
          <section className="nova-card" aria-label="Conditions due">
            <div className="nova-card__head">
              <div>
                <h2 className="nova-card__title">Conditions due</h2>
                <p className="nova-card__sub">
                  {conditionsDueRows.length === 0
                    ? 'Nothing outstanding.'
                    : `${conditionsDueRows.length} condition${conditionsDueRows.length === 1 ? '' : 's'} outstanding.`}
                </p>
              </div>
              <Link href="/mortgage/tasks" className="nova-card__link">
                All tasks →
              </Link>
            </div>
            {conditionsDueRows.length === 0 ? (
              <EmptyState title="No conditions due" description="Outstanding conditions will appear here." />
            ) : (
              <ul className="nova-list">
                {conditionsDueRows.map((c) => {
                  const overdue = c.dueDate.slice(0, 10) < today;
                  return (
                    <li key={c.id} className="nova-list__item">
                      <div className="nova-list__body">
                        <div className="nova-list__title">
                          <Link href={`/mortgage/clients/${c.clientId}`}>{c.clientName}</Link>
                        </div>
                        <div className="nova-list__sub">{c.title}</div>
                      </div>
                      <span className={`nova-due${overdue ? ' nova-due--overdue' : ''}`}>
                        {overdue ? 'Overdue · ' : 'Due '}
                        {formatDay(c.dueDate)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ) : (
          <section className="nova-card" aria-label="Conditions due, counts only">
            <div className="nova-card__head">
              <div>
                <h2 className="nova-card__title">Conditions due</h2>
                <p className="nova-card__sub">Admin view — counts only.</p>
              </div>
            </div>
            <p style={{ fontSize: 28, fontWeight: 800, margin: '8px 0 4px', color: '#0f1e3d' }}>
              {totals.conditionsDue}
            </p>
            <p style={{ fontSize: 13, color: '#64748b', margin: 0 }}>
              {totals.conditionsDue === 1 ? 'condition outstanding' : 'conditions outstanding'} across all brokers.
              Client names and files are not shown in the admin view.
            </p>
          </section>
        )}
      </div>
    </main>
  );
}
