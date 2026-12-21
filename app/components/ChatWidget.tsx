'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { usePathname } from 'next/navigation';
import { supabase } from '../../lib/supabase';
import { resolveProjectRow, asLookupClient } from '../../lib/project-resolver';
import {
  addSavedAcrossStores,
  removeSavedAcrossStores,
  canonicalSavedKey,
  readSavedIds,
} from '../../lib/saved-homes';
import { projectUrl } from '../../lib/project-url';
import { priceBasisLabel } from '../../lib/talk-helpers';
import {
  guideChips,
  lastActionMessageIndex,
  propertyChips,
  stageProgressText,
  type GuideStage,
  type ChatNextAction,
} from '../../lib/chat-guide';
import type { SearchFilters } from '../../lib/project-matching';
import {
  QUAL_QUESTIONS,
  nextQualQuestion,
  qualificationRecap,
  emptyQualification,
  type QualKey,
  type QualQuestion,
  type QualificationState,
} from '../../lib/qualification';
import SafeImage from './SafeImage';
import { projectImageAlt } from '../../lib/project-image';
import VipModal from './VipModal';
import ConsentLinks from './ConsentLinks';
import ProjectCtaRow, { type ProjectCardData } from './ProjectCtaRow';

// ChatWidget — the guided Findle assistant (Phase A, Nov 12, 2026).
//
// Phase A turned the plain Q&A widget into the guided journey Sam
// specced from houseme.ai's Paige: the conversation REMEMBERS (the
// client holds the merged filters + stage and echoes them to
// /api/chat, the /api/ask pattern), results render as cards with the
// shared CTA row (Save / VIP package / full breakdown), quick-reply
// chips appear at every stage, a progress line shows where the visitor
// is, and contact details shared in chat are stored ONLY after an
// explicit inline consent step (P2-10 — the server contract existed
// since Nov 11; this widget is what finally asks).
//
// Value before capture (Paige's proven order): matches and breakdowns
// render first; the details ask comes after, framed as "Where should
// I send the full package?" — guidance is never blocked behind a form
// and every capture is skippable.
//
// The session persists to localStorage (same device only) so a visitor
// who leaves and returns resumes mid-journey.

interface Msg {
  role: 'user' | 'assistant';
  content: string;
  cards?: ProjectCardData[];
  nextAction?: ChatNextAction;
}

const SESSION_KEY = 'findle_chat_session';
const LEAD_KEY = 'findle_chat_lead';

const GREETING: Msg = {
  role: 'assistant',
  content:
    "Hi, I'm Findle \nI can help you find a pre-construction home.\nWhich city are you looking in?",
};

