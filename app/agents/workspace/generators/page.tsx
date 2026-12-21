// /agents/workspace/generators — SensAI Tier 1 generators
// (Dec 12, 2026): social caption, listing description and email
// draft for a real Findle project, grounded in verified fields
// only. Drafts only — copy and review before posting or sending;
// nothing here sends, posts, or charges. AI phrasing stays gated
// off until Sam enables it (see lib/agent-generators.ts aiGate).
'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../../lib/supabase';
import { agentAccessToken, loadAgentGate, type AgentGate } from '../gate';
import type { GeneratedDraft, GeneratorKind, GeneratorTone } from '../../../../lib/agent-generators';

const inputCls =
  'w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px] outline-none focus:border-[#42E5F7]';
const labelCls = 'block text-[11px] uppercase tracking-wide text-[#9A9CA8] mb-1';
const btnCls = 'rounded-xl bg-[#42E5F7] px-4 py-2.5 text-[14px] font-bold text-[#060D36] disabled:opacity-50';

const KINDS: { id: GeneratorKind; label: string; detail: string }[] = [
  { id: 'social', label: 'Social post', detail: 'Caption with hook, CTA and hashtags.' },
  { id: 'listing', label: 'Listing description', detail: 'Project description from verified fields.' },
  { id: 'email', label: 'Email draft', detail: 'Launch email to your own leads — you send it.' },
];
const TONES: GeneratorTone[] = ['professional', 'friendly', 'luxury'];

type Hit = { slug: string; title: string; city: string | null; price_text: string | null };

