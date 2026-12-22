'use client';

// Guided FindleGPT (Sam, Dec 3, 2026): a running bot on all public
// screens. Floating bottom-corner launcher (phone-safe, above safe
// area, small footprint so CTAs stay reachable) opening a guided
// qualifying flow: city → budget → home type/beds → timeline →
// pre-approval (optional), one question at a time with progress,
// back and skip. Then top matched projects from the upgraded
// /api/ask pipeline (why-fit, price basis, project-page links),
// then a live-person introduction: name + phone/email + consent,
// creating a lead (source findlegpt_guided) that the existing
// lead-notify path alerts Sam on. No auto WhatsApp/email to the
// customer; "Sales will connect" shows only after a successful submit.
// Excluded on admin/CRM/auth screens.
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { trackSearch } from './trackSiteEvent';
import { MonthlyLine } from './Phase2Bayut';
import { parsePriceDollars } from '../../lib/phase2-bayut';

const EXCLUDED = [
  '/admin', '/crm', '/agent', '/mortgage', '/sign-in', '/sign-up',
  '/reset-password', '/forgot-password', '/my-findle', '/portal', '/ask',
];

interface Card {
  id: string; title: string; city: string; priceText: string;
  detail?: string; matchReason?: string; tradeoff?: string; link?: string;
  evidence?: {
    price?: { text: string; basisText?: string; source?: string };
    availability?: { status?: string | null; note?: string };
  };
}

interface Answers { city?: string; budget?: string; typeBeds?: string; timeline?: string; preApproval?: string }

const STEPS: { key: keyof Answers; q: string; options: string[]; freeText?: string }[] = [
  { key: 'city', q: 'Where are you looking?', options: ['Brampton', 'Mississauga', 'Toronto', 'Calgary', 'Edmonton', 'Vancouver'], freeText: 'Another city…' },
  { key: 'budget', q: "What's your budget?", options: ['Under $600K', 'Under $800K', 'Under $900K', 'Under $1.2M', 'Over $1.2M'] },
  { key: 'typeBeds', q: 'What kind of home?', options: ['3-bed freehold townhome', '4-bed detached', '2-bed condo', '3-bed semi', 'Any type, 3+ beds'] },
  { key: 'timeline', q: 'When do you want to move?', options: ['Closing in 2026', 'Closing in 2027', 'Closing in 2028', 'Flexible'] },
  { key: 'preApproval', q: 'Mortgage pre-approval? (optional)', options: ['Pre-approved', 'Not yet', 'Paying cash'] },
];

const ink = '#0B1533', teal = '#0A8EA3', muted = '#5B6478', border = 'rgba(11,21,51,0.12)';

