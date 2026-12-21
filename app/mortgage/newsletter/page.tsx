// app/mortgage/newsletter/page.tsx — the monthly newsletter (Phase 3,
// spec §6). Broker-only; an admin (no broker row) sees the
// access-denied state. Monthly at most, email only, one template with
// a real market note + one Findle launch. Every edition is a draft
// Nidhi approves before it sends; recipients only where
// marketing_consent = true; every edition carries an unsubscribe link
// (send script). NOTHING on this page sends an edition: Approve marks
// a draft 'approved' and the newsletter send script (backend agent)
// is the only sender.
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createServerClient } from '@supabase/ssr';
import { getBrokerForUser, isFindleAdmin } from '../../../lib/mortgage-crm';
import { listNewsletterEditions } from '../../../lib/mortgage-outreach';
import { EmptyState, NovaButton } from '../../components/nova-kit/NovaKit';
import { NewsletterDraftForm, NewsletterEditionCard } from './newsletter-ui';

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

export default async function MortgageNewsletterPage() {
  const supabase = await serverSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/sign-in?next=/mortgage/newsletter');

  const broker = await getBrokerForUser(user.id);
  const admin = broker ? false : await isFindleAdmin(user.id);
  if (!broker) {
    return (
      <main className="nova-content">
        <div style={{ maxWidth: 640, paddingTop: 60 }}>
          <EmptyState
            title="The newsletter is broker-only"
            description={
              admin
                ? 'Findle admins see pipeline counts only — newsletters belong to the broker.'
                : 'This workspace is for mortgage brokers on Findle. If you should have access, ask Sam to set it up.'
            }
            action={<NovaButton href="/mortgage">Back to dashboard</NovaButton>}
          />
        </div>
      </main>
    );
  }

  const editions = await listNewsletterEditions(broker.brokerId);
  const drafts = editions.filter((e) => e.status === 'draft');
  const approved = editions.filter((e) => e.status === 'approved');
  const sent = editions.filter((e) => e.status === 'sent');

  return (
    <main className="nova-content">
      <div className="nova-page-head">
        <div>
          <h1 className="nova-page-title">Newsletter</h1>
          <p className="nova-page-sub">
            Monthly at most, email only — one real market note + one Findle launch per edition.
            Every edition waits for your approval; nothing sends itself.
          </p>
        </div>
      </div>

      <section className="nova-card" style={{ padding: 20, marginBottom: 16 }}>
        <h2 className="nova-card__title" style={{ marginBottom: 4 }}>New draft edition</h2>
        <p className="nova-card__sub" style={{ marginBottom: 12 }}>
          Saved as a draft. Approve the exact text and the send run sends it to past clients who
          agreed to marketing messages — each edition carries an unsubscribe link.
        </p>
        <NewsletterDraftForm />
      </section>

      {editions.length === 0 ? (
        <section className="nova-card" style={{ padding: 20, marginBottom: 16 }}>
          <EmptyState
            title="No newsletter editions yet"
            description="Write the first draft above — a subject, a real market note, one Findle launch, and the body. It stays a draft until you approve it."
          />
        </section>
      ) : (
        <>
          <section className="nova-card" style={{ padding: 20, marginBottom: 16 }}>
            <h2 className="nova-card__title" style={{ marginBottom: 4 }}>Drafts · {drafts.length}</h2>
            {drafts.length === 0 ? (
              <p style={{ fontSize: 13, color: '#64748b' }}>No drafts waiting.</p>
            ) : (
              <ul className="nova-list">
                {drafts.map((e) => (
                  <NewsletterEditionCard key={e.id} edition={e} />
                ))}
              </ul>
            )}
          </section>

          <section className="nova-card" style={{ padding: 20, marginBottom: 16 }}>
            <h2 className="nova-card__title" style={{ marginBottom: 4 }}>Approved — waiting for the send run · {approved.length}</h2>
            {approved.length === 0 ? (
              <p style={{ fontSize: 13, color: '#64748b' }}>Nothing approved yet.</p>
            ) : (
              <ul className="nova-list">
                {approved.map((e) => (
                  <NewsletterEditionCard key={e.id} edition={e} />
                ))}
              </ul>
            )}
          </section>

          <section className="nova-card" style={{ padding: 20 }}>
            <h2 className="nova-card__title" style={{ marginBottom: 4 }}>Sent · {sent.length}</h2>
            {sent.length === 0 ? (
              <p style={{ fontSize: 13, color: '#64748b' }}>Nothing sent yet.</p>
            ) : (
              <ul className="nova-list">
                {sent.map((e) => (
                  <NewsletterEditionCard key={e.id} edition={e} />
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}
