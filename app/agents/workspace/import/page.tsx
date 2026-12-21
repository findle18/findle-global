// Findle Experts — /agents/workspace/import, CRM item 5 (2026-11-26).
// One page: add ONE lead by hand, or bring in a list from a CSV
// file. Plus the agent's own import log.
//
// Rules the page states plainly, and the API enforces server-side:
// only add people who agreed to be contacted — no consent, no lead.
// Marketing consent is a separate, optional choice. A preview
// always comes before an import: nothing is imported silently, and
// duplicates are skipped, never double-created. New leads show up
// in the pipeline right away.
//
// One question per panel, plain-English headings, big numbers.
// Mobile-first: stacked panels, no horizontal overflow at 390px.
'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { agentAccessToken, loadAgentGate, type AgentGate } from '../gate';
import { IMPORT_BUYER_TYPES } from '../../../../lib/agent-lead-import';
import type { ImportLogRow } from '../../../../lib/agent-lead-import';
import {
  ImportLogTable,
  ImportStatCards,
  ValidationPreviewTable,
  type ImportPreviewRowView,
} from '../../../components/import/ImportPanels';

const inputCls =
  'w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px] outline-none focus:border-[#42E5F7]';
const labelCls = 'block text-[11px] uppercase tracking-wide text-[#9A9CA8] mb-1';
const btnCls = 'rounded-xl bg-[#42E5F7] px-4 py-2.5 text-[14px] font-bold text-[#060D36]';

type PreviewSummary = {
  rowsTotal: number;
  rowsValid: number;
  rowsInvalid: number;
  rowsDuplicate: number;
  rowsMissingConsent: number;
};

type Preview = {
  filename: string;
  summary: PreviewSummary;
  rows: ImportPreviewRowView[];
};

