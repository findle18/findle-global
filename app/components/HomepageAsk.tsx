'use client';

// Homepage Ask Findle (Sam, Dec 3, 2026): the hero search pill IS
// Ask Findle. Same white pill under the hero headline; answers render
// inline in a white panel below the pill — no page jump. Reuses the
// upgraded /api/ask pipeline (evidence cards, plan proof, follow-up
// constraint tracking) exactly as /ask does; conversation + filters
// round-trip so "same thing in Milton" keeps the other constraints.
// Directory browsing stays reachable via the hero CTA, the link under
// the chips, and the search band further down the page.
import { useRef, useState } from 'react';
import { classifyFindleGPTQuery } from '../../lib/search-tracking';
import { trackSearch } from './trackSiteEvent';

interface CardEvidence {
  entityType?: string;
  price?: { text: string; basisText?: string; source?: string; asOf?: string | null };
  availability?: { status?: string | null; note?: string };
  actions?: { kind: string; label: string; href: string }[];
}

interface AskCard {
  id: string;
  title: string;
  city: string;
  priceText: string;
  detail?: string;
  meta?: string;
  source?: string;
  sourceDetail?: string;
  link?: string;
  matchReason?: string;
  tradeoff?: string;
  demo?: boolean;
  evidence?: CardEvidence;
  match?: { verdict?: string; unitPriceNote?: string | null };
}

interface Msg {
  role: 'user' | 'assistant';
  content: string;
  properties?: AskCard[];
  nextAction?: string;
}

const CHIPS = [
  '3-bed freehold towns in Brampton under $900K',
  'New condos in Mississauga with 5% deposit',
  'How much cash do I need before closing?',
];

export default function HomepageAsk() {
  const [query, setQuery] = useState('');
  const [messages, setMessages] = useState<Msg[]>([]);
  const [filters, setFilters] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  async function send(text: string, fresh = false) {
    const content = text.trim();
    if (!content || loading) return;
    // FindleGPT: category only, exact question is not stored.
    trackSearch({
      surface: 'homepage_findlegpt',
      category: classifyFindleGPTQuery(content),
      query_length: content.length,
    });
    const base = fresh ? [] : messages;
    const next: Msg[] = [...base, { role: 'user', content }];
    setMessages(next);
    setQuery('');
    setLoading(true);
    try {
      const res = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: next.map((m) => ({ role: m.role, content: m.content })),
          filters: fresh ? null : filters,
        }),
      });
      const data = await res.json();
      if (data.filters) setFilters(data.filters);
      setMessages([
        ...next,
        {
          role: 'assistant',
          content: data.answer || 'I could not check that just now — please try again.',
          properties: data.properties,
          nextAction: data.nextAction,
        },
      ]);
    } catch {
      setMessages([
        ...next,
        { role: 'assistant', content: 'Connection hiccup — I could not check that. Please try again.' },
      ]);
    } finally {
      setLoading(false);
      requestAnimationFrame(() =>
        panelRef.current?.scrollTo({ top: panelRef.current.scrollHeight, behavior: 'smooth' }),
      );
    }
  }

  const asked = messages.length > 0;

  return (
    <div className="cin-home-ask">
      <form
        className="cin-home-ask-pill"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          send(query);
        }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6A7287" strokeWidth="2" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={
            asked
              ? 'Ask FindleGPT a follow-up — e.g. same thing in Milton…'
              : 'FindleGPT: 3-bed towns in Brampton under $900K…'
          }
          aria-label="FindleGPT"
        />
        <button type="submit" className="cin-home-ask-go" aria-label="Ask" disabled={loading}>
          →
        </button>
      </form>

      <div className="cin-home-ask-chips">
        {CHIPS.map((chip) => (
          <button key={chip} type="button" onClick={() => send(chip, true)} disabled={loading}>
            {chip}
          </button>
        ))}
        <button type="button" onClick={() => window.dispatchEvent(new Event('findlegpt:open'))}>Guide me</button>
      </div>

      {asked && (
        <div className="cin-home-ask-panel" ref={panelRef} aria-live="polite">
          {messages.map((m, i) => (
            <div key={i} className={`cin-home-ask-msg ${m.role}`}>
              <p>{m.content}</p>
              {m.properties && m.properties.length > 0 && (
                <div className="cin-home-ask-cards">
                  {m.properties.map((p) => (
                    <article key={p.id} className="cin-home-ask-card">
                      <div className="cin-home-ask-card-head">
                        <div>
                          {p.link ? (
                            <a href={p.link}>{p.title}</a>
                          ) : (
                            <span>{p.title}</span>
                          )}
                          <small>{p.city}</small>
                        </div>
                        <strong>{p.priceText}</strong>
                      </div>
                      {p.detail && <p>{p.detail}</p>}
                      {p.meta && <p className="cin-home-ask-meta">{p.meta}</p>}
                      {p.matchReason && <p className="cin-home-ask-match">{p.matchReason}</p>}
                      {p.match?.unitPriceNote && (
                        <p className="cin-home-ask-meta">{p.match.unitPriceNote}</p>
                      )}
                      {p.tradeoff && <p className="cin-home-ask-meta">Tradeoff: {p.tradeoff}</p>}
                      {p.evidence?.price && (
                        <p className="cin-home-ask-evidence">
                          Price: {p.evidence.price.text}
                          {p.evidence.price.basisText ? ` · ${p.evidence.price.basisText}` : ''}
                          {p.evidence.price.source ? ` · ${p.evidence.price.source}` : ''}
                        </p>
                      )}
                      {p.evidence?.availability && (
                        <p className="cin-home-ask-evidence">
                          Availability: {p.evidence.availability.status || 'not confirmed'}
                          {p.evidence.availability.note ? ` — ${p.evidence.availability.note}` : ''}
                        </p>
                      )}
                      {p.evidence?.actions && p.evidence.actions.length > 0 && (
                        <div className="cin-home-ask-actions">
                          {p.evidence.actions.map((a) => (
                            <a key={a.kind} href={a.href}>
                              {a.label}
                            </a>
                          ))}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
              {m.nextAction && <p className="cin-home-ask-next">→ Next: {m.nextAction}</p>}
            </div>
          ))}
          {loading && <p className="cin-home-ask-loading">Searching…</p>}
        </div>
      )}
    </div>
  );
}
