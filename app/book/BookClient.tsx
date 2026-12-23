"use client";

import React, { useEffect, useMemo, useState } from "react";
import { BOOK_SECTIONS } from "@/lib/book-content";

const KEY = "findle-book-journey-v1";
const CHECKLIST = [
  "I know my maximum price and total cash available",
  "My reserve stays intact after deposits and closing costs",
  "I checked the developer's completed buildings and record",
  "My lawyer will review the agreement before I sign",
  "The numbers work at a higher rate and lower rent",
  "I have written my Buy / Wait / Walk Away conditions",
];

type Journey = {
  read: string[];
  bookmarks: string[];
  notes: Record<string, string>;
  checks: boolean[];
  last: string;
  decision: Record<string, string>;
};
const EMPTY: Journey = { read: [], bookmarks: [], notes: {}, checks: CHECKLIST.map(() => false), last: "introduction", decision: {} };

export default function BookClient() {
  const [journey, setJourney] = useState<Journey>(EMPTY);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setJourney({ ...EMPTY, ...JSON.parse(raw) });
    } catch { /* device storage unavailable */ }
    setLoaded(true);
    // Deep link (e.g. /book#chapter-4 from project pages): open that section.
    const hash = window.location.hash.replace('#', '');
    if (hash && BOOK_SECTIONS.some((s) => s.id === hash)) {
      setActiveId(hash);
      requestAnimationFrame(() => document.getElementById('book-reader')?.scrollIntoView());
    }
  }, []);
  useEffect(() => {
    if (loaded) { try { localStorage.setItem(KEY, JSON.stringify(journey)); } catch { /* ignore */ } }
  }, [journey, loaded]);

  const active = BOOK_SECTIONS.find((s) => s.id === activeId) || null;
  const progress = Math.round((journey.read.length / BOOK_SECTIONS.length) * 100);
  const totalMinutes = useMemo(() => BOOK_SECTIONS.reduce((a, s) => a + s.minutes, 0), []);

  const open = (id: string) => {
    setActiveId(id);
    setJourney((j) => ({ ...j, last: id }));
    requestAnimationFrame(() => document.getElementById("book-reader")?.scrollIntoView({ behavior: "smooth" }));
  };
  const toggleIn = (field: "read" | "bookmarks", id: string) =>
    setJourney((j) => ({ ...j, [field]: j[field].includes(id) ? j[field].filter((x) => x !== id) : [...j[field], id] }));

  const downloadJourney = () => {
    const lines = [
      "Are You For Real? — My Reading Journey (Findle)",
      `Progress: ${journey.read.length}/${BOOK_SECTIONS.length} sections read`,
      "", "Bookmarks:",
      ...(journey.bookmarks.map((id) => `- ${BOOK_SECTIONS.find((s) => s.id === id)?.title || id}`) || []),
      "", "Notes:",
      ...Object.entries(journey.notes).filter(([, v]) => v.trim()).map(([id, v]) => `- ${BOOK_SECTIONS.find((s) => s.id === id)?.title || id}: ${v}`),
      "", "Checklist:",
      ...CHECKLIST.map((c, i) => `- [${journey.checks[i] ? "x" : " "}] ${c}`),
      "", "My decision sheet:",
      ...Object.entries(journey.decision).filter(([, v]) => v.trim()).map(([k, v]) => `- ${k}: ${v}`),
    ];
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url; a.download = "my-are-you-for-real-journey.txt"; a.click();
    URL.revokeObjectURL(url);
  };

  const decisionField = (label: string, key: string, placeholder: string) => (
    <label className="block text-left">
      <span className="text-[12px] font-bold tracking-wide text-[#344054] uppercase">{label}</span>
      <input
        value={journey.decision[key] || ""}
        placeholder={placeholder}
        onChange={(e) => setJourney((j) => ({ ...j, decision: { ...j.decision, [key]: e.target.value } }))}
        className="mt-1 w-full min-h-[44px] rounded-xl border border-[#D0D5DD] bg-white px-3 text-[15px] text-[#101828] outline-none focus:border-[#0E7490]"
      />
    </label>
  );

  return (
    <main className="bg-white text-[#101828] overflow-x-hidden">
      <style>{`
        .book-prose p{margin:0 0 1.1em;line-height:1.75;font-size:17px;color:#1D2939}
        .book-prose h3{margin:1.6em 0 .6em;font-size:21px;font-weight:800;color:#101828}
        .book-prose ul,.book-prose ol{margin:0 0 1.1em;padding-left:1.3em;line-height:1.7;font-size:16px;color:#1D2939}
        .book-prose li{margin-bottom:.4em}
        .book-prose blockquote{margin:1.4em 0;padding:14px 18px;border-left:4px solid #C5A253;background:#FFFBEB;font-style:italic;line-height:1.65}
        .book-table-wrap{overflow-x:auto;margin:0 0 1.2em}
        .book-table{border-collapse:collapse;min-width:520px;width:100%;font-size:14px}
        .book-table th,.book-table td{border:1px solid #E5E7EB;padding:8px 10px;text-align:left;vertical-align:top}
        .book-table th{background:#F0FDFF}
      `}</style>

      {/* Hero */}
      <section className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8 pt-10 pb-12 grid gap-10 md:grid-cols-[340px_1fr] items-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/book-cover-680.webp" decoding="async" alt="Are You For Real? book cover — sunrise between two towers under construction, Sam Sharma, Founder of Findle.global and Sam Sharma Realty"
          className="w-full max-w-[340px] mx-auto rounded-2xl shadow-2xl" width={680} height={1020} />
        <div>
          <p className="text-[12px] font-bold tracking-[0.22em] uppercase text-[#0E7490]">Free magazine ebook · Read on Findle</p>
          <h1 className="mt-3 text-4xl sm:text-5xl font-extrabold leading-tight">Before you sign, read this.</h1>
          <p className="mt-4 text-lg leading-relaxed text-[#344054]">
            <strong>Are You For Real? The Global Pre-Construction Investment Playbook</strong>{" "}by Sam Sharma,
            Founder of Findle.global &amp; Sam Sharma Realty — for buyers, investors &amp; real estate professionals.
            Read all 13 chapters free, save your journey on your phone, and decide with evidence:
            <strong> Buy, Wait, or Walk Away.</strong>
          </p>
          <p className="mt-3 text-[15px] text-[#667085]">
            {BOOK_SECTIONS.length} sections · about {totalMinutes} minutes total · progress, bookmarks, notes,
            checklists and your decision sheet save on your device — leave and come back anytime.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button onClick={() => open(journey.last || "introduction")}
              className="min-h-[48px] rounded-full bg-[#0E7490] px-6 font-bold text-white hover:bg-[#155E75]">
              {journey.read.length ? "Continue reading" : "Start reading free"}
            </button>
            <a href="#book-chapters" className="min-h-[48px] inline-flex items-center rounded-full border border-[#D0D5DD] px-6 font-bold text-[#101828]">See chapters</a>
            <a href="tel:+19058054955" className="min-h-[48px] inline-flex items-center rounded-full border border-[#D0D5DD] px-6 font-bold text-[#0E7490]">Call Sales · 905-805-4955</a>
          </div>
          <div className="mt-7" aria-label={`Reading progress ${progress}%`}>
            <div className="flex justify-between text-[12px] font-bold text-[#667085]"><span>YOUR JOURNEY</span><span>{journey.read.length}/{BOOK_SECTIONS.length} read · {progress}%</span></div>
            <div className="mt-2 h-2.5 rounded-full bg-[#EAECF0]"><div className="h-full rounded-full bg-[#42E5F7] transition-all" style={{ width: `${progress}%` }} /></div>
          </div>
          <p className="mt-5 text-[14px] italic text-[#667085]">With blessings from my dad and Krishna ji — always.</p>
        </div>
      </section>

      {/* Reader */}
      {active && (
        <section id="book-reader" className="border-y border-[#E5E7EB] bg-[#FCFDFE]">
          <div className="mx-auto max-w-[760px] px-4 sm:px-6 py-10">
            <p className="text-[12px] font-bold tracking-[0.22em] uppercase text-[#0E7490]">{active.label} · {active.minutes} min read</p>
            <h2 className="mt-2 text-3xl sm:text-4xl font-extrabold leading-tight">{active.title}</h2>
            {active.subtitle && <p className="mt-2 text-lg text-[#667085]">{active.subtitle}</p>}
            <div className="mt-5 flex flex-wrap gap-2">
              <button onClick={() => toggleIn("read", active.id)} className="min-h-[44px] rounded-full border border-[#D0D5DD] px-4 text-sm font-bold">
                {journey.read.includes(active.id) ? "✓ Read" : "Mark as read"}
              </button>
              <button onClick={() => toggleIn("bookmarks", active.id)} className="min-h-[44px] rounded-full border border-[#D0D5DD] px-4 text-sm font-bold">
                {journey.bookmarks.includes(active.id) ? "★ Bookmarked" : "☆ Bookmark"}
              </button>
              <button onClick={() => setActiveId(null)} className="min-h-[44px] rounded-full border border-[#D0D5DD] px-4 text-sm font-bold">Close chapter</button>
            </div>
            <article className="book-prose mt-8" dangerouslySetInnerHTML={{ __html: active.html }} />
            <label className="mt-8 block">
              <span className="text-[12px] font-bold tracking-wide uppercase text-[#344054]">My notes on this chapter (saved on your device)</span>
              <textarea value={journey.notes[active.id] || ""} rows={4} placeholder="What will you check before you sign?"
                onChange={(e) => setJourney((j) => ({ ...j, notes: { ...j.notes, [active.id]: e.target.value } }))}
                className="mt-2 w-full rounded-xl border border-[#D0D5DD] bg-white p-3 text-[15px] outline-none focus:border-[#0E7490]" />
            </label>
            {(() => {
              const idx = BOOK_SECTIONS.findIndex((s) => s.id === active.id);
              const next = BOOK_SECTIONS[idx + 1];
              return next ? (
                <button onClick={() => { if (!journey.read.includes(active.id)) toggleIn("read", active.id); open(next.id); }}
                  className="mt-6 min-h-[48px] w-full rounded-full bg-[#0E7490] px-6 font-bold text-white hover:bg-[#155E75]">
                  Mark read &amp; next: {next.label} — {next.title}
                </button>
              ) : null;
            })()}
          </div>
        </section>
      )}

      {/* Chapters */}
      <section id="book-chapters" className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8 py-12">
        <h2 className="text-3xl font-extrabold">Inside the book</h2>
        <p className="mt-2 text-[#667085]">Tap any chapter to read it here. Your place, notes and ticks stay saved on this device.</p>
        <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {BOOK_SECTIONS.map((s) => (
            <button key={s.id} onClick={() => open(s.id)}
              className="rounded-2xl border border-[#E5E7EB] bg-white p-5 text-left shadow-sm hover:border-[#42E5F7] hover:shadow-md transition">
              <div className="flex items-center justify-between text-[11px] font-bold tracking-[0.18em] uppercase text-[#0E7490]">
                <span>{s.label}</span>
                <span>{journey.read.includes(s.id) ? "✓ Read" : `${s.minutes} min`}{journey.bookmarks.includes(s.id) ? " · ★" : ""}</span>
              </div>
              <div className="mt-2 text-lg font-extrabold leading-snug">{s.title}</div>
              {s.subtitle && <div className="mt-1 text-sm text-[#667085]">{s.subtitle}</div>}
            </button>
          ))}
        </div>
      </section>

      {/* Journey: checklist + decision sheet */}
      <section className="border-t border-[#E5E7EB] bg-[#F8FAFC]">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8 py-12 grid gap-8 lg:grid-cols-2">
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6">
            <h2 className="text-2xl font-extrabold">My before-you-sign checklist</h2>
            <div className="mt-5 space-y-3">
              {CHECKLIST.map((c, i) => (
                <label key={c} className="flex min-h-[44px] items-center gap-3 rounded-xl border border-[#EAECF0] px-3 py-2 cursor-pointer">
                  <input type="checkbox" checked={!!journey.checks[i]}
                    onChange={() => setJourney((j) => ({ ...j, checks: j.checks.map((v, k) => (k === i ? !v : v)) }))}
                    className="h-5 w-5 accent-[#0E7490]" />
                  <span className="text-[15px]">{c}</span>
                </label>
              ))}
            </div>
            <button onClick={downloadJourney} className="mt-6 min-h-[48px] rounded-full border border-[#0E7490] px-6 font-bold text-[#0E7490]">
              Download my journey
            </button>
            <p className="mt-3 text-[13px] text-[#667085]">Saved only on your device — nothing is sent anywhere. Download it to share your journey with Sales.</p>
          </div>

          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6">
            <h2 className="text-2xl font-extrabold">My Buy / Wait / Walk Away sheet</h2>
            <p className="mt-2 text-sm text-[#667085]">From Chapter 12 and the Appendix — fill it for the project you are considering.</p>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {decisionField("Project", "project", "Project name & city")}
              {decisionField("Price", "price", "e.g. $700,000")}
              {decisionField("Total deposits", "deposits", "e.g. $140,000 over 2 years")}
              {decisionField("Reserve after closing", "reserve", "Cash left for surprises")}
              {decisionField("Expected rent / month", "rent", "From signed leases, not ads")}
              {decisionField("Score / 5", "score", "Chapter 12 weighted score")}
            </div>
            <label className="mt-4 block text-left">
              <span className="text-[12px] font-bold tracking-wide uppercase text-[#344054]">My verdict</span>
              <select value={journey.decision.verdict || ""}
                onChange={(e) => setJourney((j) => ({ ...j, decision: { ...j.decision, verdict: e.target.value } }))}
                className="mt-1 w-full min-h-[44px] rounded-xl border border-[#D0D5DD] bg-white px-3 text-[15px] outline-none focus:border-[#0E7490]">
                <option value="">Decide after reading…</option>
                <option>Buy — evidence supports it</option>
                <option>Wait — preparation incomplete</option>
                <option>Walk Away — risk unacceptable</option>
              </select>
            </label>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-[900px] px-4 sm:px-6 py-14 text-center">
        <h2 className="text-3xl font-extrabold">Questions before you sign?</h2>
        <p className="mt-3 text-[#344054] leading-relaxed">
          Talk to Sales at Findle.global &amp; Sam Sharma Realty.
          Appreciation is weather. Margin of safety is clothing.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <a href="tel:+19058054955" className="min-h-[48px] inline-flex items-center rounded-full bg-[#0E7490] px-6 font-bold text-white">Call 905-805-4955</a>
          <a href="mailto:realty@samsharma.homes" className="min-h-[48px] inline-flex items-center rounded-full border border-[#D0D5DD] px-6 font-bold">realty@samsharma.homes</a>
          <a href="https://www.findle.global" className="min-h-[48px] inline-flex items-center rounded-full border border-[#D0D5DD] px-6 font-bold">findle.global</a>
        </div>
        <p className="mt-8 text-[13px] leading-relaxed text-[#98A2B3]">
          Educational content only — not legal, tax, mortgage or investment advice. Stories are illustrative composites,
          labelled in the text; figures are hypothetical teaching models unless a source and date are given.
          Prices and incentives subject to change. Confirm with the builder.
          Sam Sharma, REALTOR®, Century 21 Property Zone Realty Inc., Brokerage.
        </p>
      </section>
    </main>
  );
}
