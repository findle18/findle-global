'use client';

// app/futuristic-offer-check/FuturisticOfferCheck.tsx — "Check a builder offer"
//
// Futuristic White rebrand (2026-11-29). Logic is identical to the
// 2026-11-26 original (ByoOfferClient.tsx) — only classNames changed,
// plus the FW nav/footer shell. Verified by the logic-equivalence
// check in transform.py (className-stripped diff).
// (BYO offer reader, 2026-11-26).
//
// Phone-first tool page. Flow:
//   1. Upload — photograph a worksheet or upload a PDF/image (multi-page
//      same offer = several files). Bytes go browser -> Supabase Storage
//      directly via a server-minted signed URL (never through Vercel).
//   2. Review — detected project, unit, document date, page count, with
//      correction inputs. Unreadable pages are named for retake.
//   3. Ask — three preset questions + the buyer's own words. Direct
//      answer first, exact supporting wording underneath, "Show me where"
//      opens the original page with the passage highlighted.
//   4. Ask Sales to confirm — editable unit-specific question via the
//      shared POST /api/help-me-choose-lead (service consent enforced
//      server-side, 24h duplicate guard). The buyer chooses whether to
//      attach the document (documentId/fileName/sheetDate only — never
//      file contents or a public URL). Linked offers send 1 listingId;
//      unlinked (off-catalogue) offers send 0 listingIds with
//      snapshot.offCatalogueProject = the buyer-typed project name from
//      step 2, and the question names that title.
//
// Privacy: uploads live in the private help-me-choose-sheets bucket;
// access is by signed URL only. There is no list endpoint — the return
// link (/check-a-builder-offer?doc=<id>) is surfaced at upload time so a
// guest can return after clearing storage. Every extracted figure is
// labelled "from your uploaded sheet — not yet builder-confirmed".

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AuthHeaderSlot from '../components/AuthHeaderSlot';
import { useSearchParams } from 'next/navigation';
import ConsentLinks from '../components/ConsentLinks';
import FwFooterSocial from '../components/FwFooterSocial';
import {
  BYO_OFFER_LABEL,
  BYO_PRESET_QUESTIONS,
  answerOfferQuestion,
  confirmationChecklist,
  draftAskSamQuestion,
  extractOfferFacts,
  type ByoAnswer,
  type ByoExcerpt,
  type ByoOfferFacts,
  type ByoPage,
} from '../../lib/byo-offer';
import { depositWindow, fmtCents, resolveInstalments } from '../../lib/help-me-choose';
import './futuristic-offer-check.css';

interface UploadedDoc {
  documentId: string;
  fileName: string;
  sheetDate: string | null;
  state: 'dated' | 'undated';
  pages: ByoPage[];
  extracted: boolean;
}

interface LinkedProject {
  id: string;
  routeId: string;
  title: string;
  slug: string;
  city: string;
}

const ACCEPT = '.pdf,.jpg,.jpeg,.png';
const OFFER_KEY = 'findle_byo_offer';

function excerptLabel(e: ByoExcerpt): string {
  return `${e.fileName} — page ${e.page}`;
}

