// app/mortgage/renewals/page.tsx — the Renewals board (Phase 1).
//
// Funded + active files carrying a renewal_date, bucketed by days
// until renewal: 120 / 90 / 60 / 30 days, plus overdue and later.
// Broker-only; an admin (no broker row) sees the access-denied
// state. A renewal date is never guessed — files without one are
// counted at the top, never placed in a bucket.
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createServerClient } from '@supabase/ssr';
import {
  getBrokerForUser,
  getRenewalBoard,
  isFindleAdmin,
} from '../../../lib/mortgage-crm';
import type { RenewalBoardClient } from '../../../lib/mortgage-crm';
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

function RenewalRow({ client }: { client: RenewalBoardClient }) {
  return (
    <li className="nova-list__item">
      <div className="nova-list__body">
        <div className="nova-list__title">
          <Link href={`/mortgage/clients/${client.id}`}>{client.clientName}</Link>
        </div>
        <div className="nova-list__sub">
          Renews {formatDay(client.renewalDate)}
          {client.lenderName ? ` · ${client.lenderName}` : ''}
          {client.mortgageTermYears ? ` · ${client.mortgageTermYears}-yr term` : ''}
        </div>
        {client.openFollowUps.length > 0 ? (
          <div className="nova-list__sub" style={{ color: '#0f1e3d' }}>
            Next: {client.openFollowUps[0]}
            {client.openFollowUps.length > 1 ? ` (+${client.openFollowUps.length - 1} more)` : ''}
          </div>
        ) : (
          <div className="nova-list__sub">No follow-up task yet — generate a renewal draft from the file.</div>
        )}
        {client.draftKinds.length > 0 ? (
          <div className="nova-list__sub" style={{ color: '#2563eb' }}>
            Draft waiting: {client.draftKinds.join(', ')}
          </div>
        ) : null}
      </div>
      <span className="nova-due" style={{ whiteSpace: 'nowrap' }}>
        {client.daysOut < 0 ? `${-client.daysOut} days overdue` : client.daysOut === 0 ? 'Today' : `in ${client.daysOut} days`}
      </span>
    </li>
  );
}

function Bucket({
  title,
  sub,
  clients,
  accent,
}: {
  title: string;
  sub: string;
  clients: RenewalBoardClient[];
  accent?: boolean;
}) {
  return (
    <section className="nova-card" style={{ padding: 20, marginBottom: 16 }}>
      <h2 className="nova-card__title" style={accent ? { color: '#991b1b' } : undefined}>
        {title} · {clients.length}
      </h2>
      <p className="nova-card__sub" style={{ marginBottom: 12 }}>{sub}</p>
      {clients.length === 0 ? (
        <p style={{ fontSize: 13, color: '#64748b' }}>Nothing in this bucket.</p>
      ) : (
        <ul className="nova-list">
          {clients.map((c) => (
            <RenewalRow key={c.id} client={c} />
          ))}
        </ul>
      )}
    </section>
  );
}

export default async function MortgageRenewalsPage() {
  const supabase = await serverSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/sign-in?next=/mortgage/renewals');

  const broker = await getBrokerForUser(user.id);
  const admin = broker ? false : await isFindleAdmin(user.id);
  if (!broker) {
    return (
      <main className="nova-content">
        <div style={{ maxWidth: 640, paddingTop: 60 }}>
          <EmptyState
            title="Renewals are broker-only"
            description={
              admin
                ? 'Findle admins see pipeline counts only — renewal files belong to the broker.'
                : 'This workspace is for mortgage brokers on Findle. If you should have access, ask Sam to set it up.'
            }
            action={<NovaButton href="/mortgage">Back to dashboard</NovaButton>}
          />
        </div>
      </main>
    );
  }

  const board = await getRenewalBoard(broker.brokerId);
  const { buckets } = board;
  const isEmpty = board.totalDated === 0;

  return (
    <main className="nova-content">
      <div className="nova-page-head">
        <div>
          <h1 className="nova-page-title">Renewals</h1>
          <p className="nova-page-sub">
            {isEmpty
              ? 'No renewal dates on file yet.'
              : `${board.totalDated} file${board.totalDated === 1 ? '' : 's'} with a renewal date.`}
            {board.noRenewalDateCount > 0
              ? ` ${board.noRenewalDateCount} file${board.noRenewalDateCount === 1 ? '' : 's'} with no renewal date — enter one on the file to start the 120 / 90 / 60 / 30-day follow-up.`
              : ''}
          </p>
        </div>
        <div className="nova-page-actions">
          <NovaButton variant="secondary" href="/mortgage/clients">
            View clients
          </NovaButton>
        </div>
      </div>

      {isEmpty ? (
        <EmptyState
          title="No renewals tracked yet"
          description="Enter a renewal date on a funded file — in Details on the client file — and it appears here in the 120 / 90 / 60 / 30-day buckets. The daily generator then creates the follow-up task and the draft; it never sends anything."
          action={<NovaButton href="/mortgage/clients">Go to clients</NovaButton>}
        />
      ) : (
        <>
          <div className="nova-kpi-grid" style={{ marginBottom: 16 }}>
            <KpiCard label="Due within 30 days" value={buckets['30'].length} />
            <KpiCard label="Due within 60 days" value={buckets['60'].length} />
            <KpiCard label="Due within 90 days" value={buckets['90'].length} />
            <KpiCard label="Due within 120 days" value={buckets['120'].length} />
            <KpiCard label="Overdue" value={buckets.overdue.length} />
          </div>
          <Bucket title="Overdue" sub="Renewal date has passed — needs the broker's review first." clients={buckets.overdue} accent />
          <Bucket title="Within 30 days" sub="Time to close the renewal — call this week." clients={buckets['30']} />
          <Bucket title="Within 60 days" sub="Compare options and hold a rate while the client decides." clients={buckets['60']} />
          <Bucket title="Within 90 days" sub="Review the lender's offer against the market." clients={buckets['90']} />
          <Bucket title="Within 120 days" sub="Early review — plenty of time to compare." clients={buckets['120']} />
          <Bucket title="Later than 120 days" sub="On the radar, not yet in the follow-up window." clients={buckets.later} />
        </>
      )}
    </main>
  );
}
