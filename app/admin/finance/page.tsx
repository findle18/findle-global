// app/admin/finance — Findle Finance admin overview.
//
// Admin gate follows app/admin/add-listing: the signed-in user must carry
// the admin role in app_metadata (user_metadata is user-editable and is
// never trusted — see lib/supabase.ts). Non-admins are sent to /admin/login.
//
// Data comes from /api/admin/finance (admin-only, service-role read):
// the finance tables are RLS own-rows, so an admin's browser client
// could never list other users' plans directly. This page renders NO
// financial values. Provider identity IS shown (public, verified facts
// from lib/finance-provider.ts) so admins can see who introductions go
// to and forward them.
//
// Delivery: an introduction request is 'received' when recorded. It
// becomes 'delivered' only when the provider has actually received it —
// via the Mark delivered action below (admin confirms after forwarding)
// or the future automated email job. The form never marks delivered.

'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, isAdmin } from '../../../lib/supabase';
import { PILOT_PROJECT_META, PILOT_COMPLETENESS } from '../../../lib/finance-pilot';
import { FINANCE_PROVIDER, providerSummary } from '../../../lib/finance-provider';
import { deliveryRetryState, deliveryTimeline } from '../../../lib/finance-conversion';

interface RecentPlan {
  id: string;
  owner_id: string;
  name: string;
  project_id: string | null;
  updated_at: string;
}

interface IntroRequest {
  id: string;
  owner_id: string;
  plan_id: string | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  recipient: string;
  service: string | null;
  property_type: string | null;
  status: string;
  submission_id: string;
  contact_consent: boolean | null;
  marketing_consent: boolean | null;
  consent_at: string | null;
  created_at: string;
  project_slug?: string | null;
  project_title?: string | null;
  source?: string | null;
  delivered_at?: string | null;
  delivery_error?: string | null;
  delivery_attempts?: number | null;
  last_delivery_attempt_at?: string | null;
  buyer_confirmation_status?: string | null;
  buyer_confirmation_at?: string | null;
  buyer_confirmation_error?: string | null;
}

interface AdminData {
  counts: { plans: number; introRequests: number };
  recentPlans: RecentPlan[];
  introRequests: IntroRequest[];
  pilotDepositPresence: { id: string; depositItems: number }[];
}

const PILOT_TITLES: Record<string, string> = Object.fromEntries(
  PILOT_PROJECT_META.map((p) => [p.id, `${p.title} (${p.city})`]),
);

