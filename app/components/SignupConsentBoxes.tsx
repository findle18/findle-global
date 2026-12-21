'use client';
// Phase 2 sign-up consent boxes (Dec 20, 2026): separate unticked
// service (required) + marketing (optional), same pattern/wording as
// the VIP modal and Talk to Sales. Used by account, agent and
// provider sign-up. The choice is stored in auth user_metadata at
// sign-up and posted to /api/consent-record (consent_records table,
// migration 20261220_security_phase2_consent.sql).
import { MARKETING_CONSENT_TEXT } from '../../lib/consent-capture';

export default function SignupConsentBoxes({
  contactConsent,
  marketingConsent,
  onContactChange,
  onMarketingChange,
  requiredText,
  dark = false,
}: {
  contactConsent: boolean;
  marketingConsent: boolean;
  onContactChange: (v: boolean) => void;
  onMarketingChange: (v: boolean) => void;
  requiredText: string;
  dark?: boolean;
}) {
  const labelCls = dark
    ? 'flex items-start gap-2 text-[13px] leading-snug text-white/80'
    : 'flex items-start gap-2 text-[13px] leading-snug text-[#475467]';
  const strongCls = dark ? 'font-semibold text-white' : 'font-semibold text-[#0B1533]';
  return (
    <div className="grid gap-2">
      <label className={labelCls}>
        <input
          type="checkbox"
          checked={contactConsent}
          onChange={(e) => onContactChange(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-[#0A8EA3]"
        />
        <span>
          <span className={strongCls}>Required:</span> {requiredText}
        </span>
      </label>
      <label className={labelCls}>
        <input
          type="checkbox"
          checked={marketingConsent}
          onChange={(e) => onMarketingChange(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-[#0A8EA3]"
        />
        <span>
          <span className={strongCls}>Optional:</span> {MARKETING_CONSENT_TEXT}{' '}
          (Creating your account does not depend on this.)
        </span>
      </label>
    </div>
  );
}

/** Best-effort consent ledger record. Never blocks sign-up: if the
 *  consent_records table does not exist yet (migration pending), the
 *  API answers recorded:false and the auth user_metadata copy stands. */
export async function recordSignupConsent(opts: {
  email: string;
  source: string;
  contactConsent: boolean;
  marketingConsent: boolean;
}): Promise<void> {
  try {
    await fetch('/api/consent-record', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(opts),
    });
  } catch {
    /* metadata copy already stored at sign-up */
  }
}
