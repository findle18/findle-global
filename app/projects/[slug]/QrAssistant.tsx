'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { QrAnswer, QrPlacement } from '../../../lib/qr-assistant';
import {
  mentionsParking,
  mentionedBeds,
  qrParkingAnswer,
  placementLabel,
} from '../../../lib/qr-assistant';

// QR-powered sales assistant panel (2026-11-26).
//
// Renders ONLY when the project page was opened from a QR code
// (?src=qr-sign / ?src=qr-brochure). No sign-in is needed to ask a
// question; contact details are asked only when the buyer sends the
// question to Sam. Answers come from this project's records only —
// anything unpublished says so and is routed to Sam ("Ask the sales
// team to confirm"). Confirmation is shown ONLY after the request is
// saved (POST /api/help-me-choose-lead, request_type qr_assistant).

interface Props {
  placement: QrPlacement;
  projectId: string; // c21-<uuid> route id (shared prefill pattern)
  slug: string;
  title: string;
  location: string;
  statusText: string;
  lastUpdated: string;
  answers: QrAnswer[];
  parkingFacts: { title: string };
  depositSearchHref: string;
}

export default function QrAssistant(props: Props) {
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  const [question, setQuestion] = useState('');
  const [asked, setAsked] = useState(false);
  const [parkingNote, setParkingNote] = useState<QrAnswer | null>(null);
  const [bedsNote, setBedsNote] = useState<string | null>(null);
  const [floorPlan, setFloorPlan] = useState('');
  // Ask-Sam form (contact details only on send).
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [contactConsent, setContactConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [sendState, setSendState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [sendError, setSendError] = useState<string | null>(null);
  // Floor-plan watch.
  const [watchEmail, setWatchEmail] = useState('');
  const [watchOptIn, setWatchOptIn] = useState(false);
  const [watchState, setWatchState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [watchError, setWatchError] = useState<string | null>(null);

  function askOwnQuestion() {
    const q = question.trim();
    if (!q) return;
    setAsked(true);
    setParkingNote(mentionsParking(q) ? qrParkingAnswer(props.parkingFacts, mentionedBeds(q)) : null);
    const beds = mentionedBeds(q);
    setBedsNote(
      beds !== null
        ? `${props.title} publishes 3–4 bedroom townhomes (project-level, from the listing highlights) — the exact bedroom count and parking for a specific floor plan are not published per unit yet.`
        : null,
    );
    // Prefill the Ask-Sam question: the buyer's words, plus the
    // confirmation ask when parking is unpublished.
    const prefilled = mentionsParking(q)
      ? `${q} — Ask the sales team to confirm: is parking included for this floor plan, and if not, what does an extra spot cost?`
      : q;
    setQuestion(prefilled);
  }

  async function sendToSam() {
    const q = question.trim();
    if (!q || !name.trim() || !email.trim()) {
      setSendError('Add your name, email and question before sending.');
      setSendState('error');
      return;
    }
    if (!contactConsent) {
      setSendError('Service-contact permission is required to send your question to Sam.');
      setSendState('error');
      return;
    }
    setSendState('sending');
    setSendError(null);
    try {
      const res = await fetch('/api/help-me-choose-lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          question: q,
          contactConsent: true,
          marketingConsent,
          listingIds: [props.projectId],
          requestType: 'qr_assistant',
          placement: props.placement,
          snapshot: {
            placement: props.placement,
            floorPlan: floorPlan.trim() || undefined,
            basis: 'project-level',
            verification: 'listing record',
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSendError((data as { error?: string }).error || 'Could not send your question. Please try again.');
        setSendState('error');
        return;
      }
      setSendState('sent');
    } catch {
      setSendError('Could not send your question. Please try again.');
      setSendState('error');
    }
  }

  async function watchPlan() {
    const em = watchEmail.trim();
    if (!em || !watchOptIn) {
      setWatchError('Add your email and tick the opt-in to watch this floor plan.');
      setWatchState('error');
      return;
    }
    setWatchState('sending');
    setWatchError(null);
    try {
      const res = await fetch('/api/plan-watch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: em,
          projectId: props.projectId,
          floorPlanName: floorPlan.trim() || '3-storey town',
          scope: 'plan',
          watchTypes: ['back_in_inventory', 'price_change', 'parking_included'],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setWatchError((data as { error?: string }).error || 'Could not save the watch. Please try again.');
        setWatchState('error');
        return;
      }
      setWatchState('sent');
    } catch {
      setWatchError('Could not save the watch. Please try again.');
      setWatchState('error');
    }
  }

  return (
    <section
      data-testid="qr-assistant"
      aria-label="QR project assistant"
      className="mb-10 bg-white border-2 border-[#42E5F7] rounded-3xl p-6 sm:p-8"
    >
      <div className="fw-eyebrow">
        Scanned from the {placementLabel(props.placement).toLowerCase()} · QR assistant
      </div>
      <h2 className="type-h2 text-2xl sm:text-[28px] text-[#101828] mb-2">
        {props.title} — ask about this project
      </h2>
      <p className="type-spec text-[14px] text-[#475467] leading-relaxed mb-1">
        {props.location} · {props.statusText}
      </p>
      <p className="type-spec text-[13px] text-[#667085] leading-relaxed mb-6">
        Last inventory update: {props.lastUpdated}. Answers below come from this project&apos;s
        Findle record and dated builder documents only — anything not published says so.
      </p>

      {/* Three tappable questions */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
        {props.answers.map((a, i) => (
          <button
            key={a.question}
            type="button"
            data-testid={`qr-question-${i}`}
            onClick={() => setOpenIdx(openIdx === i ? null : i)}
            aria-expanded={openIdx === i}
            className="min-h-[44px] rounded-2xl bg-white border border-[#E5E7EB] px-4 py-3.5 text-left text-[14px] font-bold text-[#101828] hover:border-[#42E5F7] transition-colors"
          >
            {a.question}
          </button>
        ))}
      </div>
      {openIdx !== null && (
        <div data-testid="qr-answer" className="bg-white border border-[#E5E7EB] rounded-2xl shadow-sm p-5 mb-6">
          <p className="type-spec text-[14px] text-[#475467] leading-relaxed">{props.answers[openIdx].answer}</p>
          <p className="type-spec text-[12px] text-[#667085] mt-2">
            Source: {props.answers[openIdx].source}
            {props.answers[openIdx].state === 'estimate' ? ' · Estimate — confirm with the builder.' : ''}
            {props.answers[openIdx].state === 'not-published' ? ' · Not published — ask Sales to confirm.' : ''}
          </p>
        </div>
      )}

      {/* Own question — no sign-in */}
      <div className="border-t border-[#E5E7EB] pt-6">
        <label htmlFor="qr-own-question" className="block type-spec text-[14px] font-bold text-[#101828] mb-2">
          Ask your own question — no sign-in needed
        </label>
        <textarea
          id="qr-own-question"
          data-testid="qr-own-question"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          rows={3}
          placeholder="e.g. I want a three-bedroom with two parking spots — what is included?"
          className="w-full rounded-2xl bg-white border border-[#E5E7EB] px-4 py-3.5 text-[14px] text-[#101828] placeholder:text-[#667085] focus:border-[#42E5F7] focus:outline-none"
        />
        <div className="flex flex-wrap gap-3 mt-3">
          <button
            type="button"
            data-testid="qr-ask-button"
            onClick={askOwnQuestion}
            className="min-h-[44px] rounded-full bg-[#42E5F7] px-6 py-3.5 text-[14px] font-bold text-[#060D36] hover:opacity-90"
          >
            Get an answer
          </button>
          <input
            value={floorPlan}
            onChange={(e) => setFloorPlan(e.target.value)}
            placeholder="Floor plan (optional)"
            aria-label="Floor plan (optional)"
            className="min-h-[44px] rounded-full bg-white border border-[#E5E7EB] px-4 py-3.5 text-[14px] text-[#101828] placeholder:text-[#667085] focus:border-[#42E5F7] focus:outline-none"
          />
        </div>

        {asked && (
          <div data-testid="qr-own-answer" className="mt-5 space-y-3">
            {bedsNote && (
              <p className="type-spec text-[14px] text-[#475467] leading-relaxed bg-white border border-[#E5E7EB] rounded-2xl shadow-sm p-5">{bedsNote}</p>
            )}
            {parkingNote && (
              <div className="bg-white border border-[#E5E7EB] rounded-2xl shadow-sm p-5">
                <p className="type-spec text-[14px] text-[#475467] leading-relaxed">{parkingNote.answer}</p>
                <p className="type-spec text-[12px] text-[#667085] mt-2">Source: {parkingNote.source}</p>
              </div>
            )}
            {!parkingNote && !bedsNote && (
              <p className="type-spec text-[14px] text-[#475467] leading-relaxed bg-white border border-[#E5E7EB] rounded-2xl shadow-sm p-5">
                Findle does not have a published answer to that yet for this project. Send it to Sam below
                and the sales team will confirm it — your question stays visible here either way.
              </p>
            )}
            <p className="type-spec text-[13px] text-[#667085] leading-relaxed">
              Missing a detail? Edit the question above, or send it to Sam — he will confirm it with the
              sales team. Contact details are only asked when you send.
            </p>
          </div>
        )}

        {/* Ask Sales — contact details only on send */}
        <div className="mt-6 bg-white border border-[#E5E7EB] rounded-2xl shadow-sm p-5">
          <h3 className="type-spec text-[14px] font-bold text-[#101828] mb-4">Send this question to Sam</h3>
          {sendState === 'sent' ? (
            <p data-testid="qr-confirmation" className="type-spec text-[14px] text-[#101828] leading-relaxed">
              ✓ Sent — Sam&apos;s team has your question about {props.title}. They will reply to {email}.
              Your question is in the {props.title} project queue.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  aria-label="Your name"
                  data-testid="qr-name"
                  className="min-h-[44px] rounded-2xl bg-white border border-[#E5E7EB] px-4 py-3.5 text-[14px] text-[#101828] placeholder:text-[#667085] focus:border-[#42E5F7] focus:outline-none"
                />
                <input
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Your email"
                  type="email"
                  aria-label="Your email"
                  data-testid="qr-email"
                  className="min-h-[44px] rounded-2xl bg-white border border-[#E5E7EB] px-4 py-3.5 text-[14px] text-[#101828] placeholder:text-[#667085] focus:border-[#42E5F7] focus:outline-none"
                />
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Phone (optional)"
                  type="tel"
                  aria-label="Phone (optional)"
                  data-testid="qr-phone"
                  className="min-h-[44px] rounded-2xl bg-white border border-[#E5E7EB] px-4 py-3.5 text-[14px] text-[#101828] placeholder:text-[#667085] focus:border-[#42E5F7] focus:outline-none"
                />
              </div>
              <label className="flex items-start gap-2 mb-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={contactConsent}
                  onChange={(e) => setContactConsent(e.target.checked)}
                  data-testid="qr-consent"
                  className="mt-1 h-5 w-5 shrink-0"
                />
                <span className="type-spec text-[13px] text-[#475467] leading-relaxed">
                  I agree Sam&apos;s team may contact me about this question (required).
                </span>
              </label>
              <label className="flex items-start gap-2 mb-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={marketingConsent}
                  onChange={(e) => setMarketingConsent(e.target.checked)}
                  className="mt-1 h-5 w-5 shrink-0"
                />
                <span className="type-spec text-[13px] text-[#475467] leading-relaxed">
                  Send me new-launch updates too (optional).
                </span>
              </label>
              {sendState === 'error' && sendError && (
                <p data-testid="qr-send-error" role="alert" className="type-spec text-[13px] text-[#B42318] mb-3">{sendError}</p>
              )}
              <button
                type="button"
                data-testid="qr-send-button"
                onClick={sendToSam}
                disabled={sendState === 'sending'}
                className="min-h-[44px] rounded-full bg-[#42E5F7] px-6 py-3.5 text-[14px] font-bold text-[#060D36] hover:opacity-90 disabled:opacity-50"
              >
                {sendState === 'sending' ? 'Sending…' : 'Send to Sam'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Floor-plan watch + next steps */}
      <div className="border-t border-[#E5E7EB] mt-6 pt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-white border border-[#E5E7EB] rounded-2xl shadow-sm p-5">
          <h3 className="type-spec text-[14px] font-bold text-[#101828] mb-2">Watch this floor plan</h3>
          <p className="type-spec text-[13px] text-[#667085] leading-relaxed mb-3">
            Get notified if a unit comes back in inventory, the price changes, or parking becomes
            included. Alerts are queued only in preview — nothing is sent yet.
          </p>
          {watchState === 'sent' ? (
            <p data-testid="qr-watch-confirmation" className="type-spec text-[14px] text-[#101828] leading-relaxed">
              ✓ Watching this floor plan. You can unsubscribe any time from the link in any alert.
            </p>
          ) : (
            <>
              <input
                value={watchEmail}
                onChange={(e) => setWatchEmail(e.target.value)}
                placeholder="Your email"
                type="email"
                aria-label="Email for floor-plan watch"
                data-testid="qr-watch-email"
                className="w-full min-h-[44px] rounded-2xl bg-white border border-[#E5E7EB] px-4 py-3.5 text-[14px] text-[#101828] placeholder:text-[#667085] focus:border-[#42E5F7] focus:outline-none mb-3"
              />
              <label className="flex items-start gap-2 mb-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={watchOptIn}
                  onChange={(e) => setWatchOptIn(e.target.checked)}
                  data-testid="qr-watch-optin"
                  className="mt-1 h-5 w-5 shrink-0"
                />
                <span className="type-spec text-[13px] text-[#475467] leading-relaxed">
                  Yes, email me about this floor plan only (required — this is not marketing consent).
                </span>
              </label>
              {watchState === 'error' && watchError && (
                <p role="alert" className="type-spec text-[13px] text-[#B42318] mb-3">{watchError}</p>
              )}
              <button
                type="button"
                data-testid="qr-watch-button"
                onClick={watchPlan}
                disabled={watchState === 'sending'}
                className="min-h-[44px] rounded-full bg-[#42E5F7] border border-[#42E5F7] px-6 py-3.5 text-[14px] font-bold text-[#060D36] hover:opacity-90 disabled:opacity-50"
              >
                {watchState === 'sending' ? 'Saving…' : 'Watch this floor plan'}
              </button>
            </>
          )}
        </div>
        <div className="bg-white border border-[#E5E7EB] rounded-2xl shadow-sm p-5">
          <h3 className="type-spec text-[14px] font-bold text-[#101828] mb-2">Check the deposit fit</h3>
          <p className="type-spec text-[13px] text-[#667085] leading-relaxed mb-4">
            See what this project asks of your cash, payment by payment — including what is due
            before your next cash arrives.
          </p>
          <Link
            href={props.depositSearchHref}
            className="inline-block min-h-[44px] rounded-full bg-[#42E5F7] border border-[#42E5F7] px-6 py-3.5 text-[14px] font-bold text-[#060D36] hover:opacity-90"
          >
            Deposit search →
          </Link>
        </div>
      </div>
    </section>
  );
}
