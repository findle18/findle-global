// app/components/finance/FinanceSearch.tsx — on-page search over the
// Finance tools + mortgage services (Sam, Nov 27: "how will people
// search"). Client-side filter over title, sub and keywords; arrow keys
// + Enter to pick, Escape to clear. Picking a result opens that tool or
// service (service results navigate to /finance?service=…#mortgage-help
// so the intro form opens with the service preselected). No match points
// at the Nidhi intro instead of a dead end.

'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FINANCE_SEARCH_ENTRIES, type FinanceSearchEntry } from './finance-search-data';

function score(entry: FinanceSearchEntry, q: string): number | null {
  const title = entry.title.toLowerCase();
  const sub = entry.sub.toLowerCase();
  const keywords = entry.keywords.toLowerCase();
  const hay = `${title} ${sub} ${keywords}`;
  const words = q.split(/\s+/).filter(Boolean);
  if (!words.every((w) => hay.includes(w))) return null;
  if (title.includes(q)) return 0;
  if (words.some((w) => title.includes(w))) return 0;
  if (words.some((w) => keywords.includes(w))) return 1;
  return 2;
}

export default function FinanceSearch() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return FINANCE_SEARCH_ENTRIES.map((e) => ({ entry: e, s: score(e, q) }))
      .filter((r): r is { entry: FinanceSearchEntry; s: number } => r.s !== null)
      .sort((a, b) => a.s - b.s || a.entry.title.localeCompare(b.entry.title))
      .slice(0, 6)
      .map((r) => r.entry);
  }, [query]);

  const go = (href: string) => {
    setQuery('');
    setActive(-1);
    setOpen(false);
    if (href.startsWith('#')) {
      document.getElementById(href.slice(1))?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    router.push(href);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' && results.length > 0) {
      e.preventDefault();
      setOpen(true);
      setActive((a) => (a + 1) % results.length);
    } else if (e.key === 'ArrowUp' && results.length > 0) {
      e.preventDefault();
      setActive((a) => (a - 1 + results.length) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (active >= 0 && results[active]) go(results[active].href);
      else if (results.length === 1) go(results[0].href);
    } else if (e.key === 'Escape') {
      setQuery('');
      setActive(-1);
      setOpen(false);
      inputRef.current?.blur();
    }
  };

  const showList = open && query.trim() !== '';
  const kindLabel: Record<string, string> = { tool: 'Tool', service: 'Service', intro: 'Mortgage help' };

  return (
    <div className="relative">
      <label htmlFor="finance-search" className="block text-[13px] font-bold text-[#475467] mb-1.5">
        Find a tool or service
      </label>
      <input
        ref={inputRef}
        id="finance-search"
        type="text"
        role="combobox"
        aria-expanded={showList}
        aria-controls="finance-search-results"
        aria-activedescendant={active >= 0 && results[active] ? `finance-search-${results[active].id}` : undefined}
        autoComplete="off"
        value={query}
        placeholder='Try "refinance", "closing costs", "deposit schedule"…'
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(-1);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          // Delay so a result click lands before the list closes.
          window.setTimeout(() => setOpen(false), 150);
        }}
        onKeyDown={onKeyDown}
        className="w-full bg-white border border-[#E5E7EB] rounded-full shadow-sm px-5 py-3.5 text-[15px] text-[#101828] outline-none focus:border-[#42E5F7] placeholder:text-[#98A2B3]"
      />
      {showList && (
        <div
          id="finance-search-results"
          role="listbox"
          className="absolute z-20 left-0 right-0 mt-2 rounded-3xl border border-[#E5E7EB] bg-white shadow-lg overflow-hidden"
        >
          {results.length > 0 ? (
            <ul>
              {results.map((r, i) => (
                <li key={r.id}>
                  <button
                    type="button"
                    id={`finance-search-${r.id}`}
                    role="option"
                    aria-selected={i === active}
                    onMouseDown={(e) => {
                      // mousedown (not click) so the input blur delay never swallows it.
                      e.preventDefault();
                      go(r.href);
                    }}
                    onMouseEnter={() => setActive(i)}
                    className={`w-full text-left px-5 py-3 flex items-baseline gap-3 ${
                      i === active ? 'bg-[#F0FDFF]' : 'bg-white'
                    }`}
                  >
                    <span className="text-[11px] font-bold uppercase tracking-wide text-[#0E7490] shrink-0 w-[92px]">
                      {kindLabel[r.kind]}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[14px] font-bold text-[#101828]">{r.title}</span>
                      <span className="block text-[12px] text-[#667085]">{r.sub}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-5 py-4 text-[14px] text-[#475467] leading-relaxed">
              No tool or service matches “{query.trim()}”.{' '}
              <Link
                href="#mortgage-help"
                className="font-bold text-[#0E7490] hover:underline"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setQuery('');
                  setOpen(false);
                }}
              >
                Ask Nidhi about it →
              </Link>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
