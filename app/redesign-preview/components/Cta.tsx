// Closing CTA (brief §6.10) — Appendix D, with the tower and the VIP form.
// The form is a React component (not the reference's GET to /talk-to-sam):
// it POSTs to the real /api/service-request (requestType "callback", no
// invented projectTitle). Sam's decision: a name field is ADDED (option a).
// Consent wording is verbatim §6.10. Success only after a real response;
// consent is stored server-side by the endpoint. Phone-only contact cannot
// reach this endpoint (it requires a valid email) — the form says so
// instead of faking success.
'use client';

import Link from 'next/link';
import { useState } from 'react';
import { TowerSvg } from '../lib/data';
import { L } from './icons';
import ConsentLinks from '../../components/ConsentLinks';

const CONSENT_TEXT =
  'I agree Sam Sharma Realty (Century 21 Property Zone Realty Inc.) may contact me about VIP access. I can unsubscribe anytime.';

const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const isPhone = (v: string) => /^\+?1?\d{10}$/.test(v.replace(/[\s().-]/g, ''));

export function VipForm() {
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [consent, setConsent] = useState(false);
  const [nameErr, setNameErr] = useState(false);
  const [contactErr, setContactErr] = useState('');
  const [consentErr, setConsentErr] = useState(false);
  const [serverErr, setServerErr] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerErr('');
    const badName = !name.trim();
    const badConsent = !consent;
    let badContact = '';
    if (!isEmail(contact.trim()) && !isPhone(contact.trim())) {
      badContact = 'Enter an email address or a 10-digit mobile number.';
    } else if (!isEmail(contact.trim())) {
      badContact = 'Enter an email address — the VIP list needs one to send floor plans and price lists.';
    }
    setNameErr(badName);
    setContactErr(badContact);
    setConsentErr(badConsent);
    if (badName || badContact || badConsent) return;
    setSending(true);
    try {
      const r = await fetch('/api/service-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: contact.trim(),
          requestType: 'callback',
          contactConsent: true,
          marketingConsent: false,
          details: { campaign: 'redesign-preview-vip' },
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Could not send your request.');
      setDone(true);
    } catch (err) {
      setServerErr(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSending(false);
    }
  };

  if (done) {
    return (
      <div className="cta-form" role="status">
        <h3 className="cta-form-title">You&rsquo;re on the VIP list.</h3>
        <p style={{ color: 'var(--text-2)' }}>
          Thanks, {name.trim().split(' ')[0]} — Sam&rsquo;s team will be in touch with floor plans, price lists and
          launch-day incentives.
        </p>
        <div className="cta-links">
          <Link className="link-arrow" href="/directory">
            Browse all projects
            <L.ArrowRight className="i" strokeWidth={1.5} />
          </Link>
          <Link className="link-arrow" href="/talk-to-sam">
            Talk to a Findle expert
            <L.ArrowRight className="i" strokeWidth={1.5} />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form className="cta-form" onSubmit={submit} noValidate data-vip>
      <h3 className="cta-form-title">Join the VIP list</h3>
      <div className="field">
        <label htmlFor="vip-name">Your name</label>
        <input
          id="vip-name"
          name="name"
          type="text"
          autoComplete="name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (nameErr && e.target.value.trim()) setNameErr(false);
          }}
          aria-invalid={nameErr ? 'true' : 'false'}
          aria-describedby="vip-name-err"
        />
        <p className="field-err" id="vip-name-err" hidden={!nameErr}>
          Enter your name.
        </p>
      </div>
      <div className="field">
        <label htmlFor="vip-contact">Email or mobile number</label>
        <input
          id="vip-contact"
          name="contact"
          type="text"
          inputMode="email"
          autoComplete="email"
          value={contact}
          onChange={(e) => {
            setContact(e.target.value);
            if (contactErr && (isEmail(e.target.value.trim()) || isPhone(e.target.value.trim()))) setContactErr('');
          }}
          aria-invalid={contactErr ? 'true' : 'false'}
          aria-describedby="vip-contact-err"
        />
        <p className="field-err" id="vip-contact-err" hidden={!contactErr}>
          {contactErr || 'Enter an email address or a 10-digit mobile number.'}
        </p>
      </div>
      <div className="check">
        <input
          id="vip-consent"
          name="consent"
          type="checkbox"
          checked={consent}
          onChange={(e) => {
            setConsent(e.target.checked);
            if (e.target.checked) setConsentErr(false);
          }}
          aria-describedby="vip-consent-err"
        />
        <label htmlFor="vip-consent">{CONSENT_TEXT} You may withdraw consent at any time.</label>
      </div>
      <ConsentLinks />
      <p className="field-err" id="vip-consent-err" hidden={!consentErr}>
        Tick the box so we&rsquo;re allowed to contact you.
      </p>
      {serverErr ? (
        <p className="field-err" role="alert">
          {serverErr}
        </p>
      ) : null}
      <button className="btn btn--primary btn--block" type="submit" disabled={sending}>
        {sending ? 'Joining…' : 'Join the VIP list'}
      </button>
      <div className="cta-links">
        <Link className="link-arrow" href="/directory">
          Browse all projects
          <L.ArrowRight className="i" strokeWidth={1.5} />
        </Link>
        <Link className="link-arrow" href="/talk-to-sam">
          Talk to a Findle expert
          <L.ArrowRight className="i" strokeWidth={1.5} />
        </Link>
      </div>
    </form>
  );
}

export function Cta() {
  return (
    <section className="cta" id="vip" aria-labelledby="cta-title">
      <div className="cta-grain" aria-hidden="true" />
      <div className="wrap cta-grid">
        <div className="cta-copy" data-reveal>
          <h2 id="cta-title" className="cta-title">
            Your next home is being built right now.
          </h2>
          <p className="cta-lead">Join the VIP list for floor plans, price lists and launch-day incentives, before the public sees them.</p>
        </div>
        <div className="cta-visual">
          <TowerSvg />
        </div>
        <VipForm />
      </div>
    </section>
  );
}