export default function AgentImportPage() {
  const [gate, setGate] = useState<AgentGate | null>(null);
  const [imports, setImports] = useState<ImportLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Manual add.
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [targetProperty, setTargetProperty] = useState('');
  const [buyerType, setBuyerType] = useState('Buyer');
  const [notes, setNotes] = useState('');
  const [serviceConsent, setServiceConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addNotice, setAddNotice] = useState('');

  // CSV import.
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [csvText, setCsvText] = useState('');
  const [csvName, setCsvName] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [checking, setChecking] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importNotice, setImportNotice] = useState('');

  const loadLog = useCallback(async () => {
    const token = await agentAccessToken();
    if (!token) return;
    const res = await fetch('/api/agent/leads/imports', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = (await res.json()) as { imports?: ImportLogRow[]; error?: string };
    if (!res.ok) throw new Error(json.error || 'Could not load the import log.');
    setImports(json.imports || []);
  }, []);

  useEffect(() => {
    async function init() {
      try {
        const g = await loadAgentGate();
        setGate(g);
        if (g.kind === 'ok') await loadLog();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load this page.');
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [loadLog]);

  async function api(path: string, method: string, body: unknown) {
    const token = await agentAccessToken();
    if (!token) throw new Error('Not signed in.');
    const res = await fetch(path, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as Record<string, unknown>;
    if (!res.ok) throw new Error(typeof json.error === 'string' ? json.error : 'Something went wrong.');
    return json;
  }

  async function addLead(e: React.FormEvent) {
    e.preventDefault();
    setAddNotice('');
    setError('');
    setAdding(true);
    try {
      await api('/api/agent/leads', 'POST', {
        fullName,
        phone: phone || null,
        email: email || null,
        targetProperty: targetProperty || null,
        buyerType,
        notes: notes || null,
        serviceConsent,
        marketingConsent,
      });
      setAddNotice(`${fullName.trim()} was added to your pipeline.`);
      setFullName('');
      setPhone('');
      setEmail('');
      setTargetProperty('');
      setBuyerType('Buyer');
      setNotes('');
      setServiceConsent(false);
      setMarketingConsent(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add the lead.');
    } finally {
      setAdding(false);
    }
  }

  function pickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportNotice('');
    setPreview(null);
    setCsvName(file.name);
    const reader = new FileReader();
    reader.onload = () => setCsvText(String(reader.result || ''));
    reader.readAsText(file);
  }

  async function checkFile() {
    if (!csvText) {
      setError('Choose a CSV file first.');
      return;
    }
    setError('');
    setImportNotice('');
    setChecking(true);
    try {
      const json = await api('/api/agent/leads/import', 'POST', {
        csv: csvText,
        filename: csvName || 'upload.csv',
        dryRun: true,
      });
      setPreview({
        filename: String(json.filename || csvName),
        summary: json.summary as PreviewSummary,
        rows: json.rows as ImportPreviewRowView[],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not check the file.');
    } finally {
      setChecking(false);
    }
  }

  async function confirmImport() {
    if (!preview || preview.summary.rowsValid === 0) return;
    setError('');
    setImportNotice('');
    setImporting(true);
    try {
      const json = await api('/api/agent/leads/import', 'POST', {
        csv: csvText,
        filename: csvName || 'upload.csv',
        confirm: true,
      });
      const summary = json.summary as PreviewSummary & { rowsImported: number; rowsSkipped: number };
      setImportNotice(
        `${summary.rowsImported} lead${summary.rowsImported === 1 ? '' : 's'} imported into your pipeline` +
          (summary.rowsSkipped > 0 ? ` · ${summary.rowsSkipped} skipped.` : '.'),
      );
      setPreview(null);
      setCsvText('');
      setCsvName('');
      if (fileRef.current) fileRef.current.value = '';
      await loadLog();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import the file.');
    } finally {
      setImporting(false);
    }
  }

  if (loading || !gate) {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Add &amp; import leads</h1>
        <p className="mt-2 text-white/70">{error || 'Loading…'}</p>
      </div>
    );
  }
  if (gate.kind !== 'ok') {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Add &amp; import leads</h1>
        <p className="mt-2 text-white/70">
          {gate.kind === 'pending'
            ? 'Your agent request is pending activation — you can add and import leads once active.'
            : 'This workspace is for agents on Findle Experts.'}{' '}
          <Link href="/agents/signup" className="text-[#42E5F7] underline">
            Request an agent profile →
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="mt-6 space-y-8">
      <div>
        <h1 className="text-[26px] font-bold">Add &amp; import leads</h1>
        <p className="mt-1 text-[14px] text-white/70">
          Your contacts, your consent, your responsibility. Only add people who agreed to be contacted — no
          consent, no lead. New leads show up in your pipeline right away.
        </p>
      </div>
      {error ? (
        <p className="rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p>
      ) : null}
      {addNotice ? (
        <p className="rounded-lg bg-[#42E5F7]/10 px-4 py-3 text-[14px] text-[#42E5F7]">
          {addNotice}{' '}
          <Link href="/agents/workspace/pipeline" className="underline">
            View in pipeline →
          </Link>
        </p>
      ) : null}
      {importNotice ? (
        <p className="rounded-lg bg-[#42E5F7]/10 px-4 py-3 text-[14px] text-[#42E5F7]">
          {importNotice}{' '}
          <Link href="/agents/workspace/pipeline" className="underline">
            View in pipeline →
          </Link>
        </p>
      ) : null}

      {/* ── Add one lead ──────────────────────────────────────────── */}
      <section aria-label="Add one lead">
        <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8B93B8]">Add one lead</h2>
        <form
          onSubmit={addLead}
          className="mt-3 space-y-3 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5"
        >
          <div>
            <label className={labelCls} htmlFor="imp-name">Full name</label>
            <input
              id="imp-name"
              className={inputCls}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls} htmlFor="imp-phone">Phone</label>
              <input
                id="imp-phone"
                className={inputCls}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. 905 555 0142"
                autoComplete="tel"
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="imp-email">Email</label>
              <input
                id="imp-email"
                type="email"
                className={inputCls}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
              />
            </div>
          </div>
          <p className="text-[12px] text-[#9A9CA8]">A phone number or an email — at least one, so you can reach them.</p>
          <div>
            <label className={labelCls} htmlFor="imp-project">Project they asked about</label>
            <input
              id="imp-project"
              className={inputCls}
              value={targetProperty}
              onChange={(e) => setTargetProperty(e.target.value)}
              placeholder="e.g. Rolling Woods — Brampton"
            />
          </div>
          <div>
            <label className={labelCls} htmlFor="imp-type">What kind of buyer?</label>
            <select
              id="imp-type"
              className={inputCls}
              value={buyerType}
              onChange={(e) => setBuyerType(e.target.value)}
            >
              {IMPORT_BUYER_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="imp-notes">Notes</label>
            <textarea
              id="imp-notes"
              className={inputCls}
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Anything worth remembering about this lead."
            />
          </div>
          <label className="flex items-start gap-2 text-[14px] text-white/85">
            <input
              type="checkbox"
              checked={serviceConsent}
              onChange={(e) => setServiceConsent(e.target.checked)}
              className="mt-1"
            />
            <span>
              This person agreed to be contacted about their enquiry (service-contact consent, required).
            </span>
          </label>
          <label className="flex items-start gap-2 text-[14px] text-white/85">
            <input
              type="checkbox"
              checked={marketingConsent}
              onChange={(e) => setMarketingConsent(e.target.checked)}
              className="mt-1"
            />
            <span>This person also agreed to marketing messages (optional, separate).</span>
          </label>
          <button type="submit" disabled={adding} className={btnCls}>
            {adding ? 'Adding…' : 'Add lead'}
          </button>
        </form>
      </section>

      {/* ── Import from a CSV file ─────────────────────────────────── */}
      <section aria-label="Import from a CSV file">
        <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8B93B8]">
          Import from a CSV file
        </h2>
        <div className="mt-3 space-y-3 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <p className="text-[14px] text-white/85">
            Bring in your own list — up to 500 leads per file. Every row needs a name, a phone number or an
            email, and a yes in the service-consent column. Rows that are missing those, or that are already
            in the system, are skipped — never double-created.
          </p>
          <p className="text-[14px]">
            <a href="/agent-lead-import-template.csv" download className="font-semibold text-[#42E5F7] underline">
              Download the CSV template →
            </a>
          </p>
          <div>
            <label className={labelCls} htmlFor="imp-file">Choose your CSV file</label>
            <input
              ref={fileRef}
              id="imp-file"
              type="file"
              accept=".csv,text/csv"
              onChange={pickFile}
              className="w-full text-[14px] text-white/80"
            />
          </div>
          {csvName ? <p className="text-[13px] text-white/70">File: {csvName}</p> : null}
          <button type="button" onClick={checkFile} disabled={!csvText || checking} className={btnCls}>
            {checking ? 'Checking…' : 'Check this file'}
          </button>
          {preview ? (
            <div className="pt-2">
              <h3 className="text-[15px] font-bold">Check before you import — {preview.filename}</h3>
              <p className="mt-1 text-[13px] text-white/70">
                Only the rows marked Ready will be imported. The rest are skipped, for the reason shown.
              </p>
              <div className="mt-3">
                <ImportStatCards
                  total={preview.summary.rowsTotal}
                  valid={preview.summary.rowsValid}
                  invalid={preview.summary.rowsInvalid}
                  duplicates={preview.summary.rowsDuplicate}
                  missingConsent={preview.summary.rowsMissingConsent}
                />
              </div>
              <ValidationPreviewTable rows={preview.rows} />
              <button
                type="button"
                onClick={confirmImport}
                disabled={importing || preview.summary.rowsValid === 0}
                className={`${btnCls} mt-4`}
              >
                {importing
                  ? 'Importing…'
                  : preview.summary.rowsValid === 0
                    ? 'Nothing ready to import'
                    : `Import ${preview.summary.rowsValid} lead${preview.summary.rowsValid === 1 ? '' : 's'}`}
              </button>
            </div>
          ) : null}
        </div>
      </section>

      {/* ── Your imports ──────────────────────────────────────────── */}
      <section aria-label="Your imports">
        <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8B93B8]">Your imports</h2>
        <div className="mt-3 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <ImportLogTable imports={imports} />
        </div>
      </section>
    </div>
  );
}