export default function AdminFinancePage() {
  const router = useRouter();
  const [data, setData] = useState<AdminData | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [retryMsg, setRetryMsg] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.push('/admin/login?next=' + encodeURIComponent(window.location.pathname + window.location.search));
        return;
      }
      // Admin role lives in app_metadata only (P0-1); user_metadata is user-editable.
      if (!isAdmin(user)) {
        router.push('/admin/login?next=' + encodeURIComponent(window.location.pathname + window.location.search));
        return;
      }
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) {
        setErrorMsg('No active session — please sign in again.');
        return;
      }
      try {
        const res = await fetch('/api/admin/finance', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error || `Admin data load failed (${res.status}).`);
        }
        setData((await res.json()) as AdminData);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Admin data load failed.');
      }
    }
    load();
  }, [router]);

  const depositCount = (id: string) =>
    data?.pilotDepositPresence.find((p) => p.id === id)?.depositItems ?? 0;

  return (
    <div className="min-h-screen bg-[#030305] text-slate-100 font-mono selection:bg-purple-600">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <header className="mb-8 border-b border-slate-800/60 pb-6 flex items-center justify-between">
          <div>
            <span className="text-[10px] tracking-widest text-purple-400 font-bold uppercase">
              ADMIN_PANEL
            </span>
            <h1 className="text-2xl font-black text-white uppercase mt-1 tracking-wider">
              Findle Finance
            </h1>
            <p className="text-[11px] text-slate-500 mt-2">
              PILOT OVERVIEW — PLANS, ENQUIRIES &amp; COMPLETENESS
            </p>
          </div>
          <button
            type="button"
            onClick={() => router.push('/portal')}
            className="text-[10px] tracking-widest uppercase text-slate-500 hover:text-white transition-colors"
          >
            ← Back to Portal
          </button>
        </header>

        {/* (d) Introductions-enabled banner — provider configured */}
        <div className="mb-8 p-4 bg-emerald-950/40 border border-emerald-500/50 rounded-xl text-center">
          <p className="text-[12px] font-bold text-emerald-300 uppercase tracking-wide">
            Professional introductions ENABLED — {providerSummary()}
          </p>
          <p className="text-[11px] text-emerald-200/70 mt-1">
            Forward each new introduction to {FINANCE_PROVIDER.email} (
            {FINANCE_PROVIDER.phone}) and mark it delivered below — or rely on
            automated email delivery to the provider, which is LIVE (every 15
            minutes; a test send was delivered Nov 6, 11:44 AM). The manual
            &quot;Mark delivered&quot; button remains as the fallback when you
            forward one yourself. Nidhi&apos;s personal agent licence number is NOT
            on file; only the brokerage licence #10530 is shown anywhere.
          </p>
        </div>

        {(() => { const failed = (data?.introRequests || []).filter((r:any)=>r.status==='failed'); return failed.length ? (
          <div className="mb-6 p-4 bg-red-950/40 border border-red-500/60 rounded-xl text-center" role="alert">
            <p className="text-[13px] font-bold text-red-300 uppercase tracking-wide">Failed — needs forwarding: {failed.length} introduction(s)</p>
            <p className="text-[11px] text-red-200/80 mt-1">These did not reach the provider. Forward each one manually, then use Mark delivered on its row. Re-sending is Sam/Nidhi action — nothing auto-resends.</p>
          </div>) : null; })()}
        {retryMsg && (
          <div className="mb-6 p-3 bg-cyan-950/30 border border-cyan-500/30 rounded-xl text-[11px] text-cyan-200 text-center tracking-wide" role="status">
            {retryMsg}
          </div>
        )}
        {errorMsg && (
          <div className="mb-6 p-3 bg-red-950/30 border border-red-500/30 rounded-xl text-[11px] text-red-400 text-center tracking-wide uppercase">
            {errorMsg}
          </div>
        )}

        {!data && !errorMsg && (
          <div className="text-center text-slate-600 font-mono text-xs py-12">
            LOADING FINANCE DATA…
          </div>
        )}

        {data && (
          <div className="space-y-8">
            {/* (a) Pilot list with per-project completeness */}
            <section className="bg-slate-950 border border-slate-900 rounded-2xl p-6">
              <div className="text-[9px] tracking-widest text-slate-500 uppercase mb-4">
                PILOT PROJECTS — {PILOT_PROJECT_META.length} F02-VERIFIED
              </div>
              <div className="space-y-3">
                {PILOT_PROJECT_META.map((project) => {
                  const completeness = PILOT_COMPLETENESS[project.id];
                  const items = depositCount(project.id);
                  return (
                    <div
                      key={project.id}
                      className="border-b border-slate-800/60 pb-3 last:border-0 last:pb-0"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="text-sm font-bold text-white uppercase tracking-wide">
                          {project.title}
                        </div>
                        <span
                          className={`shrink-0 text-[10px] font-bold uppercase tracking-widest px-2 py-1 rounded-lg border ${
                            completeness?.hasDepositInfo
                              ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                              : 'bg-red-950/40 border-red-500/40 text-red-300'
                          }`}
                        >
                          {completeness?.hasDepositInfo
                            ? `Deposit on file (${items})`
                            : 'No deposit published'}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5 uppercase">
                        {project.city} · ID: {project.id.slice(0, 8)}
                      </div>
                      {completeness && (
                        <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
                          {completeness.note}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* (b) Finance plans — metadata only, never financial values */}
            <section className="bg-slate-950 border border-slate-900 rounded-2xl p-6">
              <div className="text-[9px] tracking-widest text-slate-500 uppercase mb-4">
                FINANCE PLANS — {data.counts.plans} TOTAL
              </div>
              {data.recentPlans.length === 0 ? (
                <div className="text-center text-slate-600 font-mono text-xs py-8">
                  NO FINANCE PLANS YET
                </div>
              ) : (
                <div className="space-y-3">
                  {data.recentPlans.map((plan) => (
                    <div
                      key={plan.id}
                      className="flex items-center justify-between bg-slate-900/40 border border-slate-800 rounded-xl px-5 py-4"
                    >
                      <div>
                        <div className="text-sm font-bold text-white tracking-wide">
                          {plan.name}
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                          {plan.project_id
                            ? PILOT_TITLES[plan.project_id] ?? `Project ${plan.project_id.slice(0, 8)}`
                            : 'No project linked'}
                          {' · '}Owner {plan.owner_id.slice(0, 8)}
                        </div>
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono text-right shrink-0 ml-4">
                        {new Date(plan.updated_at).toLocaleDateString('en-CA')}
                        <br />
                        {new Date(plan.updated_at).toLocaleTimeString('en-CA', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-[10px] text-slate-600 mt-4">
                Plan inputs, snapshots and checklists are never shown here —
                only id, owner, name, project and updated time.
              </p>
            </section>

            {/* (c) Intro requests with delivery status */}
            <section className="bg-slate-950 border border-slate-900 rounded-2xl p-6">
              <div className="text-[9px] tracking-widest text-slate-500 uppercase mb-4">
                INTRODUCTION REQUESTS — {data.counts.introRequests} TOTAL
              </div>
              {data.introRequests.length === 0 ? (
                <div className="text-center text-slate-600 font-mono text-xs py-8">
                  NO ENQUIRY REQUESTS YET
                </div>
              ) : (
                <div className="space-y-3">
                  {data.introRequests.map((req) => (
                    <div
                      key={req.id}
                      className="bg-slate-900/40 border border-slate-800 rounded-xl px-5 py-4"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="text-sm font-bold text-white tracking-wide">
                          {req.contact_name || 'No name given'}
                        </div>
                        <span
                          className={`shrink-0 text-[10px] font-bold uppercase tracking-widest px-2 py-1 rounded-lg border ${
                            req.status === 'delivered'
                              ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                              : req.status === 'failed'
                                ? 'bg-red-950/40 border-red-500/40 text-red-300'
                                : 'bg-slate-800 border-slate-600 text-slate-300'
                          }`}
                        >
                          {req.status}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1.5 space-y-0.5">
                        {req.contact_email && <div>Email: {req.contact_email}</div>}
                        {req.contact_phone && <div>Phone: {req.contact_phone}</div>}
                        <div className="text-slate-500">
                          Recipient: {req.recipient}
                          {req.service ? ` · Service: ${req.service}` : ''}
                          {req.property_type ? ` · Property: ${req.property_type}` : ''}
                          {' · '}Submitted{' '}
                          {new Date(req.created_at).toLocaleDateString('en-CA')}
                          {req.plan_id ? ` · Plan ${req.plan_id.slice(0, 8)}` : ''}
                        </div>
                        <div className="text-slate-500">
                          Consent: service={req.contact_consent ? 'yes' : 'no'} · marketing=
                          {req.marketing_consent ? 'yes' : 'no'}
                          {req.consent_at
                            ? ` · ${new Date(req.consent_at).toLocaleDateString('en-CA')} ${new Date(req.consent_at).toLocaleTimeString('en-CA', { hour: '2-digit', minute: '2-digit' })}`
                            : ' · no timestamp on file'}
                        </div>
                        {(req.project_title || req.source) && (
                          <div className="text-slate-500">
                            {req.project_title ? `Project: ${req.project_title}` : ''}
                            {req.source ? `${req.project_title ? ' · ' : ''}Source: ${req.source}` : ''}
                          </div>
                        )}
                        <div className="mt-2 border-t border-slate-800 pt-2">
                          <div className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Delivery timeline</div>
                          <ul className="mt-1 space-y-1">
                            {deliveryTimeline(req).map((item, i) => (
                              <li key={i}>
                                {item.label}
                                {item.at ? ` · ${new Date(item.at).toLocaleString('en-CA')}` : ''}
                                {item.detail ? <span className="block text-red-300">{item.detail}</span> : null}
                              </li>
                            ))}
                          </ul>
                        </div>
                        {req.status === 'failed' && (
                          <button
                            type="button"
                            onClick={async () => {
                              const state = deliveryRetryState(req);
                              let confirmUnknownChecked = false;
                              if (state.needsUnknownConfirmation) {
                                confirmUnknownChecked = window.confirm(
                                  'The previous send may have landed. Confirm you checked Sent before retrying to avoid a duplicate.',
                                );
                                if (!confirmUnknownChecked) return;
                              }
                              const { data: sessionData } = await supabase.auth.getSession();
                              const token = sessionData.session?.access_token;
                              const res = await fetch('/api/finance/intro-requests', {
                                method: 'PATCH',
                                headers: {
                                  'Content-Type': 'application/json',
                                  ...(token ? { Authorization: `Bearer ${token}` } : {}),
                                },
                                body: JSON.stringify({
                                  submissionId: req.submission_id,
                                  action: 'retry',
                                  confirmUnknownChecked,
                                }),
                              });
                              const body = await res.json().catch(() => ({}));
                              if (res.ok) {
                                setRetryMsg('Retry queued — the delivery job will send it once.');
                                setData((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        introRequests: prev.introRequests.map((r) =>
                                          r.id === req.id
                                            ? { ...r, status: 'received', delivery_error: null, delivery_attempts: body.delivery_attempts ?? r.delivery_attempts }
                                            : r,
                                        ),
                                      }
                                    : prev,
                                );
                              } else {
                                setRetryMsg(body.error || 'Retry could not be queued.');
                              }
                            }}
                            className="mt-2 text-[10px] font-bold uppercase tracking-widest px-3 py-1.5 rounded-lg border border-amber-500/40 text-amber-300 hover:bg-amber-950/60 transition-colors"
                          >
                            Retry delivery
                          </button>
                        )}
                        {req.status === 'received' && req.recipient === 'mortgage-alliance' && (
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await fetch('/api/finance/intro-requests', {
                                method: 'PATCH',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ submissionId: req.submission_id, status: 'delivered' }),
                              });
                              if (res.ok) {
                                setData((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        introRequests: prev.introRequests.map((r) =>
                                          r.id === req.id ? { ...r, status: 'delivered' } : r,
                                        ),
                                      }
                                    : prev,
                                );
                              }
                            }}
                            className="mt-2 text-[10px] font-bold uppercase tracking-widest px-3 py-1.5 rounded-lg border border-emerald-500/40 text-emerald-300 hover:bg-emerald-950/60 transition-colors"
                          >
                            Mark delivered — forwarded to Nidhi
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
