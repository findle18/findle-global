'use client';

// The live Findle search bar — extracted verbatim from the Futuristic
// White homepage hero (FuturisticHome) so the homepage and the
// cinematic landing share ONE component: same tabs (New Projects /
// Rentals / Finance), same typing-placeholder examples, same mic
// behaviour (focuses the input), same submit routing:
//   projects -> /directory?q=…   (empty -> /directory)
//   rentals  -> /ask?q=…         (empty -> /ask)
//   finance  -> /ask?q=…         (empty -> /finance)
// Styles are the .fw-ask/.fw-tabs/.fw-field rules in
// app/futuristic-home/futuristic-home.css; any route rendering this
// must import that stylesheet inside a .fw-home wrapper (homepage and
// /cinematic both do).
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { trackSearch } from './trackSiteEvent';

type TabMode = 'projects' | 'rentals' | 'finance';

const EXAMPLES: Record<TabMode, string[]> = {
  projects: [
    '3-bedroom townhomes in Brampton under $900K',
    'new condos in Mississauga with 5% deposit',
    'projects in Richmond Hill occupying in 2027',
  ],
  rentals: [
    '2-bedroom rentals near Port Credit GO',
    'pet-friendly townhouse in Brampton',
    'detached homes for rent in Credit Valley',
  ],
  finance: [
    'How much cash do I need before closing?',
    'land transfer tax on an $850K home',
    'monthly payment with 20% down',
  ],
};

export default function FindleSearchBar({ className }: { className?: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<TabMode>('projects');
  const [query, setQuery] = useState('');
  const [placeholder, setPlaceholder] = useState('');
  const [tryText, setTryText] = useState(EXAMPLES.projects[0]);
  const [inputFocused, setInputFocused] = useState(false);

  // Typing placeholder (demo logic, ported): types each tab's examples
  // one character at a time; pauses while the input is focused.
  useEffect(() => {
    const list = EXAMPLES[tab];
    let i = 0;
    let j = 0;
    let del = false;
    const id = window.setInterval(() => {
      if (inputFocused) return;
      const s = list[i];
      j += del ? -1 : 1;
      setPlaceholder(s.slice(0, Math.max(j, 0)) + (j % 2 ? '▍' : ''));
      if (!del && j > s.length + 14) del = true;
      if (del && j <= 0) {
        del = false;
        i = (i + 1) % list.length;
      }
    }, 65);
    return () => window.clearInterval(id);
  }, [tab, inputFocused]);

  function switchTab(mode: TabMode) {
    setTab(mode);
    setPlaceholder('');
    setTryText(EXAMPLES[mode][0]);
  }

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    // Exact homepage search term (consent-gated in SiteTracker).
    trackSearch({
      surface: 'homepage_search',
      category: tab === 'projects' ? 'project_search' : tab === 'rentals' ? 'rental_search' : 'finance_question',
      tab,
      ...(q ? { query: q } : {}),
    });
    if (tab === 'projects') {
      router.push(q ? `/directory?q=${encodeURIComponent(q)}` : '/directory');
    } else if (tab === 'rentals') {
      router.push(q ? `/ask?q=${encodeURIComponent(q)}` : '/ask');
    } else {
      router.push(q ? `/ask?q=${encodeURIComponent(q)}` : '/finance');
    }
  }

  return (
    <div className={`fw-ask fw-glass${className ? ` ${className}` : ''}`} role="search">
      <div className="fw-tabs" role="tablist">
        <button
          type="button"
          className={`fw-tab${tab === 'projects' ? ' on' : ''}`}
          role="tab"
          aria-selected={tab === 'projects'}
          onClick={() => switchTab('projects')}
        >
          New Projects
        </button>
        <button
          type="button"
          className={`fw-tab${tab === 'rentals' ? ' on' : ''}`}
          role="tab"
          aria-selected={tab === 'rentals'}
          onClick={() => switchTab('rentals')}
        >
          Rentals
        </button>
        <button
          type="button"
          className={`fw-tab${tab === 'finance' ? ' on' : ''}`}
          role="tab"
          aria-selected={tab === 'finance'}
          onClick={() => switchTab('finance')}
        >
          Finance
        </button>
      </div>
      <form onSubmit={submitSearch}>
        <label className="fw-field">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6A7287" strokeWidth="2" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setInputFocused(true)}
            onBlur={() => setInputFocused(false)}
            placeholder={placeholder || 'Ask Findle…'}
            aria-label="Ask Findle"
          />
          <button
            type="button"
            className="fw-ic-btn fw-mic"
            aria-label="Voice search"
            onClick={() => inputRef.current?.focus()}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#0B1533" strokeWidth="2" aria-hidden="true">
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
            </svg>
          </button>
          <button type="submit" className="fw-ic-btn fw-go" aria-label="Search">
            →
          </button>
        </label>
      </form>
      <div className="fw-try">
        Try: <b>“{tryText}”</b>
      </div>
    </div>
  );
}