export default function FindleGPTWidget({
  placement = 'floating',
}: {
  /** 'inline' (homepage): the pill sits in flow BELOW the guided
   *  intake, never fixed over it. 'floating' (everywhere else):
   *  bottom-corner, stacked above the compare tray via
   *  --findle-tray-offset so the two never overlap. */
  placement?: 'floating' | 'inline';
} = {}) {
  const pathname = usePathname() || '/';
  // Signup Phase 3 (3.4): on project pages the launcher is a small
  // icon above the one-main-button bottom bar, never covering text.
  const onProjectPage = pathname.startsWith('/projects/');
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Answers>({});
  const [freeText, setFreeText] = useState('');
  const [phase, setPhase] = useState<'qualify' | 'loading' | 'results' | 'lead' | 'done'>('qualify');
  const [cards, setCards] = useState<Card[]>([]);
  const [answerText, setAnswerText] = useState('');
  const [lead, setLead] = useState({ name: '', phone: '', email: '', consent: false });
  const [leadError, setLeadError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener('findlegpt:open', onOpen);
    return () => window.removeEventListener('findlegpt:open', onOpen);
  }, []);

  if (EXCLUDED.some((p) => pathname === p || pathname.startsWith(p + '/'))) return null;

  const total = STEPS.length;

  async function finish(final: Answers) {
    setPhase('loading');
    const parts = [
      final.typeBeds, final.city ? `in ${final.city}` : '',
      final.budget && !final.budget.startsWith('Over') ? final.budget.toLowerCase() : '',
      final.timeline && final.timeline !== 'Flexible' ? final.timeline.toLowerCase() : '',
    ].filter(Boolean);
    const query = parts.length ? `Show me ${parts.join(' ')}` : 'Show me new projects in Canada';
    // Guided FindleGPT: structured criteria only.
    trackSearch({
      surface: 'findlegpt_guided',
      category: 'project_search',
      ...(final.city ? { city: final.city } : {}),
      ...(final.budget ? { budget: final.budget } : {}),
      ...(final.typeBeds ? { type_beds: final.typeBeds } : {}),
      ...(final.timeline ? { timeline: final.timeline } : {}),
      ...(final.preApproval ? { pre_approval: final.preApproval } : {}),
    });
    try {
      const res = await fetch('/api/ask', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', content: query }] }),
      });
      const data = await res.json();
      setCards(Array.isArray(data.properties) ? data.properties.slice(0, 3) : []);
      setAnswerText(data.answer || '');
    } catch {
      setCards([]); setAnswerText('I could not check matches just now — a live person can still help below.');
    }
    setPhase('results');
  }

  function choose(value: string) {
    const next = { ...answers, [STEPS[step].key]: value };
    setAnswers(next); setFreeText('');
    if (step + 1 < total) setStep(step + 1); else finish(next);
  }
  function skip() {
    if (step + 1 < total) setStep(step + 1); else finish(answers);
  }
  function restart() {
    setStep(0); setAnswers({}); setCards([]); setPhase('qualify');
    setLead({ name: '', phone: '', email: '', consent: false }); setLeadError('');
  }

  // WhatsApp start (Sam, Dec 3): customer taps, customer initiates —
  // prefilled summary to the Findle API number opens the 24h window.
  // The bot never sends WhatsApp itself (supervised rule).
  const waText = encodeURIComponent(
    `Hi Findle, FindleGPT matched me: ${[answers.typeBeds, answers.city && `in ${answers.city}`, answers.budget, answers.timeline].filter(Boolean).join(', ')}.` +
    (cards[0] ? ` Top match: ${cards[0].title} (${cards[0].priceText}).` : '') +
    ' Please connect me with a live person.'
  );
  const waHref = `https://wa.me/14374320003?text=${waText}`;

  async function submitLead(e: React.FormEvent) {
    e.preventDefault();
    if (!lead.consent) { setLeadError('Please tick consent so we can contact you.'); return; }
    if (!lead.name.trim() || (!lead.phone.trim() && !lead.email.trim())) {
      setLeadError('Name plus phone or email, please.'); return;
    }
    setSubmitting(true); setLeadError('');
    try {
      const res = await fetch('/api/findlegpt-lead', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...lead, answers, projects: cards.map((c) => c.title) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not save — please try again.');
      setPhase('done');
    } catch (err) {
      setLeadError(err instanceof Error ? err.message : 'Could not save — please try again.');
    } finally { setSubmitting(false); }
  }

  const chip: React.CSSProperties = {
    border: `1px solid ${border}`, background: '#fff', color: ink, borderRadius: 999,
    padding: '9px 14px', fontSize: 14, cursor: 'pointer', textAlign: 'left',
  };
  const input: React.CSSProperties = {
    width: '100%', boxSizing: 'border-box', border: `1px solid ${border}`, borderRadius: 12,
    padding: '11px 12px', fontSize: 15, color: ink, background: '#fff',
  };

  return (
    <>
      {!open && (
        <button type="button" onClick={() => setOpen(true)} aria-label="Open FindleGPT guide"
          data-ask-pill={placement}
          style={placement === 'inline' ? {
            // In flow below the intake — cannot overlap it at any width.
            position: 'relative', display: 'inline-flex', marginTop: 14,
            background: ink, color: '#fff', border: 'none', borderRadius: 999, padding: '12px 18px',
            fontSize: 14, fontWeight: 600, cursor: 'pointer', boxShadow: '0 8px 24px rgba(11,21,51,0.28)',
          } : {
            position: 'fixed', right: 16,
            bottom: `calc(${onProjectPage ? '92px' : '16px'} + env(safe-area-inset-bottom) + var(--findle-tray-offset, 0px) + var(--findle-sticky-cta-offset, 0px) + var(--findle-cookie-offset, 0px))`,
            zIndex: 90,
            background: ink, color: '#fff', border: 'none', borderRadius: 999,
            padding: onProjectPage ? '0' : '12px 18px',
            width: onProjectPage ? 48 : undefined,
            height: onProjectPage ? 48 : undefined,
            fontSize: onProjectPage ? 12 : 14, fontWeight: 700, cursor: 'pointer',
            boxShadow: '0 8px 24px rgba(11,21,51,0.28)',
          }}>
          {onProjectPage ? 'GPT' : 'FindleGPT'}
        </button>
      )}
      {open && (
        <div role="dialog" aria-label="FindleGPT guided help" style={{
          position: 'fixed', right: 12,
          bottom: 'calc(12px + env(safe-area-inset-bottom) + var(--findle-tray-offset, 0px) + var(--findle-sticky-cta-offset, 0px) + var(--findle-cookie-offset, 0px))', zIndex: 91,
          width: 'min(380px, calc(100vw - 24px))', maxHeight: 'min(640px, calc(100dvh - 24px))',
          overflowY: 'auto', background: '#F6F8F9', border: `1px solid ${border}`, borderRadius: 22,
          boxShadow: '0 16px 48px rgba(11,21,51,0.30)', padding: 18, color: ink,
          fontFamily: 'inherit', boxSizing: 'border-box',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <strong style={{ fontSize: 16 }}>FindleGPT</strong>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close FindleGPT"
              style={{ border: 'none', background: 'none', fontSize: 20, cursor: 'pointer', color: muted, lineHeight: 1 }}>×</button>
          </div>

          {phase === 'qualify' && (
            <>
              <p style={{ color: muted, fontSize: 13, margin: '0 0 10px' }}>
                Answer a few questions — I&apos;ll pitch the right projects, then introduce a live person.
              </p>
              <div aria-hidden="true" style={{ height: 6, background: 'rgba(11,21,51,0.08)', borderRadius: 999, marginBottom: 14 }}>
                <div style={{ height: 6, width: `${((step + 1) / total) * 100}%`, background: teal, borderRadius: 999, transition: 'width .25s' }} />
              </div>
              <p style={{ fontSize: 12, color: teal, fontWeight: 700, margin: '0 0 4px' }}>STEP {step + 1} OF {total}</p>
              <h3 style={{ margin: '0 0 12px', fontSize: 19 }}>{STEPS[step].q}</h3>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {STEPS[step].options.map((o) => (
                  <button key={o} type="button" style={chip} onClick={() => choose(o)}>{o}</button>
                ))}
              </div>
              {STEPS[step].freeText && (
                <form style={{ display: 'flex', gap: 8, marginTop: 12 }}
                  onSubmit={(e) => { e.preventDefault(); if (freeText.trim()) choose(freeText.trim()); }}>
                  <input style={input} value={freeText} onChange={(e) => setFreeText(e.target.value)}
                    placeholder={STEPS[step].freeText} aria-label={STEPS[step].freeText} />
                  <button type="submit" style={{ ...chip, background: ink, color: '#fff', fontWeight: 600 }}>Go</button>
                </form>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 16 }}>
                <button type="button" disabled={step === 0} onClick={() => setStep(step - 1)}
                  style={{ border: 'none', background: 'none', color: step === 0 ? '#B9C0CE' : teal, cursor: 'pointer', fontSize: 14 }}>← Back</button>
                <button type="button" onClick={skip}
                  style={{ border: 'none', background: 'none', color: muted, cursor: 'pointer', fontSize: 14 }}>Skip</button>
              </div>
            </>
          )}

          {phase === 'loading' && <p style={{ fontSize: 15 }}>Finding your best matches…</p>}

          {(phase === 'results' || phase === 'lead') && (
            <>
              <h3 style={{ margin: '6px 0 8px', fontSize: 19 }}>Your top matches</h3>
              {answerText && <p style={{ fontSize: 14, color: muted, margin: '0 0 12px' }}>{answerText}</p>}
              {cards.length === 0 && <p style={{ fontSize: 14 }}>No verified match to pitch yet — a live person can check what&apos;s coming.</p>}
              {cards.length > 0 && (
                <p style={{ fontSize: 13, color: muted, margin: '0 0 12px' }}>
                  Map summary: {cards.length} match{cards.length === 1 ? '' : 'es'} in {[...new Set(cards.map((c) => c.city).filter(Boolean))].join(', ') || 'your area'} —{' '}
                  <a href={answers.city ? `/mls?city=${encodeURIComponent(answers.city)}&view=map#listing-map` : '/directory'} style={{ color: teal, fontWeight: 600 }}>see them on the map</a>.
                  Cards come from Findle&apos;s project database; MLS® resale data is never sent to the AI.
                </p>
              )}
              <div style={{ display: 'grid', gap: 10 }}>
                {cards.map((c) => (
                  <article key={c.id} style={{ background: '#fff', border: `1px solid ${border}`, borderRadius: 16, padding: 14 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                      <div>
                        {c.link ? <a href={c.link} style={{ color: ink, fontWeight: 700 }}>{c.title}</a>
                          : <strong>{c.title}</strong>}
                        <div style={{ color: muted, fontSize: 13 }}>{c.city}</div>
                      </div>
                      <strong style={{ whiteSpace: 'nowrap' }}>{c.priceText}</strong>
                    </div>
                    <MonthlyLine price={parsePriceDollars(c.priceText)} />
                    {c.matchReason && <p style={{ fontSize: 13, margin: '8px 0 0' }}>{c.matchReason}</p>}
                    {c.evidence?.price && (
                      <p style={{ fontSize: 12, color: muted, margin: '6px 0 0' }}>
                        Price: {c.evidence.price.text}
                        {c.evidence.price.basisText ? ` · ${c.evidence.price.basisText}` : ''}
                        {c.evidence.price.source ? ` · ${c.evidence.price.source}` : ''}
                      </p>
                    )}
                    {c.evidence?.availability && (
                      <p style={{ fontSize: 12, color: muted, margin: '2px 0 0' }}>
                        Availability: {c.evidence.availability.status || 'not confirmed'}
                        {c.evidence.availability.note ? ` — ${c.evidence.availability.note}` : ''}
                      </p>
                    )}
                    {c.link && <a href={c.link} style={{ color: teal, fontSize: 13, fontWeight: 600 }}>View project →</a>}
                  </article>
                ))}
              </div>
              {phase === 'results' && (<>
                <button type="button" onClick={() => setPhase('lead')} style={{
                  width: '100%', marginTop: 14, background: ink, color: '#fff', border: 'none',
                  borderRadius: 999, padding: '13px 16px', fontSize: 15, fontWeight: 700, cursor: 'pointer',
                }}>Talk to a live person</button>
                <a href={waHref} target="_blank" rel="noopener noreferrer" style={{
                  display: 'block', textAlign: 'center', width: '100%', boxSizing: 'border-box', marginTop: 10,
                  background: '#128C4B', color: '#fff', borderRadius: 999, padding: '13px 16px',
                  fontSize: 15, fontWeight: 700, textDecoration: 'none',
                }}>Start on WhatsApp</a>
              </>)}
              <button type="button" onClick={restart}
                style={{ border: 'none', background: 'none', color: muted, cursor: 'pointer', fontSize: 13, marginTop: 10 }}>
                Start over
              </button>
            </>
          )}

          {phase === 'lead' && (
            <form onSubmit={submitLead} style={{ display: 'grid', gap: 10, marginTop: 14 }}>
              <h3 style={{ margin: 0, fontSize: 17 }}>Introduce me to a live person</h3>
              <input style={input} placeholder="Your name" aria-label="Your name" value={lead.name}
                onChange={(e) => setLead({ ...lead, name: e.target.value })} />
              <input style={input} placeholder="Phone" aria-label="Phone" type="tel" value={lead.phone}
                onChange={(e) => setLead({ ...lead, phone: e.target.value })} />
              <input style={input} placeholder="Email" aria-label="Email" type="email" value={lead.email}
                onChange={(e) => setLead({ ...lead, email: e.target.value })} />
              <label style={{ display: 'flex', gap: 8, fontSize: 13, color: muted, alignItems: 'flex-start' }}>
                <input type="checkbox" checked={lead.consent} style={{ marginTop: 2 }}
                  onChange={(e) => setLead({ ...lead, consent: e.target.checked })} />
                I agree Findle can contact me about these projects.
              </label>
              {leadError && <p role="alert" style={{ color: '#B42318', fontSize: 13, margin: 0 }}>{leadError}</p>}
              <button type="submit" disabled={submitting} style={{
                background: ink, color: '#fff', border: 'none', borderRadius: 999,
                padding: '13px 16px', fontSize: 15, fontWeight: 700, cursor: 'pointer',
              }}>{submitting ? 'Sending…' : 'Connect me'}</button>
            </form>
          )}

          {phase === 'done' && (
            <>
              <h3 style={{ margin: '6px 0 8px', fontSize: 19 }}>You&apos;re in ✓</h3>
              <p style={{ fontSize: 15 }}>Sales will connect with you about your matches.</p>
              <button type="button" onClick={restart}
                style={{ border: 'none', background: 'none', color: teal, cursor: 'pointer', fontSize: 14 }}>Ask again</button>
            </>
          )}
        </div>
      )}
    </>
  );
}
