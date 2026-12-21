// app/mortgage/clients/new/page.tsx — new-client file form.
// Broker-only; an admin (no broker row) sees the access-denied state.
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createServerClient } from '@supabase/ssr';
import { getBrokerForUser, isFindleAdmin } from '../../../../lib/mortgage-crm';
import { EmptyState, NovaButton } from '../../../components/nova-kit/NovaKit';
import NewClientForm from './new-client-form';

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

export default async function NewMortgageClientPage() {
  const supabase = await serverSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/sign-in?next=/mortgage/clients/new');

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
                ? 'Findle admins see pipeline counts only — client files belong to the broker.'
                : 'This workspace is for mortgage brokers on Findle. If you should have access, ask Sam to set it up.'
            }
            action={<NovaButton href="/mortgage">Back to dashboard</NovaButton>}
          />
        </div>
      </main>
    );
  }

  return (
    <main className="nova-content">
      <div className="nova-page-head">
        <div>
          <h1 className="nova-page-title">Add client</h1>
          <p className="nova-page-sub">Create a new mortgage file. It starts at the Lead stage.</p>
        </div>
      </div>
      <NewClientForm />
    </main>
  );
}
