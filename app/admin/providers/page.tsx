// Findle Experts — Provider side, Phase 3 (2026-11-25, design §4.4, Flow D).
// /admin/providers — admin verification of provider applications.
// Admin-only (proxy.ts gates /admin/* on a session cookie; this page
// also checks app_metadata.role === 'admin' like the other admin
// pages). Verify publishes a pending profile (or re-publishes a
// suspended one after complaints are resolved); the server refuses
// to verify a regulated provider without a licence number. Reject
// deletes a pending application. Resolving a complaint never
// re-publishes a listing on its own.
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, isAdmin } from '../../../lib/supabase';
import { providerCategoryNeedsLicence } from '../../../lib/providers';

type PendingProfile = {
  id: string;
  business_name: string;
  category: string;
  service_area: string | null;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  licence_number: string | null;
  licence_regulator: string | null;
  status: string;
  created_at: string;
};

type OpenComplaint = {
  id: string;
  provider_id: string;
  client_name: string;
  client_email: string;
  body: string;
  status: string;
  created_at: string;
};

const btnCls = 'rounded-xl bg-[#42E5F7] px-4 py-2 text-[14px] font-bold text-[#060D36]';

export default function AdminProvidersPage() {
  const router = useRouter();
  const [profiles, setProfiles] = useState<PendingProfile[]>([]);
  const [complaints, setComplaints] = useState<OpenComplaint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error('Not signed in.');
    const res = await fetch('/api/admin/providers', {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    const json = (await res.json()) as { error?: string; profiles?: PendingProfile[]; complaints?: OpenComplaint[] };
    if (!res.ok) throw new Error(json.error || 'Could not load provider applications.');
    setProfiles(json.profiles || []);
    setComplaints(json.complaints || []);
  }, []);

  useEffect(() => {
    async function init() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user || !isAdmin(user)) {
          router.push('/admin/login?next=' + encodeURIComponent(window.location.pathname + window.location.search));
          return;
        }
        await load();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load provider applications.');
      } finally {
        setLoading(false);
      }
    }
    init().catch(() => undefined);
  }, [load, router]);

  async function act(profile: PendingProfile, action: 'verify' | 'reject') {
    setNotice(null);
    setError('');
    setBusyId(profile.id);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error('Not signed in.');
      const res = await fetch('/api/admin/providers', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerId: profile.id, action }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Request failed.');
      setNotice(
        action === 'verify'
          ? `${profile.business_name} is now verified and listed.`
          : `The application from ${profile.business_name} was rejected and removed.`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function resolveComplaint(complaint: OpenComplaint) {
    setNotice(null);
    setError('');
    setBusyId(complaint.id);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error('Not signed in.');
      const res = await fetch('/api/admin/providers', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ complaintId: complaint.id, action: 'resolve-complaint' }),
      });
      const json = (await res.json()) as { error?: string; note?: string };
      if (!res.ok) throw new Error(json.error || 'Request failed.');
      setNotice(json.note || 'Complaint resolved.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8 text-white">
        <h1 className="text-[26px] font-bold">Provider applications</h1>
        <p className="mt-2 text-white/70">Loading…</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 text-white">
      <h1 className="text-[26px] font-bold">Provider applications</h1>
      <p className="mt-1 text-[14px] text-white/70">
        Pending applications and suspended listings. Verify to publish a listing; reject to remove a pending
        application. A regulated provider (mortgage, legal, insurance) cannot be verified without a licence
        number — the server refuses it.
      </p>
      {notice ? <p className="mt-4 rounded-lg bg-[#42E5F7]/10 px-4 py-3 text-[14px] text-[#42E5F7]">{notice}</p> : null}
      {error ? <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p> : null}

      <h2 className="mt-6 text-[18px] font-bold">Applications &amp; suspended listings</h2>
      {profiles.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5 text-[15px] text-white/85">
          No pending applications or suspended listings.
        </p>
      ) : (
        <ul className="mt-3 space-y-3">
          {profiles.map((p) => {
            const regulated = providerCategoryNeedsLicence(p.category);
            const licenceMissing = regulated && !p.licence_number?.trim();
            return (
              <li key={p.id} className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
                <p className="text-[16px] font-semibold">
                  {p.business_name} <span className="text-white/60">({p.category} · {p.status})</span>
                </p>
                <p className="mt-1 text-[13px] text-white/60">
                  {p.service_area || 'No service area'}
                  {p.contact_name ? ` · ${p.contact_name}` : ''}
                  {p.phone ? ` · ${p.phone}` : ''} {p.email ? ` · ${p.email}` : ''} · Applied{' '}
                  {new Date(p.created_at).toLocaleDateString('en-CA')}
                </p>
                {p.website ? <p className="mt-1 text-[14px] text-white/70">{p.website}</p> : null}
                {regulated ? (
                  <p className="mt-1 text-[14px] text-white/85">
                    Licence: {p.licence_number || 'MISSING'}
                    {p.licence_regulator ? ` (${p.licence_regulator})` : ''}
                  </p>
                ) : null}
                {licenceMissing ? (
                  <p className="mt-1 text-[14px] text-red-300">
                    Licence number missing — verify will be refused until it is supplied.
                  </p>
                ) : null}
                <div className="mt-3 flex gap-2">
                  <button type="button" disabled={busyId === p.id} onClick={() => act(p, 'verify')} className={btnCls}>
                    Verify &amp; publish
                  </button>
                  {p.status === 'pending' ? (
                    <button
                      type="button"
                      disabled={busyId === p.id}
                      onClick={() => act(p, 'reject')}
                      className="rounded-xl border border-red-400 px-4 py-2 text-[14px] font-bold text-red-300"
                    >
                      Reject
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <h2 className="mt-8 text-[18px] font-bold">Open complaints</h2>
      <p className="mt-1 text-[14px] text-white/70">
        Resolving a complaint does not re-publish the listing — verify the profile again above once it is
        resolved. The provider sees the complaint status only, never the complainant details below.
      </p>
      {complaints.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5 text-[15px] text-white/85">
          No open complaints.
        </p>
      ) : (
        <ul className="mt-3 space-y-3">
          {complaints.map((c) => (
            <li key={c.id} className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
              <p className="text-[15px] font-semibold">
                Complaint against{' '}
                {profiles.find((p) => p.id === c.provider_id)?.business_name || c.provider_id}
              </p>
              <p className="mt-1 text-[13px] text-white/60">
                From {c.client_name} ({c.client_email}) · {new Date(c.created_at).toLocaleDateString('en-CA')}
              </p>
              <p className="mt-2 text-[14px] text-white/85">{c.body}</p>
              <button
                type="button"
                disabled={busyId === c.id}
                onClick={() => resolveComplaint(c)}
                className={`${btnCls} mt-3`}
              >
                Mark resolved
              </button>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
