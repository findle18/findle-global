// /agents/workspace/prompts — pre-con + WhatsApp prompt library
// (Dec 13, 2026). Gated drafts only: copy unlocks after the gate
// checklist; nothing here sends, posts, or opens WhatsApp.
'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { loadAgentGate, type AgentGate } from '../gate';
import {
  AGENT_PROMPTS, canCopyPrompt, fillPrompt,
  type PromptGate, type PromptKind,
} from '../../../../lib/agent-prompt-library';

const inputCls = 'w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px] outline-none focus:border-[#42E5F7]';
const labelCls = 'block text-[11px] uppercase tracking-wide text-[#9A9CA8] mb-1';

const GATE_ROWS: { key: keyof PromptGate; label: string; whatsappOnly?: boolean }[] = [
  { key: 'verifiedChecked', label: 'Facts checked against the verified Findle record (unknowns named, nothing invented)' },
  { key: 'notOptedOut', label: 'Lead has not opted out / is not do-not-contact' },
  { key: 'consent', label: 'Lead agreed to be contacted on WhatsApp', whatsappOnly: true },
  { key: 'withinWindow', label: 'Inside the 24-hour WhatsApp window (or using an approved template)', whatsappOnly: true },
];

export default function AgentPromptsPage() {
  const router = useRouter();
  const [gate, setGate] = useState<AgentGate | null>(null);
  const [kind, setKind] = useState<PromptKind>('precon');
  const [vars, setVars] = useState({ first_name: '', project: '', city: '' });
  const [checks, setChecks] = useState<PromptGate>({ consent: false, withinWindow: false, notOptedOut: false, verifiedChecked: false });
  const [copiedId, setCopiedId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    loadAgentGate()
      .then((g) => {
        setGate(g);
        if (g.kind === 'signin') router.push('/agents/login?next=/agents/workspace/prompts');
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load.'));
  }, [router]);

  const prompts = useMemo(() => AGENT_PROMPTS.filter((p) => p.kind === kind), [kind]);

  async function copy(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
    } catch {
      setError('Copy failed — select the draft text manually.');
    }
  }

  if (!gate) return <div className="mt-6"><h1 className="text-[26px] font-bold">Prompt library</h1><p className="mt-2 text-white/70">Loading your workspace…</p></div>;
  if (gate.kind !== 'ok') {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Prompt library</h1>
        <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <p className="text-[15px] text-white/85">
            {gate.kind === 'pending'
              ? 'Your agent profile is pending activation — prompts unlock once it is active.'
              : 'This workspace is for agents on Findle Experts.'}
          </p>
          {gate.kind === 'none' ? (
            <Link href="/agents/signup" className="mt-3 inline-block text-[14px] font-semibold text-[#42E5F7] underline">Request an agent profile →</Link>
          ) : null}
        </section>
      </div>
    );
  }

  return (
    <div className="mt-6">
      <h1 className="text-[26px] font-bold">Prompt library</h1>
      <p className="mt-1 text-[14px] text-white/70">
        Pre-con answers and WhatsApp qualification drafts, grounded in verified fields only.
        Drafts only — review, copy, and send yourself; nothing is sent for you.
      </p>
      {error ? <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p> : null}

      <div className="mt-5 grid grid-cols-2 gap-2" role="tablist" aria-label="Prompt kind">
        {([['precon', 'Pre-construction'], ['whatsapp', 'WhatsApp']] as [PromptKind, string][]).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={kind === id} onClick={() => setKind(id)}
            className={`rounded-xl px-3 py-2.5 text-[14px] font-semibold ${kind === id ? 'bg-[#42E5F7] text-[#060D36]' : 'border border-[#263C6D] text-white/80'}`}>
            {label}
          </button>
        ))}
      </div>

      <section className="mt-5 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <div className="grid gap-3 sm:grid-cols-3">
          {([['first_name', 'First name'], ['project', 'Project'], ['city', 'City']] as const).map(([key, label]) => (
            <div key={key}>
              <label className={labelCls} htmlFor={`prompt-${key}`}>{label} (optional)</label>
              <input id={`prompt-${key}`} className={inputCls} value={vars[key]}
                onChange={(e) => setVars({ ...vars, [key]: e.target.value })} placeholder="Sample preview" />
            </div>
          ))}
        </div>
        <fieldset className="mt-5">
          <legend className="text-[13px] font-semibold">Before you copy — gate checklist</legend>
          <div className="mt-2 space-y-2">
            {GATE_ROWS.filter((r) => !r.whatsappOnly || kind === 'whatsapp').map((r) => (
              <label key={r.key} className="flex items-start gap-2 text-[14px] text-white/85">
                <input type="checkbox" className="mt-1" checked={checks[r.key]}
                  onChange={(e) => setChecks({ ...checks, [r.key]: e.target.checked })} />
                <span>{r.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </section>

      <ul className="mt-5 space-y-3">
        {prompts.map((p) => {
          const text = fillPrompt(p, vars);
          const unlocked = canCopyPrompt(p, checks);
          return (
            <li key={p.id} className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
              <h2 className="text-[16px] font-semibold">{p.name}</h2>
              <p className="mt-0.5 text-[13px] text-white/60">{p.when}</p>
              <p className="mt-3 rounded-xl bg-[#060D36] px-4 py-3 text-[14px] leading-relaxed text-white/90">{text}</p>
              <p className="mt-2 text-[12px] text-white/50">Grounding: {p.grounding}</p>
              <button type="button" disabled={!unlocked} onClick={() => copy(p.id, text)}
                className="mt-3 rounded-xl bg-[#42E5F7] px-4 py-2.5 text-[14px] font-bold text-[#060D36] disabled:opacity-40">
                {copiedId === p.id ? 'Copied ✓' : unlocked ? 'Copy draft' : 'Complete the checklist to copy'}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
