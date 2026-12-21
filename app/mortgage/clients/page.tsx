// app/mortgage/clients/page.tsx — Nova people-list layout.
// Broker-only: an admin (no broker row) sees the access-denied state,
// never client rows. Search via ?q= (the topbar GETs here); stage
// filter via ?stage=.
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createServerClient } from '@supabase/ssr';
import { getBrokerForUser, listMortgageClients, MORTGAGE_STAGES, isFindleAdmin } from '../../../lib/mortgage-crm';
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

function initials(first: string | null, last: string | null): string {
  const parts = [first, last].filter(Boolean) as string[];
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function fullName(first: string | null, last: string | null): string {
  return [first, last].filter(Boolean).join(' ') || '(No name recorded)';
}

function titleCase(s: string): string {
  return s.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

function formatDay(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (!y || !m || !d) return iso.slice(0, 10);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

function scoreLabel(scoreJson: Record<string, unknown>): string {
  const result = scoreJson.result as { verdict?: string } | undefined;
  if (result?.verdict) return titleCase(result.verdict);
  return 'Not scored';
}

export default async function MortgageClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; stage?: string }>;
}) {
  const supabase = await serverSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/sign-in?next=/mortgage/clients');

  const broker = await getBrokerForUser(user.id);
  const admin = broker ? false : await isFindleAdmin(user.id);
  if (!broker) {
    return (
      <main className="nova-content">
        <div style={{ maxWidth: 640, paddingTop: 60 }}>
          <EmptyState
            title="Client files are broker-only"
            description={
              admin
                ? 'Findle admins see pipeline counts only — client files belong to the broker. Open the dashboard for the counts view.'
                : 'This workspace is for mortgage brokers on Findle. If you should have access, ask Sam to set it up.'
            }
            action={<NovaButton href="/mortgage">Back to dashboard</NovaButton>}
          />
        </div>
      </main>
    );
  }

  const sp = await searchParams;
  const q = (sp.q ?? '').trim().toLowerCase();
  const stageFilter = (sp.stage ?? '').trim().toLowerCase();

  const all = await listMortgageClients(broker.brokerId);
  const byStage = MORTGAGE_STAGES.map((stage) => ({
    stage,
    count: all.filter((c) => c.stage === stage).length,
  }));
  let rows = all;
  if (stageFilter && (MORTGAGE_STAGES as readonly string[]).includes(stageFilter)) {
    rows = rows.filter((c) => c.stage === stageFilter);
  }
  if (q) {
    rows = rows.filter((c) => {
      const hay = [fullName(c.firstName, c.lastName), c.email ?? '', c.phone ?? '', c.source ?? '']
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }

  const tableRows = rows.map((c) => ({
    client: (
      <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span className="nova-avatar nova-avatar--sm" aria-hidden="true">
          {initials(c.firstName, c.lastName)}
        </span>
        <span>
          <Link href={`/mortgage/clients/${c.id}`} style={{ fontWeight: 700, color: '#0f1e3d' }}>
            {fullName(c.firstName, c.lastName)}
          </Link>
          <span className="nova-table__secondary" style={{ display: 'block' }}>
            {c.source ?? 'No source'}
          </span>
        </span>
      </span>
    ),
    contact: (
      <span>
        <span style={{ display: 'block' }}>{c.phone ?? '—'}</span>
        <span className="nova-table__secondary" style={{ display: 'block' }}>
          {c.email ?? '—'}
        </span>
      </span>
    ),
    stage: titleCase(c.stage),
    score: scoreLabel(c.scoreJson),
    lastContact: formatDay(c.updatedAt),
    tags: c.tags.length > 0 ? c.tags.join(', ') : '—',
  }));

  return (
    <main className="nova-content">
      <div className="nova-page-head">
        <div>
          <h1 className="nova-page-title">Clients</h1>
          <p className="nova-page-sub">
            {all.length === 0
              ? 'No client files yet.'
              : `${all.length} client file${all.length === 1 ? '' : 's'}${q ? ` matching “${sp.q}”` : ''}${stageFilter ? ` · ${titleCase(stageFilter)}` : ''}.`}
          </p>
        </div>
        <div className="nova-page-actions">
          <NovaButton href="/mortgage/clients/new" icon={<span aria-hidden="true">+</span>}>
            Add client
          </NovaButton>
        </div>
      </div>

      <div className="nova-kpi-grid" style={{ marginBottom: 20 }}>
        <KpiCard label="Total files" value={all.length} />
        <KpiCard
          label="Active files"
          value={all.filter((c) => ['application', 'submitted', 'conditions', 'approval'].includes(c.stage)).length}
        />
        <KpiCard label="Funded" value={all.filter((c) => c.stage === 'funded').length} />
        <KpiCard label="Leads" value={all.filter((c) => c.stage === 'lead').length} />
      </div>

      <div className="nova-split">
        <aside className="nova-card nova-split__aside" style={{ width: 220, padding: 16 }}>
          <h2 style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#64748b', margin: '0 0 12px' }}>
            List Views
          </h2>
          <ul className="nova-list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            <li style={{ padding: '6px 0' }}>
              <Link href="/mortgage/clients" style={{ fontWeight: !stageFilter ? 700 : 400, color: '#0f1e3d' }}>
                All clients · {all.length}
              </Link>
            </li>
            {byStage.map((s) => (
              <li key={s.stage} style={{ padding: '6px 0' }}>
                <Link
                  href={`/mortgage/clients?stage=${s.stage}`}
                  style={{ fontWeight: stageFilter === s.stage ? 700 : 400, color: '#0f1e3d' }}
                >
                  {titleCase(s.stage)} · {s.count}
                </Link>
              </li>
            ))}
          </ul>
        </aside>

        <div className="nova-split__main">
          {all.length > 0 && (q || stageFilter) ? (
            <p style={{ fontSize: 13, color: '#64748b', margin: '0 0 12px' }}>
              Filtered view — <Link href="/mortgage/clients">clear filters</Link>.
            </p>
          ) : null}
          {rows.length === 0 ? (
            <EmptyState
              title={q || stageFilter ? 'No clients match this view' : 'No clients yet'}
              description={
                q || stageFilter
                  ? 'Try a different search or stage.'
                  : 'Add your first client file to start tracking their mortgage.'
              }
              action={<NovaButton href="/mortgage/clients/new">Add client</NovaButton>}
            />
          ) : (
            <DataTable
              columns={[
                { key: 'client', label: 'Client' },
                { key: 'contact', label: 'Contact' },
                { key: 'stage', label: 'Stage', kind: 'stage' },
                { key: 'score', label: 'Score' },
                { key: 'lastContact', label: 'Last contact' },
                { key: 'tags', label: 'Tags' },
              ]}
              rows={tableRows}
              emptyText="No clients found."
            />
          )}
        </div>
      </div>
    </main>
  );
}
