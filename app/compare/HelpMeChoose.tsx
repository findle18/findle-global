'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { parseDepositLines } from '../../lib/deposits';
import { parseExactLeadingPrice } from '../../lib/project-matching';
import {
  buildComparedHome,
  buildHelpMeChooseSummary,
  dueLabel,
  fmtCents,
  logHelpMeChooseEvent,
  MOVE_IN_LABELS,
  needsPlaceDetail,
  priceBasisLabel,
  proximityCheck,
  sheetAgeDays,
  sheetComparisonNote,
  sheetInfoForUpload,
  sheetPriceConflictFor,
  toCents,
  unitScheduleToInputs,
  unreadableRetakeMessage,
  verifiedSheetInfoFor,
  type ComparedHome,
  type DepositInput,
  type MoveInTiming,
  type SheetInfo,
  type VerifiedUnitOption,
} from '../../lib/help-me-choose';
import { supabase } from '../../lib/supabase';
import ConsentLinks from '../components/ConsentLinks';

// "Help me choose" panel on /compare (2026-11-26).
//
// Three questions → a buyer-led comparison → a deterministic summary → 
// "Ask Sales to confirm". All dollar math is integer cents in
// lib/help-me-choose.ts; the summary is code-templated, never
// LLM-generated. Until project_units holds verified unit data, every
// figure is labelled project-level and a starting price is never
// presented as a verified unit price.

export interface HmcProject {
  id: string;
  _routeId?: string;
  title: string;
  city?: string | null;
  neighborhood?: string | null;
  price_text?: string | null;
  deposit_list?: string[] | null;
  highlights?: string[] | null;
  incentives_list?: string[] | null;
  latitude?: number | null;
  longitude?: number | null;
}

function instalmentsFromLines(lines: string[] | null | undefined): DepositInput[] {
  const parsed = parseDepositLines(lines ?? []);
  const plan = parsed.plans.find((p) => p.kind !== 'supplement' && p.instalments && p.instalments.length > 0);
  if (!plan || !plan.instalments) return [];
  return plan.instalments.map((inst) => {
    const m = inst.when.match(/(\d+)\s*days?/i);
    return {
      dueDays: /signing|with offer/i.test(inst.when) ? 0 : m ? Number(m[1]) : null,
      amountCents: inst.amount * 100,
      label: inst.when,
    };
  });
}

function depositInputsFor(p: HmcProject): { inputs: DepositInput[]; totalCents: number | null; summaryOnly: boolean } {
  const parsed = parseDepositLines(p.deposit_list ?? []);
  const plan = parsed.plans.find((x) => x.kind !== 'supplement');
  const inputs = instalmentsFromLines(p.deposit_list);
  return {
    inputs,
    totalCents: plan?.total !== null && plan?.total !== undefined ? plan.total * 100 : null,
    summaryOnly: inputs.length === 0,
  };
}

export function comparedHomesFor(
  projects: HmcProject[],
  unitData?: { unit?: VerifiedUnitOption | null; verifiedUnitPrices?: (number | null)[] }[],
): ComparedHome[] {
  return projects.slice(0, 2).map((p, i) => {
    const price = parseExactLeadingPrice(p.price_text ?? null);
    const priceCents = price === null ? null : price * 100;
    const { inputs, totalCents } = depositInputsFor(p);
    // A picked verified unit replaces the headline price and the
    // project-level deposit_list with its own stored schedule
    // (unit_deposit_schedules); with no unit — or a unit with no
    // deposits — the project-level figures stand and the existing
    // "Needs confirmation" guard applies when neither source has
    // dated instalments.
    return buildComparedHome({
      label: i === 0 ? 'Home A' : 'Home B',
      title: p.title,
      headlinePriceCents: priceCents,
      fallbackInputs: inputs,
      fallbackTotalCents: totalCents,
      unit: unitData?.[i]?.unit ?? null,
      verifiedUnitPrices: unitData?.[i]?.verifiedUnitPrices ?? [],
      sheetDate: verifiedSheetInfoFor(p.id)?.sheetDate ?? null,
    });
  });
}

/** Picker label: unit name + its verified price (never labels only —
 *  the buyer must see the price disagreement, if any). */
export function unitOptionLabel(u: VerifiedUnitOption): string {
  if (u.priceCents === null || u.priceCents === undefined) return `${u.unitLabel} — price not published`;
  const basis = priceBasisLabel(u.priceBasis);
  return `${u.unitLabel} — ${fmtCents(u.priceCents)}${basis ? ` (${basis})` : ''}`;
}

