// app/components/finance/IntroductionRequestForm.tsx — mortgage-introduction
// request form (Findle Finance).
//
// PROVIDER CONFIGURED (2026-11-06, lib/finance-provider.ts): introductions
// go to Nidhi Sharma, Mortgage Agent Level 2, Mortgage Alliance Company
// of Canada Inc., FSRA Brokerage Licence #10530. The form shows the
// provider disclosure BEFORE the buyer submits: exactly who receives the
// information, why, and that Mortgage Alliance acts as an intermediary
// connecting borrowers with lenders. No lender panel, rates, credentials,
// testimonials or compensation terms are invented — compensation is only
// "your mortgage professional will explain how they are compensated"
// (open item: needs Sam's confirmation).
//
// Consent mirrors VipModal / Talk to Sales: the introduction request itself
// is a separate UNCHECKED choice that doubles as the required
// service-contact consent (enforced server-side in
// /api/finance/intro-requests — a submission without it creates no row),
// plus a separate UNCHECKED marketing opt-in. Both choices are stored
// with a server timestamp. Privacy link beneath the form.
//
// Flow (honest delivery states): (1) POST /api/finance/intro-requests
// with recipient 'mortgage-alliance' — this POST is the hard gate: if it
// fails, nothing else happens and the buyer sees the error. "Request
// received" is shown ONLY after this record persists. (2) POST
// /api/service-request (requestType 'mortgage') so Sam's CRM gets the
// task and the Sales team forwards the contact details to the provider.
// (3) The intro record stays received until the provider actually
// receives it — the form never marks it delivered (that happens only
// via admin/provider confirmation, e.g. the Mark-delivered action in
// /admin/finance, or the future automated email job). On intake failure
// the form PATCHes failed. Events: introduction_requested on submit,
// introduction_failed on failure. introduction_delivered is NOT logged
// here — nothing has been delivered to the provider yet.
//
// Payload allowlist: ONLY name, email, phone, request type, consent
// flags, message, project reference, map context, mortgage service +
// property type (plain labels) are sent. No financial values, scenarios
// or chat transcripts. If INTRODUCTIONS_ENABLED is false, the form falls
// back to the old general enquiry (Findle Expert, no provider).
//
// LEAD GENERATION (Sam, Nov 6): the form also serves ALL of the
// provider's mortgage services — Purchase, Renewal, Refinance, Debt
// Consolidation, Self-Employed, New to Canada, Home Renovation,
// Investment, Commercial — residential and commercial. The service
// selector + property-type radio travel as plain labels. Commercial is
// intent + contact ONLY: when property type is commercial the form shows
// a notice that the residential estimates do not apply and routes the
// requester to the enquiry instead. No commercial rates, products or
// estimates are invented or implied anywhere.

'use client';

import { useRef, useState } from 'react';
import { logFinanceEvent } from '../../../lib/finance-events';
import { createFinanceFormToken } from '../../../lib/finance-spam-guard';
import ConsentLinks from '../ConsentLinks';
import {
  FINANCE_CONSENT_VERSION,
  NIDHI_BOOKING_URL,
  NIDHI_PHONE_TEL,
  NIDHI_WHATSAPP_URL,
  FINANCE_DISCLOSURE_VERSION,
  FINANCE_PROVIDER,
  INTRODUCTIONS_ENABLED,
  MORTGAGE_SERVICE_OPTIONS,
  PROVIDER_DISCLOSURE,
  PROVIDER_RECIPIENT,
  resolvePropertyTypeOnServiceChange,
  type PropertyType,
} from '../../../lib/finance-provider';

