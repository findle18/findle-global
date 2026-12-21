// app/mortgage/score/page.tsx — instant affordability / qualification
// score. Broker-only; an admin (no broker row) sees the access-denied
// state. The form computes live in the browser with lib/mortgage-score.ts.
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createServerClient } from '@supabase/ssr';
import { getBrokerForUser, isFindleAdmin, listMortgageClients } from '../../../lib/mortgage-crm';
import { EmptyState, NovaButton } from '../../components/nova-kit/NovaKit';
import ScoreForm from './score-form';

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

export default async function MortgageScorePage() {
  const supabase = await serverSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/sign-in?next=/mortgage/score');

  const broker = await getBrokerForUser(user.id);
  const admin = broker ? false : await isFindleAdmin(user.id);
  if (!broker) {
    return (
      <main className="nova-content">
        <div style={{ maxWidth: 640, paddingTop: 60 }}>
          <EmptyState
            title="The instant-score form is broker-only"
            description={
              admin
                ? 'Findle admins see pipeline counts only — scoring runs on broker client files.'
                : 'This workspace is for mortgage brokers on Findle. If you should have access, ask Sam to set it up.'
            }
            action={<NovaButton href="/mortgage">Back to dashboard</NovaButton>}
          />
        </div>
      </main>
    );
  }

  const clients = await listMortgageClients(broker.brokerId);
  const options = clients.map((c) => ({
    id: c.id,
    name: [c.firstName, c.lastName].filter(Boolean).join(' ') || '(No name recorded)',
  }));

  return (
    <main className="nova-content">
      <div className="nova-page-head">
        <div>
          <h1 className="nova-page-title">Instant score</h1>
          <p className="nova-page-sub">
            Affordability estimate as you type — GDS/TDS, stress-test rate, maximum mortgage and CMHC premium.
            Estimate only — not an approval or a pre-approval.
          </p>
        </div>
      </div>
      <ScoreForm clients={options} />
    </main>
  );
}
