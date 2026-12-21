// Findle Experts — Import presentational components, CRM item 5 (2026-11-26).
// Shared by the agent import page and the screenshot check, so the
// views cannot drift. Plain-English headings, one question per
// panel, big numbers. No data fetching here — the page passes
// synthetic-or-live rows in.
import React from 'react';
import type { ImportLogRow } from '../../../lib/agent-lead-import';

/** One previewed CSV row (the validation preview table). */
export type ImportPreviewRowView = {
  rowNumber: number;
  fullName: string;
  phone: string | null;
  email: string | null;
  targetProperty: string | null;
  valid: boolean;
  errors: string[];
};

export function ImportStatCards({
  total,
  valid,
  invalid,
  duplicates,
  missingConsent,
}: {
  total: number;
  valid: number;
  invalid: number;
  duplicates: number;
  missingConsent: number;
}) {
  const cards: Array<{ value: string; label: string; color: string }> = [
    { value: String(total), label: 'Rows in the file', color: '#FFFFFF' },
    { value: String(valid), label: 'Ready to import', color: '#42E5F7' },
    { value: String(invalid), label: 'Will be skipped', color: '#F5A623' },
    { value: String(duplicates), label: 'Already in the system', color: '#9A9CA8' },
    { value: String(missingConsent), label: 'No consent given', color: '#F87171' },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
      {cards.map((c) => (
        <div key={c.label} className="rounded-xl bg-[#060D36] px-4 py-3">
          <div className="text-[28px] font-bold leading-none" style={{ color: c.color }}>
            {c.value}
          </div>
          <div className="mt-1 text-[12px] text-[#9A9CA8]">{c.label}</div>
        </div>
      ))}
    </div>
  );
}

export function ValidationPreviewTable({ rows }: { rows: ImportPreviewRowView[] }) {
  if (rows.length === 0) {
    return <p className="mt-3 text-[14px] text-white/70">No rows to preview yet.</p>;
  }
  return (
    <div className="mt-3 overflow-x-auto rounded-xl border border-[#263C6D]">
      <table className="w-full min-w-[560px] text-left text-[14px]">
        <thead>
          <tr className="bg-[#060D36] text-[12px] uppercase tracking-wide text-[#8B93B8]">
            <th className="px-3 py-2 font-semibold">Row</th>
            <th className="px-3 py-2 font-semibold">Name</th>
            <th className="px-3 py-2 font-semibold">Contact</th>
            <th className="px-3 py-2 font-semibold">Project</th>
            <th className="px-3 py-2 font-semibold">Result</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.rowNumber} className="border-t border-[#263C6D] align-top">
              <td className="px-3 py-2 text-white/70">{r.rowNumber}</td>
              <td className="px-3 py-2 font-semibold text-white">
                {r.fullName || '—'}
                {!r.valid ? (
                  <span className="mt-1 block font-normal text-[#F5A623]">{r.errors.join(' ')}</span>
                ) : null}
              </td>
              <td className="px-3 py-2 text-white/80">
                {[r.phone, r.email].filter(Boolean).join(' · ') || '—'}
              </td>
              <td className="px-3 py-2 text-white/80">{r.targetProperty || '—'}</td>
              <td className="px-3 py-2">
                {r.valid ? (
                  <span className="font-semibold text-[#42E5F7]">Ready</span>
                ) : (
                  <span className="text-[#F5A623]">{r.errors.join(' ')}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ImportLogTable({ imports }: { imports: ImportLogRow[] }) {
  if (imports.length === 0) {
    return (
      <p className="mt-3 rounded-xl bg-[#060D36] px-4 py-3 text-[14px] text-white/70">
        No imports yet. Your first confirmed import will show up here.
      </p>
    );
  }
  return (
    <div className="mt-3 overflow-x-auto rounded-xl border border-[#263C6D]">
      <table className="w-full min-w-[560px] text-left text-[14px]">
        <thead>
          <tr className="bg-[#060D36] text-[12px] uppercase tracking-wide text-[#8B93B8]">
            <th className="px-3 py-2 font-semibold">File</th>
            <th className="px-3 py-2 font-semibold">Date</th>
            <th className="px-3 py-2 font-semibold">Rows</th>
            <th className="px-3 py-2 font-semibold">Imported</th>
            <th className="px-3 py-2 font-semibold">Skipped</th>
          </tr>
        </thead>
        <tbody>
          {imports.map((imp) => (
            <tr key={imp.id} className="border-t border-[#263C6D] align-top">
              <td className="px-3 py-2 font-semibold text-white">
                {imp.filename}
                {imp.agent_name ? <span className="block font-normal text-white/60">{imp.agent_name}</span> : null}
              </td>
              <td className="px-3 py-2 text-white/80">
                {new Date(imp.created_at).toLocaleDateString('en-CA')}
              </td>
              <td className="px-3 py-2 text-white/80">{imp.rows_total}</td>
              <td className="px-3 py-2 font-semibold text-[#42E5F7]">{imp.rows_imported}</td>
              <td className="px-3 py-2 text-white/80">{imp.rows_skipped}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
