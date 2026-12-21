'use client';

import { useCallback, useEffect, useState } from 'react';
import { fmtCents } from '../../../lib/let-builders-find-me';

// Builder-rep inbox + reply form (2026-11-27).
//
// The rep opens an invite link (/reps/<invite-token>) and sees ONLY the
// briefs Sam assigned to them — as projections (criteria only; no buyer
// names, contacts, exact addresses or raw messages). On a phone the rep
// picks a Brampton project + a specific available unit, attaches a dated
// price sheet (reused HMC upload), confirms price, deposits, parking,
// occupancy and offer expiry, and flags any term that needs
// confirmation. Findle prefills the price + deposit schedule it already
// has for the unit. A reply with NO specific unit is a follow-up, not an
// offer — it goes to Sam's queue and is never shown to the buyer as one.

interface InboxBrief {
  briefId: string;
  cities: string[];
  nearbyPlace: string | null;
  travelMode: string | null;
  homeTypes: string[];
  bedrooms: number | null;
  priceCeilingCents: number | null;
  cashTranches: { amountCents: number; availableDate: string | null; label: string }[];
  moveInWindow: string | null;
  mustHaves: { text: string; kind: string }[];
  status: string;
  isDemo: boolean;
  assignedAt: string;
}

interface MyReply {
  id: string;
  briefId: string;
  projectTitle: string | null;
  unitLabel: string | null;
  priceCents: number | null;
  status: string;
  submittedAt: string;
}

interface ProjectRow {
  id: string;
  title: string;
  city: string;
  developer: string | null;
  price_text: string | null;
}

interface UnitRow {
  id: string;
  unit_label: string;
  beds: number | null;
  price_cents: number | null;
  price_basis: string | null;
  verification_state: string;
}

interface DepositRow {
  unit_id: string;
  label: string;
  due_days: number | null;
  amount_cents: number | null;
  percent_of_price: number | null;
}

const inputCls =
  'w-full min-h-[48px] rounded-xl border border-[#263C6D] bg-[#0E144E] px-4 py-3 text-[15px] text-[#FFFFFF] placeholder:text-[#9A9CA8] focus:border-[#42E5F7] focus:outline-none';
const labelCls = 'block text-[13px] font-bold text-[#FFFFFF] mb-1.5';
const btnPrimary =
  'inline-flex items-center justify-center rounded-full bg-[#151C67] hover:bg-[#060D36] px-6 py-3 min-h-[48px] text-white font-bold text-[14px] transition-colors disabled:opacity-50';
const btnSecondary =
  'inline-flex items-center justify-center rounded-full border border-[#263C6D] bg-[#0E144E] px-6 py-3 min-h-[48px] text-[#FFFFFF] font-bold text-[14px] hover:border-[#42E5F7] transition-colors disabled:opacity-50';

