// Coming soon rail (brief §6.5) — Appendix D.
// Porting note: the reference's prev-button line is truncated in the paste
// (`${lucide('chevron- left')}`); reconstructed as a chevron-left button,
// mirroring the next button.
// "Register for VIP pricing" opens a preview-local dialog that POSTs to
// the real /api/vip-lead endpoint (name + email + projectTitle +
// contactConsent). A bare link cannot POST — the card collects no identity.
'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { specs, status, waProject, type Project } from '../lib/data';
import { Chip, Holo, PriceBlock, ProjectImg } from './helpers';
import { BrandIcon, BRAND, L } from './icons';
import ConsentLinks from '../../components/ConsentLinks';

const CONSENT_TEXT =
  'I agree Sam Sharma Realty (Century 21 Property Zone Realty Inc.) may contact me about VIP access. I can unsubscribe anytime.';

function VipLeadButton({ p }: { p: Project }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [err, setErr] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);

  const open = () => {
    setErr('');
    setDone(false);
    dlg.current?.showModal();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!name.trim()) return setErr('Please add your name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setErr('Please add a valid email address.');
    if (!consent) return setErr("Tick the box so we're allowed to contact you.");
    setSending(true);
    try {
      const r = await fetch('/api/vip-lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          projectTitle: p.name,
          buyerType: 'BUYER',
          contactConsent: true,
          marketingConsent: false,
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Could not send your request.');
      setDone(true);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Something went wrong.');
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <button className="btn btn--primary btn--sm" type="button" onClick={open} aria-label={`Register for VIP pricing at ${p.name}`}>
        Register for VIP pricing
      </button>
      <dialog ref={dlg} className="vip-dialog" aria-label={`Register for VIP pricing at ${p.name}`}>
        {done ? (
          <div className="vip-done" role="status">
            <h3>You&rsquo;re on the VIP list for {p.name}.</h3>
            <p>Sam&rsquo;s team will be in touch with floor plans and pricing.</p>
            <button className="btn btn--primary" type="button" onClick={() => dlg.current?.close()}>
              Done
            </button>
          </div>
        ) : (
          <form className="cta-form vip-form" onSubmit={submit} noValidate>
            <h3 className="cta-form-title">VIP access — {p.name}</h3>
            <div className="field">
              <label htmlFor={`vip-name-${p.slug}`}>Your name</label>
              <input
                id={`vip-name-${p.slug}`}
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor={`vip-email-${p.slug}`}>Email</label>
              <input
                id={`vip-email-${p.slug}`}
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor={`vip-phone-${p.slug}`}>Mobile (optional)</label>
              <input
                id={`vip-phone-${p.slug}`}
                type="tel"
                autoComplete="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
            <div className="check">
              <input id={`vip-consent-${p.slug}`} type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <label htmlFor={`vip-consent-${p.slug}`}>{CONSENT_TEXT} You may withdraw consent at any time.</label>
            </div>
            <ConsentLinks />
            {err ? (
              <p className="field-err" role="alert">
                {err}
              </p>
            ) : null}
            <button className="btn btn--primary btn--block" type="submit" disabled={sending}>
              {sending ? 'Sending…' : 'Join the VIP list'}
            </button>
            <button className="btn btn--ghost btn--block" type="button" onClick={() => dlg.current?.close()}>
              Cancel
            </button>
          </form>
        )}
      </dialog>
    </>
  );
}

export function ComingSoon({ projects }: { projects: Project[] }) {
  // Registration open first, then the data's order (Appendix D).
  const sorted = [...projects].sort((a, b) => (status(b.statusRaw).key === 'open' ? 1 : 0) - (status(a.statusRaw).key === 'open' ? 1 : 0));
  return (
    <section className="section section--glow-l" id="coming-soon" aria-labelledby="cs-title">
      <div className="spark-line" aria-hidden="true" />
      <div className="wrap">
        <div className="section-head" data-reveal>
          <div>
            <h2 id="cs-title" className="h2">
              Coming soon
            </h2>
            <p className="lead">Register early for VIP pricing before these hit the public market.</p>
          </div>
          <div className="section-tools">
            <Link className="link-arrow" href="/directory?status=coming-soon">
              See all coming soon
              <L.ArrowRight className="i" strokeWidth={1.5} />
            </Link>
            <div className="rail-btns">
              <button className="icon-btn" type="button" aria-label="Previous projects" data-rail-prev disabled>
                <L.ChevronLeft className="i" strokeWidth={1.5} />
              </button>
              <button className="icon-btn" type="button" aria-label="Next projects" data-rail-next>
                <L.ChevronRight className="i" strokeWidth={1.5} />
              </button>
            </div>
          </div>
        </div>
      </div>
      <div className="rail-viewport">
        <ul className="rail" data-rail aria-label="Coming soon projects">
          {sorted.map((p) => (
            <li key={p.slug} className="rail-item">
              <article className={`pcard spot${status(p.statusRaw).key === 'open' ? ' pcard--open' : ''}`} data-spot>
                <div className="pcard-media">
                  <ProjectImg p={p} sizes="(min-width: 1024px) 304px, (min-width: 768px) 42vw, 80vw" />
                  <Holo p={p} />
                  <Chip p={p} />
                </div>
                <div className="pcard-body">
                  <h3 className="pcard-title">
                    <Link className="card-link" href={`/projects/${p.slug}`}>
                      {p.name}
                    </Link>
                  </h3>
                  <p className="meta">
                    {p.city} · {p.builder}
                  </p>
                  <PriceBlock p={p} />
                  {specs(p) ? <p className="specs">{specs(p)}</p> : null}
                </div>
                <div className="pcard-actions">
                  <VipLeadButton p={p} />
                  <Link
                    className="icon-btn"
                    href={waProject(p)}
                    aria-label={`Ask about ${p.name} on WhatsApp`}
                    rel="noopener"
                    target="_blank"
                  >
                    <BrandIcon path={BRAND.siWhatsapp.path} />
                  </Link>
                </div>
              </article>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