export default function FuturisticOfferCheck() {
  const searchParams = useSearchParams();
  const [docs, setDocs] = useState<UploadedDoc[]>([]);
  const [project, setProject] = useState<LinkedProject | null>(null);
  const [manualProject, setManualProject] = useState('');
  const [unitOverride, setUnitOverride] = useState('');
  const [uploadState, setUploadState] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<ByoAnswer | null>(null);
  const [answerKey, setAnswerKey] = useState('');
  const [viewer, setViewer] = useState<{ url: string; fileName: string; page: number; excerpt: string } | null>(null);
  const [viewerError, setViewerError] = useState('');
  const [viewerLoading, setViewerLoading] = useState(false);
  // Ask Sales form
  const [askQuestion, setAskQuestion] = useState('');
  const [askName, setAskName] = useState('');
  const [askEmail, setAskEmail] = useState('');
  const [askPhone, setAskPhone] = useState('');
  const [serviceConsent, setServiceConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [attachDoc, setAttachDoc] = useState(true);
  const [askState, setAskState] = useState('');
  const [askError, setAskError] = useState('');
  const [askDone, setAskDone] = useState(false);
  const [shareUrl, setShareUrl] = useState('');
  const [shareState, setShareState] = useState('');
  const [projectQuery, setProjectQuery] = useState('');
  const [projectResults, setProjectResults] = useState<LinkedProject[]>([]);
  const [copyState, setCopyState] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const retakeRef = useRef<HTMLInputElement>(null);
  const [retakeDocId, setRetakeDocId] = useState<string | null>(null);
  const hydratedRef = useRef(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const allPages: ByoPage[] = useMemo(() => docs.flatMap((d) => d.pages), [docs]);
  const facts: ByoOfferFacts | null = useMemo(
    () => (allPages.length > 0 ? extractOfferFacts(allPages) : null),
    [allPages],
  );
  const unitLabel = unitOverride.trim() || facts?.unitLabels[0] || null;
  // Off-catalogue title: the buyer-typed project name from the review
  // step (step 2). When no Findle project is linked, Ask-Sam sends this
  // title in snapshot.offCatalogueProject AND in the question, which is
  // the server's 0-listingIds contract (lib/help-me-choose.ts
  // offCatalogueProjectFor). Linked requests never send it.
  const offCatalogueTitle = project ? null : manualProject.trim() || null;
  const returnLink = docs.length > 0
    ? `${typeof window !== 'undefined' ? window.location.origin : 'https://www.findle.global'}/check-a-builder-offer?doc=${docs[0].documentId}`
    : '';

  const loadDocument = useCallback(async (documentId: string) => {
    setLoadingDoc(true);
    try {
      const res = await fetch(`/api/byo-offer/document?id=${encodeURIComponent(documentId)}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || 'Could not open that offer.');
      const pages: ByoPage[] = (body.pages ?? []).map((p: { page: number; status: string; unreadableReason: string | null; text: string }) => ({
        documentId,
        fileName: body.document.fileName,
        page: p.page,
        status: p.status === 'unreadable' ? 'unreadable' : 'readable',
        unreadableReason: p.unreadableReason,
        text: p.text || '',
      }));
      setDocs((prev) =>
        prev.some((d) => d.documentId === documentId)
          ? prev
          : [...prev, { documentId, fileName: body.document.fileName, sheetDate: body.document.sheetDate, state: body.document.sheetDate ? 'dated' : 'undated', pages, extracted: true }],
      );
      if (body.document.projectId && body.document.projectTitle) {
        setProject((prev) =>
          prev ?? { id: body.document.projectId, routeId: `c21-${body.document.projectId}`, title: body.document.projectTitle, slug: '', city: '' },
        );
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not open that offer.');
    } finally {
      setLoadingDoc(false);
    }
  }, []);

  // Hydrate from ?doc=… / ?project=… (prefill from project pages).
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    const docParam = searchParams.get('doc');
    const projectParam = searchParams.get('project');
    if (docParam) void loadDocument(docParam);
    if (projectParam) {
      void fetch(`/api/byo-offer/project?id=${encodeURIComponent(projectParam)}`)
        .then((r) => r.json())
        .then((b) => {
          if (b?.project) setProject(b.project);
        })
        .catch(() => {});
    }
  }, [searchParams, loadDocument]);

  async function uploadFiles(files: FileList | File[], replacesId?: string | null) {
    const list = Array.from(files);
    if (list.length === 0) return;
    setUploadError('');
    for (const file of list) {
      try {
        setUploadState('Preparing upload…');
        const mint = await fetch('/api/byo-offer/upload-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileName: file.name, fileSize: file.size, fileType: file.type }),
        });
        const minted = await mint.json();
        if (!mint.ok) throw new Error(minted.error || 'Could not prepare the upload.');
        setUploadState('Uploading…');
        const put = await fetch(minted.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': file.type || 'application/octet-stream', Authorization: `Bearer ${minted.token}` },
          body: file,
        });
        if (!put.ok) throw new Error('The upload did not complete — please try again.');
        setUploadState('Recording document…');
        const record = await fetch('/api/byo-offer/documents', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: minted.fileName,
            storagePath: minted.path,
            projectId: project?.id ?? null,
            replacesId: replacesId ?? null,
          }),
        });
        const recorded = await record.json();
        if (!record.ok) throw new Error(recorded.error || 'Could not record the document.');
        if (!recorded.documentId) {
          setUploadState('');
          setUploadError(recorded.warning || 'The sheet is stored privately, but its record could not be saved.');
          continue;
        }
        setUploadState('Reading your sheet…');
        const ext = await fetch('/api/byo-offer/extract', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ documentId: recorded.documentId }),
        });
        const extracted = await ext.json();
        if (!ext.ok) throw new Error(extracted.error || 'Could not read the sheet.');
        const pages: ByoPage[] = await (async () => {
          const r = await fetch(`/api/byo-offer/document?id=${encodeURIComponent(recorded.documentId)}`);
          const b = await r.json();
          if (!r.ok) throw new Error(b?.error || 'Could not open the extracted pages.');
          return (b.pages ?? []).map((p: { page: number; status: string; unreadableReason: string | null; text: string }) => ({
            documentId: recorded.documentId as string,
            fileName: recorded.fileName as string,
            page: p.page,
            status: p.status === 'unreadable' ? 'unreadable' : 'readable',
            unreadableReason: p.unreadableReason,
            text: p.text || '',
          }));
        })();
        setDocs((prev) => {
          const next = replacesId ? prev.filter((d) => d.documentId !== replacesId) : prev;
          // The sheet date comes from extraction (the documents record
          // has none yet at upload time) — use it so the uploaded-sheet
          // card agrees with the review section instead of "undated".
          const sheetDate = (extracted.sheetDate as string | null) ?? recorded.sheetDate ?? null;
          return [...next, { documentId: recorded.documentId, fileName: recorded.fileName, sheetDate, state: sheetDate ? 'dated' : 'undated', pages, extracted: true }];
        });
        try {
          const saved = JSON.parse(localStorage.getItem(OFFER_KEY) || '{}');
          const ids: string[] = Array.isArray(saved.documentIds) ? saved.documentIds : [];
          if (!ids.includes(recorded.documentId)) ids.push(recorded.documentId);
          localStorage.setItem(OFFER_KEY, JSON.stringify({ documentIds: ids, projectId: project?.id ?? saved.projectId ?? null }));
        } catch {}
        setUploadState('');
      } catch (err) {
        setUploadState('');
        setUploadError(err instanceof Error ? err.message : 'Upload failed.');
      }
    }
    if (fileRef.current) fileRef.current.value = '';
    if (retakeRef.current) retakeRef.current.value = '';
  }

  function ask(q: string) {
    if (!facts || allPages.length === 0) return;
    const qTrim = q.trim();
    if (!qTrim) return;
    if (qTrim === 'What should I get confirmed in writing?') {
      const list = confirmationChecklist(allPages, facts);
      setAnswer({
        direct: 'Get each of these confirmed in writing before you sign — they are the gaps on your sheet.',
        excerpts: [],
        notEstablished: list,
        conflict: false,
        followUpDraft: draftAskSamQuestion({ unitLabel, topic: 'general', missingDetail: 'the items below' }),
        topic: 'general',
      });
      setAnswerKey(qTrim);
      setAskQuestion((prev) => prev || draftAskSamQuestion({ unitLabel, topic: 'general', missingDetail: 'the items below' }));
      return;
    }
    const a = answerOfferQuestion(qTrim, allPages, facts);
    setAnswer(a);
    setAnswerKey(qTrim);
    if (a.followUpDraft) setAskQuestion(a.followUpDraft);
  }

  async function showWhere(excerpt: ByoExcerpt) {
    setViewerError('');
    setViewerLoading(true);
    try {
      const res = await fetch(`/api/byo-offer/view?id=${encodeURIComponent(excerpt.documentId)}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || 'The original file could not be opened.');
      setViewer({ url: body.url, fileName: body.fileName, page: excerpt.page, excerpt: excerpt.text });
    } catch (err) {
      setViewerError(err instanceof Error ? err.message : 'Could not open the original page.');
    } finally {
      setViewerLoading(false);
    }
  }

  async function searchProjects(q: string) {
    setProjectQuery(q);
    if (q.trim().length < 2) {
      setProjectResults([]);
      return;
    }
    try {
      const res = await fetch(`/api/byo-offer/project?q=${encodeURIComponent(q.trim())}`);
      const body = await res.json();
      if (res.ok) setProjectResults(body.projects ?? []);
    } catch {}
  }

  async function createShareLink() {
    setShareState('');
    if (!project) {
      setShareState('Link a Findle project above to create a share link for this comparison.');
      return;
    }
    try {
      const res = await fetch('/api/help-me-choose/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listingIds: [project.id],
          listingTitles: [project.title],
          question: askQuestion || null,
          snapshot: {
            units: unitLabel ? [{ projectId: project.id, unitLabel }] : [],
            sheets: attachDoc
              ? docs.map((d) => ({ documentId: d.documentId, fileName: d.fileName, sheetDate: d.sheetDate }))
              : [],
            basis: 'buyer-uploaded offer sheet',
            verification: 'buyer-entered',
          },
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || 'Could not create a share link.');
      setShareUrl(`${window.location.origin}${body.url}`);
    } catch (err) {
      setShareState(err instanceof Error ? err.message : 'Could not create a share link.');
    }
  }

  async function submitAskSam(e: React.FormEvent) {
    e.preventDefault();
    setAskError('');
    setAskState('');
    if (!askQuestion.trim() || !askName.trim() || !/^[^^\s@]+@[^\s@]+\.[^\s@]+$/.test(askEmail.trim())) {
      setAskError('Add your name, a valid email, and your question.');
      return;
    }
    if (!serviceConsent) {
      setAskError("Please tick the box so the Sales team may contact you about this request.");
      return;
    }
    // Off-catalogue Ask-Sam: an unlinked offer may still be sent when
    // the buyer typed the project name in step 2. The server accepts 0
    // listingIds only when the title is in BOTH the snapshot and the
    // question (offCatalogueProjectFor) — so if the editable question
    // does not already name the title, name it here rather than
    // blocking the send.
    if (!project && !offCatalogueTitle) {
      setAskError('Type your project name in step 2 first — Sam needs the project name to confirm your question.');
      return;
    }
    const questionToSend =
      offCatalogueTitle && !askQuestion.toLowerCase().includes(offCatalogueTitle.toLowerCase())
        ? `${askQuestion.trim()} (project: ${offCatalogueTitle})`
        : askQuestion.trim();
    setAskState('Sending…');
    try {
      const res = await fetch('/api/help-me-choose-lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: askName.trim(),
          email: askEmail.trim(),
          phone: askPhone.trim() || undefined,
          question: questionToSend,
          contactConsent: serviceConsent,
          marketingConsent,
          listingIds: project ? [project.id] : [],
          snapshot: {
            units: unitLabel ? [{ ...(project ? { projectId: project.id } : {}), unitLabel }] : [],
            sheets: attachDoc
              ? docs.map((d) => ({ documentId: d.documentId, fileName: d.fileName, sheetDate: d.sheetDate }))
              : [],
            basis: 'buyer-uploaded offer sheet',
            verification: 'buyer-entered',
            ...(offCatalogueTitle ? { offCatalogueProject: offCatalogueTitle } : {}),
          },
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || `Request failed (${res.status})`);
      // Success only after the lead is saved.
      setAskDone(true);
      setAskState('');
    } catch (err) {
      setAskState('');
      setAskError(err instanceof Error ? err.message : 'Could not send your request.');
    }
  }

  const depositSummary = useMemo(() => {
    if (!facts) return null;
    const priceCents = facts.distinctPrices.length === 1 ? facts.distinctPrices[0] : null;
    const { instalments, unresolvedPercent } = resolveInstalments(facts.depositInputs, priceCents);
    if (instalments.length === 0) return null;
    return { instalments, window: depositWindow(instalments, null), unresolvedPercent, priceCents };
  }, [facts]);

  const unreadable = facts?.unreadablePages ?? [];

  return (
    <div className="fw-oc">
      <div className="oc-grid-bg" aria-hidden="true" />
      <nav className="oc-nav">
        <div className="oc-wrap">
          <div className="oc-nav-in oc-glass">
            <a href="/" className="oc-logo" aria-label="Findle Global home">
              <img decoding="async" className="oc-logo-full" src="/assets/findle-logo.webp" alt="Findle" />
            </a>
            <div className="oc-links">
              <a href="/directory">Projects</a>
              <a href="/ask">FindleGPT</a>
              <a href="/finance">Finance</a>
              <a href="/cities">Cities</a>
              <a href="/my">Saved homes</a>
            </div>
            <div className="oc-nav-cta">
              <AuthHeaderSlot signInClassName="oc-btn oc-btn-ghost" />
              <a className="oc-btn oc-btn-dark" href="/directory">
                Browse projects <span className="oc-arr">↗</span>
              </a>
              <button
                type="button"
                className="oc-menu-btn"
                aria-label={menuOpen ? 'Close menu' : 'Open menu'}
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((v) => !v)}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M4 7h16M4 12h16M4 17h16" />
                </svg>
              </button>
            </div>
          </div>
          <div className="oc-menu-sheet oc-glass" data-open={menuOpen}>
            <a href="/directory" onClick={() => setMenuOpen(false)}>
              Projects
            </a>
            <a href="/ask" onClick={() => setMenuOpen(false)}>
              FindleGPT
            </a>
            <a href="/finance" onClick={() => setMenuOpen(false)}>
              Finance
            </a>
            <a href="/cities" onClick={() => setMenuOpen(false)}>
              Cities
            </a>
            <a href="/my" onClick={() => setMenuOpen(false)}>
              Saved homes
            </a>
            <AuthHeaderSlot onNavigate={() => setMenuOpen(false)} />
          </div>
        </div>
      </nav>
    <main data-testid="byo-offer" className="oc-main mx-auto w-full max-w-3xl px-4 pb-8 sm:pb-10">
      <p className="type-caption text-[#6A7287]">Findle · Builder offer check</p>
      <h1 className="type-h1 text-3xl sm:text-4xl text-[#0B1533] mt-2">Check a builder offer</h1>
      <p className="type-spec text-[15px] text-[#39425A] leading-relaxed mt-3">
        Upload the worksheet or price sheet your builder gave you. Findle reads what is actually on it —
        what is included, what you owe first, and what to get confirmed in writing — and shows you the
        exact wording behind every answer. Nothing here is builder-confirmed until our Sales Team confirms it.
      </p>

      {/* Step 1 — Upload */}
      <section aria-label="Upload your builder offer" className="mt-8 oc-card p-5 sm:p-6">
        <h2 className="type-h2 text-xl text-[#0B1533]">1 · Upload your offer</h2>
        <p className="type-spec text-[14px] text-[#39425A] leading-relaxed mt-2">
          Photograph a worksheet or upload a PDF or image. Several pages of the same offer can be uploaded
          together. Your file stays private — it is never published and never shared without you asking.
        </p>
        <div className="mt-4">
          <input
            ref={fileRef}
            data-testid="byo-file-input"
            type="file"
            accept={ACCEPT}
            multiple
            className="oc-file block w-full"
            onChange={(e) => {
              if (e.target.files) void uploadFiles(e.target.files);
            }}
          />
          <p className="type-spec text-[12px] text-[#6A7287] mt-2">PDF, JPG or PNG · up to 10 MB per file.</p>
        </div>
        {uploadState && <p data-testid="byo-upload-state" className="type-spec text-[14px] text-[#0A8EA3] mt-3">{uploadState}</p>}
        {uploadError && (
          <p role="alert" className="type-spec text-[14px] text-amber-700 mt-3">{uploadError}</p>
        )}
        {loadingDoc && <p className="type-spec text-[14px] text-[#0A8EA3] mt-3">Opening your offer…</p>}

        {docs.length > 0 && (
          <div className="mt-5">
            <h3 className="type-spec text-[13px] font-bold text-[#0B1533] uppercase tracking-wide">Your uploaded sheets</h3>
            <ul className="mt-2 space-y-2">
              {docs.map((d) => (
                <li key={d.documentId} className="oc-card-inner px-4 py-3">
                  <p className="type-spec text-[14px] font-semibold text-[#0B1533]">{d.fileName}</p>
                  <p className="type-spec text-[13px] text-[#6A7287] mt-1">
                    {d.pages.length} {d.pages.length === 1 ? 'page' : 'pages'} ·{' '}
                    {d.state === 'dated' && d.sheetDate ? `dated ${d.sheetDate}` : 'undated — no date on the sheet'} · {BYO_OFFER_LABEL}
                  </p>
                </li>
              ))}
            </ul>
            <p className="type-spec text-[13px] text-[#6A7287] leading-relaxed mt-3">
              Save this link to return to your offer check — it is the only way back after clearing this browser:
            </p>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
              <code data-testid="byo-return-link" className="oc-code flex-1 break-all px-3 py-2 text-[12px]">{returnLink}</code>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(returnLink);
                    setCopyState('Copied.');
                  } catch {
                    setCopyState('Copy the link above.');
                  }
                }}
                className="oc-btn oc-btn-ghost"
              >
                Copy return link
              </button>
            </div>
            {copyState && <p className="type-spec text-[12px] text-[#0A8EA3] mt-2">{copyState}</p>}
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={() => void createShareLink()}
                className="oc-btn oc-btn-accent"
              >
                Create a share link for this offer check
              </button>
              {shareUrl && (
                <code data-testid="byo-share-link" className="oc-code flex-1 break-all px-3 py-2 text-[12px]">{shareUrl}</code>
              )}
            </div>
            {shareState && <p className="type-spec text-[12px] text-amber-700 mt-2">{shareState}</p>}
          </div>
        )}
      </section>

      {/* Step 2 — Review what was detected */}
      {docs.length > 0 && facts && (
        <section aria-label="What was found on your sheet" className="mt-6 oc-card p-5 sm:p-6">
          <h2 className="type-h2 text-xl text-[#0B1533]">2 · What your sheet says</h2>
          <p className="type-spec text-[13px] text-[#6A7287] mt-1">Check this — correct anything that does not match your offer.</p>
          <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="oc-card-inner px-4 py-3">
              <dt className="type-caption text-[#6A7287]">Project</dt>
              <dd className="type-spec text-[15px] font-semibold text-[#0B1533] mt-1">
                {project ? project.title : 'Not on Findle — or not linked yet'}
              </dd>
              {project && <dd className="type-spec text-[13px] text-[#6A7287]">{project.city}</dd>}
            </div>
            <div className="oc-card-inner px-4 py-3">
              <dt className="type-caption text-[#6A7287]">Unit</dt>
              <dd className="type-spec text-[15px] font-semibold text-[#0B1533] mt-1">
                {facts.unitLabels[0] ?? 'Not stated on the sheet'}
              </dd>
              <dd className="mt-2">
                <label className="type-spec text-[12px] text-[#6A7287]" htmlFor="byo-unit">
                  Correct the unit
                </label>
                <input
                  id="byo-unit"
                  data-testid="byo-unit-input"
                  value={unitOverride}
                  onChange={(e) => setUnitOverride(e.target.value)}
                  placeholder={facts.unitLabels[0] ?? 'e.g. Unit 412'}
                  className="oc-input oc-input-sm mt-1 w-full"
                />
              </dd>
            </div>
            <div className="oc-card-inner px-4 py-3">
              <dt className="type-caption text-[#6A7287]">Document date</dt>
              <dd className="type-spec text-[15px] font-semibold text-[#0B1533] mt-1">
                {facts.sheetDate ?? 'Undated — no date on the sheet'}
              </dd>
            </div>
            <div className="oc-card-inner px-4 py-3">
              <dt className="type-caption text-[#6A7287]">Pages read</dt>
              <dd className="type-spec text-[15px] font-semibold text-[#0B1533] mt-1">
                {facts.readablePageCount} of {facts.pageCount} {facts.pageCount === 1 ? 'page' : 'pages'}
              </dd>
            </div>
          </dl>

          {unreadable.length > 0 && (
            <div role="alert" className="mt-4 oc-alert-amber px-4 py-3">
              <p className="type-spec text-[14px] font-semibold text-amber-800">Some pages could not be read</p>
              <ul className="mt-2 space-y-1">
                {unreadable.map((u) => (
                  <li key={`${u.documentId}-${u.page}`} className="type-spec text-[14px] text-amber-800">
                    Page {u.page} of {u.fileName} could not be read — please retake that page.
                  </li>
                ))}
              </ul>
              <input
                ref={retakeRef}
                data-testid="byo-retake-input"
                type="file"
                accept={ACCEPT}
                className="oc-file oc-file-sm mt-3 block w-full"
                onChange={(e) => {
                  if (e.target.files) void uploadFiles(e.target.files, retakeDocId ?? unreadable[0]?.documentId ?? null);
                }}
              />
              <p className="type-spec text-[12px] text-amber-700 mt-2">
                Retaking replaces the unreadable page — the original is kept, never overwritten.
              </p>
            </div>
          )}

          {/* Link a project */}
          <div className="mt-5">
            <h3 className="type-spec text-[14px] font-bold text-[#0B1533]">Link a project</h3>
            {project ? (
              <p className="type-spec text-[14px] text-[#39425A] mt-1">
                Linked to <strong>{project.title}</strong> ({project.city}).
                <button
                  type="button"
                  onClick={() => setProject(null)}
                  className="oc-link ml-2"
                >
                  Unlink
                </button>
              </p>
            ) : (
              <>
                <p className="type-spec text-[13px] text-[#6A7287] mt-1">
                  Your project may not be on Findle — that is fine. Search to link it, or type its name below and Sales will match it by title and builder.
                </p>
                <input
                  data-testid="byo-project-search"
                  value={projectQuery}
                  onChange={(e) => void searchProjects(e.target.value)}
                  placeholder="Search Findle projects by name"
                  className="oc-input mt-2 w-full"
                />
                {projectResults.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {projectResults.map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setProject(p);
                            setProjectResults([]);
                            setProjectQuery('');
                          }}
                          className="oc-result min-h-[44px] w-full px-3 py-2.5 text-left text-[14px]"
                        >
                          {p.title} · {p.city}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <label className="type-spec text-[12px] text-[#6A7287] block mt-3" htmlFor="byo-manual-project">
                  Project name (if it is not on Findle)
                </label>
                <input
                  id="byo-manual-project"
                  data-testid="byo-manual-project"
                  value={manualProject}
                  onChange={(e) => setManualProject(e.target.value)}
                  placeholder="e.g. Maple Test Towns — Testville Homes"
                  className="oc-input mt-1 w-full"
                />
              </>
            )}
          </div>

          {/* Deposit schedule, calculated in code */}
          {depositSummary && (
            <div className="mt-5 oc-card-inner px-4 py-3">
              <h3 className="type-spec text-[14px] font-bold text-[#0B1533]">Deposit schedule — from your sheet</h3>
              <p className="type-spec text-[13px] text-[#6A7287] mt-1">{BYO_OFFER_LABEL}.</p>
              <ul className="mt-2 space-y-1">
                {depositSummary.instalments.map((inst, i) => (
                  <li key={i} className="type-spec text-[14px] text-[#39425A] flex justify-between gap-3">
                    <span>{inst.label}</span>
                    <span className="font-semibold text-[#0B1533]">{fmtCents(inst.amountCents)}</span>
                  </li>
                ))}
              </ul>
              <p className="type-spec text-[14px] text-[#39425A] mt-2 flex justify-between gap-3">
                <span>Total of instalments shown</span>
                <span className="font-bold text-[#0B1533]">
                  {fmtCents(depositSummary.instalments.reduce((s, x) => s + x.amountCents, 0))}
                </span>
              </p>
              {depositSummary.window.needsConfirmation && (
                <p className="type-spec text-[13px] text-amber-700 mt-2">
                  The {depositSummary.window.incompleteTotal ?? 'deposit schedule'} still needs confirmation.
                </p>
              )}
              {depositSummary.unresolvedPercent && (
                <p className="type-spec text-[13px] text-amber-700 mt-2">
                  Percentage deposits are stated, but no single purchase price could be read, so those amounts cannot be calculated.
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {/* Step 3 — Q&A */}
      {docs.length > 0 && facts && (
        <section aria-label="Ask about your offer" className="mt-6 oc-card p-5 sm:p-6">
          <h2 className="type-h2 text-xl text-[#0B1533]">3 · Ask about your offer</h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {BYO_PRESET_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                data-testid={`byo-q-${q === BYO_PRESET_QUESTIONS[0] ? 'included' : q === BYO_PRESET_QUESTIONS[1] ? 'owe' : 'confirm'}`}
                onClick={() => ask(q)}
                className="oc-btn oc-chip"
              >
                {q}
              </button>
            ))}
          </div>
          <form
            className="mt-3 flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              ask(question);
            }}
          >
            <label className="sr-only" htmlFor="byo-question">
              Ask in your own words
            </label>
            <input
              id="byo-question"
              data-testid="byo-question-input"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask in your own words, e.g. Is parking included?"
              className="oc-input flex-1"
            />
            <button type="submit" className="oc-btn oc-btn-primary">
              Ask
            </button>
          </form>

          {answer && (
            <div data-testid="byo-answer" className="mt-5 oc-card-inner px-4 py-4">
              <p className="type-spec text-[15px] leading-relaxed text-[#0B1533]">{answer.direct}</p>
              {answer.conflict && (
                <p className="type-spec text-[13px] font-bold text-amber-700 mt-2">
                  Conflict: two pages disagree. Both passages are shown below — neither price is treated as the price.
                </p>
              )}
              {answer.excerpts.length > 0 && (
                <div className="mt-3 space-y-2">
                  <p className="type-caption text-[#6A7287]">Exact wording from your sheet</p>
                  {answer.excerpts.map((e, i) => (
                    <figure key={i} className="oc-quote px-3 py-2.5">
                      <blockquote className="type-spec text-[14px] text-[#39425A] leading-relaxed">“{e.text}”</blockquote>
                      <figcaption className="type-spec text-[12px] text-[#6A7287] mt-1">{excerptLabel(e)} · {BYO_OFFER_LABEL}</figcaption>
                      <button
                        type="button"
                        data-testid={`byo-show-where-${i}`}
                        onClick={() => void showWhere(e)}
                        className="oc-btn oc-btn-accent oc-btn-sm mt-2"
                      >
                        Show me where
                      </button>
                    </figure>
                  ))}
                </div>
              )}
              {answer.notEstablished.length > 0 && (
                <div className="mt-3">
                  <p className="type-caption text-[#6A7287]">Not established by your sheet</p>
                  <ul className="mt-1 list-disc pl-5 space-y-1">
                    {answer.notEstablished.map((n, i) => (
                      <li key={i} className="type-spec text-[14px] text-[#39425A]">{n}</li>
                    ))}
                  </ul>
                </div>
              )}
              {viewerLoading && <p className="type-spec text-[13px] text-[#0A8EA3] mt-3">Opening the original page…</p>}
              {viewerError && <p role="alert" className="type-spec text-[13px] text-amber-700 mt-3">{viewerError}</p>}
              {viewer && (
                <div data-testid="byo-viewer" className="mt-4 oc-viewer p-3">
                  <p className="type-spec text-[13px] font-bold text-[#0B1533]">
                    Original — {viewer.fileName}, page {viewer.page}
                  </p>
                  <p className="type-spec text-[13px] text-[#39425A] mt-1">Passage: “{viewer.excerpt}”</p>
                  {viewer.url.toLowerCase().includes('.pdf') || viewer.fileName.toLowerCase().endsWith('.pdf') ? (
                    <iframe
                      title={`Original offer page ${viewer.page}`}
                      src={`${viewer.url}#page=${viewer.page}`}
                      className="mt-3 h-[420px] w-full rounded-xl border border-[#E3E7EE] bg-white"
                    />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img decoding="async" src={viewer.url} alt={`Original offer page ${viewer.page}`} className="mt-3 w-full rounded-xl border border-[#E3E7EE]" />
                  )}
                  <p className="type-spec text-[12px] text-[#6A7287] mt-2">
                    This is the original file you uploaded, opened at the page the passage came from. The signed link expires in 2 minutes.
                  </p>
                  <button type="button" onClick={() => setViewer(null)} className="oc-link mt-2">
                    Close the original
                  </button>
                </div>
              )}
            </div>
          )}
          {answerKey === 'What should I get confirmed in writing?' && answer && (
            <p className="type-spec text-[13px] text-[#6A7287] mt-3">
              Ask Sales to confirm any of these — the draft question below is already written for you.
            </p>
          )}
        </section>
      )}

      {/* Step 4 — Ask Sales to confirm */}
      {docs.length > 0 && facts && (
        <section aria-label="Ask Sales to confirm" className="mt-6 oc-card p-5 sm:p-6">
          <h2 className="type-h2 text-xl text-[#0B1533]">4 · Ask Sales to confirm</h2>
          <p className="type-spec text-[14px] text-[#39425A] leading-relaxed mt-2">
            Your question goes to <strong>Sales, Sam Sharma Realty (Century 21 Property Zone Realty Inc.)</strong> —
            Findle only has a contact route to Sales, so this is labelled “Ask Sales to confirm”. Nothing is sent
            until you review the question below and press send.
          </p>
          {askDone ? (
            <p data-testid="byo-ask-done" className="type-spec text-[15px] text-[#0B1533] mt-4 oc-done px-4 py-3">
              Sent — the Sales team has your question{unitLabel ? ` about ${unitLabel}` : ''}. They will confirm it with the builder.
            </p>
          ) : (
            <form onSubmit={(e) => void submitAskSam(e)} className="mt-4 space-y-3">
              <div>
                <label className="type-spec text-[13px] font-bold text-[#0B1533]" htmlFor="byo-ask-question">
                  Your question to Sam (editable)
                </label>
                <textarea
                  id="byo-ask-question"
                  data-testid="byo-ask-question"
                  value={askQuestion}
                  onChange={(e) => setAskQuestion(e.target.value)}
                  rows={3}
                  placeholder={draftAskSamQuestion({ unitLabel, topic: 'parking', missingDetail: 'parking inclusion and cost' })}
                  className="oc-input mt-1 w-full"
                />
                <p className="type-spec text-[12px] text-[#6A7287] mt-1">
                  The draft uses your unit number and the missing detail — you do not need to retype the project details.
                </p>
              </div>
              {!project && (
                <p role="alert" className="type-spec oc-alert-amber-inline px-3 py-2">
                  {manualProject
                    ? `Your project is not on Findle — that is fine. This question will go to Sam as an off-catalogue offer for “${manualProject}”, and the project name will be included in your question.`
                    : 'Your project is not linked yet. Type its name in step 2 and this question will still go to Sam as an off-catalogue offer — or search above to link it to a Findle project.'}
                </p>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="type-spec text-[13px] font-bold text-[#0B1533]" htmlFor="byo-name">Name</label>
                  <input
                    id="byo-name"
                    data-testid="byo-name"
                    value={askName}
                    onChange={(e) => setAskName(e.target.value)}
                    autoComplete="name"
                    className="mt-1 w-full rounded-xl border border-[#E3E7EE] bg-white px-3 py-2.5 text-[14px] text-[#0B1533] focus:outline-none focus:border-[#0A8EA3]"
                  />
                </div>
                <div>
                  <label className="type-spec text-[13px] font-bold text-[#0B1533]" htmlFor="byo-email">Email</label>
                  <input
                    id="byo-email"
                    data-testid="byo-email"
                    type="email"
                    value={askEmail}
                    onChange={(e) => setAskEmail(e.target.value)}
                    autoComplete="email"
                    className="mt-1 w-full rounded-xl border border-[#E3E7EE] bg-white px-3 py-2.5 text-[14px] text-[#0B1533] focus:outline-none focus:border-[#0A8EA3]"
                  />
                </div>
              </div>
              <div>
                <label className="type-spec text-[13px] font-bold text-[#0B1533]" htmlFor="byo-phone">Phone (optional)</label>
                <input
                  id="byo-phone"
                  data-testid="byo-phone"
                  type="tel"
                  value={askPhone}
                  onChange={(e) => setAskPhone(e.target.value)}
                  autoComplete="tel"
                  className="mt-1 w-full rounded-xl border border-[#E3E7EE] bg-white px-3 py-2.5 text-[14px] text-[#0B1533] focus:outline-none focus:border-[#0A8EA3]"
                />
              </div>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  data-testid="byo-attach"
                  checked={attachDoc}
                  onChange={(e) => setAttachDoc(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#0A8EA3]"
                />
                <span className="type-spec text-[13px] text-[#39425A]">
                  Attach my uploaded sheet to this question — Sam sees only the file name, sheet date and document reference, never a public link.
                </span>
              </label>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  data-testid="byo-service-consent"
                  checked={serviceConsent}
                  onChange={(e) => setServiceConsent(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#0A8EA3]"
                />
                <span className="type-spec text-[13px] text-[#39425A]">
                  I agree the Sales team may contact me about this request. (Required)
                </span>
              </label>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  data-testid="byo-marketing-consent"
                  checked={marketingConsent}
                  onChange={(e) => setMarketingConsent(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#0A8EA3]"
                />
                <span className="type-spec text-[13px] text-[#39425A]">
                  I’d also like Findle updates and new-launch news. (Optional)
                </span>
              </label>
              <ConsentLinks />
              {askError && <p role="alert" className="type-spec text-[14px] text-amber-700">{askError}</p>}
              {askState && <p className="type-spec text-[14px] text-[#0A8EA3]">{askState}</p>}
              <button
                type="submit"
                data-testid="byo-ask-submit"
                className="oc-btn oc-btn-primary oc-btn-block"
              >
                Ask Sales to confirm
              </button>
            </form>
          )}
        </section>
      )}

      <p className="type-spec text-[12px] text-[#6A7287] leading-relaxed mt-6">
        Findle reads only what is on the sheet you uploaded. Figures are labelled “from your uploaded sheet — not yet
        builder-confirmed” until our Sales Team confirms them with the builder. This tool does not replace the builder’s
        agreement — confirm the exact unit, price and terms with the sales centre before you sign.
      </p>
    </main>
      <footer className="oc-footer">
        <div className="oc-wrap">
          <div className="oc-foot">
            <div>
              <a href="/" className="oc-logo" aria-label="Findle Global home">
                <img decoding="async" className="oc-logo-full" src="/assets/findle-logo.webp" alt="Findle" />
              </a>
              <p style={{ marginTop: 14, maxWidth: 280 }}>
                Pre-construction, resale MLS®, rentals and finance tools.
              </p>
            </div>
            <div>
              <h4>Explore</h4>
              <ul>
                <li>
                  <a href="/directory">Projects</a>
                </li>
                <li>
                  <a href="/ask">FindleGPT</a>
                </li>
                <li>
                  <a href="/finance">Finance</a>
                </li>
                <li>
                  <a href="/list-rental">List a rental</a>
                </li>
              </ul>
            </div>
            <div>
              <h4>Company</h4>
              <ul>
                <li>
                  <a href="/about">About</a>
                </li>
                <li>
                  <a href="/contact">Contact</a>
                </li>
                <li>
                  <a href="/blogs">Blog</a>
                </li>
                <li>
                  <a href="/faq">FAQ</a>
                </li>
              </ul>
            </div>
            <div>
              <h4>Contact</h4>
              <ul>
                <li>
                  <a href="tel:+19058054955">905-805-4955</a>
                </li>
                <li>
                  <a href="/privacy">Privacy</a>
                </li>
                <li>
                  <a href="/terms">Terms</a>
                </li>
              </ul>
            </div>
          </div>
          <p className="oc-disclaimer">
            Planning
            estimates only — never an offer, never financial advice. Century 21 Property Zone Realty
            Inc., Brokerage.
          </p>
          <p className="oc-disclaimer">
            Findle Global is a real estate technology platform and is not a licensed real estate
            brokerage. All pre-construction project details — pricing, availability, floor plans,
            incentives — are sourced from developer and builder partners and subject to change
            without notice. Always conduct independent due diligence and consult a licensed real
            estate professional registered with RECO before making purchase decisions.
          </p>
          <div className="oc-wordmark">Findle</div>
          <div className="oc-foot-base oc-mono">
            <span>© 2026 Findle Global</span>
            <FwFooterSocial />
            <span>Pre-construction · Resale · Rentals · Finance</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
