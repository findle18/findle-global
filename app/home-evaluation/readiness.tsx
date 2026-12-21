'use client';
// Sale-readiness (Sam, Dec 19, 2026 — approved preview). Rule-based
// score /100: Pricing evidence 30, Condition 25, Presentation 25,
// Timing 20, from the seller's answers + asking-price evidence.
// Estimate only, not an appraisal or market value. Under 8 comps the
// pricing component is "Insufficient evidence" and the score is a
// partial score capped at 70. No contact info needed; answers stay in
// the browser unless the seller chooses the optional REALTOR® review.
import { useState } from 'react';
import {
  DEFAULT_ANSWERS,
  rankedImprovements,
  readinessBreakdown,
  readinessSummary,
  type Condition,
  type Presentation,
  type ReadinessAnswers,
  type Timeline,
} from '../../lib/readiness';

const chip = (active: boolean): React.CSSProperties => ({
  border: active ? '2px solid #076B7A' : '1px solid #B9CBD6',
  background: active ? '#E6F6F9' : '#fff',
  color: '#0B1533',
  borderRadius: 999,
  padding: '10px 16px',
  fontWeight: 800,
  fontSize: 14,
  cursor: 'pointer',
  minHeight: 44,
});

const GROUPS: {
  key: keyof ReadinessAnswers;
  legend: string;
  options: { value: string; label: string }[];
}[] = [
  {
    key: 'condition',
    legend: 'Home condition',
    options: [
      { value: 'updated', label: 'Updated' },
      { value: 'mostly-original', label: 'Mostly original' },
      { value: 'needs-work', label: 'Needs work' },
    ],
  },
  {
    key: 'presentation',
    legend: 'Presentation today',
    options: [
      { value: 'photo-ready', label: 'Decluttered & photo-ready' },
      { value: 'lived-in', label: 'Lived-in' },
      { value: 'needs-declutter', label: 'Needs decluttering' },
    ],
  },
  {
    key: 'timeline',
    legend: 'Selling timeline',
    options: [
      { value: 'now', label: 'Now' },
      { value: '1-3', label: '1–3 months' },
      { value: '3-6', label: '3–6 months' },
      { value: 'exploring', label: 'Just exploring' },
    ],
  },
];

function Bar({ label, points, max }: { label: string; points: number | null; max: number }) {
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 14 }}>
        <strong style={{ color: '#0B1533' }}>{label}</strong>
        <span style={{ color: '#40536B', fontWeight: 700 }}>
          {points === null ? 'Insufficient evidence' : `${points} / ${max}`}
        </span>
      </div>
      <div
        role="img"
        aria-label={`${label}: ${points === null ? 'insufficient evidence' : `${points} of ${max}`}`}
        style={{ height: 10, borderRadius: 999, background: '#E4EEF3', marginTop: 6, overflow: 'hidden' }}
      >
        <div
          style={{
            height: '100%',
            width: `${points === null ? 0 : (points / max) * 100}%`,
            background: '#0E9BB5',
            borderRadius: 999,
            transition: 'width .3s ease',
          }}
        />
      </div>
    </div>
  );
}

