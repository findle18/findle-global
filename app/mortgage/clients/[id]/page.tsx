// app/mortgage/clients/[id]/page.tsx — the client file (Nova
// single-record layout). Broker-only; an admin (no broker row) sees the
// access-denied state, never file contents. Tabs via ?tab=
// (timeline | tasks | documents | score | plan).
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createServerClient } from '@supabase/ssr';
import {
  getBrokerForUser,
  getMortgageClient,
  isFindleAdmin,
} from '../../../../lib/mortgage-crm';
import {
  EMPLOYMENT_TYPE_LABELS,
  PROPERTY_TYPE_LABELS,
  getMortgageIntakeStatus,
  intakeTokenState,
} from '../../../../lib/mortgage-intake';
import { qualifyScore } from '../../../../lib/mortgage-score';
import { applicableChecklist, checklistProgress } from '../../../../lib/mortgage-documents';
import {
  getMortgageThread,
  listMessagesForClient,
  threadWindowOpen,
} from '../../../../lib/mortgage-messages';
import { createFinancePlan, getFinancePlan, getFinancePlans, updateFinancePlan } from '../../../../lib/finance-store';
import { EmptyState, NovaButton, ScoreGauge } from '../../../components/nova-kit/NovaKit';
import DocumentVault from '../../documents/vault';
import { DraftGenerator, MessageCard, MessageComposer } from '../../messages-ui';
import { DetailsEditor, CommissionSection, NoteComposer, PlanTab, ShareIntakeLink, StageStrip, TaskForm, TaskRow } from './client-file';
import type { DetailsValues } from './client-file';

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

function employmentLabel(v: string | null): string {
  if (!v) return '—';
  return (EMPLOYMENT_TYPE_LABELS as Record<string, string>)[v] ?? titleCase(v);
}

function propertyTypeLabel(v: string | null): string {
  if (!v) return '—';
  return (PROPERTY_TYPE_LABELS as Record<string, string>)[v] ?? titleCase(v);
}

