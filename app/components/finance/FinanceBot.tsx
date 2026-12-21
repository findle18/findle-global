// app/components/finance/FinanceBot.tsx — the Finance bot on /finance
// (Sam, Nov 27). A finance-focused assistant: plain-word mortgage
// answers, points to the right calculator or service button, hands off
// to the Nidhi intro when they're ready.
//
// Same pattern as the site's Ask Findle chat (POST JSON to an endpoint,
// render the reply) but finance-scoped: /api/finance/ask answers from
// the verified finance engine first and the Groq model second — it never
// invents a rate, never promises approval, and every figure is a
// planning estimate only. Guest-first: no sign-in anywhere.

'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

interface BotLink {
  label: string;
  href: string;
}

interface BotMsg {
  role: 'user' | 'assistant';
  content: string;
  links?: BotLink[];
}

const GREETING =
  "Hi — I'm the Finance bot. Ask me about mortgage numbers in plain words: monthly payments, closing cash, deposits, land transfer tax. I'll point you to the right calculator — and to Nidhi when you need a real quote.";

const CHIPS = [
  "What's my monthly payment?",
  'How much cash do I need to close?',
  'How do I build a deposit schedule?',
  'I want to talk to Nidhi',
];

const OFFLINE_ANSWER =
  "I couldn't reach the Finance bot just now — the calculators on this page still work, or talk to Nidhi below.";

export default function FinanceBot() {
  const [messages, setMessages] = useState<BotMsg[]>([{ role: 'assistant', content: GREETING }]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  // Scroll the chat to the latest message ONLY after the visitor has
  // started a conversation. The effect must NOT run on mount: the
  // greeting alone would scroll the whole page down to the bot (which
  // sits far below the hero), hiding the hero, the live-rates strip and
  // the search strip on first paint (Defect 2, Nov 27).
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, loading]);

  const send = async (text?: string) => {
    const content = (text ?? input).trim();
    if (!content || loading) return;
    const next: BotMsg[] = [...messages, { role: 'user', content }];
    setMessages(next);
    setInput('');
    setLoading(true);
    try {
      const res = await fetch('/api/finance/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: next.slice(-10).map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const body = await res.json().catch(() => ({}));
      const answer =
        typeof body?.answer === 'string' && body.answer.trim() ? body.answer : OFFLINE_ANSWER;
      const links: BotLink[] | undefined = Array.isArray(body?.links)
        ? body.links.filter(
            (l: unknown) =>
              typeof l === 'object' && l !== null && typeof (l as BotLink).label === 'string' && typeof (l as BotLink).href === 'string',
          )
        : undefined;
      setMessages([...next, { role: 'assistant', content: answer, links }]);
    } catch {
      setMessages([...next, { role: 'assistant', content: OFFLINE_ANSWER }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section id="finance-bot" aria-label="Ask the Finance bot" className="mt-14">
      <h2 className="type-h2 text-2xl sm:text-[28px] text-[#101828] mb-2">Ask the Finance bot</h2>
      <p className="type-spec text-[14px] text-[#475467] mb-6 leading-relaxed">
        Mortgage questions in plain words — it runs your numbers where it can, points you to the
        right calculator, and hands you to Nidhi when you need a real quote. No sign-in needed.
      </p>
      <div className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-5 sm:p-6">
        <div className="space-y-3 max-h-[320px] overflow-y-auto pr-1" aria-live="polite">
          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-[14px] leading-relaxed whitespace-pre-line ${
                  m.role === 'user' ? 'bg-[#060D36] text-white' : 'bg-[#F8FAFC] text-[#101828] border border-[#E5E7EB]'
                }`}
              >
                {m.content}
                {m.links && m.links.length > 0 && (
                  <span className="flex flex-wrap gap-2 mt-3">
                    {m.links.map((l) => (
                      <Link
                        key={l.href + l.label}
                        href={l.href}
                        className="rounded-full bg-[#42E5F7] px-3.5 py-1.5 text-[12px] font-bold text-[#060D36] hover:bg-[#7DEEF9] transition-colors"
                      >
                        {l.label} →
                      </Link>
                    ))}
                  </span>
                )}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex justify-start">
              <div className="rounded-2xl px-4 py-3 text-[14px] text-[#667085] bg-[#F8FAFC] border border-[#E5E7EB]">
                Thinking…
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>
        <div className="flex flex-wrap gap-2 mt-4">
          {CHIPS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => send(c)}
              disabled={loading}
              className="rounded-full border border-[#E5E7EB] px-4 py-2 text-[13px] font-bold text-[#101828] hover:border-[#42E5F7] transition-colors disabled:opacity-50"
            >
              {c}
            </button>
          ))}
        </div>
        <form
          className="flex gap-2 mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <label htmlFor="finance-bot-input" className="sr-only">
            Ask the Finance bot
          </label>
          <input
            id="finance-bot-input"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about a payment, closing cash, deposits…"
            autoComplete="off"
            className="flex-1 min-w-0 bg-white border border-[#E5E7EB] rounded-full px-5 py-3 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7] placeholder:text-[#98A2B3]"
          />
          <button
            type="submit"
            disabled={loading || input.trim() === ''}
            className="rounded-full bg-[#42E5F7] px-6 py-3 text-[14px] font-bold text-[#060D36] hover:bg-[#7DEEF9] transition-colors disabled:opacity-50 shrink-0"
          >
            Send →
          </button>
        </form>
        <p className="type-spec text-[12px] text-[#667085] mt-4 leading-relaxed">
          Planning estimates only — never an offer or approval. For a real quote or a decision,
          talk to{' '}
          <a href="#mortgage-help" className="font-bold text-[#101828] underline underline-offset-2">
            Nidhi Sharma, Mortgage Agent Level 2, Mortgage Alliance Company of Canada Inc. <span className="whitespace-nowrap">(FSRA Brokerage Licence #10530)</span>
          </a>
          .
        </p>
      </div>
    </section>
  );
}
