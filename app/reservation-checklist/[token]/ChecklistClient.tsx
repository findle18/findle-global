'use client';

import { useState } from 'react';

// "My reservation checklist" client (2026-11-26).
//
// Per item: date, amount, responsible person, contact, source. Mark
// complete / flag a question for Sam. Occupancy dates are visibly
// labelled estimates; "Confirm date" shows where no document establishes
// a deadline. A revised date shows previous AND updated values until
// the buyer reviews the change.

interface Item {
  id: string;
  kind: string;
  label: string;
  due_date: string | null;
  date_is_estimate: boolean;
  date_needs_confirmation: boolean;
  amount_cents: number | null;
  responsible_person: string | null;
  contact: string | null;
  source: string | null;
  source_date: string | null;
  done: boolean;
  done_at: string | null;
  question: string | null;
  question_status: string;
  sort: number;
}

interface Revision {
  id: string;
  item_id: string;
  field: string;
  previous_value: string | null;
  updated_value: string | null;
  changed_at: string;
  source: string | null;
  reviewed: boolean;
}

function fmt(cents: number | null): string | null {
  if (cents === null) return null;
  return '$' + Math.round(cents / 100).toLocaleString('en-CA');
}

export default function ChecklistClient({ token, initial }: { token: string; initial: { title: string; items: Item[]; revisions: Revision[] } }) {
  const [items, setItems] = useState<Item[]>(initial.items || []);
  const [revisions, setRevisions] = useState<Revision[]>(initial.revisions || []);
  const [msg, setMsg] = useState<string | null>(null);
  const [questionFor, setQuestionFor] = useState<string | null>(null);
  const [questionText, setQuestionText] = useState('');
  const [reviseFor, setReviseFor] = useState<string | null>(null);
  const [reviseDate, setReviseDate] = useState('');

  async function reload() {
    const res = await fetch(`/api/reservation-checklist?token=${encodeURIComponent(token)}`);
    if (res.ok) {
      const data = await res.json();
      setItems(data.items || []);
      setRevisions(data.revisions || []);
    }
  }

  async function patch(itemId: string, body: Record<string, unknown>) {
    const res = await fetch('/api/reservation-checklist', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, itemId, ...body }),
    });
    const data = await res.json().catch(() => ({}));
    setMsg(res.ok ? (data.note as string) || 'Saved.' : (data.error as string) || 'Could not save.');
    if (res.ok) await reload();
  }

  const doneCount = items.filter((i) => i.done).length;

  return (
    <main className="min-h-screen bg-[#060D36]">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <h1 className="type-h1 text-[28px] sm:text-[34px] text-[#FFFFFF] mb-2">{initial.title}</h1>
        <p className="type-spec text-[14px] text-[#9A9CA8] leading-relaxed mb-6">
          {doneCount} of {items.length} done. Occupancy dates are estimates until the builder confirms
          them. Where a date says &ldquo;Confirm date&rdquo;, no document on file establishes a deadline yet.
        </p>
        {msg && <p data-testid="checklist-msg" className="type-spec text-[14px] text-[#42E5F7] mb-4">{msg}</p>}
        <div className="space-y-3">
          {items.map((item) => {
            const itemRevisions = revisions.filter((r) => r.item_id === item.id && !r.reviewed);
            return (
              <article key={item.id} data-testid={`checklist-item-${item.kind}-${item.sort}`}
                className={`bg-[#0E144E] border rounded-3xl p-5 sm:p-6 ${item.done ? 'border-[#42E5F7]' : 'border-[#263C6D]'}`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="type-spec text-[15px] font-bold text-[#FFFFFF] leading-snug">{item.label}</h2>
                    <p className="type-spec text-[13px] text-[#9A9CA8] mt-1">
                      {item.kind.replace('_', ' ')}
                      {item.amount_cents !== null ? ` · ${fmt(item.amount_cents)}` : ''}
                      {item.responsible_person ? ` · ${item.responsible_person}` : ''}
                      {item.contact ? ` · ${item.contact}` : ''}
                    </p>
                    <p className="type-spec text-[13px] text-[#D9D9D9] mt-1">
                      {item.due_date ? (
                        <>Due {item.due_date}{item.date_is_estimate ? ' (estimate)' : ''}</>
                      ) : item.date_needs_confirmation ? (
                        <>Confirm date — no document on file establishes this deadline yet.</>
                      ) : (
                        'No date set.'
                      )}
                    </p>
                    {item.source && (
                      <p className="type-spec text-[12px] text-[#9A9CA8] mt-1">
                        Source: {item.source}{item.source_date ? ` (${item.source_date})` : ''}
                      </p>
                    )}
                    {itemRevisions.map((r) => (
                      <p key={r.id} data-testid="checklist-revision" className="type-spec text-[13px] text-[#FFD166] mt-2 leading-relaxed">
                        Date revised: was {r.previous_value ?? 'not set'}, now {r.updated_value}
                        {r.source ? ` (${r.source})` : ''}. Review before this replaces your reminder.
                        <button type="button" onClick={() => patch(item.id, { action: 'review-revision', revisionId: r.id })}
                          className="ml-2 underline font-bold text-white min-h-[44px] px-2">
                          I&apos;ve reviewed it
                        </button>
                      </p>
                    ))}
                    {item.question_status === 'pending' && (
                      <p data-testid="checklist-question-pending" className="type-spec text-[13px] text-[#42E5F7] mt-2">
                        Question flagged for Sam: &ldquo;{item.question}&rdquo;
                      </p>
                    )}
                  </div>
                  <button type="button" data-testid={`checklist-done-${item.sort}`}
                    onClick={() => patch(item.id, { action: item.done ? 'reopen' : 'complete' })}
                    className="shrink-0 min-h-[44px] min-w-[44px] rounded-full border border-[#42E5F7] px-4 py-3 text-[13px] font-bold text-white">
                    {item.done ? '✓ Done' : 'Mark done'}
                  </button>
                </div>
                <div className="flex flex-wrap gap-3 mt-4">
                  <button type="button" onClick={() => { setQuestionFor(questionFor === item.id ? null : item.id); setQuestionText(''); }}
                    className="min-h-[44px] rounded-full bg-[#151C67] px-5 py-3 text-[13px] font-bold text-white">
                    Flag a question for Sam
                  </button>
                  <button type="button" onClick={() => { setReviseFor(reviseFor === item.id ? null : item.id); setReviseDate(item.due_date || ''); }}
                    className="min-h-[44px] rounded-full border border-[#263C6D] px-5 py-3 text-[13px] font-bold text-white">
                    Confirm / revise date
                  </button>
                </div>
                {questionFor === item.id && (
                  <div className="mt-4">
                    <textarea value={questionText} onChange={(e) => setQuestionText(e.target.value)} rows={2}
                      placeholder="What should Sam confirm about this item?"
                      data-testid="checklist-question-input"
                      className="w-full rounded-2xl bg-[#060D36] border border-[#263C6D] px-4 py-3.5 text-[14px] text-white placeholder:text-[#9A9CA8] focus:border-[#42E5F7] focus:outline-none" />
                    <button type="button" data-testid="checklist-question-send"
                      onClick={() => { patch(item.id, { action: 'question', question: questionText }); setQuestionFor(null); }}
                      className="mt-3 min-h-[44px] rounded-full bg-[#42E5F7] px-6 py-3 text-[13px] font-bold text-[#060D36]">
                      Send question to Sam
                    </button>
                  </div>
                )}
                {reviseFor === item.id && (
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <input type="date" value={reviseDate} onChange={(e) => setReviseDate(e.target.value)}
                      data-testid="checklist-revise-date"
                      className="min-h-[44px] rounded-2xl bg-[#060D36] border border-[#263C6D] px-4 py-3.5 text-[14px] text-white focus:border-[#42E5F7] focus:outline-none" />
                    <button type="button" data-testid="checklist-revise-save"
                      onClick={() => { patch(item.id, { action: 'revise-date', dueDate: reviseDate, source: 'Buyer update' }); setReviseFor(null); }}
                      className="min-h-[44px] rounded-full bg-[#42E5F7] px-6 py-3 text-[13px] font-bold text-[#060D36]">
                      Save revised date
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
        <p className="type-spec text-[12px] text-[#9A9CA8] mt-8 leading-relaxed">
          Keep this link — it is your private checklist. Dates labelled &ldquo;estimate&rdquo; are
          builder estimates, not confirmed dates.
        </p>
      </div>
    </main>
  );
}
