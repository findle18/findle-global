// app/mortgage/nurture/page.tsx — the realtor nurture drip (Phase 3,
// spec §7). Broker-only; an admin (no broker row) sees the
// access-denied state. Audience: referring realtors (Sam's picks).
// Content: monthly value note — one rate move, one Findle launch for
// their buyers, one availability note. Same draft → approve → send
// gate as the newsletter; realtors opt in with explicit, timestamped
// consent. NOTHING on this page sends an edition: Approve marks a
// draft 'approved' and the nurture send script (backend agent) is
// the only sender.
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createServerClient } from '@supabase/ssr';
import { getBrokerForUser, isFindleAdmin } from '../../../lib/mortgage-crm';
import { listNurtureAudience, listNurtureEditions } from '../../../lib/mortgage-outreach';
import { EmptyState, NovaButton } from '../../components/nova-kit/NovaKit';
import {
  NurtureAudienceForm,
  NurtureAudienceRow,
  NurtureDraftForm,
  NurtureEditionCard,
} from './nurture-ui';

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

export default async function MortgageNurturePage() {
  const supabase = await serverSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/sign-in?next=/mortgage/nurture');

  const broker = await getBrokerForUser(user.id);
  const admin = broker ? false : await isFindleAdmin(user.id);
  if (!broker) {
    return (
      <main className="nova-content">
        <div style={{ maxWidth: 640, paddingTop: 60 }}>
          <EmptyState
            title="Realtor nurture is broker-only"
            description={
              admin
                ? 'Findle admins see pipeline counts only — nurture belongs to the broker.'
                : 'This workspace is for mortgage brokers on Findle. If you should have access, ask Sam to set it up.'
            }
            action={<NovaButton href="/mortgage">Back to dashboard</NovaButton>}
          />
        </div>
      </main>
    );
  }

  const [audience, editions] = await Promise.all([
    listNurtureAudience(broker.brokerId),
    listNurtureEditions(broker.brokerId),
  ]);
  const drafts = editions.filter((e) => e.status === 'draft');
  const approved = editions.filter((e) => e.status === 'approved');
  const sent = editions.filter((e) => e.status === 'sent');

  return (
    <main className="nova-content">
      <div className="nova-page-head">
        <div>
          <h1 className="nova-page-title">Realtor nurture</h1>
          <p className="nova-page-sub">
            A monthly value note to referring realtors — one rate move, one Findle launch, one
            availability note. Every edition waits for your approval; nothing sends itself.
          </p>
        </div>
      </div>

      <section className="nova-card" style={{ padding: 20, marginBottom: 16 }}>
        <h2 className="nova-card__title" style={{ marginBottom: 4 }}>Audience · {audience.length}</h2>
        <p className="nova-card__sub" style={{ marginBottom: 12 }}>
          Referring realtors, enrolled with their explicit consent. Sam&apos;s picks are still pending —
          the list starts empty.
        </p>
        {audience.length === 0 ? (
          <EmptyState
            title="No realtors enrolled yet — Sam's picks pending"
            description="Enrol a realtor below once Sam confirms the list. Each enrolment records their explicit marketing consent with today's date."
          />
        ) : (
          <ul className="nova-list" style={{ marginBottom: 12 }}>
            {audience.map((r) => (
              <NurtureAudienceRow key={r.id} realtor={r} />
            ))}
          </ul>
        )}
        <NurtureAudienceForm />
      </section>

      <section className="nova-card" style={{ padding: 20, marginBottom: 16 }}>
        <h2 className="nova-card__title" style={{ marginBottom: 4 }}>New draft edition</h2>
        <p className="nova-card__sub" style={{ marginBottom: 12 }}>
          Saved as a draft. Approve the exact text and the send run sends it to enrolled realtors only.
        </p>
        <NurtureDraftForm />
      </section>

      {editions.length === 0 ? (
        <section className="nova-card" style={{ padding: 20, marginBottom: 16 }}>
          <EmptyState
            title="No nurture editions yet"
            description="Write the first draft above — a subject and the monthly value note. It stays a draft until you approve it."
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
                  <NurtureEditionCard key={e.id} edition={e} />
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
                  <NurtureEditionCard key={e.id} edition={e} />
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
                  <NurtureEditionCard key={e.id} edition={e} />
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}