function formatDay(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (!y || !m || !d) return iso.slice(0, 10);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

function formatMoney(cents: number | null): string {
  if (cents === null || cents === undefined) return '—';
  return `$${Math.round(cents / 100).toLocaleString('en-CA')}`;
}

function formatRate(bps: number | null): string {
  if (bps === null || bps === undefined) return '—';
  return `${(bps / 100).toFixed(2)}%`;
}

function waDigits(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 10 ? digits : null;
}

const TABS = [
  { key: 'timeline', label: 'Timeline' },
  { key: 'tasks', label: 'Tasks & Appointments' },
  { key: 'messages', label: 'Messages' },
  { key: 'documents', label: 'Documents' },
  { key: 'score', label: 'Score' },
  { key: 'plan', label: 'Plan' },
] as const;

/* ------------------------------------------------------- plan actions */

async function createPlanForClient(
  clientId: string,
): Promise<{ ok: boolean; error?: string; planId?: string }> {
  'use server';
  const supabase = await serverSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Sign in as a mortgage broker.' };
  const broker = await getBrokerForUser(user.id);
  if (!broker) return { ok: false, error: 'Sign in as a mortgage broker.' };
  const client = await getMortgageClient(broker.brokerId, clientId);
  if (!client) return { ok: false, error: 'Client file not found.' };
  try {
    const { plan } = await createFinancePlan(user.id, {
      name: `${fullName(client.firstName, client.lastName)} — mortgage plan`,
      inputs: {
        mortgageClientId: client.id,
        clientName: fullName(client.firstName, client.lastName),
        source: 'mortgage-crm',
        propertyPriceCents: client.propertyPriceCents ?? 0,
        downPaymentCents: client.downPaymentCents ?? 0,
        contractRateBps: client.contractRateBps ?? 0,
        amortizationYears: client.amortizationYears ?? 25,
        annualIncomeCents: client.annualIncomeCents ?? 0,
        monthlyDebtsCents: client.monthlyDebtsCents ?? 0,
      },
    });
    return { ok: true, planId: plan.id };
  } catch {
    return { ok: false, error: 'Could not create the plan.' };
  }
}

async function linkPlanToClient(
  clientId: string,
  planId: string,
): Promise<{ ok: boolean; error?: string }> {
  'use server';
  const supabase = await serverSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Sign in as a mortgage broker.' };
  const broker = await getBrokerForUser(user.id);
  if (!broker) return { ok: false, error: 'Sign in as a mortgage broker.' };
  const client = await getMortgageClient(broker.brokerId, clientId);
  if (!client) return { ok: false, error: 'Client file not found.' };
  const plan = await getFinancePlan(user.id, planId);
  if (!plan) return { ok: false, error: 'Plan not found.' };
  const updated = await updateFinancePlan(user.id, planId, {
    inputs: {
      ...plan.inputs,
      mortgageClientId: client.id,
      clientName: fullName(client.firstName, client.lastName),
      source: 'mortgage-crm',
    },
  });
  if (!updated) return { ok: false, error: 'Could not link the plan.' };
  return { ok: true };
}

/* -------------------------------------------------------------- page */

export default async function MortgageClientFilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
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
                ? 'Findle admins see pipeline counts only — client files belong to the broker.'
                : 'This workspace is for mortgage brokers on Findle. If you should have access, ask Sam to set it up.'
            }
            action={<NovaButton href="/mortgage">Back to dashboard</NovaButton>}
          />
        </div>
      </main>
    );
  }

  const { id } = await params;
  const sp = await searchParams;
  const tab = TABS.some((t) => t.key === sp.tab) ? (sp.tab as (typeof TABS)[number]['key']) : 'timeline';

  const client = await getMortgageClient(broker.brokerId, id);
  if (!client) {
    return (
      <main className="nova-content">
        <EmptyState
          title="Client file not found"
          description="It may have been removed, or it belongs to another broker."
          action={<NovaButton href="/mortgage/clients">Back to clients</NovaButton>}
        />
      </main>
    );
  }

  const intake = await getMortgageIntakeStatus(broker.brokerId, id);
  const [fileMessages, thread] = await Promise.all([
    listMessagesForClient(broker.brokerId, id),
    getMortgageThread(broker.brokerId, id),
  ]);
  const windowOpen = threadWindowOpen(thread.messages);
  const openDrafts = fileMessages.filter((m) => m.status === 'draft' || m.status === 'approved');

  const name = fullName(client.firstName, client.lastName);
  const progress = checklistProgress(client.documents, client.isSelfEmployed);
  const openTasks = client.tasks.filter((t) => !t.done);
  const doneTasks = client.tasks.filter((t) => t.done);

  // Rail score: ONLY from a saved instant-score run (full inputs,
  // including heat and property tax, entered on /mortgage/score).
  // Without a saved run there is no gauge number to show — the stored
  // file figures alone (no heat, no tax) cannot produce one, and a
  // verdict-lookup number would be invented. Estimate only.
  const savedResult = client.scoreJson.result as
    | { verdict?: string; gauge?: number; gds?: number | null; tds?: number | null }
    | undefined;
  const hasSavedScore = typeof savedResult?.gauge === 'number';
  const gaugeValue = hasSavedScore ? (savedResult as { gauge: number }).gauge : 0;
  const gaugeLabel = hasSavedScore
    ? titleCase((savedResult as { verdict?: string }).verdict ?? '')
    : 'No score yet';

  // Live notes for the Score tab from the stored figures (heat/tax not
  // stored on the file, so the notes say GDS/TDS are unavailable until
  // the full form is run). Estimate only — never a gauge.
  const live = qualifyScore({
    priceCents: client.propertyPriceCents ?? 0,
    downPaymentCents: client.downPaymentCents ?? 0,
    contractRateBps: client.contractRateBps ?? 0,
    amortizationYears: client.amortizationYears ?? 25,
    annualIncomeCents: client.annualIncomeCents ?? 0,
    monthlyDebtsCents: client.monthlyDebtsCents ?? 0,
    propertyTaxMonthlyCents: 0,
    heatMonthlyCents: null,
    eligible30yrSurcharge: client.isFirstTimeBuyer && client.amortizationYears === 30,
  });

  const plans = await getFinancePlans(user.id);
  const linkedPlan = plans.find((p) => (p.inputs as Record<string, unknown>).mortgageClientId === client.id) ?? null;
  const otherPlans = plans.filter((p) => p.id !== linkedPlan?.id);

  const detailsInitial: DetailsValues = {
    firstName: client.firstName ?? '',
    lastName: client.lastName ?? '',
    email: client.email ?? '',
    phone: client.phone ?? '',
    source: client.source ?? '',
    address: client.addressText ?? '',
    city: client.city ?? '',
    dateOfBirth: client.dateOfBirth ?? '',
    employmentType: client.employmentType ?? (client.isSelfEmployed ? 'self-employed' : ''),
    employer: client.employer ?? '',
    jobTitle: client.jobTitle ?? '',
    propertyType: client.propertyType ?? '',
    propertyPrice: client.propertyPriceCents !== null ? String(client.propertyPriceCents / 100) : '',
    downPayment: client.downPaymentCents !== null ? String(client.downPaymentCents / 100) : '',
    rate: client.contractRateBps !== null ? String(client.contractRateBps / 100) : '',
    amortization: client.amortizationYears !== null ? String(client.amortizationYears) : '',
    income: client.annualIncomeCents !== null ? String(client.annualIncomeCents / 100) : '',
    debts: client.monthlyDebtsCents !== null ? String(client.monthlyDebtsCents / 100) : '',
    closingDate: client.closingDate ?? '',
    rateHoldExpiry: client.rateHoldExpiry ?? '',
    renewalDate: client.renewalDate ?? '',
    mortgageTermYears: client.mortgageTermYears !== null ? String(client.mortgageTermYears) : '',
    lenderName: client.lenderName ?? '',
    fundedAt: client.fundedAt ?? '',
    reviewSkipped: client.reviewSkipped,
    marketingConsent: client.marketingConsent,
    firstTime: client.isFirstTimeBuyer,
    tags: client.tags.join(', '),
  };

  const wa = waDigits(client.phone);
  const tel = client.phone ? `tel:${client.phone.replace(/[^+\d]/g, '')}` : null;

  return (
    <main className="nova-content">
      <div className="nova-page-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span className="nova-avatar" style={{ width: 48, height: 48, fontSize: 18 }} aria-hidden="true">
            {initials(client.firstName, client.lastName)}
          </span>
          <div>
            <h1 className="nova-page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {name}
            </h1>
            <p className="nova-page-sub">
              Added on {formatDay(client.createdAt)} · {titleCase(client.stage)}
              {client.source ? ` · ${client.source}` : ''}
            </p>
          </div>
        </div>
        <div className="nova-page-actions" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {tel ? <NovaButton variant="secondary" href={tel}>Call</NovaButton> : null}
          {client.phone ? <NovaButton variant="secondary" href={`sms:${client.phone.replace(/[^+\d]/g, '')}`}>Text</NovaButton> : null}
          {client.email ? <NovaButton variant="secondary" href={`mailto:${client.email}`}>Email</NovaButton> : null}
          {wa ? <NovaButton href={`https://wa.me/${wa}`}>WhatsApp</NovaButton> : null}
        </div>
      </div>

      <section className="nova-card" style={{ padding: 16, marginBottom: 16 }}>
        <StageStrip clientId={client.id} stage={client.stage} />
      </section>

      <div className="nova-split">
        <div className="nova-split__main">
          <div
            style={{
              display: 'flex',
              gap: 4,
              background: '#e8eefc',
              borderRadius: 10,
              padding: 4,
              marginBottom: 16,
              flexWrap: 'wrap',
            }}
            role="tablist"
            aria-label="Client file tabs"
          >
            {TABS.map((t) => (
              <Link
                key={t.key}
                href={`/mortgage/clients/${client.id}?tab=${t.key}`}
                role="tab"
                aria-selected={tab === t.key}
                style={{
                  padding: '8px 14px',
                  borderRadius: 8,
                  fontSize: 13,
                  fontWeight: tab === t.key ? 700 : 500,
                  color: tab === t.key ? '#0f1e3d' : '#475569',
                  background: tab === t.key ? '#fff' : 'transparent',
                  boxShadow: tab === t.key ? '0 1px 3px rgba(15,30,61,0.12)' : 'none',
                }}
              >
                {t.label}
                {t.key === 'tasks' && openTasks.length > 0 ? ` (${openTasks.length})` : ''}
                {t.key === 'messages' && openDrafts.length > 0 ? ` (${openDrafts.length})` : ''}
                {t.key === 'documents' ? ` (${progress.uploaded}/${progress.total})` : ''}
              </Link>
            ))}
          </div>

          {tab === 'timeline' ? (
            <section className="nova-card" style={{ padding: 20 }}>
              <h2 className="nova-card__title">Timeline</h2>
              {client.notes.length === 0 ? (
                <EmptyState title="No notes yet" description="Add the first note below — calls, lender updates, next steps." />
              ) : (
                <ul className="nova-list">
                  {client.notes.map((n) => (
                    <li key={n.id} className="nova-list__item">
                      <div className="nova-list__body">
                        <div className="nova-list__title" style={{ whiteSpace: 'pre-wrap' }}>{n.body}</div>
                        <div className="nova-list__sub">{formatDay(n.createdAt)}</div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <NoteComposer clientId={client.id} />
            </section>
          ) : null}

          {tab === 'tasks' ? (
            <section className="nova-card" style={{ padding: 20 }}>
              <h2 className="nova-card__title">
                Tasks &amp; Appointments · {openTasks.length} open, {doneTasks.length} done
              </h2>
              {client.tasks.length === 0 ? (
                <EmptyState title="No tasks yet" description="Add the first task or appointment below." />
              ) : (
                <ul className="nova-list">
                  {client.tasks.map((t) => (
                    <TaskRow key={t.id} clientId={client.id} task={t} />
                  ))}
                </ul>
              )}
              <TaskForm clientId={client.id} />
            </section>
          ) : null}

          {tab === 'messages' ? (
            <>
              <section className="nova-card" style={{ padding: 20, marginBottom: 16 }}>
                <h2 className="nova-card__title">Message thread</h2>
                {!client.phone ? (
                  <p style={{ fontSize: 13, color: '#64748b' }}>
                    No phone number on file — add one in Details before messaging this client.
                  </p>
                ) : (
                  <p className="nova-card__sub" style={{ marginBottom: 12 }}>
                    {windowOpen
                      ? 'Free-form window is open — the client messaged within the last 24 hours, so approved text can go out as a normal message.'
                      : 'Outside the 24-hour window — free-form text cannot go out. Use the reactivation template, or wait for the client to message first.'}
                  </p>
                )}
                {thread.messages.length === 0 ? (
                  <EmptyState title="No messages yet" description="Replies the client sends will appear here, next to the messages you send them." />
                ) : (
                  <ul className="nova-list">
                    {thread.messages.slice(-50).map((m) => {
                      // Phase 2/3: the backend merges SMS rows into the
                      // thread with channel 'sms' | 'whatsapp' (contract).
                      // The cast reads it when present and falls back to
                      // WhatsApp until that merge lands — never crashes.
                      const threadChannel = (m as unknown as { channel?: string }).channel;
                      return (
                      <li key={m.id} className="nova-list__item">
                        <div className="nova-list__body">
                          <div className="nova-list__title" style={{ whiteSpace: 'pre-wrap' }}>
                            {m.body ?? `[${m.messageType}]`}
                          </div>
                          <div className="nova-list__sub">
                            {m.direction === 'in' ? 'Client' : 'Nidhi (Findle Finance)'} · {threadChannel === 'sms' ? 'SMS' : 'WhatsApp'} · {formatDay(m.at)}
                            {m.status ? ` · ${m.status}` : ''}
                          </div>
                        </div>
                      </li>
                      );
                    })}
                  </ul>
                )}
                {thread.messages.length > 50 ? (
                  <p style={{ fontSize: 12, color: '#64748b' }}>Showing the latest 50 messages.</p>
                ) : null}
              </section>

              <section className="nova-card" style={{ padding: 20, marginBottom: 16 }}>
                <h2 className="nova-card__title">Drafts &amp; approvals · {openDrafts.length} waiting</h2>
                <p className="nova-card__sub" style={{ marginBottom: 12 }}>
                  Draft a follow-up, approve the exact text, and the delivery run sends it. Nothing sends itself.
                </p>
                <DraftGenerator clientId={client.id} hasRenewalDate={!!client.renewalDate} />
                {openDrafts.length === 0 ? (
                  <p style={{ fontSize: 13, color: '#64748b', marginTop: 12 }}>No drafts waiting on this file.</p>
                ) : (
                  <ul className="nova-list" style={{ marginTop: 12 }}>
                    {openDrafts.map((m) => (
                      <MessageCard key={m.id} message={m} clientId={client.id} />
                    ))}
                  </ul>
                )}
                <MessageComposer clientId={client.id} />
              </section>

              <section className="nova-card" style={{ padding: 20 }}>
                <h2 className="nova-card__title">Send log for this file</h2>
                {fileMessages.filter((m) => m.status === 'sent' || m.status === 'failed').length === 0 ? (
                  <p style={{ fontSize: 13, color: '#64748b' }}>Nothing sent yet.</p>
                ) : (
                  <ul className="nova-list">
                    {fileMessages
                      .filter((m) => m.status === 'sent' || m.status === 'failed')
                      .map((m) => (
                        <MessageCard key={m.id} message={m} clientId={client.id} />
                      ))}
                  </ul>
                )}
              </section>
            </>
          ) : null}

          {tab === 'documents' ? (
            <DocumentVault
              clientId={client.id}
              clientName={name}
              checklist={applicableChecklist(client.isSelfEmployed)}
              documents={client.documents}
            />
          ) : null}

          {tab === 'score' ? (
            <section className="nova-card" style={{ padding: 20 }}>
              <h2 className="nova-card__title">Score — from this file&apos;s stored figures</h2>
              <p className="nova-card__sub" style={{ marginBottom: 12 }}>
                Estimate only — not an approval or a pre-approval. Heating was not entered on this file, so the
                GDS/TDS ratios need the instant-score form.
              </p>
              <dl style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, margin: 0, fontSize: 14 }}>
                <div><dt style={{ color: '#64748b', fontSize: 12 }}>Verdict</dt><dd style={{ margin: 0, fontWeight: 700 }}>{gaugeLabel}</dd></div>
                <div><dt style={{ color: '#64748b', fontSize: 12 }}>Minimum down payment</dt><dd style={{ margin: 0, fontWeight: 700 }}>{formatMoney(live.minDownPaymentCents)}</dd></div>
                <div><dt style={{ color: '#64748b', fontSize: 12 }}>Stress-test rate</dt><dd style={{ margin: 0, fontWeight: 700 }}>{(live.stressRateBps / 100).toFixed(2)}%</dd></div>
                <div><dt style={{ color: '#64748b', fontSize: 12 }}>CMHC premium</dt><dd style={{ margin: 0, fontWeight: 700 }}>{formatMoney(live.cmhcPremiumCents)}</dd></div>
                <div><dt style={{ color: '#64748b', fontSize: 12 }}>Monthly payment (contract rate)</dt><dd style={{ margin: 0, fontWeight: 700 }}>{formatMoney(live.monthlyPaymentCents)}</dd></div>
                <div><dt style={{ color: '#64748b', fontSize: 12 }}>Max mortgage (needs heat figure)</dt><dd style={{ margin: 0, fontWeight: 700 }}>{live.maxMortgageCents > 0 ? formatMoney(live.maxMortgageCents) : '—'}</dd></div>
              </dl>
              {savedResult?.gds !== undefined && savedResult.gds !== null ? (
                <p style={{ fontSize: 13, marginTop: 12 }}>
                  Last saved run — GDS {Number(savedResult.gds).toFixed(1)}% (limit 39%), TDS{' '}
                  {savedResult.tds !== null && savedResult.tds !== undefined ? `${Number(savedResult.tds).toFixed(1)}%` : '—'} (limit 44%).
                </p>
              ) : null}
              <ul style={{ fontSize: 13, color: '#475569', paddingLeft: 18, marginTop: 12 }}>
                {live.notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
              <div style={{ marginTop: 16 }}>
                <NovaButton href="/mortgage/score">Run the instant-score form</NovaButton>
              </div>
            </section>
          ) : null}

          {tab === 'plan' ? (
            <section className="nova-card" style={{ padding: 20 }}>
              <h2 className="nova-card__title" style={{ marginBottom: 12 }}>Finance plan</h2>
              <PlanTab
                clientId={client.id}
                clientName={name}
                linkedPlan={linkedPlan ? { id: linkedPlan.id, name: linkedPlan.name, createdAt: linkedPlan.created_at } : null}
                otherPlans={otherPlans.map((p) => ({ id: p.id, name: p.name, createdAt: p.created_at }))}
                createPlan={createPlanForClient}
                linkPlan={linkPlanToClient}
              />
            </section>
          ) : null}
        </div>

        <aside className="nova-split__aside" style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <section className="nova-card" style={{ padding: 20 }}>
            <h2 className="nova-card__title">Score</h2>
            {hasSavedScore ? (
              <>
                <ScoreGauge value={gaugeValue} label={gaugeLabel} sublabel="Estimate only — not an approval" />
                <p style={{ fontSize: 12, color: '#64748b', textAlign: 'center', margin: '8px 0 0' }}>
                  From the saved instant-score run. Run the{' '}
                  <Link href="/mortgage/score" style={{ color: '#2563eb' }}>instant-score form</Link> again
                  for an updated picture.
                </p>
              </>
            ) : (
              <EmptyState
                title="No score run yet"
                action={<NovaButton href="/mortgage/score">Run the instant-score form</NovaButton>}
              />
            )}
          </section>

          <section className="nova-card" style={{ padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <h2 className="nova-card__title" style={{ margin: 0 }}>Details</h2>
              <DetailsEditor clientId={client.id} initial={detailsInitial} />
            </div>
            <dl style={{ margin: 0, fontSize: 13 }}>
              {[
                ['Phone', client.phone ?? '—'],
                ['Email', client.email ?? '—'],
                ['Home address', client.addressText ?? '—'],
                ['City', client.city ?? '—'],
                ['Date of birth', client.dateOfBirth ? formatDay(client.dateOfBirth) : '—'],
                ['Employment type', employmentLabel(client.employmentType)],
                ['Employer', client.employer ?? '—'],
                ['Job title', client.jobTitle ?? '—'],
                ['Property type', propertyTypeLabel(client.propertyType)],
                ['Source', client.source ?? '—'],
                ['Stage', titleCase(client.stage)],
                ['First-time buyer', client.isFirstTimeBuyer ? 'Yes' : 'No'],
                ['Marketing consent', client.marketingConsent ? 'Yes' : 'No'],
                ['Tags', client.tags.length > 0 ? client.tags.join(', ') : '—'],
              ].map(([label, value]) => (
                <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '6px 0', borderTop: '1px solid #eef1f6' }}>
                  <dt style={{ color: '#64748b', textTransform: 'uppercase', fontSize: 11, letterSpacing: '0.04em' }}>{label}</dt>
                  <dd style={{ margin: 0, fontWeight: 600, color: '#0f1e3d', textAlign: 'right', wordBreak: 'break-word' }}>{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="nova-card" style={{ padding: 20 }}>
            <h2 className="nova-card__title" style={{ marginBottom: 8 }}>Client intake sheet</h2>
            <ShareIntakeLink
              clientId={client.id}
              initial={
                intake
                  ? {
                      state: intakeTokenState(intake),
                      token: intake.token,
                      expiresAt: intake.expiresAt,
                      submittedAt: intake.submittedAt,
                      createdAt: intake.createdAt,
                    }
                  : { state: 'none', token: null, expiresAt: null, submittedAt: null, createdAt: null }
              }
            />
          </section>

          <section className="nova-card" style={{ padding: 20 }}>
            <h2 className="nova-card__title" style={{ marginBottom: 8 }}>Property &amp; mortgage</h2>
            <dl style={{ margin: 0, fontSize: 13 }}>
              {[
                ['Property price', formatMoney(client.propertyPriceCents)],
                ['Down payment', formatMoney(client.downPaymentCents)],
                ['Contract rate', formatRate(client.contractRateBps)],
                ['Amortization', client.amortizationYears !== null ? `${client.amortizationYears} years` : '—'],
                ['Gross annual income', formatMoney(client.annualIncomeCents)],
                ['Monthly debts', formatMoney(client.monthlyDebtsCents)],
                ['Closing date', client.closingDate ? formatDay(client.closingDate) : '—'],
                ['Rate-hold expiry', client.rateHoldExpiry ? formatDay(client.rateHoldExpiry) : '—'],
                ['Renewal date', client.renewalDate ? formatDay(client.renewalDate) : '—'],
                ['Mortgage term', client.mortgageTermYears !== null ? `${client.mortgageTermYears} years` : '—'],
                ['Lender', client.lenderName ?? '—'],
                ['Funded date', client.fundedAt ? formatDay(client.fundedAt) : '—'],
                [
                  'Review status',
                  client.reviewSkipped
                    ? 'Skipped — no review ask for this file'
                    : client.reviewAskedAt
                      ? `Review asked ${formatDay(client.reviewAskedAt)}`
                      : 'Not asked yet',
                ],
              ].map(([label, value]) => (
                <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '6px 0', borderTop: '1px solid #eef1f6' }}>
                  <dt style={{ color: '#64748b', textTransform: 'uppercase', fontSize: 11, letterSpacing: '0.04em' }}>{label}</dt>
                  <dd style={{ margin: 0, fontWeight: 600, color: '#0f1e3d', textAlign: 'right' }}>{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="nova-card" style={{ padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <h2 className="nova-card__title" style={{ margin: 0 }}>Commission</h2>
              <Link href="/mortgage/commissions" style={{ color: '#2563eb', fontSize: 13, fontWeight: 700 }}>
                All commissions →
              </Link>
            </div>
            <CommissionSection
              clientId={client.id}
              commission={client.commissions[0] ?? null}
              commissionCount={client.commissions.length}
              defaultMortgageAmount={
                client.propertyPriceCents !== null && client.downPaymentCents !== null
                  ? String((client.propertyPriceCents - client.downPaymentCents) / 100)
                  : ''
              }
            />
          </section>

          <section className="nova-card" style={{ padding: 20 }}>
            <h2 className="nova-card__title" style={{ marginBottom: 8 }}>Tasks</h2>
            <p style={{ fontSize: 14, margin: '4px 0' }}>
              <strong>{openTasks.length}</strong> open · <strong>{doneTasks.length}</strong> done
            </p>
            <p style={{ fontSize: 13, color: '#64748b', margin: 0 }}>
              {openTasks.length === 0
                ? 'Nothing outstanding on this file.'
                : `Next: ${openTasks[0].title}${openTasks[0].dueDate ? ` — due ${openTasks[0].dueDate.slice(0, 10)}` : ''}.`}
            </p>
            <div style={{ marginTop: 12 }}>
              <Link href={`/mortgage/clients/${client.id}?tab=tasks`} style={{ color: '#2563eb', fontSize: 13, fontWeight: 700 }}>
                View tasks →
              </Link>
            </div>
          </section>

          <section className="nova-card" style={{ padding: 20 }}>
            <h2 className="nova-card__title" style={{ marginBottom: 8 }}>Document checklist</h2>
            <p style={{ fontSize: 14, margin: '4px 0' }}>
              <strong>{progress.uploaded}</strong> of {progress.total} items uploaded ·{' '}
              <strong>{progress.verified}</strong> verified
            </p>
            {progress.perCategory.map((c) => (
              <p key={c.key} style={{ fontSize: 13, color: '#475569', margin: '6px 0' }}>
                {c.title}: {c.uploaded}/{c.total} uploaded
              </p>
            ))}
            <div style={{ marginTop: 12 }}>
              <Link href={`/mortgage/clients/${client.id}?tab=documents`} style={{ color: '#2563eb', fontSize: 13, fontWeight: 700 }}>
                Open the vault →
              </Link>
            </div>
          </section>
        </aside>
      </div>
    </main>
  );
}
