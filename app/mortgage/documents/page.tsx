// app/mortgage/documents/page.tsx — vault overview: all documents
// across the broker's clients, grouped by the 3 checklist categories,
// with per-category completion. Each row links to its client file.
// Broker-only; an admin (no broker row) sees the access-denied state.
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createServerClient } from '@supabase/ssr';
import {
  getBrokerForUser,
  getMortgageClient,
  isFindleAdmin,
  listMortgageClients,
} from '../../../lib/mortgage-crm';
import { documentChecklist } from '../../../lib/mortgage-documents';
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

export default async function MortgageDocumentsPage() {
  const supabase = await serverSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/sign-in?next=/mortgage/documents');

  const broker = await getBrokerForUser(user.id);
  const admin = broker ? false : await isFindleAdmin(user.id);
  if (!broker) {
    return (
      <main className="nova-content">
        <div style={{ maxWidth: 640, paddingTop: 60 }}>
          <EmptyState
            title="The document vault is broker-only"
            description={
              admin
                ? 'Findle admins see pipeline counts only — documents belong to the broker.'
                : 'This workspace is for mortgage brokers on Findle. If you should have access, ask Sam to set it up.'
            }
            action={<NovaButton href="/mortgage">Back to dashboard</NovaButton>}
          />
        </div>
      </main>
    );
  }

  const clients = await listMortgageClients(broker.brokerId);
  // One detail read per client (documents only are used here).
  const details = await Promise.all(clients.map((c) => getMortgageClient(broker.brokerId, c.id)));
  const nameById = new Map(clients.map((c) => [c.id, [c.firstName, c.lastName].filter(Boolean).join(' ') || '(No name recorded)']));
  const selfEmployedById = new Map(clients.map((c) => [c.id, c.isSelfEmployed]));

  const checklist = documentChecklist();
  const allDocs = details.flatMap((d) => (d ? d.documents : []));

  const perCategory = checklist.map((cat) => {
    const rows = allDocs.filter((d) => d.category === cat.key);
    // Completion: distinct checklist keys covered, over the keys that
    // apply across all clients (self-employed keys only when a client
    // is self-employed).
    const applicableKeys = new Set<string>();
    for (const c of clients) {
      for (const item of cat.items) {
        if (!item.selfEmployedOnly || selfEmployedById.get(c.id)) applicableKeys.add(item.key);
      }
    }
    const coveredKeys = new Set(rows.map((d) => d.checklistKey));
    const verified = rows.filter((d) => d.status === 'verified').length;
    const unreadable = rows.filter((d) => d.status === 'uploaded' && !d.extractedText).length;
    return {
      key: cat.key,
      title: cat.title,
      total: applicableKeys.size,
      covered: [...coveredKeys].filter((k) => applicableKeys.has(k)).length,
      files: rows.length,
      verified,
      unreadable,
      rows,
    };
  });
  const totalCovered = perCategory.reduce((s, c) => s + c.covered, 0);
  const totalKeys = perCategory.reduce((s, c) => s + c.total, 0);

  return (
    <main className="nova-content">
      <div className="nova-page-head">
        <div>
          <h1 className="nova-page-title">Documents</h1>
          <p className="nova-page-sub">
            {allDocs.length === 0
              ? 'No documents uploaded yet.'
              : `${allDocs.length} file${allDocs.length === 1 ? '' : 's'} across ${clients.length} client file${clients.length === 1 ? '' : 's'} · ${totalCovered} of ${totalKeys} checklist items covered.`}
          </p>
        </div>
      </div>

      <div className="nova-kpi-grid" style={{ marginBottom: 20 }}>
        <KpiCard label="Files" value={allDocs.length} />
        <KpiCard label="Verified" value={allDocs.filter((d) => d.status === 'verified').length} />
        <KpiCard label="Checklist covered" value={`${totalCovered}/${totalKeys}`} />
        <KpiCard
          label="Need a clearer copy"
          value={allDocs.filter((d) => d.status === 'uploaded' && !d.extractedText).length}
        />
      </div>

      {allDocs.length === 0 ? (
        <EmptyState
          title="No documents yet"
          description="Upload files from a client file's Documents tab — each upload is filed against the checklist item it belongs to."
          action={<NovaButton href="/mortgage/clients">Go to clients</NovaButton>}
        />
      ) : (
        perCategory.map((cat) => (
          <section key={cat.key} className="nova-card" style={{ padding: 20, marginBottom: 16 }}>
            <div className="nova-card__head">
              <div>
                <h2 className="nova-card__title">{cat.title}</h2>
                <p className="nova-card__sub">
                  {cat.covered} of {cat.total} checklist items covered · {cat.files} file{cat.files === 1 ? '' : 's'} ·{' '}
                  {cat.verified} verified
                  {cat.unreadable > 0 ? ` · ${cat.unreadable} need${cat.unreadable === 1 ? 's' : ''} a clearer copy` : ''}
                </p>
              </div>
            </div>
            <ul className="nova-list">
              {cat.rows.map((d) => (
                <li key={d.id} className="nova-list__item">
                  <div className="nova-list__body">
                    <div className="nova-list__title">
                      <Link href={`/mortgage/clients/${d.clientId}?tab=documents`}>
                        {d.fileName ?? 'Unnamed file'}
                      </Link>
                    </div>
                    <div className="nova-list__sub">
                      {nameById.get(d.clientId) ?? 'Unknown client'} ·{' '}
                      {checklist
                        .find((c) => c.key === cat.key)
                        ?.items.find((i) => i.key === d.checklistKey)?.label ?? d.checklistKey}{' '}
                      · {formatDay(d.createdAt)}
                      {d.status === 'uploaded' && !d.extractedText ? ' · couldn’t read — ask for a clearer copy' : ''}
                    </div>
                  </div>
                  <span
                    style={{
                      display: 'inline-block',
                      padding: '2px 10px',
                      borderRadius: 999,
                      fontSize: 12,
                      fontWeight: 700,
                      background: d.status === 'verified' ? '#dcfce7' : '#dbeafe',
                      color: d.status === 'verified' ? '#166534' : '#1d4ed8',
                    }}
                  >
                    {d.status === 'verified' ? 'Verified' : 'Uploaded'}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </main>
  );
}
