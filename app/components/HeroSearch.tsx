'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { supabase } from '../../lib/supabase';

interface Suggestion {
  label: string;
  kind: 'project' | 'city' | 'builder';
  query: string;
}

export default function HeroSearch() {
  const [value, setValue] = useState('');
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [arrowed, setArrowed] = useState(false);
  const [index, setIndex] = useState<Suggestion[]>([]);
  const [rect, setRect] = useState<{ top: number; left: number; width: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);

  // Build autocomplete index from live listings (titles, cities, builders)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabase
          .from('c21_portal_listings')
          .select('title, city, developer')
          .limit(2000);
        if (cancelled || !data) return;
        const seen = new Set<string>();
        const out: Suggestion[] = [];
        const push = (label: string, kind: Suggestion['kind'], query: string) => {
          const key = kind + ':' + label.toLowerCase();
          if (!label || seen.has(key)) return;
          seen.add(key);
          out.push({ label, kind, query });
        };
        for (const r of data as any[]) {
          if (r.title) push(r.title, 'project', r.title);
          if (r.city) push(r.city, 'city', `New in ${r.city}`);
          if (r.developer) push(r.developer, 'builder', `Projects by ${r.developer}`);
        }
        setIndex(out);
      } catch {
        /* autocomplete degrades gracefully */
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Measure the input so the fixed dropdown lines up (escapes hero overflow-hidden)
  const measure = () => {
    const el = wrapRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setRect({ top: r.bottom + 8 + window.scrollY, left: r.left + window.scrollX, width: r.width });
  };

  useEffect(() => {
    if (!open) return;
    measure();
    const onScroll = () => measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [open]);

  // Close dropdown on outside tap
  useEffect(() => {
    const h = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Node;
      if (wrapRef.current?.contains(t)) return;
      if (dropRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', h);
    document.addEventListener('touchstart', h);
    return () => {
      document.removeEventListener('mousedown', h);
      document.removeEventListener('touchstart', h);
    };
  }, []);

  const matches = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (q.length < 2) return [];
    return index
      .filter((s) => s.label.toLowerCase().includes(q))
      .sort((a, b) => {
        const rank = (s: Suggestion) =>
          (s.kind === 'project' ? 0 : s.kind === 'city' ? 1 : 2) * 10 +
          (s.label.toLowerCase().startsWith(q) ? 0 : 1);
        return rank(a) - rank(b);
      })
      .slice(0, 7);
  }, [value, index]);

  const go = (q: string) => {
    setOpen(false);
    const query = q.trim();
    window.location.href = query ? `/ask?q=${encodeURIComponent(query)}` : '/ask';
  };

  const pick = (s: Suggestion) => go(s.query);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' && matches.length > 0) {
      e.preventDefault();
      setHighlight((h) => (h + 1) % matches.length);
      setArrowed(true);
    } else if (e.key === 'ArrowUp' && matches.length > 0) {
      e.preventDefault();
      setHighlight((h) => (h - 1 + matches.length) % matches.length);
      setArrowed(true);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (open && arrowed && matches[highlight]) {
      pick(matches[highlight]);
      return;
    }
    go(value);
  };

  const showDrop = open && matches.length > 0 && rect;

  return (
    <>
      <div ref={wrapRef} className="w-full max-w-2xl mx-auto relative">
        <form onSubmit={onSubmit} role="search">
          <div className="flex items-center gap-2 rounded-full border border-white bg-[#0E144E] pl-6 pr-2 py-2 shadow-xl focus-within:border-[#42E5F7] focus-within:ring-2 focus-within:ring-[#42E5F7]/40 transition-all">
            <svg className="shrink-0 text-[#42E5F7]" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
            <input
              value={value}
              onChange={(e) => { setValue(e.target.value); setOpen(true); setHighlight(0); setArrowed(false); }}
              onFocus={() => { setOpen(true); measure(); }}
              onKeyDown={onKeyDown}
              placeholder="Ask about any project, city, or builder…"
              className="flex-1 bg-transparent text-[16px] text-[#FFFFFF] outline-none placeholder:text-[#9A9CA8] py-2.5"
              aria-label="Ask Findle about pre-construction projects"
              autoComplete="off"
            />
            <button
              type="submit"
              aria-label="Ask"
              className="shrink-0 w-11 h-11 rounded-full bg-[#151C67] hover:bg-[#151C67] text-white flex items-center justify-center transition-colors shadow-lg"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 19V5M5 12l7-7 7 7" />
              </svg>
            </button>
          </div>
        </form>
      </div>

      {/* Google-style autocomplete — fixed positioning escapes the hero's overflow-hidden */}
      {showDrop && (
        <div
          ref={dropRef}
          style={{ top: rect!.top, left: rect!.left, width: rect!.width, position: 'fixed', zIndex: 9999 }}
          className="rounded-2xl bg-[#0E144E] border border-[#263C6D] shadow-2xl overflow-hidden"
        >
          {matches.map((s, i) => (
            <button
              key={s.kind + ':' + s.label}
              type="button"
              onMouseEnter={() => setHighlight(i)}
              onClick={() => pick(s)}
              className={`w-full flex items-center gap-3 px-5 py-3 text-left transition-colors ${
                i === highlight ? 'bg-[#0E144E]' : ''
              }`}
            >
              <span className="text-[#FFFFFF] text-sm w-4 shrink-0">
                {s.kind === 'project' ? '⌂' : s.kind === 'city' ? '◎' : '⬢'}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-[14px] text-[#FFFFFF] truncate">{s.label}</span>
                <span className="block text-[11px] text-[#9A9CA8] capitalize">{s.kind === 'project' ? 'Project' : s.kind === 'city' ? 'City' : 'Builder'}</span>
              </span>
              <span className="text-[#42E5F7] text-sm">↗</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
