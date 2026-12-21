// app/mortgage/outbox/page.tsx — the follow-up Outbox (Phase 1).
//
// Drafts waiting for approval, approved rows waiting for the delivery
// run, and the send log. Broker-only; an admin (no broker row) sees
// the access-denied state. NOTHING on this page sends a message: the
// Approve button marks a draft 'approved' and the delivery script
// (mortgage_message_delivery.py) is the only sender. A draft that is
// not approved can never go out.
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createServerClient } from '@supabase/ssr';
import {
  getBrokerForUser,
  isFindleAdmin,
  listMortgageClients,
} from '../../../lib/mortgage-crm';
import {
  getBrokerSettings,
  listOutbox,
  listSendLog,
} from '../../../lib/mortgage-messages';
import { EmptyState, NovaButton } from '../../components/nova-kit/NovaKit';
import { BookingLinkForm, MessageCard, ReviewLinkForm } from '../messages-ui';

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

export default async function MortgageOutboxPage() {
  const supabase = await serverSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/sign-in?next=/mortgage/outbox');

  const broker = await getBrokerForUser(user.id);
  const admin = broker ? false : await isFindleAdmin(user.id);
  if (!broker) {
    return (
      <main className="nova-content">
        <div style={{ maxWidth: 640, paddingTop: 60 }}>
          <EmptyState
            title="The Outbox is broker-only"
            description={
              admin
                ? 'Findle admins see pipeline counts only — messages belong to the broker.'
                : 'This workspace is for mortgage brokers on Findle. If you should have access, ask Sam to set it up.'
            }
            action={<NovaButton href="/mortgage">Back to dashboard</NovaButton>}
          />
        </div>
      </main>
    );
  }

  const [outbox, sendLog, clients, settings] = await Promise.all([
    listOutbox(broker.brokerId),
    listSendLog(broker.brokerId),
    listMortgageClients(broker.brokerId),
    getBrokerSettings(broker.brokerId),
  ]);
  const nameById = new Map<string, string>();
  for (const c of clients) {
    nameById.set(c.id, [c.firstName, c.lastName].filter(Boolean).join(' ') || '(No name recorded)');
  }
  const drafts = outbox.filter((m) => m.status === 'draft');
  const approved = outbox.filter((m) => m.status === 'approved');

  return (
    <main className="nova-content">
      <div className="nova-page-head">
        <div>
          <h1 className="nova-page-title">Outbox</h1>
          <p className="nova-page-sub">
            {drafts.length === 0 && approved.length === 0
              ? 'No messages waiting.'
              : `${drafts.length} draft${drafts.length === 1 ? '' : 's'} waiting for approval · ${approved.length} approved, waiting for the delivery run.`}
          </p>
        </div>
      </div>

      <section className="nova-card" style={{ padding: 20, marginBottom: 16 }}>
        <h2 className="nova-card__title" style={{ marginBottom: 4 }}>Booking link</h2>
        <p className="nova-card__sub" style={{ marginBottom: 12 }}>
          Your Calendly link goes into follow-up drafts so leads can book straight in.
          {settings.bookingUrl ? (
            <>
              {' '}Current link: <Link href={settings.bookingUrl} style={{ color: '#2563eb' }}>{settings.bookingUrl}</Link>
            </>
          ) : (
            ' No link set yet — drafts go out without one.'
          )}
        </p>
        <BookingLinkForm initialUrl={settings.bookingUrl} />
      </section>

      <section className="nova-card" style={{ padding: 20, marginBottom: 16 }}>
        <h2 className="nova-card__title" style={{ marginBottom: 4 }}>Google review link</h2>
        <p className="nova-card__sub" style={{ marginBottom: 12 }}>
          Your Google Business Profile review link goes into the review ask sent 7 days after a file funds.
          No link set yet — review drafts are held until you paste it. Never link anywhere else.
        </p>
        <ReviewLinkForm />
      </section>

      <section className="nova-card" style={{ padding: 20, marginBottom: 16 }}>
        <h2 className="nova-card__title" style={{ marginBottom: 4 }}>Waiting for approval · {drafts.length}</h2>
        <p className="nova-card__sub" style={{ marginBottom: 12 }}>
          Approve the exact text and the delivery run sends it. Nothing sends itself, and a draft that is not approved can never go out.
        </p>
        {drafts.length === 0 ? (
          <EmptyState
            title="No drafts waiting"
            description="Drafts appear here when you generate one from a client file — first reply, qualification follow-up, renewal check-in, or the reactivation template."
            action={<NovaButton href="/mortgage/clients">Go to clients</NovaButton>}
          />
        ) : (
          <ul className="nova-list">
            {drafts.map((m) => (
              <MessageCard key={m.id} message={m} clientId={m.clientId} clientName={nameById.get(m.clientId)} />
            ))}
          </ul>
        )}
      </section>

      <section className="nova-card" style={{ padding: 20, marginBottom: 16 }}>
        <h2 className="nova-card__title" style={{ marginBottom: 4 }}>Approved — waiting for delivery · {approved.length}</h2>
        <p className="nova-card__sub" style={{ marginBottom: 12 }}>
          Approved messages go out on the next delivery run (mortgage_message_delivery.py). The run sends approved rows only — it never sends a draft.
        </p>
        {approved.length === 0 ? (
          <p style={{ fontSize: 13, color: '#64748b' }}>Nothing approved yet.</p>
        ) : (
          <ul className="nova-list">
            {approved.map((m) => (
              <MessageCard key={m.id} message={m} clientId={m.clientId} clientName={nameById.get(m.clientId)} />
            ))}
          </ul>
        )}
      </section>

      <section className="nova-card" style={{ padding: 20 }}>
        <h2 className="nova-card__title" style={{ marginBottom: 4 }}>Send log · {sendLog.length}</h2>
        <p className="nova-card__sub" style={{ marginBottom: 12 }}>
          Every send and every failed send, newest first.
        </p>
        {sendLog.length === 0 ? (
          <p style={{ fontSize: 13, color: '#64748b' }}>Nothing sent yet.</p>
        ) : (
          <ul className="nova-list">
            {sendLog.map((m) => (
              <MessageCard key={m.id} message={m} clientId={m.clientId} clientName={nameById.get(m.clientId)} />
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