function ReplyForm({ token, brief }: { token: string; brief: InboxBrief }) {
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [projectId, setProjectId] = useState('');
  const [units, setUnits] = useState<UnitRow[]>([]);
  const [unitDeposits, setUnitDeposits] = useState<DepositRow[]>([]);
  const [unitId, setUnitId] = useState('');
  const [noUnit, setNoUnit] = useState(false);
  const [price, setPrice] = useState('');
  const [priceBasis, setPriceBasis] = useState('hst_included');
  const [priceFlag, setPriceFlag] = useState(false);
  const [deposits, setDeposits] = useState<{ label: string; dueDate: string; amount: string }[]>([]);
  const [depositFlag, setDepositFlag] = useState(false);
  const [parkingCount, setParkingCount] = useState('');
  const [parkingFlag, setParkingFlag] = useState(false);
  const [occupancyDate, setOccupancyDate] = useState('');
  const [occupancyText, setOccupancyText] = useState('');
  const [occupancyFlag, setOccupancyFlag] = useState(false);
  const [expires, setExpires] = useState('');
  const [sheet, setSheet] = useState<{ documentId: string; sheetDate: string | null; fileName: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch('/api/rep-inbox?action=projects')
      .then((r) => r.json())
      .then((b) => setProjects(b.projects ?? []))
      .catch(() => setProjects([]));
  }, []);

  async function loadUnits(pid: string) {
    setProjectId(pid);
    setUnitId('');
    setUnits([]);
    setUnitDeposits([]);
    if (!pid) return;
    const res = await fetch(`/api/rep-inbox?action=units&projectId=${encodeURIComponent(pid)}`);
    const body = await res.json().catch(() => ({}));
    setUnits(body.units ?? []);
    setUnitDeposits(body.deposits ?? []);
  }

  function pickUnit(uid: string) {
    setUnitId(uid);
    const unit = units.find((u) => u.id === uid);
    if (unit?.price_cents) {
      setPrice(String(Math.round(unit.price_cents / 100)));
      if (unit.price_basis) setPriceBasis(unit.price_basis);
    }
    const rows = unitDeposits.filter((d) => d.unit_id === uid);
    setDeposits(
      rows.map((d) => ({
        label: d.label,
        dueDate: '',
        amount: d.amount_cents ? String(Math.round(d.amount_cents / 100)) : '',
      })),
    );
    if (rows.length === 0) {
      setDeposits([{ label: 'At signing', dueDate: '', amount: '' }]);
    }
  }

  async function uploadSheet(file: File) {
    if (!projectId) {
      setError('Pick a project first, so the sheet attaches to the right one.');
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('projectId', projectId);
      const res = await fetch('/api/help-me-choose/upload', { method: 'POST', body: fd });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || `Upload failed (${res.status})`);
      if (!body.documentId) throw new Error('The sheet uploaded but no document record came back — tell Sam.');
      setSheet({ documentId: body.documentId, sheetDate: body.sheetDate ?? null, fileName: file.name });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload that sheet.');
    } finally {
      setUploading(false);
    }
  }

  async function submit() {
    setError(null);
    setSaving(true);
    try {
      const terms = {
        priceCents: price ? Math.round(Number(price) * 100) : undefined,
        priceBasis,
        priceNeedsConfirmation: priceFlag,
        depositNeedsConfirmation: depositFlag,
        parkingNeedsConfirmation: parkingFlag,
        occupancyNeedsConfirmation: occupancyFlag,
        parkingCount: parkingCount ? Number(parkingCount) : undefined,
        occupancyDate: occupancyDate || undefined,
        occupancyText: occupancyText.trim() || undefined,
        offerExpiresAt: expires ? `${expires}T00:00:00Z` : undefined,
        sheetDate: sheet?.sheetDate ?? undefined,
        priceSheetId: sheet?.documentId ?? undefined,
        verification: sheet ? 'sheet_supported' : 'rep_stated',
        deposits: deposits
          .filter((d) => d.amount.trim() !== '')
          .map((d) => ({
            label: d.label.trim() || 'Deposit',
            dueDate: d.dueDate || null,
            amountCents: Math.round(Number(d.amount) * 100),
          })),
      };
      const res = await fetch('/api/rep-replies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inviteToken: token, briefId: brief.briefId, projectId, unitId: noUnit ? null : unitId || null, terms }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || `Could not save this reply (${res.status})`);
      setDone(
        body.kind === 'offer'
          ? 'Offer sent — the buyer sees it against their brief, with the price, deposits and parking you confirmed.'
          : 'Sent to Sam as a follow-up — with no specific unit this is not shown to the buyer as an offer.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this reply.');
    } finally {
      setSaving(false);
    }
  }

  const selectedProject = projects.find((p) => p.id === projectId);
  const canSubmit = Boolean(projectId) && (noUnit || Boolean(unitId)) && (noUnit || price.trim() !== '');

  return (
    <div className="mt-5 rounded-3xl border border-[#263C6D] bg-[#060D36]/50 p-5 space-y-5" data-testid={`lbfm-reply-form-${brief.briefId}`}>
      <h4 className="text-[16px] font-bold">Reply to this brief</h4>
      {done ? (
        <p data-testid="lbfm-reply-done" className="rounded-2xl border border-emerald-500 bg-emerald-950/40 px-4 py-3 text-[14px] text-emerald-200">{done}</p>
      ) : (
        <>
          {error && <p className="rounded-2xl border border-red-400 bg-red-950/40 px-4 py-3 text-[14px] text-red-200">{error}</p>}
          <div>
            <label htmlFor={`proj-${brief.briefId}`} className={labelCls}>Project</label>
            <select
              id={`proj-${brief.briefId}`}
              data-testid="lbfm-rep-project"
              className={inputCls}
              value={projectId}
              onChange={(e) => loadUnits(e.target.value)}
            >
              <option value="">Choose a Brampton project…</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.title} — {p.developer ?? ''} {p.price_text ? `(${p.price_text})` : ''}</option>
              ))}
            </select>
          </div>

          <label className="flex items-start gap-3 text-[14px] text-[#D9D9D9]">
            <input type="checkbox" data-testid="lbfm-rep-no-unit" checked={noUnit} onChange={(e) => { setNoUnit(e.target.checked); if (e.target.checked) setUnitId(''); }} className="mt-1 h-5 w-5 shrink-0 accent-[#42E5F7]" />
            <span>I don&apos;t have a specific available unit to offer — send this as a brochure / follow-up for Sam instead (not shown to the buyer as an offer).</span>
          </label>

          {!noUnit && (
            <div>
              <label htmlFor={`unit-${brief.briefId}`} className={labelCls}>Specific available unit (required for an offer)</label>
              <select
                id={`unit-${brief.briefId}`}
                data-testid="lbfm-rep-unit"
                className={inputCls}
                value={unitId}
                disabled={!projectId}
                onChange={(e) => pickUnit(e.target.value)}
              >
                <option value="">{projectId ? 'Choose a unit…' : 'Pick a project first'}</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.unit_label}{u.price_cents ? ` — ${fmtCents(u.price_cents)}${u.price_basis ? ` (${u.price_basis.replace(/_/g, ' ')})` : ''}` : ' — price not published'}
                  </option>
                ))}
              </select>
              {projectId && units.length === 0 && (
                <p className="text-[13px] text-[#9A9CA8] mt-1.5">No verified units on file for this project yet — ask Sam, or send it as a follow-up above.</p>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor={`price-${brief.briefId}`} className={labelCls}>Price ($)</label>
              <input id={`price-${brief.briefId}`} data-testid="lbfm-rep-price" type="number" min={0} className={inputCls} value={price} onChange={(e) => setPrice(e.target.value)} />
            </div>
            <div>
              <label htmlFor={`basis-${brief.briefId}`} className={labelCls}>Price basis</label>
              <select id={`basis-${brief.briefId}`} data-testid="lbfm-rep-basis" className={inputCls} value={priceBasis} onChange={(e) => setPriceBasis(e.target.value)}>
                <option value="hst_included">HST included</option>
                <option value="list">List price</option>
                <option value="net_of_rebate">Net of rebate</option>
              </select>
            </div>
          </div>
          <label className="flex items-start gap-3 text-[14px] text-[#D9D9D9]">
            <input type="checkbox" data-testid="lbfm-rep-price-flag" checked={priceFlag} onChange={(e) => setPriceFlag(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-[#42E5F7]" />
            <span>This price still needs confirmation</span>
          </label>

          <fieldset>
            <legend className={labelCls}>Deposit schedule (amount + due date for each instalment)</legend>
            <div className="space-y-3">
              {deposits.map((d, i) => (
                <div key={i} className="grid grid-cols-[1fr_1fr] gap-3">
                  <input data-testid={`lbfm-rep-deposit-amount-${i}`} type="number" min={0} placeholder="Amount ($)" aria-label="Deposit amount in dollars" className={inputCls} value={d.amount} onChange={(e) => setDeposits(deposits.map((x, idx) => (idx === i ? { ...x, amount: e.target.value } : x)))} />
                  <input data-testid={`lbfm-rep-deposit-date-${i}`} type="date" aria-label="Deposit due date" className={inputCls} value={d.dueDate} onChange={(e) => setDeposits(deposits.map((x, idx) => (idx === i ? { ...x, dueDate: e.target.value } : x)))} />
                </div>
              ))}
            </div>
            <button type="button" className={`${btnSecondary} mt-3`} onClick={() => setDeposits([...deposits, { label: 'Deposit', dueDate: '', amount: '' }])}>
              Add an instalment
            </button>
            <label className="flex items-start gap-3 text-[14px] text-[#D9D9D9] mt-3">
              <input type="checkbox" checked={depositFlag} onChange={(e) => setDepositFlag(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-[#42E5F7]" />
              <span>Deposit schedule still needs confirmation</span>
            </label>
          </fieldset>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor={`park-${brief.briefId}`} className={labelCls}>Parking spots included</label>
              <input id={`park-${brief.briefId}`} data-testid="lbfm-rep-parking" type="number" min={0} className={inputCls} value={parkingCount} onChange={(e) => setParkingCount(e.target.value)} />
            </div>
            <div>
              <label htmlFor={`occ-${brief.briefId}`} className={labelCls}>Estimated occupancy date</label>
              <input id={`occ-${brief.briefId}`} data-testid="lbfm-rep-occupancy" type="date" className={inputCls} value={occupancyDate} onChange={(e) => setOccupancyDate(e.target.value)} />
            </div>
          </div>
          <div>
            <label htmlFor={`occt-${brief.briefId}`} className={labelCls}>Occupancy note (optional)</label>
            <input id={`occt-${brief.briefId}`} className={inputCls} placeholder="e.g. Estimated occupancy September 2027" value={occupancyText} onChange={(e) => setOccupancyText(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-start gap-3 text-[14px] text-[#D9D9D9]">
              <input type="checkbox" checked={parkingFlag} onChange={(e) => setParkingFlag(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-[#42E5F7]" />
              <span>Parking still needs confirmation</span>
            </label>
            <label className="flex items-start gap-3 text-[14px] text-[#D9D9D9]">
              <input type="checkbox" checked={occupancyFlag} onChange={(e) => setOccupancyFlag(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-[#42E5F7]" />
              <span>Occupancy still needs confirmation</span>
            </label>
          </div>

          <div>
            <label htmlFor={`exp-${brief.briefId}`} className={labelCls}>Offer expiry date</label>
            <input id={`exp-${brief.briefId}`} data-testid="lbfm-rep-expiry" type="date" className={inputCls} value={expires} onChange={(e) => setExpires(e.target.value)} />
          </div>

          <div>
            <label htmlFor={`sheet-${brief.briefId}`} className={labelCls}>Dated price sheet (PDF, JPG or PNG — optional, but a sheet-backed price shows as confirmed)</label>
            <input
              id={`sheet-${brief.briefId}`}
              data-testid="lbfm-rep-sheet"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png"
              className="w-full min-h-[48px] rounded-xl border border-[#263C6D] bg-[#0E144E] px-4 py-3 text-[14px] text-[#FFFFFF] file:mr-3 file:rounded-full file:border-0 file:bg-[#151C67] file:px-4 file:py-2 file:text-white file:font-bold"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadSheet(f); }}
            />
            {uploading && <p className="text-[13px] text-[#9A9CA8] mt-1.5">Uploading…</p>}
            {sheet && <p className="text-[13px] text-emerald-200 mt-1.5">Attached: {sheet.fileName}{sheet.sheetDate ? ` (sheet dated ${sheet.sheetDate})` : ' (undated sheet)'}</p>}
          </div>

          {selectedProject && (
            <p className="text-[13px] text-[#9A9CA8]">
              Replying as {selectedProject.developer ?? 'your builder'} for {selectedProject.title}. Your name and the time you submit are recorded with the reply.
            </p>
          )}
          <button type="button" data-testid="lbfm-rep-submit" className={btnPrimary} disabled={!canSubmit || saving} onClick={submit}>
            {saving ? 'Sending…' : noUnit ? 'Send follow-up to Sam' : 'Send offer'}
          </button>
        </>
      )}
    </div>
  );
}

export default function RepInboxPage({ token }: { token: string }) {
  const [inbox, setInbox] = useState<{ rep: { displayName: string; builderName: string; status: string }; briefs: InboxBrief[]; myReplies: MyReply[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const res = await fetch(`/api/rep-inbox?token=${encodeURIComponent(token)}`);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(body?.error || `Could not open this invite link (${res.status})`);
      setLoading(false);
      return;
    }
    setInbox(body.inbox);
    setLoading(false);
  }, [token]);

  useEffect(() => { load(); }, [load]);

  if (loading) return <main className="min-h-screen bg-[#060D36] text-white p-8">Loading your briefs…</main>;
  if (error || !inbox) {
    return (
      <main className="min-h-screen bg-[#060D36] text-white p-8">
        <div className="max-w-2xl mx-auto">
          <h1 className="text-2xl font-bold">This invite link doesn&apos;t open</h1>
          <p className="text-[#D9D9D9] mt-2">{error ?? 'Unknown error.'}</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF]">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
        <p className="type-spec text-[12px] font-bold tracking-[0.18em] text-[#42E5F7] uppercase">Builder rep inbox</p>
        <h1 className="text-3xl font-black mt-2">Hi {inbox.rep.displayName}</h1>
        <p className="text-[15px] text-[#D9D9D9] mt-2">
          {inbox.rep.builderName} · These are the only buyer briefs assigned to you. Buyer names,
          contact details and exact addresses are never shown here.
        </p>

        <h2 className="text-xl font-bold mt-10 mb-4">Briefs assigned to you ({inbox.briefs.length})</h2>
        {inbox.briefs.length === 0 && (
          <div className="rounded-3xl border border-dashed border-[#263C6D] bg-[#0E144E] p-6 text-[15px] text-[#D9D9D9]">
            No briefs assigned to you right now. Sam assigns briefs that fit your projects.
          </div>
        )}
        {inbox.briefs.map((brief) => (
          <article key={brief.briefId} data-testid={`lbfm-rep-brief-${brief.briefId}`} className="rounded-3xl border border-[#263C6D] bg-[#0E144E] p-5 sm:p-6 mb-6">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-bold">
                {brief.cities.join(', ') || 'Brief'}
                {brief.bedrooms ? ` · ${brief.bedrooms}-bed` : ''}
                {brief.homeTypes.length ? ` · ${brief.homeTypes.join(', ')}` : ''}
              </h3>
              {brief.isDemo && <span className="rounded-full border border-amber-400 bg-amber-900/40 px-2.5 py-1 text-[11px] font-bold text-amber-200">Demo brief</span>}
            </div>
            <div className="text-[15px] text-[#D9D9D9] mt-2 space-y-1">
              {brief.nearbyPlace && <p>Near: {brief.nearbyPlace}{brief.travelMode ? ` (${brief.travelMode})` : ''}</p>}
              {brief.priceCeilingCents && <p>Price ceiling: {fmtCents(brief.priceCeilingCents)}</p>}
              {brief.cashTranches.length > 0 && (
                <p>Cash: {brief.cashTranches.map((t) => `${fmtCents(t.amountCents)} ${t.availableDate ? `from ${t.availableDate}` : `(${t.label})`}`).join(' + ')}</p>
              )}
              {brief.moveInWindow && <p>Move-in: {brief.moveInWindow}</p>}
              {brief.mustHaves.length > 0 && (
                <p>Must-haves: {brief.mustHaves.map((m) => `${m.text}${m.kind === 'deal_breaker' ? ' (deal-breaker)' : ''}`).join('; ')}</p>
              )}
            </div>
            <ReplyForm token={token} brief={brief} />
          </article>
        ))}

        {inbox.myReplies.length > 0 && (
          <>
            <h2 className="text-xl font-bold mt-10 mb-4">Your replies</h2>
            <ul className="space-y-2 text-[14px] text-[#D9D9D9]">
              {inbox.myReplies.map((r) => (
                <li key={r.id} className="rounded-2xl border border-[#263C6D] bg-[#0E144E] px-4 py-3">
                  {r.projectTitle ?? 'Project'} — {r.unitLabel ?? 'no unit (follow-up)'} · {r.priceCents !== null ? fmtCents(r.priceCents) : 'no price'} · {r.status} · {r.submittedAt.slice(0, 10)}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </main>
  );
}