export default function SaleReadiness({
  comps,
  onChange,
}: {
  comps: number;
  onChange?: (summary: string) => void;
}) {
  const [answers, setAnswers] = useState<ReadinessAnswers>(DEFAULT_ANSWERS);
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const b = readinessBreakdown(answers, comps, done);
  const ranked = rankedImprovements(answers);

  const emit = (a: ReadinessAnswers, d: ReadonlySet<string>) =>
    onChange?.(readinessSummary(a, comps, d));

  const pick = (key: keyof ReadinessAnswers, value: string) => {
    const next = {
      ...answers,
      [key]: value as Condition & Presentation & Timeline,
    } as ReadinessAnswers;
    setAnswers(next);
    emit(next, done);
  };

  const toggle = (id: string) => {
    const next = new Set(done);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setDone(next);
    emit(answers, next);
  };

  return (
    <section
      aria-label="Sale-readiness score and ranked pre-listing improvements"
      style={{
        display: 'grid', gap: 14, background: '#fff',
        border: '2px solid #42E5F7', borderRadius: 24, padding: 24,
      }}
    >
      <div>
        <p style={{ margin: '0 0 6px', fontSize: 13, fontWeight: 900, letterSpacing: '.06em', color: '#076B7A' }}>
          SALE-READINESS CHECK
        </p>
        <h2 style={{ margin: 0, fontSize: 22, color: '#0B1533' }}>
          How ready is your home to list?
        </h2>
        <p style={{ margin: '8px 0 0', color: '#40536B', lineHeight: 1.65 }}>
          Adjust the answers to match your home today — no contact details needed.
          Estimate based on your answers and asking-price evidence — not an appraisal
          or market value, and no step is claimed to add a specific dollar amount.
        </p>
      </div>

      {GROUPS.map((g) => (
        <fieldset
          key={g.key}
          style={{ border: 0, borderTop: '1px solid #EEF3F6', margin: 0, padding: '12px 0 0' }}
        >
          <legend style={{ fontWeight: 900, color: '#0B1533', fontSize: 15, padding: 0 }}>
            {g.legend}
          </legend>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            {g.options.map((o) => (
              <button
                key={o.value}
                type="button"
                aria-pressed={answers[g.key] === o.value}
                onClick={() => pick(g.key, o.value)}
                style={chip(answers[g.key] === o.value)}
              >
                {o.label}
              </button>
            ))}
          </div>
        </fieldset>
      ))}

      <div aria-live="polite" style={{ background: '#F6F8F9', borderRadius: 16, padding: 18, display: 'grid', gap: 12 }}>
        <div>
          <p style={{ margin: 0, fontSize: 13, fontWeight: 900, letterSpacing: '.06em', color: '#076B7A' }}>
            {b.partial ? 'YOUR PARTIAL SALE-READINESS SCORE' : 'YOUR SALE-READINESS SCORE'}
          </p>
          <p style={{ margin: '6px 0 0', fontSize: 'clamp(32px,6vw,44px)', fontWeight: 950, color: '#0B1533', lineHeight: 1.1 }}>
            {b.total} / 100
          </p>
          {b.partial && (
            <p style={{ margin: '6px 0 0', color: '#40536B', lineHeight: 1.6 }}>
              Partial score, capped at {b.cap}: fewer than 8 comparable active listings,
              so pricing evidence is insufficient — the same reason no estimate number
              is shown above.
            </p>
          )}
        </div>
        <Bar label="Pricing evidence" points={b.pricing} max={30} />
        <Bar label="Condition" points={b.condition} max={25} />
        <Bar label="Presentation" points={b.presentation} max={25} />
        <Bar label="Timing" points={b.timing} max={20} />
      </div>

      <div>
        <h3 style={{ margin: '0 0 8px', fontSize: 16, color: '#0B1533' }}>
          Ranked pre-listing improvements — start at the top
        </h3>
        <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 10 }}>
          {ranked.map((item, i) => {
            const isDone = done.has(item.id);
            return (
              <li
                key={item.id}
                style={{
                  border: '1px solid #E4EEF3', borderRadius: 16, padding: 14,
                  background: isDone ? '#F0FAF4' : '#fff',
                }}
              >
                <label style={{ display: 'flex', gap: 12, alignItems: 'flex-start', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={isDone}
                    onChange={() => toggle(item.id)}
                    aria-label={`Mark done: ${item.title}`}
                    style={{ width: 22, height: 22, marginTop: 2, flex: '0 0 auto' }}
                  />
                  <span style={{ color: '#24344D', lineHeight: 1.6 }}>
                    <strong style={{ color: '#0B1533' }}>
                      {i + 1}. {item.title}
                    </strong>{' '}
                    <span style={{ fontWeight: 800, color: '#076B7A' }}>+{item.points} pts</span>
                    <br />
                    {item.why}
                    <br />
                    <span style={{ fontSize: 13, color: '#52657D', fontWeight: 700 }}>
                      Impact {item.impact} · Effort {item.effort} · Cost {item.cost} (relative — get quotes)
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ol>
        <p style={{ margin: '12px 0 0', fontSize: 13, color: '#52657D', lineHeight: 1.6 }}>
          Tick an improvement done and the score updates. This score does not change
          the asking-price range, is not market value, and does not predict sale price
          or time to sell.
        </p>
      </div>
    </section>
  );
}