export default function IntroductionRequestForm({
  projectTitle,
  projectId,
  surface,
  initialService,
}: {
  projectTitle?: string;
  projectId?: string | null;
  surface: string;
  /** Preselect the service (from the /finance service buttons, via ?service=).
   *  Validated against MORTGAGE_SERVICE_OPTIONS; anything else falls back to 'Purchase'. */
  initialService?: string;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  // Mortgage service + property type (Sam, Nov 6 — lead generation across
  // ALL of the provider's services, residential and commercial). Plain
  // labels only; nothing is calculated from them. Commercial is intent +
  // contact only: no commercial rates, products or estimates exist, and
  // the residential calculators on this site do not apply to it.
  const resolvedInitialService =
    initialService &&
    (MORTGAGE_SERVICE_OPTIONS as readonly string[]).includes(initialService)
      ? initialService
      : 'Purchase';
  const [service, setService] = useState<string>(resolvedInitialService);
  const [propertyType, setPropertyType] = useState<PropertyType>(
    resolvePropertyTypeOnServiceChange(resolvedInitialService, 'residential'),
  );
  const [serviceConsent, setServiceConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [consentError, setConsentError] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [website, setWebsite] = useState('');
  const formGuard = useRef(createFinanceFormToken());
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setConsentError('');
    setError('');
    if (!serviceConsent) {
      setConsentError(
        INTRODUCTIONS_ENABLED
          ? 'Please tick the introduction request so Nidhi Sharma may contact you about your mortgage.'
          : 'Please tick the required contact permission so we can reply to your enquiry.',
      );
      return;
    }
    setStatus('sending');
    logFinanceEvent('introduction_requested', { surface });
    // One submissionId for the whole request — the idempotency key.
    const submissionId =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `fin-${Date.now()}-${Math.random().toString(36).slice(2)}`;

    const markIntroFailed = async () => {
      try {
        await fetch('/api/finance/intro-requests', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ submissionId, status: 'failed' }),
        });
      } catch {
        // Best-effort only.
      }
    };

    // (1) Record the request first — the hard gate. "Request received"
    // is shown only after this persists.
    try {
      const introRes = await fetch('/api/finance/intro-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          submissionId,
          recipient: INTRODUCTIONS_ENABLED ? PROVIDER_RECIPIENT : 'general-enquiry',
          contactName: name.trim() || undefined,
          contactEmail: email.trim(),
          contactPhone: phone.trim() || undefined,
          service: INTRODUCTIONS_ENABLED ? service : undefined,
          propertyType: INTRODUCTIONS_ENABLED ? propertyType : undefined,
          contactConsent: true,
          marketingConsent,
          source: surface,
          website,
          formStartedAt: formGuard.current.formStartedAt,
          formToken: formGuard.current.formToken,
          consentVersion: FINANCE_CONSENT_VERSION,
          disclosureVersion: INTRODUCTIONS_ENABLED
            ? FINANCE_DISCLOSURE_VERSION
            : FINANCE_CONSENT_VERSION,
        }),
      });
      if (!introRes.ok) {
        const body = await introRes.json().catch(() => ({}));
        throw new Error((body as { error?: string }).error || 'Could not record the request.');
      }
    } catch (err) {
      setStatus('error');
      setError(err instanceof Error ? err.message : 'Could not record the request — please try again.');
      logFinanceEvent('introduction_failed', { surface });
      return;
    }

    // (2) Sam's CRM intake — creates the follow-up task so the Sales team
    // forwards the contact details to the provider.
    try {
      const res = await fetch('/api/service-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          requestType: INTRODUCTIONS_ENABLED ? 'mortgage' : 'consultation',
          contactConsent: true,
          marketingConsent,
          message: INTRODUCTIONS_ENABLED
            ? 'Mortgage introduction request — not a mortgage application and implies no approval.'
            : 'General Findle Finance enquiry — not a mortgage application and implies no approval.',
          details: {
            project: projectTitle || undefined,
            requestedAction: INTRODUCTIONS_ENABLED
              ? `Mortgage introduction — ${service} (${propertyType}) — Nidhi Sharma, Mortgage Alliance (FSRA Brokerage Licence #10530). Forward contact details to finance@findle.global.`
              : 'General Findle Finance enquiry — not a mortgage application and implies no approval.',
          },
          map_context: projectId ? { projectId, projectTitle } : undefined,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as { error?: string }).error || 'Could not send the enquiry.');
      }
      setStatus('sent');
    } catch (err) {
      setStatus('error');
      setError(err instanceof Error ? err.message : 'Could not send the enquiry — please try again.');
      logFinanceEvent('introduction_failed', { surface });
      await markIntroFailed();
    }
  };

  if (status === 'sent') {
    return (
      <div className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm p-5 text-[14px] text-[#101828]" role="status">
        {INTRODUCTIONS_ENABLED ? (
          <>
            <strong>Request received.</strong> Your {service.toLowerCase()} ({propertyType})
            introduction request is recorded. Sam Sharma Realty will pass your contact details to
            Nidhi Sharma at Mortgage Alliance Company of Canada Inc. (FSRA Brokerage Licence
            #10530), who will contact you at {email} about your mortgage
            {projectTitle ? ` for ${projectTitle}` : ''}. This was not a mortgage application
            and implies no approval.
            <span className="mt-3 flex flex-wrap gap-2">
              <a href={NIDHI_BOOKING_URL} target="_blank" rel="noopener noreferrer" className="rounded-full bg-[#060D36] px-5 py-2.5 text-[13px] font-bold" style={{ color: '#FFFFFF' }}>Book a call with Nidhi</a>
              <a href={NIDHI_WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="rounded-full bg-[#42E5F7] px-5 py-2.5 text-[13px] font-bold text-[#060D36]">WhatsApp Nidhi</a>
              <a href={NIDHI_PHONE_TEL} className="rounded-full border border-[#E5E7EB] bg-white px-5 py-2.5 text-[13px] font-bold text-[#101828]">Call {FINANCE_PROVIDER.phone}</a>
            </span>
          </>
        ) : (
          <>
            <strong>Enquiry sent.</strong> A Findle Expert will reply to {email}. This was a
            general enquiry — not a mortgage application, and it implies no approval.
          </>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="relative space-y-4">
      <div aria-hidden="true" className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden">
        <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </div>
      {INTRODUCTIONS_ENABLED ? (
        <div className="rounded-2xl border border-[#42E5F7]/60 bg-white shadow-sm p-4 text-[13px] text-[#475467] leading-relaxed">
          <p className="font-bold text-[#101828] text-[14px] mb-1.5">
            Request a mortgage introduction — {FINANCE_PROVIDER.representativeName},{' '}
            {FINANCE_PROVIDER.representativeRole}
          </p>
          <p className="mb-2">
            {FINANCE_PROVIDER.brokerageLegalName} (trading as{' '}
            {FINANCE_PROVIDER.brokerageTradingName}), FSRA Mortgage Brokerage Licence #
            {FINANCE_PROVIDER.brokerageLicence}
            <br />
            {FINANCE_PROVIDER.address} · {FINANCE_PROVIDER.phone} · {FINANCE_PROVIDER.email}
          </p>
          <p>{PROVIDER_DISCLOSURE}</p>
        </div>
      ) : (
        <p className="text-[14px] text-[#475467] leading-relaxed">
          Request a general enquiry — this is not a mortgage application and implies no approval.
          A Findle Expert will reply about your purchase plan{projectTitle ? ` for ${projectTitle}` : ''}.
        </p>
      )}
      {INTRODUCTIONS_ENABLED && (
        <>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="fin-enq-service" className="block text-[13px] font-semibold text-[#475467] mb-1.5">
                What do you need help with?
              </label>
              <select
                id="fin-enq-service"
                value={service}
                onChange={(e) => {
                  const next = e.target.value;
                  setService(next);
                  // Commercial sets the property type to commercial; switching
                  // back to any residential service resets it to residential
                  // (and hides the commercial notice) — see
                  // resolvePropertyTypeOnServiceChange.
                  setPropertyType(resolvePropertyTypeOnServiceChange(next, propertyType));
                }}
                className="w-full bg-white border border-[#E5E7EB] rounded-2xl shadow-sm px-4 py-2.5 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7]"
              >
                {MORTGAGE_SERVICE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <fieldset>
              <legend className="block text-[13px] font-semibold text-[#475467] mb-1.5">
                Property type
              </legend>
              <div className="flex gap-5 pt-2.5">
                {(['residential', 'commercial'] as const).map((t) => (
                  <label key={t} className="flex items-center gap-2 text-[14px] text-[#475467] cursor-pointer">
                    <input
                      type="radio"
                      name="fin-enq-property-type"
                      value={t}
                      checked={propertyType === t}
                      onChange={() => setPropertyType(t)}
                      className="accent-[#42E5F7] w-4 h-4"
                    />
                    {t === 'residential' ? 'Residential' : 'Commercial'}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
          {propertyType === 'commercial' && (
            <p className="rounded-2xl border border-[#42E5F7]/60 bg-white shadow-sm p-4 text-[13px] text-[#475467] leading-relaxed" role="note">
              Commercial property: the residential estimates on this site — deposits, closing
              cash and monthly ownership costs — do not apply to commercial purchases. This
              request only captures your intent and contact details so Nidhi Sharma can advise
              you directly. No commercial rates, products or estimates are shown or implied.
            </p>
          )}
        </>
      )}
      <div className="grid sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="fin-enq-name" className="block text-[13px] font-semibold text-[#475467] mb-1.5">
            Name
          </label>
          <input
            id="fin-enq-name"
            type="text"
            required
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
            className="w-full bg-white border border-[#E5E7EB] rounded-2xl shadow-sm px-4 py-2.5 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7]"
          />
        </div>
        <div>
          <label htmlFor="fin-enq-email" className="block text-[13px] font-semibold text-[#475467] mb-1.5">
            Email
          </label>
          <input
            id="fin-enq-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@email.com"
            className="w-full bg-white border border-[#E5E7EB] rounded-2xl shadow-sm px-4 py-2.5 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7]"
          />
        </div>
      </div>
      <div>
        <label htmlFor="fin-enq-phone" className="block text-[13px] font-semibold text-[#475467] mb-1.5">
          Phone <span className="text-[#667085] font-normal">(optional)</span>
        </label>
        <input
          id="fin-enq-phone"
          type="tel"
          autoComplete="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="Your phone number"
          className="w-full bg-white border border-[#E5E7EB] rounded-2xl shadow-sm px-4 py-2.5 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7]"
        />
      </div>
      <label className="flex items-start gap-3 text-[13px] text-[#475467] cursor-pointer leading-relaxed">
        <input
          type="checkbox"
          checked={serviceConsent}
          onChange={(e) => {
            setServiceConsent(e.target.checked);
            if (e.target.checked) setConsentError('');
          }}
          className="mt-1 accent-[#42E5F7] w-4 h-4 shrink-0"
        />
        <span>
          <span className="text-[#101828] font-semibold">Required:</span>{' '}
          {INTRODUCTIONS_ENABLED ? (
            <>
              I request an introduction to Nidhi Sharma, Mortgage Agent Level 2, Mortgage
              Alliance Company of Canada Inc. <span className="whitespace-nowrap">(FSRA Brokerage Licence #10530)</span>, and I agree she
              may contact me about a mortgage for my purchase plan
              {projectTitle ? ` for ${projectTitle}` : ''}.
            </>
          ) : (
            <>
              I agree Sam Sharma Realty (Century 21 Property Zone Realty Inc.) may contact me
              about this enquiry.
            </>
          )}
        </span>
      </label>
      <label className="flex items-start gap-3 text-[13px] text-[#475467] cursor-pointer leading-relaxed">
        <input
          type="checkbox"
          checked={marketingConsent}
          onChange={(e) => setMarketingConsent(e.target.checked)}
          className="mt-1 accent-[#42E5F7] w-4 h-4 shrink-0"
        />
        <span>
          <span className="text-[#101828] font-semibold">Optional:</span> send me market updates
          and new listings by email from Findle Global (Sam Sharma Realty, 5 Montpelier Street,
          Unit 313, Brampton, ON L6Y 6H4 · connect@findle.global). You can unsubscribe anytime.
          (Sending this request <span className="whitespace-nowrap">does not</span>{' '}
          depend on this.) You may withdraw consent at any time.
        </span>
      </label>
      <ConsentLinks />
      {consentError && <p className="text-[13px] text-red-600" role="alert">{consentError}</p>}
      {status === 'error' && <p className="text-[13px] text-red-600" role="alert">{error}</p>}
      <button
        type="submit"
        disabled={status === 'sending'}
        className="px-7 py-3 rounded-full bg-[#42E5F7] hover:bg-[#7DEEF9] disabled:opacity-50 text-[#060D36] text-[14px] font-bold transition-colors"
      >
        {status === 'sending'
          ? 'Sending…'
          : INTRODUCTIONS_ENABLED
            ? 'Request a mortgage introduction'
            : 'Request a general enquiry'}
      </button>
      <p className="type-spec text-[12px] text-[#667085] leading-relaxed">
        By sending, you agree to our{' '}
        <a href="/privacy" className="text-[#101828] font-semibold underline underline-offset-2">
          Privacy Policy
        </a>{' '}
        and{' '}
        <a href="/terms" className="text-[#101828] font-semibold underline underline-offset-2">
          Terms of Use
        </a>
        .{' '}
        {INTRODUCTIONS_ENABLED
          ? 'Only your name, email, phone, project reference and the mortgage service and property type you selected are shared with the mortgage provider — no financial details, scenarios or chat history.'
          : 'Professional introductions are not available at this time — no verified licensed provider is on file — so this enquiry goes to a Findle Expert, not a mortgage provider.'}
      </p>
    </form>
  );
}