const inputCls =
  'w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-4 py-3 text-[14px] text-[#FFFFFF] outline-none focus:border-[#42E5F7]';

export default function HelpMeChoose({ projects }: { projects: HmcProject[] }) {
  const [cash, setCash] = useState('');
  const [moveIn, setMoveIn] = useState<MoveInTiming | ''>('');
  const [mustHave, setMustHave] = useState('');
  const [placeDetail, setPlaceDetail] = useState('');
  const [unitLabels, setUnitLabels] = useState<string[]>(['', '']);
  const [selectedUnitIds, setSelectedUnitIds] = useState<(string | null)[]>([null, null]);
  const [unitsAvailable, setUnitsAvailable] = useState<VerifiedUnitOption[][]>([[], []]);
  const [sheets, setSheets] = useState<(SheetInfo | null)[]>([null, null]);
  // The sheet each upload replaced, per home: a second sheet for the
  // same project is compared against the one it replaces — two sheets
  // that disagree on the price are shown side by side, never silently
  // swapped. The replace chain is also recorded server-side
  // (replacesId on the new document row).
  const [prevSheets, setPrevSheets] = useState<(SheetInfo | null)[]>([null, null]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [question, setQuestion] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [serviceConsent, setServiceConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  const cashCents = useMemo(() => {
    const n = Number(String(cash).replace(/[^0-9.]/g, ''));
    return Number.isFinite(n) && n > 0 ? toCents(n) : null;
  }, [cash]);

  const homes = useMemo(() => {
    const unitData = projects.slice(0, 2).map((_, i) => {
      const picked = unitsAvailable[i]?.find((u) => u.id === selectedUnitIds[i]) ?? null;
      return {
        unit: picked,
        verifiedUnitPrices: (unitsAvailable[i] ?? []).map((u) => u.priceCents),
      };
    });
    return comparedHomesFor(projects, unitData);
  }, [projects, unitsAvailable, selectedUnitIds]);
  const summary = useMemo(() => {
    if (cashCents === null || homes.length < 2) return null;
    return buildHelpMeChooseSummary({ cashCents, homes });
  }, [cashCents, homes]);

  const showPlacePrompt = needsPlaceDetail(mustHave);
  const proximity = useMemo(() => {
    if (!showPlacePrompt || homes.length === 0) return null;
    return proximityCheck(
      { text: mustHave, placeDetail: placeDetail || null, isProximity: true },
      { latitude: projects[0]?.latitude ?? null, longitude: projects[0]?.longitude ?? null, city: projects[0]?.city ?? null, neighborhood: projects[0]?.neighborhood ?? null },
    );
  }, [showPlacePrompt, mustHave, placeDetail, homes.length, projects]);

  // Verified units, when they exist — with their prices AND their
  // stored deposit schedules (unit_deposit_schedules). Picking a unit
  // replaces the project-level price/deposits in the comparison; until
  // project_units has rows the picker stays a buyer-entered label —
  // never a verified unit price.
  useEffect(() => {
    let cancelled = false;
    async function loadUnits() {
      const ids = projects.slice(0, 2).map((p) => p.id);
      if (!ids.length) return;
      try {
        const { data } = await supabase
          .from('project_units')
          .select('id, project_id, unit_label, price_cents, price_basis, verification_state')
          .in('project_id', ids)
          .eq('status', 'available');
        if (cancelled) return;
        const rows = (data ?? []) as { id: string; project_id: string; unit_label: string; price_cents: number | null; price_basis: string | null; verification_state: string }[];
        const unitIds = rows.map((r) => r.id);
        let schedules: { unit_id: string; label: string; due_days: number | null; amount_cents: number | null; percent_of_price: number | null; sort: number }[] = [];
        if (unitIds.length) {
          const { data: sched } = await supabase
            .from('unit_deposit_schedules')
            .select('unit_id, label, due_days, amount_cents, percent_of_price, sort')
            .in('unit_id', unitIds)
            .order('sort', { ascending: true });
          schedules = (sched ?? []) as typeof schedules;
        }
        if (cancelled) return;
        const byProject: VerifiedUnitOption[][] = [[], []];
        for (const row of rows) {
          const idx = ids.indexOf(String(row.project_id));
          if (idx < 0) continue;
          byProject[idx].push({
            id: String(row.id),
            unitLabel: String(row.unit_label),
            priceCents: typeof row.price_cents === 'number' ? row.price_cents : null,
            priceBasis: row.price_basis ?? null,
            verificationState: String(row.verification_state ?? 'project-level'),
            deposits: unitScheduleToInputs(
              schedules.filter((s) => String(s.unit_id) === String(row.id)),
            ),
          });
        }
        setUnitsAvailable(byProject);
      } catch {
        // Units are optional — the comparison works project-level.
      }
    }
    loadUnits();
    return () => { cancelled = true; };
  }, [projects]);

  useEffect(() => {
    logHelpMeChooseEvent('help_me_choose_started', { surface: 'compare', homes: projects.length });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Prefill the Ask-Sam question from the affordable home's next payment.
  useEffect(() => {
    if (question || homes.length < 2 || cashCents === null) return;
    const affordable = homes.find((h) => h.dueWithin90Cents !== null && (h.dueWithin90Cents as number) <= cashCents);
    if (affordable && affordable.nextNeedsConfirmation) {
      setQuestion(`When is ${affordable.label}'s next deposit due, and how much is it?`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary]);

  const sheetConflicts = useMemo(
    () =>
      projects.slice(0, 2).map((p, i) =>
        sheetPriceConflictFor(prevSheets[i], sheets[i], {
          unitLabel: unitLabels[i] || null,
          projectTitle: p.title,
        }),
      ),
    [prevSheets, sheets, unitLabels, projects],
  );
  const sheetNotes = useMemo(
    () =>
      projects.slice(0, 2).map((_, i) =>
        sheetComparisonNote(prevSheets[i], sheets[i], unitLabels[i] || null),
      ),
    [prevSheets, sheets, unitLabels],
  );

  const snapshot = useMemo(() => {
    if (!summary) return null;
    const sheetEntry = (s: SheetInfo | null) =>
      s
        ? {
            fileName: s.fileName,
            sheetDate: s.sheetDate,
            state: s.state,
            readability: s.readability ?? 'unchecked',
            unreadablePages: (s.unreadablePages ?? []).map((p) => ({ page: p.page, reason: p.reason })),
            documentId: s.documentId ?? null,
            extractedPrices: (s.extractedPrices ?? []).map((m) => ({
              cents: m.cents,
              label: m.label,
              page: m.page,
              excerpt: m.excerpt,
            })),
            contentSheetDate: s.contentSheetDate ?? null,
          }
        : null;
    return {
      homes: homes.map((h, i) => ({
        label: h.label, title: h.title,
        priceCents: h.priceCents, priceIsStartingFrom: h.priceIsStartingFrom,
        dueWithin90Cents: h.dueWithin90Cents,
        nextAfter90: h.nextAfter90,
        unit: unitLabels[i] || null,
        unitId: h.unitId ?? null,
        verification: h.verification,
        priceConflict: h.priceConflict?.message ?? null,
        sheetDate: h.sheetDate ?? null,
      })),
      cashCents,
      moveIn: moveIn || null,
      mustHave: mustHave || null,
      summary,
      basis: 'Project-level figures from builder-published price lists; starting prices are not verified unit prices.',
      verification: 'builder-confirmed where published; missing figures labelled Needs confirmation.',
      units: projects.slice(0, 2).map((p, i) => ({ projectId: p.id, unitLabel: unitLabels[i] || null, unitId: selectedUnitIds[i] ?? null })),
      // Share snapshots carry file name + sheet date + readability +
      // extracted prices ONLY — never the private Storage path (it
      // grants nothing without a signed URL, but it does not belong
      // in a share link). Previous sheets are carried too, so the
      // sheet-vs-sheet conflict survives in the shared record.
      sheets: sheets.filter(Boolean).map(sheetEntry),
      previousSheets: prevSheets.filter(Boolean).map(sheetEntry),
    };
  }, [summary, homes, cashCents, moveIn, mustHave, unitLabels, selectedUnitIds, projects, sheets, prevSheets]);

  async function uploadSheet(idx: number, file: File) {
    setUploadError(null);
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const pid = projects[idx]?.id;
      if (pid) form.append('projectId', pid);
      // Link the replace chain: the sheet this upload replaces, so the
      // server records which version it supersedes.
      const prevDocId = sheets[idx]?.documentId;
      if (prevDocId) form.append('replacesId', prevDocId);
      const res = await fetch('/api/help-me-choose/upload', { method: 'POST', body: form });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || `Upload failed (${res.status})`);
      // The server returns the readability check (per-page, from the
      // extractor) AND the purchase prices + sheet date mined from the
      // sheet's contents — use them, never a client-side guess.
      const info = sheetInfoForUpload(file.name, {
        documentId: typeof body.documentId === 'string' ? body.documentId : null,
        storagePath: body.storagePath ?? null,
        readability: body.readability === 'readable' || body.readability === 'unreadable' || body.readability === 'unchecked'
          ? body.readability
          : 'unchecked',
        unreadablePages: Array.isArray(body.unreadablePages)
          ? body.unreadablePages.map((p: { page?: unknown; reason?: unknown; message?: unknown }) => ({
              page: typeof p.page === 'number' ? p.page : 1,
              reason: typeof p.reason === 'string' ? p.reason : 'could-not-read',
              message: typeof p.message === 'string' ? p.message : 'this page could not be read',
            }))
          : [],
        pageCount: typeof body.pageCount === 'number' ? body.pageCount : null,
        extractedPrices: Array.isArray(body.extractedPrices)
          ? body.extractedPrices
              .filter((m: { cents?: unknown }) => typeof m?.cents === 'number')
              .map((m: { cents: number; label?: unknown; page?: unknown; excerpt?: unknown }) => ({
                cents: m.cents,
                label: m.label === 'Purchase price' ? ('Purchase price' as const) : ('Price mentioned' as const),
                page: typeof m.page === 'number' ? m.page : 1,
                excerpt: typeof m.excerpt === 'string' ? m.excerpt : '',
              }))
          : [],
        contentSheetDate: typeof body.contentSheetDate === 'string' ? body.contentSheetDate : null,
      });
      // The sheet this upload replaces becomes the "previous" sheet for
      // the same home, so the two can be compared side by side.
      if (sheets[idx]) {
        const prev = sheets[idx];
        setPrevSheets((old) => { const n = [...old]; n[idx] = prev; return n; });
      }
      setSheets((prev) => { const next = [...prev]; next[idx] = info; return next; });
      if (body.warning) setUploadError(body.warning);
    } catch (e) {
      // Keep the sheet date client-side even when the private store is
      // unreachable — the comparison still works; the sheet is flagged
      // buyer-entered and its date is shown for correction. Readability
      // is 'unchecked' here: the server never ran the check, so nothing
      // is claimed readable. No prices are extracted client-side.
      const info = sheetInfoForUpload(file.name, { readability: 'unchecked' });
      if (sheets[idx]) {
        const prev = sheets[idx];
        setPrevSheets((old) => { const n = [...old]; n[idx] = prev; return n; });
      }
      setSheets((prev) => { const next = [...prev]; next[idx] = info; return next; });
      setUploadError(e instanceof Error ? e.message : 'That sheet could not be stored — its date is shown below for correction.');
    } finally {
      setUploading(false);
    }
  }

  async function share() {
    if (!snapshot) return;
    setSharing(true);
    try {
      const res = await fetch('/api/help-me-choose/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listingIds: projects.slice(0, 2).map((p) => p.id),
          listingTitles: projects.slice(0, 2).map((p) => p.title),
          snapshot,
          question: question || null,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || `Could not create a share link (${res.status})`);
      setShareUrl(`${window.location.origin}${body.url}`);
      logHelpMeChooseEvent('help_me_choose_shared', { surface: 'compare', homes: projects.length });
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Could not create a share link.');
    } finally {
      setSharing(false);
    }
  }

  async function submitAskSam(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFormError('Please add your name and a valid email.');
      return;
    }
    if (!question.trim()) {
      setFormError('Please write the question you want Sam to confirm.');
      return;
    }
    if (!serviceConsent) {
      setFormError("Please tick the box so the Sales team may contact you about this request.");
      return;
    }
    setSending(true);
    try {
      const res = await fetch('/api/help-me-choose-lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          question: question.trim(),
          listingIds: projects.slice(0, 2).map((p) => p.id),
          contactConsent: serviceConsent,
          marketingConsent,
          snapshot,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || `Request failed (${res.status})`);
      // Success is shown ONLY after the request is saved.
      setSent(true);
      logHelpMeChooseEvent('help_me_choose_asked_sam', { surface: 'compare', homes: projects.length, complete: true });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not send your request.');
    } finally {
      setSending(false);
    }
  }

  if (projects.length < 2) {
    return (
      <section className="mt-10 bg-[#0E144E] border border-[#263C6D] rounded-3xl p-6 sm:p-8" aria-label="Help me choose">
        <h2 className="type-h2 text-[22px] text-[#FFFFFF] mb-2">Help me choose</h2>
        <p className="type-spec text-[14px] text-[#D9D9D9]">
          Add a second project to compare deposits, timing and your must-have side by side.{' '}
          <Link href="/directory" className="text-[#FFFFFF] font-bold underline underline-offset-2">Browse listings →</Link>
        </p>
      </section>
    );
  }

  return (
    <section className="mt-10 bg-[#0E144E] border border-[#263C6D] rounded-3xl p-6 sm:p-8" aria-label="Help me choose" data-testid="help-me-choose">
      <h2 className="type-h2 text-[22px] text-[#FFFFFF] mb-1">Help me choose</h2>
      <p className="type-spec text-[14px] text-[#9A9CA8] mb-6">
        Three questions, then a side-by-side answer in plain English. Figures are project-level —
        starting prices are not verified unit prices — and anything missing is labelled, never guessed.
        When verified units are listed, pick one: its price and deposit schedule replace the
        project-level figures.
      </p>

      {/* The three questions */}
      <div className="grid gap-4 md:grid-cols-3">
        <div>
          <label htmlFor="hmc-cash" className="type-spec text-[13px] font-bold text-[#FFFFFF] block mb-2">
            1. Cash available for deposits today
          </label>
          <input
            id="hmc-cash" type="text" inputMode="decimal" placeholder="$60,000" value={cash}
            onChange={(e) => setCash(e.target.value)} className={inputCls}
          />
          <p className="type-spec text-[12px] text-[#9A9CA8] mt-1.5">What you could pay in deposits right now — not your full budget.</p>
        </div>
        <div>
          <label htmlFor="hmc-movein" className="type-spec text-[13px] font-bold text-[#FFFFFF] block mb-2">
            2. When do you want to move in?
          </label>
          <select id="hmc-movein" value={moveIn} onChange={(e) => setMoveIn(e.target.value as MoveInTiming | '')} className={inputCls}>
            <option value="">Choose timing…</option>
            {(Object.keys(MOVE_IN_LABELS) as MoveInTiming[]).map((k) => (
              <option key={k} value={k}>{MOVE_IN_LABELS[k]}</option>
            ))}
          </select>
          <p className="type-spec text-[12px] text-[#9A9CA8] mt-1.5">Estimated occupancy is shown separately from final closing.</p>
        </div>
        <div>
          <label htmlFor="hmc-musthave" className="type-spec text-[13px] font-bold text-[#FFFFFF] block mb-2">
            3. The one thing you won&apos;t compromise on
          </label>
          <input
            id="hmc-musthave" type="text" placeholder="e.g. close to my parents in Brampton" value={mustHave}
            onChange={(e) => setMustHave(e.target.value)} className={inputCls}
          />
          {showPlacePrompt && (
            <div className="mt-2">
              <label htmlFor="hmc-place" className="type-spec text-[12px] font-bold text-[#FFFFFF] block mb-1.5">
                Which neighbourhood or nearby intersection?
              </label>
              <input
                id="hmc-place" type="text" placeholder="e.g. Main St & Queen St, Brampton" value={placeDetail}
                onChange={(e) => setPlaceDetail(e.target.value)} className={inputCls}
              />
            </div>
          )}
          {proximity && (
            <p className="type-spec text-[12px] text-[#D9D9D9] mt-2 leading-relaxed">
              {proximity.checkHint}
              {proximity.checkUrl && (
                <> <a href={proximity.checkUrl} target="_blank" rel="noopener noreferrer" className="font-bold text-[#FFFFFF] underline underline-offset-2">Check the map / directions →</a></>
              )}
            </p>
          )}
        </div>
      </div>

      {/* Unit / floor-plan picker + price sheets, per home */}
      <div className="grid gap-4 md:grid-cols-2 mt-6">
        {projects.slice(0, 2).map((p, i) => (
          <div key={p.id} className="border border-[#263C6D] rounded-2xl p-4">
            <div className="type-h3 text-[15px] text-[#FFFFFF] mb-1">{i === 0 ? 'Home A' : 'Home B'} — {p.title}</div>
            <p className="type-spec text-[12px] text-[#9A9CA8] mb-3">
              Project-level figures. {unitsAvailable[i].length > 0 ? 'Verified units available — pick one.' : 'No verified units on file yet — a starting price is not a verified unit price.'}
            </p>
            {unitsAvailable[i].length > 0 ? (
              <select
                data-testid={`hmc-unit-${i}`}
                value={selectedUnitIds[i] ?? ''} onChange={(e) => {
                  const id = e.target.value || null;
                  setSelectedUnitIds((prev) => { const n = [...prev]; n[i] = id; return n; });
                  const picked = unitsAvailable[i].find((u) => u.id === id);
                  setUnitLabels((prev) => { const n = [...prev]; n[i] = picked ? picked.unitLabel : ''; return n; });
                }} className={inputCls}
              >
                <option value="">Project-level (no unit picked)</option>
                {unitsAvailable[i].map((u) => <option key={u.id} value={u.id}>{unitOptionLabel(u)}</option>)}
              </select>
            ) : (
              <input
                type="text" placeholder="Unit / floor plan (optional — your label)" value={unitLabels[i]}
                onChange={(e) => setUnitLabels((prev) => { const n = [...prev]; n[i] = e.target.value; return n; })}
                className={inputCls}
              />
            )}
            {homes[i]?.unitId && homes[i]?.priceBasis && (
              <p className="type-spec text-[12px] text-[#D9D9D9] mt-2">
                Unit price {homes[i]?.priceCents !== null ? fmtCents(homes[i].priceCents as number) : 'not published'}
                {` — ${priceBasisLabel(homes[i].priceBasis)}`} (builder sheet).
              </p>
            )}
            {homes[i]?.priceConflict && (
              <p className="type-spec text-[12px] font-bold text-[#F2C14E] mt-2 leading-relaxed" data-testid={`hmc-conflict-${i}`}>
                Price check: {homes[i].priceConflict?.message}
              </p>
            )}
            {homes[i]?.sheetDate && (
              <p className="type-spec text-[12px] text-[#D9D9D9] mt-2 leading-relaxed" data-testid={`hmc-sheet-${i}`}>
                Verified against the builder sheet effective {homes[i].sheetDate}
                {homes[i].sheetStale
                  ? ` — about ${Math.max(1, Math.floor((sheetAgeDays(homes[i].sheetDate) ?? 0) / 30))} months old. Prices may have moved since then; ask Sales to confirm the current price.`
                  : '.'}
              </p>
            )}
            <label className="type-spec text-[12px] font-bold text-[#FFFFFF] block mt-4 mb-1.5">
              Builder price sheet (optional — private, never publicly listed)
            </label>
            <input
              type="file" accept=".pdf,.jpg,.jpeg,.png" disabled={uploading}
              onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadSheet(i, f); }}
              className="w-full text-[13px] text-[#D9D9D9] file:rounded-full file:border-0 file:bg-[#151C67] file:text-white file:px-4 file:py-3 file:text-[13px] file:font-bold"
            />
            {sheets[i] && (
              <p className="type-spec text-[12px] text-[#D9D9D9] mt-2 leading-relaxed">
                {sheets[i]?.fileName} — {sheets[i]?.state === 'dated' ? `sheet date ${sheets[i]?.sheetDate}` : 'undated sheet — correct the date with Sales if you know it'}
                {' · '}buyer-entered, not builder-confirmed.
              </p>
            )}
            {sheets[i]?.readability === 'unreadable' && (
              <p className="type-spec text-[12px] font-bold text-[#F2C14E] mt-2 leading-relaxed" data-testid={`hmc-unreadable-${i}`}>
                {unreadableRetakeMessage(sheets[i]?.fileName ?? '', sheets[i]?.unreadablePages ?? []) ??
                  'This copy looks unreadable — try a clearer photo or PDF.'}
              </p>
            )}
            {sheets[i]?.readability === 'unchecked' && (
              <p className="type-spec text-[12px] text-[#9A9CA8] mt-2 leading-relaxed">
                This copy could not be checked automatically — if the figures below look wrong, retake it with a clearer photo.
              </p>
            )}
            {/* Two sheets for the same home that disagree on the price:
                both values side by side with their source sheet + date.
                Neither price is picked — the disagreement is flagged and
                the buyer is asked to confirm it with Sales. */}
            {sheetConflicts[i] && (
              <div className="mt-3 border border-[#F2C14E]/60 bg-[#060D36] rounded-2xl p-4" data-testid={`hmc-sheet-conflict-${i}`}>
                <p className="type-spec text-[13px] font-bold text-[#F2C14E]">These two sheets disagree — Needs confirmation</p>
                <div className="grid gap-3 sm:grid-cols-2 mt-3">
                  {[sheetConflicts[i]!.a, sheetConflicts[i]!.b].map((side, j) => (
                    <div key={j} className="border border-[#263C6D] rounded-xl p-3">
                      <p className="type-spec text-[12px] font-bold text-[#FFFFFF] break-words">{side.fileName}</p>
                      <p className="type-spec text-[12px] text-[#9A9CA8] mt-1">
                        Sheet date {side.date ?? 'undated'}{side.dateSource ? ` (from the ${side.dateSource})` : ''}
                      </p>
                      {side.prices.map((m, k) => (
                        <p key={k} className="type-spec text-[13px] text-[#FFFFFF] mt-2">
                          <strong>{fmtCents(m.cents)}</strong> — {m.label}
                          <span className="block text-[12px] text-[#D9D9D9] italic mt-1">“{m.excerpt}” — page {m.page}</span>
                        </p>
                      ))}
                    </div>
                  ))}
                </div>
                <p className="type-spec text-[12px] text-[#D9D9D9] mt-3 leading-relaxed">{sheetConflicts[i]!.message}</p>
                <button
                  type="button"
                  data-testid={`hmc-sheet-conflict-ask-${i}`}
                  onClick={() => setQuestion(sheetConflicts[i]!.askSamDraft)}
                  className="mt-3 rounded-full border border-[#F2C14E]/60 px-4 py-3 text-[13px] font-bold text-[#FFFFFF] hover:border-[#F2C14E]"
                >
                  Ask Sales which price applies
                </button>
              </div>
            )}
            {sheetConflicts[i] === null && sheetNotes[i] && (
              <p className="type-spec text-[12px] text-[#D9D9D9] mt-2 leading-relaxed" data-testid={`hmc-sheet-note-${i}`}>
                {sheetNotes[i]}
              </p>
            )}
          </div>
        ))}
      </div>
      {uploadError && <p className="text-[13px] text-[#F2C14E] mt-3">{uploadError}</p>}

      {/* Deposit windows, per home, with cumulative totals — from the
          figures actually used: the picked unit's stored schedule when
          one is picked, else the project-level deposit_list. */}
      {cashCents !== null && (
        <div className="grid gap-4 md:grid-cols-2 mt-6">
          {projects.slice(0, 2).map((p, i) => {
            const h = homes[i];
            const w = h?.depositWindow;
            const summaryOnly = h?.depositSummaryOnly ?? true;
            if (!w) return null;
            return (
              <div key={p.id} className="border border-[#263C6D] rounded-2xl p-4">
                <div className="type-h3 text-[15px] text-[#FFFFFF] mb-2">{i === 0 ? 'Home A' : 'Home B'} — deposits</div>
                {h?.unitLabel && (
                  <p className="type-spec text-[12px] text-[#9A9CA8] mb-2">
                    {h.unitLabel}{h.priceCents !== null ? ` — ${fmtCents(h.priceCents)}` : ''}
                  </p>
                )}
                {w.needsConfirmation ? (
                  <p className="type-spec text-[13px] text-[#D9D9D9]">
                    Needs confirmation — {summaryOnly ? 'deposit due dates are not broken out for this project' : `${w.incompleteTotal ?? 'deposit schedule'} not published for this project`}.
                  </p>
                ) : w.sumMismatch ? (
                  <p className="type-spec text-[13px] text-[#D9D9D9]">
                    Deposit terms as published do not add to the stated total — shown as a summary, not a payment table.
                    {h?.statedTotalCents !== null && h?.statedTotalCents !== undefined && <> Stated total: {fmtCents(h.statedTotalCents)}.</>}
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {w.cumulative.map((c, j) => (
                      <li key={j} className="type-spec text-[13px] text-[#D9D9D9] flex justify-between gap-2">
                        <span>{fmtCents(c.amountCents)} — {c.label}</span>
                        <span className="font-bold text-[#FFFFFF]">Running total: {fmtCents(c.cumulativeCents)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="type-spec text-[13px] text-[#FFFFFF] mt-3">
                  Due in the first 90 days:{' '}
                  <strong>{w.dueWithin90Cents !== null ? fmtCents(w.dueWithin90Cents) : 'Needs confirmation'}</strong>
                  {w.dueWithin90Cents !== null && (
                    <> — {w.dueWithin90Cents <= cashCents ? `leaves you ${fmtCents(cashCents - w.dueWithin90Cents)} of your available cash` : `exceeds your available cash by ${fmtCents(w.dueWithin90Cents - cashCents)}`}</>
                  )}
                </p>
                <p className="type-spec text-[13px] text-[#D9D9D9] mt-1">
                  Next deposit after day 90:{' '}
                  {w.nextAfter90 ? `${fmtCents(w.nextAfter90.amountCents)} — ${dueLabel(w.nextAfter90.dueDays)}` : 'Needs confirmation'}
                </p>
                {summaryOnly && (
                  <p className="type-spec text-[12px] text-[#9A9CA8] mt-2">Deposit terms are published as a summary for this project — instalment dates are not broken out.</p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Deterministic summary + Ask Sales */}
      {summary && (
        <div className="mt-6 border border-[#42E5F7]/40 rounded-2xl p-5 bg-[#060D36]">
          <h3 className="type-h3 text-[16px] text-[#FFFFFF] mb-2">Your answer, in your terms</h3>
          <p className="type-spec text-[15px] text-[#FFFFFF] leading-relaxed" data-testid="hmc-summary">{summary}</p>
          <p className="type-spec text-[12px] text-[#9A9CA8] mt-2">
            Based on the figures shown above. {moveIn ? `Move-in: ${MOVE_IN_LABELS[moveIn as MoveInTiming]}.` : ''} {mustHave ? `Must-have: ${mustHave}.` : ''}
            {moveIn === 'asap' && ' Note: pre-construction occupancy is usually months away — check the estimated occupancy row before deciding.'}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={share} disabled={sharing} className="rounded-full border border-[#263C6D] bg-[#0E144E] px-5 py-3 text-[13px] font-bold text-[#FFFFFF] hover:border-[#42E5F7] disabled:opacity-60">
              {sharing ? 'Creating link…' : 'Share this comparison'}
            </button>
            {shareUrl && (
              <span className="type-spec text-[13px] text-[#D9D9D9] self-center break-all">
                Read-only link (no contact details, no private sheets): <a href={shareUrl} className="font-bold text-[#FFFFFF] underline underline-offset-2">{shareUrl}</a>
              </span>
            )}
          </div>

          {!sent ? (
            <form onSubmit={submitAskSam} className="mt-5 border-t border-[#263C6D] pt-5 space-y-4">
              <h4 className="type-h3 text-[15px] text-[#FFFFFF]">Ask Sales to confirm</h4>
              <div>
                <label htmlFor="hmc-question" className="type-spec text-[13px] font-bold text-[#FFFFFF] block mb-2">Your question (editable)</label>
                <textarea
                  id="hmc-question" rows={2} value={question} onChange={(e) => setQuestion(e.target.value)}
                  className={`${inputCls} resize-none`}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input type="text" required placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
                <input type="email" required placeholder="you@email.com" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
                <input type="tel" placeholder="Phone (optional)" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} />
              </div>
              <label className="flex items-start gap-3 text-[13px] text-[#D9D9D9] cursor-pointer leading-relaxed">
                <input type="checkbox" checked={serviceConsent} onChange={(e) => setServiceConsent(e.target.checked)} className="mt-1 accent-[#42E5F7] w-4 h-4 shrink-0" />
                <span><span className="text-[#FFFFFF] font-semibold">Required:</span> I agree Sam Sharma Realty (Century 21 Property Zone Realty Inc.) may contact me about this request.</span>
              </label>
              <label className="flex items-start gap-3 text-[13px] text-[#D9D9D9] cursor-pointer leading-relaxed">
                <input type="checkbox" checked={marketingConsent} onChange={(e) => setMarketingConsent(e.target.checked)} className="mt-1 accent-[#42E5F7] w-4 h-4 shrink-0" />
                <span><span className="text-[#FFFFFF] font-semibold">Optional:</span> send me market updates and new listings by email. You can unsubscribe anytime.</span>
              </label>
              <ConsentLinks />
              {formError && <p className="text-[13px] text-red-600">{formError}</p>}
              <button type="submit" disabled={sending} className="rounded-full bg-[#151C67] hover:bg-[#060D36] px-6 py-3 text-white font-bold text-[14px] disabled:opacity-60">
                {sending ? 'Sending…' : 'Ask Sales to confirm'}
              </button>
              <p className="type-spec text-[12px] text-[#9A9CA8]">Nothing is sent until you press “Ask Sales to confirm”. Your contact details stay with Sam&apos;s team — they are never in a share link.</p>
            </form>
          ) : (
            <div className="mt-5 border-t border-[#263C6D] pt-5" data-testid="hmc-sent">
              <p className="type-spec text-[14px] font-bold text-[#FFFFFF]">✓ Request received — Sam&apos;s team will confirm and reply.</p>
              <p className="type-spec text-[13px] text-[#D9D9D9] mt-1">Your question and the comparison you saw are saved with your request.</p>
            </div>
          )}
        </div>
      )}
      {cashCents === null && (
        <p className="type-spec text-[13px] text-[#9A9CA8] mt-6">Enter your available cash above to see the answer in your terms.</p>
      )}
    </section>
  );
}
