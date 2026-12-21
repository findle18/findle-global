'use client';

import { useEffect, useState } from 'react';
import type { SessionAnswer } from '../../lib/help-me-choose';

// Answers to your questions — the buyer-facing surface for builder /
// admin answers on a shared comparison (/compare?share=<token>).
//
// When the Sales team or a builder answers an open question about one of
// the compared projects, the answer appears here with who supplied it,
// when, and which project/unit it applies to. Answers that arrived
// AFTER the comparison was shared are flagged "New since you shared
// this" — newer information is flagged, never silently swapped in.
// Earlier answers stay listed with their dates; a newer answer never
// overwrites an earlier one. Only answers about the compared projects
// are shown.

export default function ShareAnswers({ token }: { token: string }) {
  const [answers, setAnswers] = useState<SessionAnswer[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const r = await fetch(`/api/help-me-choose/session/answers?token=${encodeURIComponent(token)}`);
        const d = await r.json().catch(() => ({}));
        if (cancelled) return;
        if (!r.ok) { setFailed(true); return; }
        setAnswers(Array.isArray(d?.answers) ? d.answers : []);
      } catch {
        if (!cancelled) setFailed(true);
      }
    }
    if (token) load();
    return () => { cancelled = true; };
  }, [token]);

  // Explained failure, never a silently missing surface (Dec 21, 2026).
  if (failed) {
    return (
      <section
        className="mb-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] px-5 py-4"
        aria-label="Answers to your questions"
        data-testid="share-answers"
      >
        <h2 className="type-h3 text-[16px] text-[#FFFFFF] mb-1">Answers to your questions</h2>
        <p className="type-spec text-[13px] text-[#D9D9D9] leading-relaxed">
          Answers couldn&apos;t load just now — reopen this link in a moment, or ask Sales and we&apos;ll
          confirm directly.
        </p>
      </section>
    );
  }

  return (
    <section
      className="mb-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] px-5 py-4"
      aria-label="Answers to your questions"
      data-testid="share-answers"
    >
      <h2 className="type-h3 text-[16px] text-[#FFFFFF] mb-1">Answers to your questions</h2>
      {answers === null ? (
        <p className="type-spec text-[13px] text-[#9A9CA8]">Checking for answers…</p>
      ) : answers.length === 0 ? (
        <p className="type-spec text-[13px] text-[#D9D9D9] leading-relaxed">
          No answers yet — when the Sales team confirms a figure with the builder, the answer appears here
          with who supplied it and when.
        </p>
      ) : (
        <ul className="space-y-4 mt-3">
          {answers.map((a) => (
            <li key={a.id} className="border-t border-[#263C6D] pt-3 first:border-t-0 first:pt-0" data-testid="share-answer">
              {a.isNew && (
                <span className="inline-block rounded-full bg-[#42E5F7] text-[#060D36] px-3 py-1 text-[11px] font-bold mb-2">
                  New since you shared this
                </span>
              )}
              <p className="type-spec text-[13px] font-bold text-[#FFFFFF] leading-relaxed">Q: {a.question}</p>
              <p className="type-spec text-[14px] text-[#D9D9D9] leading-relaxed mt-1">{a.answer}</p>
              <p className="type-spec text-[12px] text-[#9A9CA8] mt-2">
                Answered by {a.suppliedBy}
                {a.answeredAt ? ` · ${new Date(a.answeredAt).toLocaleString('en-CA')}` : ''}
                {a.projectTitle ? ` · ${a.projectTitle}` : ''}
                {a.unitLabel ? ` · ${a.unitLabel}` : ''}
                {a.category ? ` · ${a.category.replace(/_/g, ' ')}` : ''}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
