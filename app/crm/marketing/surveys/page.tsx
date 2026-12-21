'use client';
// Surveys: rating/choice/text builder, dry-run campaign step, responses
// tied to contact/email, aggregated results.
import React, { useState } from 'react';
import { cardCls } from '../../useCrmData';
import { Chip, SectionTitle, Capped } from '../../ui';
import { MktHeader, useMktTable, FallbackBanner, Msg, Field, inputCls, btnCls, btnGhost, Gated } from '../shared';
import { aggregateSurvey, type SurveyQuestion } from '../../../../lib/crm-marketing';

export default function SurveysPage() {
  const surveys = useMktTable('crm_mkt_surveys');
  const responses = useMktTable('crm_mkt_survey_responses');
  const queue = useMktTable('crm_mkt_queue');
  const [title, setTitle] = useState('What are you looking for?');
  const [questions, setQuestions] = useState<SurveyQuestion[]>([
    { id: 'q1', kind: 'choice', label: 'Which city?', options: ['Brampton', 'Mississauga', 'Toronto', 'Other'] },
    { id: 'q2', kind: 'rating', label: 'How soon do you want to buy? (1 = browsing, 5 = now)' },
    { id: 'q3', kind: 'text', label: 'Anything else we should know?' },
  ]);
  const [answerFor, setAnswerFor] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [email, setEmail] = useState('');

  const active = surveys.rows.find((s) => s.id === answerFor) || surveys.rows[0];
  const activeQuestions: SurveyQuestion[] = active?.payload.questions || [];
  const activeResponses = responses.rows.filter((r) => r.payload.surveyId === active?.id).map((r) => r.payload.answers || {});
  const results = aggregateSurvey(activeQuestions, activeResponses);

  async function submitResponse() {
    if (!active) { surveys.setMsg('Save a survey first.'); return; }
    const res = await fetch('/api/crm/marketing', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'survey', surveyId: active.id, email: email || null, answers, source: 'crm-survey' }),
    });
    surveys.setMsg(res.ok ? 'Response recorded and tied to the contact email.' : 'Could not record response.');
    responses.reload();
  }

  return (
    <div className="space-y-5">
      <MktHeader title="Surveys" sub="Ask, learn, segment better. Survey invites queue as dry-run campaign steps; responses tie back to the contact." />
      <FallbackBanner show={surveys.fallback} />
      <Msg msg={surveys.msg} />
      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <section className={cardCls} aria-label="Survey builder">
          <SectionTitle index={0}>Builder</SectionTitle>
          <div className="mt-3 grid gap-3">
            <Field label="Survey title"><input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
            {questions.map((q, i) => (
              <div key={q.id} className="rounded-xl bg-[#F7FAFC] p-3 grid gap-2">
                <span className="flex gap-2">
                  <select className={inputCls} value={q.kind} aria-label="Question kind"
                    onChange={(e) => setQuestions(questions.map((x, j) => j === i ? { ...x, kind: e.target.value as SurveyQuestion['kind'] } : x))}>
                    <option value="rating">Rating 1–5</option><option value="choice">Multiple choice</option><option value="text">Text</option>
                  </select>
                  <button className={btnGhost} onClick={() => setQuestions(questions.filter((_, j) => j !== i))}>Remove</button>
                </span>
                <input className={inputCls} value={q.label} aria-label="Question label"
                  onChange={(e) => setQuestions(questions.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} />
                {q.kind === 'choice' && (
                  <input className={inputCls} value={(q.options || []).join(', ')} aria-label="Options comma separated"
                    onChange={(e) => setQuestions(questions.map((x, j) => j === i ? { ...x, options: e.target.value.split(',').map((o) => o.trim()).filter(Boolean) } : x))} />
                )}
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <button className={btnGhost} onClick={() => setQuestions([...questions, { id: `q${Date.now()}`, kind: 'text', label: 'New question' }])}>+ Question</button>
              <button className={btnCls} onClick={() => surveys.create(title, { questions }, 'active')}>Save survey</button>
              <button className={btnGhost} onClick={async () => {
                await queue.create(`${title} invite`, { kind: 'survey_invite', recipients: 0, when: 'dry-run campaign step' }, 'dry_run_queued');
                surveys.setMsg('Survey invite queued as a dry-run campaign step. Nothing sent.');
              }}>Queue invite (dry-run)</button>
            </div>
            <Gated>Live invite send — approval required</Gated>
          </div>
        </section>

        <div className="space-y-4">
          <section className={cardCls} aria-label="Answer survey">
            <SectionTitle index={1}>Record a response</SectionTitle>
            {surveys.rows.length === 0
              ? <p className="mt-2 text-sm text-[#5B6B8C]">Save a survey to record responses.</p>
              : <div className="mt-3 grid gap-3">
                <Field label="Survey"><select className={inputCls} value={active?.id || ''} onChange={(e) => setAnswerFor(e.target.value)}>
                  {surveys.rows.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
                <Field label="Contact email (ties response to contact)"><input className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
                {activeQuestions.map((q) => (
                  <Field key={q.id} label={q.label}>
                    {q.kind === 'rating'
                      ? <span className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => (
                        <button key={n} className={btnGhost} aria-pressed={answers[q.id] === String(n)} onClick={() => setAnswers({ ...answers, [q.id]: String(n) })}>{n}</button>))}</span>
                      : q.kind === 'choice'
                        ? <select className={inputCls} value={answers[q.id] || ''} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}>
                          <option value="">Choose…</option>{(q.options || []).map((o) => <option key={o} value={o}>{o}</option>)}</select>
                        : <input className={inputCls} value={answers[q.id] || ''} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} />}
                  </Field>
                ))}
                <button className={btnCls} onClick={submitResponse}>Record response</button>
              </div>}
          </section>

          <section className={cardCls} aria-label="Survey results">
            <SectionTitle index={2}>Results{active ? ` — ${active.name}` : ''}</SectionTitle>
            {!active || activeResponses.length === 0
              ? <p className="mt-2 text-sm text-[#5B6B8C]">No responses yet — results stay at honest zero.</p>
              : <div className="mt-3 space-y-3 text-sm">
                <p>{activeResponses.length} response(s)</p>
                {results.map((r) => (
                  <div key={r.id} className="rounded-xl bg-[#F7FAFC] p-3">
                    <strong className="text-[#060d36]">{r.label}</strong> <Chip label={r.kind} />
                    {'average' in r && <p className="text-[#5B6B8C]">Average {r.average ?? '—'} / 5 from {r.count} answers</p>}
                    {'counts' in r && r.counts && <ul>{Object.entries(r.counts).map(([k, v]) => <li key={k}>{k}: {v}</li>)}</ul>}
                    {'texts' in r && r.texts && <Capped items={r.texts} noun="answers" listClassName="space-y-1" render={(t, i) => <li key={i} className="text-[#5B6B8C]">“{t}”</li>} />}
                  </div>
                ))}
              </div>}
          </section>
        </div>
      </div>
    </div>
  );
}