// Render [text](url) as clickable links, keep line breaks
function renderRich(text: string) {
  const parts = text.split(/(\[[^\]]+\]\([^)]+\))/g);
  return parts.map((part, i) => {
    const m = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (m) {
      return (
        <a
          key={i}
          href={m[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#FFFFFF] underline font-semibold"
        >
          {m[1]}
        </a>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

interface SavedSession {
  stage: GuideStage;
  filters: SearchFilters | null;
  chosenProjectId: string | null;
  messages: Msg[];
  consentDeclined: boolean;
  vipBarDismissed: boolean;
  // Phase 1 (F9): qualification answers + which spine questions have
  // been put to the visitor (asked ≠ answered — a skip still counts).
  qualification?: QualificationState;
  qualAsked?: QualKey[];
  pendingQualKey?: QualKey | null;
}

export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [formInView, setFormInView] = useState(false);
  const [scrollHidden, setScrollHidden] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([GREETING]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [leadSaved, setLeadSaved] = useState(false);
  const [stage, setStage] = useState<GuideStage>(1);
  const [filters, setFilters] = useState<SearchFilters | null>(null);
  const [chosenProjectId, setChosenProjectId] = useState<string | null>(null);
  const [consentPrompt, setConsentPrompt] = useState(false);
  const [consentBusy, setConsentBusy] = useState(false);
  const [consentDeclined, setConsentDeclined] = useState(false);
  const [vipBarDismissed, setVipBarDismissed] = useState(false);
  const [vipTitle, setVipTitle] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  // Phase 1 (F9): the qualification spine state. Answers are echoed to
  // /api/chat with every POST and land in the leads CRM columns on a
  // consented capture; `qualAsked` tracks which questions were PUT
  // (each is asked at most once per session; all are skippable).
  const [qualification, setQualification] = useState<QualificationState>(emptyQualification());
  const [qualAsked, setQualAsked] = useState<QualKey[]>([]);
  const [pendingQualKey, setPendingQualKey] = useState<QualKey | null>(null);
  const restoredRef = useRef(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Restore the saved session (same device) + lead/saved state.
  useEffect(() => {
    try {
      if (localStorage.getItem(LEAD_KEY) === '1') setLeadSaved(true);
      setSavedIds(readSavedIds(localStorage));
      const raw = localStorage.getItem(SESSION_KEY);
      if (raw) {
        const s = JSON.parse(raw) as SavedSession;
        if (Array.isArray(s.messages) && s.messages.length > 0) {
          setMessages(s.messages.slice(-20));
          if (s.stage >= 1 && s.stage <= 4) setStage(s.stage);
          if (s.filters) setFilters(s.filters);
          if (s.chosenProjectId) setChosenProjectId(s.chosenProjectId);
          setConsentDeclined(!!s.consentDeclined);
          setVipBarDismissed(!!s.vipBarDismissed);
          if (s.qualification) setQualification({ ...emptyQualification(), ...s.qualification });
          if (Array.isArray(s.qualAsked)) setQualAsked(s.qualAsked);
          if (s.pendingQualKey) setPendingQualKey(s.pendingQualKey);
        }
      }
    } catch {}
    restoredRef.current = true;
  }, []);

  // Persist the session as it evolves (never before the restore ran,
  // so a first mount can't overwrite a saved journey with the greeting).
  useEffect(() => {
    if (!restoredRef.current) return;
    try {
      const s: SavedSession = {
        stage,
        filters,
        chosenProjectId,
        messages: messages.slice(-20),
        consentDeclined,
        vipBarDismissed,
        qualification,
        qualAsked,
        pendingQualKey,
      };
      localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    } catch {}
  }, [stage, filters, chosenProjectId, messages, consentDeclined, vipBarDismissed, qualification, qualAsked, pendingQualKey]);

  // Phase 3 (item 15): on a project page the chat knows which project
  // it's on — the page's project becomes the focus (sent as
  // focusProjectId, so /api/chat answers from that row instead of asking
  // which city), and a fresh conversation greets with it. Leaving the
  // page never clears a focus the visitor already has (sticky focus, F6);
  // a failed lookup leaves the chat exactly as it was.
  const pathname = usePathname();
  useEffect(() => {
    const m = pathname?.match(/^\/projects\/([^/?#]+)/);
    if (!m) return;
    const slug = decodeURIComponent(m[1]);
    let cancelled = false;
    resolveProjectRow(slug, asLookupClient(supabase)).then((r) => {
      if (cancelled || !r.ok) return;
      const title = typeof r.row.title === 'string' ? r.row.title : null;
      if (!title) return;
      setChosenProjectId(r.row.id);
      setMessages((prev) => {
        if (prev.length === 1 && prev[0].content === GREETING.content) {
          return [{
            role: 'assistant',
            content: `Hi, I'm Findle \nYou're looking at ${title} — ask me about its deposits, pricing, occupancy or floor plans.`,
          }];
        }
        return prev;
      });
    });
    return () => { cancelled = true; };
  }, [pathname]);

  useEffect(() => {
    if (open) bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  // Fix 2026-11-06: at narrow widths the floating button covered the
  // provider address and the Name field of the mortgage introduction
  // form (/finance #mortgage-help). While that section is on screen the
  // button hides — a fixed button can never sit clear of full-width form
  // fields while scrolling. Other pages have no #mortgage-help, so the
  // button stays visible there. The open chat panel is unaffected (the
  // user opened it deliberately).
  useEffect(() => {
    const target = document.getElementById('mortgage-help');
    if (!target) return;
    const obs = new IntersectionObserver(([entry]) => setFormInView(entry.isIntersecting), {
      threshold: 0.05,
    });
    if (target instanceof Element) obs.observe(target);
    return () => obs.disconnect();
  }, []);

  // Hide-while-scrolling fix (symmetry pass, Nov 27, 2026): the fixed
  // 56px button sat on top of bottom-right content at every width —
  // deposit amounts on project pages, finance card text, the Talk to
  // Sam submit corner. The button now hides while the reader scrolls
  // DOWN (the reading direction) at ALL widths and returns once
  // upward scrolling PAUSES (~500ms debounce) or at the top of the
  // page. Previously this ran on small screens only (Stage 2 device
  // findings, Nov 12, 2026); the desktop overlap on /finance and
  // /blogs at 1280px is the same defect, so the gate is gone.
  useEffect(() => {
    let lastY = window.scrollY;
    let ticking = false;
    let revealTimer: number | undefined;
    const cancelReveal = () => {
      if (revealTimer !== undefined) {
        window.clearTimeout(revealTimer);
        revealTimer = undefined;
      }
    };
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const y = window.scrollY;
        if (y > 120 && y > lastY + 4) {
          cancelReveal();
          setScrollHidden(true);
        } else if (y <= 120) {
          cancelReveal();
          setScrollHidden(false);
        } else if (y < lastY - 4) {
          cancelReveal();
          revealTimer = window.setTimeout(() => {
            revealTimer = undefined;
            setScrollHidden(false);
          }, 500);
        }
        lastY = y;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelReveal();
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  const markLeadSaved = useCallback(() => {
    setLeadSaved(true);
    try {
      localStorage.setItem(LEAD_KEY, '1');
    } catch {}
  }, []);

  const send = async (text?: string) => {
    const content = (text ?? input).trim();
    if (!content || loading) return;
    const next = [...messages, { role: 'user' as const, content }];
    setMessages(next);
    setInput('');
    setLoading(true);
    // Typing past a pending qualification question counts as skipping
    // it — the spine never blocks a real question.
    let askedNow = qualAsked;
    if (pendingQualKey && !askedNow.includes(pendingQualKey)) {
      askedNow = [...askedNow, pendingQualKey];
      setQualAsked(askedNow);
    }
    if (pendingQualKey) setPendingQualKey(null);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: next.slice(-20).map((m) => ({ role: m.role, content: m.content })),
          leadSaved,
          filters,
          // Phase 1: F9 qualification state + F6 sticky focus.
          qualification,
          focusProjectId: chosenProjectId,
        }),
      });
      const data = await res.json();
      if (data.filters) setFilters(data.filters);
      if (data.qualification) {
        setQualification({ ...emptyQualification(), ...data.qualification });
      }
      // F6: adopt the server's resolved focus so follow-ups and
      // corrections stay anchored to the project under discussion.
      if (data.focus?.id) setChosenProjectId(data.focus.id);
      if (data.leadCaptured && !leadSaved) markLeadSaved();
      const newStage =
        typeof data.stage === 'number' && data.stage >= 1 && data.stage <= 4
          ? (data.stage as GuideStage)
          : stage;
      if (newStage !== stage) setStage(newStage);
      if (data.consentRequired && !consentDeclined && !data.leadCaptured) {
        setConsentPrompt(true);
      }
      let msgs: Msg[] = [
        ...next,
        {
          role: 'assistant',
          content: data.reply || 'That didn’t go through — please try again in a moment.',
          cards: Array.isArray(data.properties) ? data.properties : undefined,
          nextAction: data.nextAction,
        },
      ];
      // F9: after value is on screen, put the next spine question —
      // one at a time. At the capture moment the agent question (Q9)
      // goes first, ahead of the consent tap.
      if (!data.leadCaptured) {
        let due: QualQuestion | null | undefined = null;
        if (data.consentRequired) {
          due =
            !askedNow.includes('hasAgent') && qualification.hasAgent === null
              ? QUAL_QUESTIONS.find((q) => q.key === 'hasAgent')
              : null;
        } else {
          due = nextQualQuestion(qualification, new Set(askedNow), newStage);
        }
        if (due) {
          msgs = [...msgs, { role: 'assistant', content: due.prompt }];
          setPendingQualKey(due.key);
        }
      }
      setMessages(msgs);
    } catch {
      setMessages([
        ...next,
        { role: 'assistant', content: 'Connection issue — please try again.' },
      ]);
    } finally {
      setLoading(false);
    }
  };

  // F9 chip answer: recorded locally (echoed to the server with the
  // next POST and written to the lead on capture) — no round-trip, so
  // the spine never burns the visitor's patience or the rate limit.
  // Answering chains the next due question; every chip row carries a
  // Skip, and typing a real message skips too.
  const answerQual = (question: QualQuestion, chip: QualQuestion['chips'][number]) => {
    const q2: QualificationState = { ...qualification, [question.key]: chip.value };
    setQualification(q2);
    const asked2 = qualAsked.includes(question.key) ? qualAsked : [...qualAsked, question.key];
    setQualAsked(asked2);
    let msgs: Msg[] = [...messages, { role: 'user', content: chip.label }];
    const due = !leadSaved ? nextQualQuestion(q2, new Set(asked2), stage) : null;
    if (due) {
      msgs = [...msgs, { role: 'assistant', content: due.prompt }];
      setPendingQualKey(due.key);
    } else {
      setPendingQualKey(null);
    }
    setMessages(msgs);
  };

  // Inline consent step (P2-10): the visitor shared contact details in
  // chat; nothing is stored until they tap yes. The "yes" is a
  // consentOnly retry — the lead is stored from the conversation
  // without running a second chat completion.
  const answerConsent = async (yes: boolean) => {
    setConsentPrompt(false);
    if (!yes) {
      setConsentDeclined(true);
      setMessages([
        ...messages,
        {
          role: 'assistant',
          content:
            'No problem — nothing was saved. We can keep looking, and you can use “Send me the VIP package” on any project whenever you’re ready.',
        },
      ]);
      return;
    }
    setConsentBusy(true);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: messages.slice(-20).map((m) => ({ role: m.role, content: m.content })),
          leadSaved,
          filters,
          // Phase 1 (F9): the qualification answers ride along so the
          // consented capture writes them into the leads CRM columns.
          qualification,
          focusProjectId: chosenProjectId,
          consentGiven: true,
          consentOnly: true,
        }),
      });
      const data = await res.json();
      if (data.leadCaptured) {
        markLeadSaved();
        setStage(4);
        setMessages([
          ...messages,
          {
            role: 'assistant',
            content:
              'You’re in ✓\nthe Sales team will send the VIP package and follow up about your search.\nWant to keep looking in the meantime?',
          },
        ]);
      } else {
        setMessages([
          ...messages,
          {
            role: 'assistant',
            content:
              'I couldn’t save that just now — the “Send me the VIP package” button on any project card will do the same thing.',
          },
        ]);
      }
    } catch {
      setMessages([
        ...messages,
        { role: 'assistant', content: 'Connection issue — your details were not saved. Please try again.' },
      ]);
    } finally {
      setConsentBusy(false);
    }
  };

  const toggleSave = async (card: ProjectCardData) => {
    const key = canonicalSavedKey(card.id);
    const isSaved = savedIds.has(key);
    const nextIds = new Set(savedIds);
    if (isSaved) nextIds.delete(key);
    else nextIds.add(key);
    setSavedIds(nextIds);
    try {
      if (isSaved) removeSavedAcrossStores(localStorage, card.id);
      else {
        addSavedAcrossStores(localStorage, {
          id: `local-${Date.now()}`,
          listing_id: card.id,
          listing_title: card.title,
          source: 'ai_chat',
          created_at: new Date().toISOString(),
        });
      }
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      try {
        const { data: session } = await supabase.auth.getSession();
        const token = session?.session?.access_token;
        if (token) headers['Authorization'] = `Bearer ${token}`;
      } catch {}
      await fetch('/api/save-home', {
        method: isSaved ? 'DELETE' : 'POST',
        headers,
        body: JSON.stringify({ listingId: card.id, title: card.title, source: 'Findle · builder data' }),
      });
    } catch {}
  };

  const resetJourney = () => {
    setMessages([GREETING]);
    setStage(1);
    setFilters(null);
    setChosenProjectId(null);
    setConsentPrompt(false);
    setConsentDeclined(false);
    setVipBarDismissed(false);
    setQualification(emptyQualification());
    setQualAsked([]);
    setPendingQualKey(null);
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {}
  };

  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
  const lastCards = lastAssistant?.cards || [];
  const lastNextAction = lastAssistant?.nextAction;
  const chips = guideChips({
    stage,
    filters,
    cards: lastCards,
    focusHref:
      lastNextAction?.kind === 'link' && lastNextAction.href?.includes('test-my-purchase')
        ? lastNextAction.href
        : chosenProjectId
          ? `/finance/test-my-purchase?project=${chosenProjectId}`
          : null,
  });
  const showVipBar =
    stage >= 2 && !leadSaved && !consentPrompt && !vipBarDismissed && lastCards.length > 0;
  // F9: while a spine question is pending, its chips replace the guide
  // chips (one question at a time).
  const pendingQual = pendingQualKey
    ? QUAL_QUESTIONS.find((q) => q.key === pendingQualKey) || null
    : null;
  // Recap: what Findle already knows (filters + qualification), shown
  // under the progress line so the visitor sees the journey is
  // remembered — and so Q4–Q9 answers visibly inform the search.
  const recapParts = [
    filters?.city || null,
    filters?.maxPrice ? `under $${filters.maxPrice.toLocaleString()}` : null,
    filters?.minBeds ? `${filters.minBeds}+ beds` : null,
    filters?.propertyType || null,
    // Remediation 2026-11-13 (S10): tenure, price basis and strictness
    // are active constraints too — the recap must show them, not just
    // the classic four. (Removal in chat is conversational: "relax
    // that" / "show closest anyway" clears strict mode.)
    filters?.legalTenure === 'freehold' ? 'freehold' : null,
    filters?.priceBasis === 'net'
      ? 'net of HST rebate'
      : filters?.priceBasis === 'inclusive'
        ? 'HST included'
        : filters?.priceBasis === 'exclusive'
          ? 'plus HST'
          : null,
    filters?.strict ? 'exact matches only' : null,
    ...qualificationRecap(qualification),
  ].filter(Boolean) as string[];

  return (
    <>
      {!open && !formInView && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Chat with Findle"
          className={`fixed bottom-5 right-5 z-50 w-14 h-14 rounded-full bg-[#151C67] hover:bg-[#151C67] text-[#42E5F7] shadow-lg flex items-center justify-center text-2xl transition-all max-md:bottom-4 max-md:right-4 max-md:w-11 max-md:h-11 max-md:text-xl ${
            scrollHidden ? 'translate-y-24 opacity-0 pointer-events-none' : ''
          }`}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z"/></svg>
        </button>
      )}

      {open && (
        <div className="fixed bottom-5 right-5 z-50 w-[92vw] max-w-sm h-[560px] max-h-[74vh] bg-[#0E144E] border border-[#263C6D] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#263C6D] bg-[#0E144E]">
            <div>
              <div className="text-[15px] font-bold text-[#FFFFFF]">
                Findle
              </div>
              <div className="text-[11px] text-[#D9D9D9] font-medium">
                ● Online — {stageProgressText(stage)}
              </div>
              {recapParts.length > 0 && (
                <div className="text-[11px] text-[#9A9CA8] mt-0.5">{recapParts.join(' · ')}</div>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={resetJourney}
                className="text-[#9A9CA8] hover:text-[#FFFFFF] text-sm px-1.5"
                aria-label="Start over"
                title="Start over"
              >
                ↺
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-[#9A9CA8] hover:text-[#FFFFFF] text-lg"
                aria-label="Close chat"
              >
                ✕
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
            {messages.map((m, i) => {
              const isLast = i === messages.length - 1;
              // Phase 3 defect fix: the action button belongs to the last
              // message that CARRIES an action — a qualification question
              // appended after the answer must not swallow it.
              const isLastAction = i === lastActionMessageIndex(messages);
              return (
                <div key={i}>
                  <div
                    className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] px-3.5 py-2.5 rounded-2xl text-[14px] leading-relaxed whitespace-pre-wrap ${
                        m.role === 'user'
                          ? 'bg-[#151C67] text-white'
                          : 'bg-[#0E144E] border border-[#263C6D] text-[#FFFFFF]'
                      }`}
                    >
                      {m.role === 'assistant' ? renderRich(m.content) : m.content}
                    </div>
                  </div>
                  {m.cards && m.cards.length > 0 && (
                    <div className="mt-2.5 space-y-3">
                      {m.cards.map((card) => (
                        <article
                          key={card.id}
                          className="bg-[#060D36] border border-[#263C6D] rounded-2xl overflow-hidden"
                        >
                          <a href={projectUrl({ slug: card.slug, id: card.id })} className="block">
                            <div className="relative h-28 w-full">
                              <SafeImage
                                src={card.imageUrl || '/fallback-navy.jpg'}
                                alt={projectImageAlt({ title: card.title, city: card.city })}
                                className="object-cover"
                                sizes="(max-width: 640px) 92vw, 24rem"
                              />
                            </div>
                          </a>
                          <div className="p-3">
                            <a
                              href={projectUrl({ slug: card.slug, id: card.id })}
                              className="block text-[14px] font-bold text-[#FFFFFF]"
                            >
                              {card.title}
                            </a>
                            <p className="text-[12px] text-[#9A9CA8] mt-0.5">
                              {card.city}
                              {card.sellingStatus ? ` · ${card.sellingStatus}` : ''}
                            </p>
                            <p className="text-[13px] text-[#FFFFFF] font-semibold mt-1.5">
                              {card.priceText}
                            </p>
                            <p className="text-[11px] text-[#9A9CA8]">
                              {[priceBasisLabel(card.priceBasis), card.bedsText, card.sqftText]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                            {card.matchReason && (
                              <p
                                className={`text-[11px] font-semibold mt-1.5 ${
                                  card.match?.verdict === 'possible-match'
                                    ? 'text-[#F2C14E]'
                                    : 'text-[#D9D9D9]'
                                }`}
                              >
                                {card.match?.verdict === 'possible-match' ? '◐' : '✓'} {card.matchReason}
                              </p>
                            )}
                            <ProjectCtaRow
                              project={card}
                              saved={savedIds.has(canonicalSavedKey(card.id))}
                              onToggleSave={toggleSave}
                              onVip={(c) => setVipTitle(c.title)}
                            />
                            {isLast && (
                              <div className="flex flex-wrap gap-1.5 mt-2.5">
                                {propertyChips(card).map((chip) => (
                                  <button
                                    key={chip.label}
                                    type="button"
                                    onClick={() => {
                                      if (chip.label === 'I like this one') {
                                        setChosenProjectId(card.id);
                                        setStage(3);
                                      }
                                      if (chip.send) send(chip.send);
                                    }}
                                    className="text-[11px] font-medium px-2.5 py-1.5 rounded-full border border-[#263C6D] text-[#D9D9D9] hover:border-[#42E5F7] hover:text-[#FFFFFF] transition-colors"
                                  >
                                    {chip.label}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                  {isLastAction && m.nextAction && (m.nextAction.kind === 'link' || m.nextAction.kind === 'finance' || m.nextAction.kind === 'meeting') && m.nextAction.href && (
                    <a
                      href={m.nextAction.href}
                      className="mt-2.5 block text-center text-[13px] font-bold px-4 py-2.5 rounded-xl bg-[#42E5F7] text-[#060D36] hover:bg-[#7DEEF9] transition-colors"
                    >
                      {m.nextAction.label} →
                    </a>
                  )}
                  {isLastAction && m.nextAction && m.nextAction.kind === 'vip' && m.nextAction.projectTitle && (
                    <button
                      type="button"
                      onClick={() => setVipTitle(m.nextAction!.projectTitle!)}
                      className="mt-2.5 w-full text-[13px] font-bold px-4 py-2.5 rounded-xl bg-[#42E5F7] text-[#060D36] hover:bg-[#7DEEF9] transition-colors"
                    >
                      {m.nextAction.label} →
                    </button>
                  )}
                </div>
              );
            })}
            {loading && (
              <div className="flex justify-start">
                <div className="bg-[#0E144E] border border-[#263C6D] px-3 py-2 rounded-2xl text-[#D9D9D9] text-[13px] animate-pulse">
                  Thinking…
                </div>
              </div>
            )}
            {consentPrompt && (
              <div
                className="rounded-2xl border border-[#42E5F7] bg-[#141B52] px-3.5 py-3 text-[13px] text-[#FFFFFF] leading-relaxed"
                role="group"
                aria-label="Consent to save your details"
              >
                <p>
                  You shared your contact details — can the Sales team use them to send the
                  VIP package and follow up about your search?
                </p>
                <div className="flex gap-2 mt-2.5">
                  <button
                    type="button"
                    disabled={consentBusy}
                    onClick={() => answerConsent(true)}
                    className="flex-1 text-[12px] font-bold px-3 py-2 rounded-full bg-[#42E5F7] text-[#060D36] disabled:opacity-40"
                  >
                    Yes, save my details
                  </button>
                  <button
                    type="button"
                    disabled={consentBusy}
                    onClick={() => answerConsent(false)}
                    className="flex-1 text-[12px] font-semibold px-3 py-2 rounded-full border border-[#263C6D] text-[#D9D9D9] disabled:opacity-40"
                  >
                    No thanks
                  </button>
                </div>
                <p className="text-[11px] text-[#9A9CA8] mt-2">
                  Nothing is stored unless you tap yes. Service contact only — no
                  marketing unless you opt in separately.
                </p>
                <ConsentLinks className="mt-1.5" />
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {showVipBar && (
            <div className="mx-3 mb-2 rounded-xl border border-[#263C6D] bg-[#141B52] px-3 py-2.5 flex items-center gap-2">
              <p className="flex-1 text-[12px] text-[#FFFFFF] leading-snug">
                Want floor plans &amp; the full price list for these? Where should I
                send the full package?
              </p>
              <button
                type="button"
                onClick={() => setVipTitle(lastCards[0].title)}
                className="text-[12px] font-bold px-3 py-2 rounded-full bg-[#151C67] text-white hover:bg-[#060D36] whitespace-nowrap"
              >
                Send me the VIP package
              </button>
              <button
                type="button"
                onClick={() => setVipBarDismissed(true)}
                className="text-[#9A9CA8] hover:text-[#FFFFFF] text-sm"
                aria-label="Dismiss"
              >
                ✕
              </button>
            </div>
          )}

          {!loading && pendingQual && (
            <div className="px-3 pb-2 flex flex-wrap gap-1.5">
              {pendingQual.chips.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => answerQual(pendingQual, chip)}
                  className="text-[12px] font-medium px-3 py-1.5 rounded-full border border-[#42E5F7] text-[#FFFFFF] hover:bg-[#151C67] bg-[#0E144E] transition-colors"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          )}

          {!loading && !pendingQual && chips.length > 0 && (
            <div className="px-3 pb-2 flex flex-wrap gap-1.5">
              {chips.map((chip) =>
                chip.href ? (
                  <a
                    key={chip.label}
                    href={chip.href}
                    className="text-[12px] font-medium px-3 py-1.5 rounded-full border border-[#263C6D] text-[#D9D9D9] hover:border-[#42E5F7] hover:text-[#FFFFFF] bg-[#0E144E] transition-colors"
                  >
                    {chip.label}
                  </a>
                ) : (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => chip.send && send(chip.send)}
                    className="text-[12px] font-medium px-3 py-1.5 rounded-full border border-[#263C6D] text-[#D9D9D9] hover:border-[#42E5F7] hover:text-[#FFFFFF] bg-[#0E144E] transition-colors"
                  >
                    {chip.label}
                  </button>
                ),
              )}
            </div>
          )}

          <p className="px-3 pb-1.5 text-[11px] text-[#9A9CA8]">
            Prefer a person?{' '}
            <a href="/talk-to-sam" className="text-[#FFFFFF] font-semibold underline underline-offset-2">
              Talk to a Findle Expert
            </a>{' '}
            — the Sales team confirms every request.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
            className="flex gap-2 p-3 border-t border-[#263C6D] bg-[#0E144E]"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about projects, prices, cities…"
              className="flex-1 bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px] text-[#FFFFFF] outline-none focus:border-[#42E5F7] placeholder:text-[#9A9CA8]"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="px-4 rounded-xl bg-[#151C67] hover:bg-[#060D36] disabled:opacity-40 text-white font-bold text-sm transition-colors"
              aria-label="Send"
            >
              ↑
            </button>
          </form>
        </div>
      )}

      {vipTitle && (
        <VipModal
          open={!!vipTitle}
          onClose={() => setVipTitle(null)}
          projectTitle={vipTitle}
          onSuccess={() => {
            markLeadSaved();
            setStage(4);
          }}
        />
      )}
    </>
  );
}
