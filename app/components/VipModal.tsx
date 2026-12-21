'use client';

import React, { useState } from 'react';
import { isValidPhoneNumber } from 'libphonenumber-js';
import ConsentLinks from './ConsentLinks';

interface VipModalProps {
  open: boolean;
  onClose: () => void;
  projectTitle: string;
  // Phase 3 (item 12): the selected unit / floor plan, when the enquiry
  // comes from a surface that knows one (e.g. a compare tray with a unit
  // picked). Travels into the VIP lead notes so Sam sees which home the
  // buyer means — never invented when unknown.
  unitLabel?: string;
  onSuccess?: () => void;
}

type LeadType = 'BUYER' | 'END_USER' | 'AGENT';

const isValidEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

export default function VipModal({ open, onClose, projectTitle, unitLabel, onSuccess }: VipModalProps) {
  const [leadType, setLeadType] = useState<LeadType>('BUYER');
  const [formData, setFormData] = useState({ name: '', email: '', phone: '' });
  const [serviceConsent, setServiceConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [consentError, setConsentError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [otpStep, setOtpStep] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpError, setOtpError] = useState('');
  const [otpSending, setOtpSending] = useState(false);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [savedPhone, setSavedPhone] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError('');
    setConsentError('');
    if (!isValidEmail(formData.email)) {
      setEmailError('Please check your email address and try again.');
      return;
    }
    const phoneTrimmed = formData.phone.trim();
    if (phoneTrimmed && !isValidPhoneNumber(phoneTrimmed, 'CA')) {
      setEmailError('That phone number doesn\u2019t look valid \u2014 please check it.');
      return;
    }
    // Consent: service contact (required) is separate from marketing
    // (optional). The server (/api/vip-lead) enforces this too — the
    // checkbox alone is not the gate.
    if (!serviceConsent) {
      setConsentError(
        'Please agree to be contacted about this project to join the VIP list.'
      );
      return;
    }
    setSubmitting(true);
    try {
      const r = await fetch('/api/vip-lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: formData.name,
          email: formData.email,
          phone: formData.phone,
          projectTitle,
          unitLabel: unitLabel ?? '',
          buyerType: leadType,
          contactConsent: serviceConsent,
          marketingConsent,
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Could not save request');
      // If a phone was given, move to OTP verification
      if (phoneTrimmed) {
        setSavedPhone(phoneTrimmed);
        setOtpStep(true);
        setOtpSending(true);
        setOtpError('');
        try {
          const r = await fetch('/api/otp/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone: phoneTrimmed }),
          });
          const d = await r.json();
          if (r.status === 503) {
            // SMS service not configured (no Twilio yet) — the code was
            // never sent, so showing the verification step would be a
            // dead end. Skip it: the lead is already saved, the phone
            // just stays unverified until Twilio is connected.
            setOtpStep(false);
            setDone(true);
          } else if (!r.ok) throw new Error(d.error || 'Could not send code');
        } catch (err: any) {
          setOtpError(err.message || 'Could not send code. You can still close — you are on the list.');
        } finally {
          setOtpSending(false);
        }
      } else {
        setDone(true);
      }
      setFormData({ name: '', email: '', phone: '' });
      setServiceConsent(false);
      setMarketingConsent(false);
      if (onSuccess) onSuccess();
    } catch (err: any) {
      setEmailError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const close = () => {
    setDone(false);
    setEmailError('');
    setConsentError('');
    setServiceConsent(false);
    setMarketingConsent(false);
    setOtpStep(false);
    setOtpCode('');
    setOtpError('');
    setPhoneVerified(false);
    setSavedPhone('');
    onClose();
  };

  const verifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setOtpError('');
    setOtpVerifying(true);
    try {
      const r = await fetch('/api/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: savedPhone, code: otpCode }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Verification failed');
      setPhoneVerified(true);
      setOtpStep(false);
      setDone(true);
    } catch (err: any) {
      setOtpError(err.message || 'Verification failed.');
    } finally {
      setOtpVerifying(false);
    }
  };

  const resendOtp = async () => {
    setOtpSending(true);
    setOtpError('');
    try {
      const r = await fetch('/api/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: savedPhone }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Could not send code');
    } catch (err: any) {
      setOtpError(err.message || 'Could not resend code.');
    } finally {
      setOtpSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 backdrop-blur-sm bg-[#0B1533]/45">
      <div className="relative w-full max-w-md bg-white border border-[rgba(11,21,51,0.10)] rounded-3xl max-h-[92dvh] overflow-y-auto p-7 sm:p-8 shadow-2xl">
        <button
          type="button"
          onClick={close}
          className="absolute top-4 right-4 text-[#667085] hover:text-[#0B1533] transition-colors text-sm"
          aria-label="Close"
        >
          ✕
        </button>

        {done ? (
          <div className="text-center py-8">
            <div className="text-4xl mb-4 text-[#0A8EA3]">✓</div>
            <h3 className="type-h3 text-[20px] text-[#0B1533] mb-2">
              You&apos;re on the VIP list
            </h3>
            {phoneVerified && (
              <p className="text-[13px] text-[#0A8EA3] mb-2 font-semibold">✓ Phone verified</p>
            )}
            <p className="type-body text-[14px] text-[#39425A]">
              Floor plans, price lists and VIP incentives for{' '}
              <span className="text-[#0B1533] font-bold">{projectTitle}</span>
              {unitLabel ? (
                <>
                  {' '}— <span className="text-[#0B1533] font-bold">{unitLabel}</span>
                </>
              ) : null}{' '}
              are on their way to your inbox.
            </p>
            <button
              type="button"
              onClick={close}
              className="mt-6 px-6 py-2.5 rounded-xl bg-[#0B1533] text-white font-bold text-[13px] tracking-wide hover:bg-[#16235C] transition-colors"
            >
              Done
            </button>
          </div>
        ) : otpStep ? (
          <div className="py-4">
            <div className="type-caption text-[#0A8EA3] mb-2">
              Verify your phone
            </div>
            <h3 className="type-h3 text-[22px] text-[#0B1533] leading-snug mb-2">
              Enter the 6-digit code
            </h3>
            <p className="type-body text-[14px] text-[#39425A] mb-5">
              We sent a code to <span className="text-[#0B1533] font-bold">{savedPhone}</span>.
              {otpSending && ' Sending…'}
            </p>
            <form onSubmit={verifyOtp} className="space-y-4">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="123456"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                className="w-full bg-[#F6F8F9] border border-[rgba(11,21,51,0.14)] rounded-xl px-3 py-3 text-[#0B1533] text-center text-2xl tracking-[0.5em] outline-none focus:border-[#0A8EA3]"
              />
              {otpError && (
                <p className="text-[13px] text-red-600 text-center">{otpError}</p>
              )}
              <button
                type="submit"
                disabled={otpVerifying || otpCode.length !== 6}
                className="w-full py-3.5 rounded-xl bg-[#0B1533] hover:bg-[#16235C] disabled:opacity-60 text-white font-bold text-[13px] tracking-wide transition-all"
              >
                {otpVerifying ? 'Verifying…' : 'Verify phone'}
              </button>
              <div className="flex justify-between items-center">
                <button
                  type="button"
                  onClick={resendOtp}
                  disabled={otpSending}
                  className="text-[13px] text-[#667085] hover:text-[#0B1533] disabled:opacity-50"
                >
                  Resend code
                </button>
                <button
                  type="button"
                  onClick={() => { setOtpStep(false); setDone(true); }}
                  className="text-[13px] text-[#667085] hover:text-[#0B1533]"
                >
                  Skip for now
                </button>
              </div>
            </form>
          </div>
        ) : (
          <>
            <div className="mb-5">
              <div className="type-caption text-[#0A8EA3] mb-2">
                VIP Access
              </div>
              <h3 className="type-h3 text-[22px] text-[#0B1533] leading-snug">
                Floor plans, pricing &amp; VIP incentives
              </h3>
              <p className="text-[13px] text-[#39425A] font-sans mt-2 leading-relaxed">
                For <span className="text-[#0B1533] font-bold">{projectTitle}</span>
                {unitLabel ? (
                  <>
                    {' '}— <span className="text-[#0B1533] font-bold">{unitLabel}</span>
                  </>
                ) : null}{' '}
                — before public release. Early access. Maximum value.
              </p>
            </div>

            <div className="bg-[#F6F8F9] border border-[rgba(11,21,51,0.10)] p-1 rounded-full flex gap-1 mb-5 text-[12px] font-bold">
              {(
                [
                  ['BUYER', 'Investor'],
                  ['END_USER', 'End User'],
                  ['AGENT', 'Realtor'],
                ] as [LeadType, string][]
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setLeadType(val)}
                  className={`flex-1 py-2 rounded-full transition-all ${
                    leadType === val ? 'bg-[#0B1533] text-white' : 'text-[#667085] hover:text-[#0B1533]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-sm">
              <div>
                <label className="block type-caption text-[#667085] mb-1.5">
                  Full name
                </label>
                <input
                  type="text"
                  required
                  placeholder="Your name"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full bg-[#F6F8F9] border border-[rgba(11,21,51,0.14)] rounded-xl px-4 py-3 text-[#0B1533] text-[15px] outline-none focus:border-[#0A8EA3] placeholder:text-[#98A2B3]"
                />
              </div>
              <div>
                <label className="block type-caption text-[#667085] mb-1.5">
                  Email
                </label>
                <input
                  type="email"
                  required
                  placeholder="you@email.com"
                  value={formData.email}
                  onChange={(e) => {
                    setFormData({ ...formData, email: e.target.value });
                    if (emailError) setEmailError('');
                  }}
                  className="w-full bg-[#F6F8F9] border border-[rgba(11,21,51,0.14)] rounded-xl px-4 py-3 text-[#0B1533] text-[15px] outline-none focus:border-[#0A8EA3] placeholder:text-[#98A2B3]"
                />
              </div>
              <div>
                <label className="block type-caption text-[#667085] mb-1.5">
                  Phone <span className="text-[#667085]">(optional)</span>
                </label>
                <input
                  type="tel"
                  placeholder="(905) 555-0100"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  className="w-full bg-[#F6F8F9] border border-[rgba(11,21,51,0.14)] rounded-xl px-4 py-3 text-[#0B1533] text-[15px] outline-none focus:border-[#0A8EA3] placeholder:text-[#98A2B3]"
                />
              </div>

              {/* Consent: service contact (required) is separate from marketing (optional) — same pattern as Talk to Sales. */}
              <label className="flex items-start gap-3 text-[13px] text-[#39425A] cursor-pointer leading-relaxed">
                <input
                  type="checkbox"
                  checked={serviceConsent}
                  onChange={(e) => {
                    setServiceConsent(e.target.checked);
                    if (e.target.checked) setConsentError('');
                  }}
                  className="mt-1 accent-[#0A8EA3] w-4 h-4 shrink-0"
                />
                <span>
                  <span className="text-[#0B1533] font-semibold">Required:</span> I agree Sam Sharma Realty
                  (Century 21 Property Zone Realty Inc.) may contact me about this project.
                </span>
              </label>
              <label className="flex items-start gap-3 text-[13px] text-[#39425A] cursor-pointer leading-relaxed">
                <input
                  type="checkbox"
                  checked={marketingConsent}
                  onChange={(e) => setMarketingConsent(e.target.checked)}
                  className="mt-1 accent-[#0A8EA3] w-4 h-4 shrink-0"
                />
                <span>
                  <span className="text-[#0B1533] font-semibold">Optional:</span> send me
                  market updates and new listings by email. You can unsubscribe anytime.
                  (Joining the VIP list does not depend on this.) You may withdraw consent at any time.
                </span>
              </label>
              <ConsentLinks />

              {consentError && (
                <p className="text-[13px] text-red-600">{consentError}</p>
              )}

              {emailError && (
                <p className="text-[13px] text-red-600">{emailError}</p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 rounded-xl bg-[#0B1533] hover:bg-[#16235C] disabled:opacity-60 text-white font-bold text-[13px] tracking-wide transition-all shadow-[0_10px_30px_rgba(11,21,51,0.18)]"
              >
                {submitting ? 'Sending…' : 'Send me the VIP package'}
              </button>
              <p className="type-spec text-[12px] text-[#667085] text-center leading-relaxed">
                No spam. Just floor plans, pricing and VIP incentives for this project.
              </p>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