export default function AgentGeneratorsPage() {
  const router = useRouter();
  const [gate, setGate] = useState<AgentGate | null>(null);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [picked, setPicked] = useState<Hit | null>(null);
  const [kind, setKind] = useState<GeneratorKind>('social');
  const [tone, setTone] = useState<GeneratorTone>('professional');
  const [draft, setDraft] = useState<GeneratedDraft | null>(null);
  const [aiNote, setAiNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    loadAgentGate()
      .then((g) => {
        setGate(g);
        if (g.kind === 'signin') router.push('/agents/login?next=/agents/workspace/generators');
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load.'));
  }, [router]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2 || picked) {
      setHits([]);
      return;
    }
    const t = setTimeout(() => {
      supabase
        .from('c21_portal_listings')
        .select('slug, title, city, price_text')
        .ilike('title', `%${q}%`)
        .order('title', { ascending: true })
        .limit(8)
        .then(({ data }) => setHits((data || []) as Hit[]));
    }, 250);
    return () => clearTimeout(t);
  }, [query, picked]);

  async function generate() {
    if (!picked) return;
    setBusy(true);
    setError('');
    setCopied(false);
    try {
      const token = await agentAccessToken();
      if (!token) throw new Error('Not signed in.');
      const res = await fetch('/api/agents/generate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectSlug: picked.slug, kind, tone }),
      });
      const json = (await res.json()) as {
        draft?: GeneratedDraft;
        ai?: { enabled: boolean; reason: string };
        error?: string;
      };
      if (!res.ok || !json.draft) throw new Error(json.error || 'Could not generate the draft.');
      setDraft(json.draft);
      setAiNote(json.ai?.reason || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate the draft.');
    } finally {
      setBusy(false);
    }
  }

  if (!gate) {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Content generators</h1>
        <p className="mt-2 text-white/70">Loading your workspace…</p>
      </div>
    );
  }
  if (gate.kind !== 'ok') {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Content generators</h1>
        <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <p className="text-[15px] text-white/85">
            {gate.kind === 'pending'
              ? 'Your agent profile is pending activation — generators unlock once it is active.'
              : 'This workspace is for agents on Findle Experts.'}
          </p>
          {gate.kind === 'none' ? (
            <Link href="/agents/signup" className="mt-3 inline-block text-[14px] font-semibold text-[#42E5F7] underline">
              Request an agent profile →
            </Link>
          ) : null}
        </section>
      </div>
    );
  }

  return (
    <div className="mt-6">
      <h1 className="text-[26px] font-bold">Content generators</h1>
      <p className="mt-1 text-[14px] text-white/70">
        Pick a real Findle project — drafts use its verified fields only. Review before you post or
        send; nothing is sent for you.
      </p>
      {error ? <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p> : null}

      <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <label className={labelCls} htmlFor="gen-project">Project</label>
        {picked ? (
          <div className="flex items-center justify-between gap-3">
            <p className="text-[15px] font-semibold">
              {picked.title}
              {picked.city ? <span className="text-white/60"> · {picked.city}</span> : null}
            </p>
            <button
              type="button"
              className="shrink-0 text-[13px] font-semibold text-[#42E5F7] underline"
              onClick={() => {
                setPicked(null);
                setQuery('');
                setDraft(null);
              }}
            >
              Change
            </button>
          </div>
        ) : (
          <>
            <input
              id="gen-project"
              className={inputCls}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search projects by name…"
            />
            {hits.length > 0 ? (
              <ul className="mt-2 space-y-1">
                {hits.map((h) => (
                  <li key={h.slug}>
                    <button
                      type="button"
                      className="w-full rounded-lg px-3 py-2 text-left text-[14px] hover:bg-white/5"
                      onClick={() => {
                        setPicked(h);
                        setHits([]);
                      }}
                    >
                      {h.title}
                      {h.city ? <span className="text-white/60"> · {h.city}</span> : null}
                      {h.price_text ? <span className="text-white/60"> · {h.price_text}</span> : null}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        )}

        <div className="mt-5 grid grid-cols-3 gap-2" role="tablist" aria-label="Generator">
          {KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              role="tab"
              aria-selected={kind === k.id}
              onClick={() => setKind(k.id)}
              className={`rounded-xl px-3 py-2.5 text-[14px] font-semibold ${
                kind === k.id ? 'bg-[#42E5F7] text-[#060D36]' : 'border border-[#263C6D] text-white/80'
              }`}
            >
              {k.label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-[13px] text-white/60">{KINDS.find((k) => k.id === kind)?.detail}</p>

        <label className={`${labelCls} mt-4`} htmlFor="gen-tone">Tone</label>
        <select
          id="gen-tone"
          className={inputCls}
          value={tone}
          onChange={(e) => setTone(e.target.value as GeneratorTone)}
        >
          {TONES.map((t) => (
            <option key={t} value={t}>
              {t.charAt(0).toUpperCase() + t.slice(1)}
            </option>
          ))}
        </select>

        <button type="button" className={`${btnCls} mt-5`} disabled={!picked || busy} onClick={generate}>
          {busy ? 'Generating…' : 'Generate draft'}
        </button>
      </section>

      {draft ? (
        <section className="mt-4 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[16px] font-bold">{draft.headline}</h2>
            <span className="rounded-full border border-[#263C6D] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-[#42E5F7]">
              {draft.mode === 'ai' ? 'AI draft' : 'Template draft'}
            </span>
          </div>
          <p className="mt-1 text-[12px] text-white/60">
            Grounded in: {draft.usedFields.join(', ')}. {aiNote}
          </p>
          <pre className="mt-3 whitespace-pre-wrap rounded-xl bg-[#060D36] p-4 font-sans text-[14px] leading-relaxed text-white/90">
            {draft.body}
          </pre>
          <button
            type="button"
            className={`${btnCls} mt-4`}
            onClick={async () => {
              await navigator.clipboard.writeText(`${draft.headline}\n\n${draft.body}`);
              setCopied(true);
            }}
          >
            {copied ? 'Copied ✓' : 'Copy draft'}
          </button>
          <p className="mt-3 text-[12px] text-white/60">
            Draft only — check prices and availability before posting or sending.
          </p>
        </section>
      ) : null}
    </div>
  );
}
