// Findle Experts — Client app, Phase 1 (2026-11-25, design §4.2).
// /my/deal-file — My Deal File: the client mirror of Sam's Phase 0
// deal file, READ-ONLY except document uploads. Deposit schedule with
// Due / Amount / Paid so far (instalments summed in cents, compared to
// the agreement total — a mismatch warns, never silently fixes), key
// dates with countdowns, documents (theirs + shared by their agent),
// and a closing checklist derived from the file itself. Clients never
// see internal notes, other clients' data, or any agent-side data —
// the API returns a sanitized view (lib/client-deal-link.ts).
'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../lib/supabase';
import { countdownLabel, providerLabel } from '../../../lib/client-app';
import type { ProviderProfile } from '../../../lib/client-app';
import { formatMoney, torontoToday } from '../../../lib/deals';
import type { ClientDealFile, ClientDealView } from '../../../lib/client-deal-link';

/**
 * Moment placement (Provider side, Phase 3, design §4.4): movers shown
 * in the closing checklist, because that is when a buyer needs one.
 * Only published listings, featured first, each carrying its label —
 * a featured listing is advertising. The slot says plainly that
 * placement is a paid slot, not an endorsement.
 */
function ClosingProviders() {
  const [movers, setMovers] = useState<ProviderProfile[]>([]);
  useEffect(() => {
    let cancelled = false;
    async function fetchMovers() {
      try {
        const { data } = await supabase
          .from('provider_profiles')
          .select('*')
          .eq('category', 'Moving')
          .in('status', ['published', 'active'])
          .order('featured', { ascending: false })
          .order('business_name', { ascending: true })
          .limit(3);
        if (!cancelled) setMovers((data || []) as ProviderProfile[]);
      } catch {
        // Placement is non-essential: a failed fetch hides the slot.
      }
    }
    fetchMovers().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  if (movers.length === 0) return null;
  return (
    <section className="mt-4 rounded-xl border border-[#263C6D] bg-[#060D36] p-4">
      <h4 className="text-[15px] font-bold">Movers for your move</h4>
      <p className="mt-1 text-[13px] text-white/60">
        Featured listings are advertising. Placement here is a paid slot, not an endorsement.
      </p>
      <ul className="mt-3 space-y-3">
        {movers.map((m) => (
          <li key={m.id} className="flex items-start justify-between gap-3">
            <span>
              <span className="block text-[14px] font-semibold">{m.business_name}</span>
              <span className="block text-[13px] text-white/60">
                {m.service_area || 'Moving'}
                {m.phone ? ` · ${m.phone}` : ''}
              </span>
            </span>
            <span className="shrink-0 rounded-full border border-[#263C6D] px-3 py-1 text-[12px] font-semibold text-[#42E5F7]">
              {providerLabel(m)}
            </span>
          </li>
        ))}
      </ul>
      <Link href="/my/providers" className="mt-3 inline-block text-[14px] font-semibold text-[#42E5F7] underline">
        See all providers
      </Link>
    </section>
  );
}

function KeyDate({ label, date, today }: { label: string; date: string | null; today: string }) {
  if (!date) {
    return (
      <li className="flex justify-between gap-3 py-2">
        <span>{label}</span>
        <span className="text-white/60">Not set</span>
      </li>
    );
  }
  return (
    <li className="flex justify-between gap-3 py-2">
      <span>
        {label}
        <span className="block text-[13px] text-white/60">{date}</span>
      </span>
      <span className="shrink-0 text-[13px] font-semibold text-[#42E5F7]">{countdownLabel(date, today)}</span>
    </li>
  );
}

function DealCard({ deal, onUploaded }: { deal: ClientDealView; onUploaded: () => void }) {
  const today = torontoToday();
  const [file, setFile] = useState<File | null>(null);
  const [uploadState, setUploadState] = useState('');
  const [uploadError, setUploadError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  async function upload() {
    if (!file) return;
    setUploadError('');
    setUploadState('Preparing upload…');
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) throw new Error('Your session expired — please sign in again.');
      const headers = { Authorization: `Bearer ${session.access_token}` };
      const mint = await fetch('/api/my/deal-file/upload-url', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ dealId: deal.id, fileName: file.name, fileSize: file.size, fileType: file.type }),
      });
      const minted = await mint.json();
      if (!mint.ok) throw new Error(minted.error || 'Could not prepare the upload.');
      setUploadState('Uploading…');
      const put = await fetch(minted.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type || 'application/octet-stream', Authorization: `Bearer ${minted.token}` },
        body: file,
      });
      if (!put.ok) throw new Error('The upload did not complete — please try again.');
      setUploadState('Recording document…');
      const record = await fetch('/api/my/deal-file/documents', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dealId: deal.id,
          name: minted.fileName,
          storagePath: minted.path,
          mimeType: file.type || null,
          sizeBytes: file.size,
        }),
      });
      const recorded = await record.json();
      if (!record.ok) throw new Error(recorded.error || 'Could not record the document.');
      setUploadState(`Uploaded ${minted.fileName}.`);
      setFile(null);
      if (inputRef.current) inputRef.current.value = '';
      onUploaded();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed.');
      setUploadState('');
    }
  }

  return (
    <article className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
      <h2 className="text-[19px] font-bold">
        {deal.projectTitle}
        {deal.unit ? ` — ${deal.unit}` : ''}
      </h2>
      <p className="mt-1 text-[14px] text-white/70">
        Status: {deal.status} · Purchase price {formatMoney(deal.purchasePriceCents)} ({deal.priceBasis})
      </p>

      <h3 className="mt-5 text-[16px] font-bold">Deposit schedule</h3>
      {deal.sumMismatch ? (
        <p className="mt-2 rounded-lg bg-amber-500/10 px-4 py-3 text-[14px] text-amber-300">
          The instalments below sum to {formatMoney(deal.scheduledCents)}, but the agreement total on file is{' '}
          {formatMoney(deal.depositTotalCents)}. Please check with your agent — this has not been changed.
        </p>
      ) : null}
      {deal.deposits.length === 0 ? (
        <p className="mt-2 text-[15px] text-white/70">No deposit schedule on file yet.</p>
      ) : (
        <>
          <table className="mt-3 w-full text-[14px]">
            <thead>
              <tr className="text-left text-white/60">
                <th className="py-2 pr-2 font-semibold">Due</th>
                <th className="py-2 pr-2 font-semibold">Amount</th>
                <th className="py-2 font-semibold">Paid so far</th>
              </tr>
            </thead>
            <tbody>
              {deal.deposits.map((d) => (
                <tr key={d.id} className="border-t border-[#263C6D]">
                  <td className="py-2 pr-2">
                    {d.label}
                    <span className="block text-[13px] text-white/60">{d.due_date}</span>
                  </td>
                  <td className="py-2 pr-2">{formatMoney(d.amount_cents)}</td>
                  <td className="py-2">{formatMoney(d.paidSoFarCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[14px] text-white/85">
            Scheduled {formatMoney(deal.scheduledCents)} · Paid {formatMoney(deal.paidCents)} · Outstanding{' '}
            {formatMoney(deal.outstandingCents)}
            {deal.depositTotalCents != null ? ` · Agreement total ${formatMoney(deal.depositTotalCents)}` : ''}
          </p>
        </>
      )}

      <h3 className="mt-5 text-[16px] font-bold">Key dates</h3>
      <ul className="divide-y divide-[#263C6D] text-[15px]">
        <KeyDate label="Offer date" date={deal.offerDate} today={today} />
        <KeyDate label="Condition deadline" date={deal.conditionDeadline} today={today} />
        <KeyDate label="Firm date" date={deal.firmDate} today={today} />
        <KeyDate label="Closing date" date={deal.closingDate} today={today} />
        {deal.irrevocableAt ? (
          <KeyDate label="Offer irrevocable deadline" date={deal.irrevocableAt.slice(0, 10)} today={today} />
        ) : null}
      </ul>

      <h3 className="mt-5 text-[16px] font-bold">Closing checklist</h3>
      <ul className="mt-2 space-y-2 text-[15px]">
        {deal.checklist.map((item) => (
          <li key={item.label} className="flex gap-2">
            <span aria-hidden>{item.done ? '✓' : '○'}</span>
            <span>
              {item.label}
              <span className="block text-[13px] text-white/60">{item.detail}</span>
            </span>
          </li>
        ))}
      </ul>
      <ClosingProviders />

      <h3 className="mt-5 text-[16px] font-bold">Documents</h3>
      {deal.documents.length === 0 ? (
        <p className="mt-2 text-[15px] text-white/70">No documents on file yet.</p>
      ) : (
        <ul className="mt-2 space-y-2 text-[15px]">
          {deal.documents.map((doc) => (
            <li key={doc.id} className="flex justify-between gap-3">
              <span>
                {doc.name}
                <span className="block text-[13px] text-white/60">
                  Uploaded {new Date(doc.uploadedAt).toLocaleDateString('en-CA')}
                  {doc.sizeBytes ? ` · ${(doc.sizeBytes / 1024).toFixed(0)} KB` : ''}
                </span>
              </span>
              {doc.downloadUrl ? (
                <a href={doc.downloadUrl} target="_blank" rel="noreferrer" className="shrink-0 text-[14px] font-semibold text-[#42E5F7] underline">
                  Download
                </a>
              ) : (
                <span className="shrink-0 text-[13px] text-white/60">Download unavailable</span>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4">
        <label htmlFor={`upload-${deal.id}`} className="text-[14px] font-semibold">Upload a document (PDF, JPG, PNG, HEIC, DOC, DOCX — up to 10 MB)</label>
        <input
          id={`upload-${deal.id}`}
          ref={inputRef}
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,.heic,.doc,.docx"
          onChange={(e) => setFile(e.target.files?.[0] || null)}
          className="mt-2 block w-full text-[14px] text-white/85"
        />
        <button
          type="button"
          onClick={upload}
          disabled={!file || uploadState === 'Uploading…'}
          className="mt-2 rounded-full bg-[#42E5F7] px-5 py-2.5 text-[14px] font-bold text-[#060D36] disabled:opacity-50"
        >
          Upload document
        </button>
        {uploadState ? <p className="mt-2 text-[14px] text-[#42E5F7]">{uploadState}</p> : null}
        {uploadError ? <p className="mt-2 text-[14px] text-red-300">{uploadError}</p> : null}
      </div>
    </article>
  );
}

export default function MyDealFileClient() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dealFile, setDealFile] = useState<ClientDealFile | null>(null);

  const load = useCallback(async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.user) {
      router.push('/sign-in?next=/my/deal-file');
      return;
    }
    const res = await fetch('/api/my/deal-file', {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    if (!res.ok) {
      setError('Could not load your deal file — please try again.');
      return;
    }
    setDealFile((await res.json()) as ClientDealFile);
  }, [router]);

  useEffect(() => {
    load().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : 'Could not load your deal file.');
    }).finally(() => setLoading(false));
  }, [load]);

  if (loading) {
    return (
      <main className="mx-auto max-w-xl px-4 py-10 text-white">
        <h1 className="text-[26px] font-bold">My Deal File</h1>
        <p className="mt-2 text-white/70">Loading your deal file…</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-8 text-white">
      <h1 className="text-[26px] font-bold">My Deal File</h1>
      <p className="mt-1 text-[14px] text-white/70">
        Your deposits, key dates and documents. Read-only, except you can upload documents. Your agent shares
        theirs here too. Questions?{' '}
        <Link href="/messages" className="text-[#42E5F7] underline">Message your agent</Link>.
      </p>
      {error ? <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p> : null}
      {!dealFile || !dealFile.linked ? (
        <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <h2 className="text-[18px] font-bold">No deal file linked to this account yet</h2>
          <p className="mt-2 text-[15px] text-white/85">
            {dealFile?.reason || 'No deal file is linked to this account yet.'} A deal file appears here once you
            buy a home through Findle — your agent opens it from the purchase, and it is matched to your account
            by the email on your purchase. If you have bought and nothing shows, check that you signed in with
            the same email you gave when you bought, or message your agent.
          </p>
        </section>
      ) : (
        <div className="mt-6 space-y-4">
          {dealFile.deals.map((deal) => (
            <DealCard key={deal.id} deal={deal} onUploaded={() => load()} />
          ))}
        </div>
      )}
    </main>
  );
}
