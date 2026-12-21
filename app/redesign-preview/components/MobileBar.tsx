// Sticky mobile action bar (brief §6.12) + floating Pause motion control
// (brief §7.6) — Appendix D.
import Link from 'next/link';
import { vipTalkUrl } from '../../../lib/enquiry-intent';
import { WA_GENERAL } from '../lib/data';
import { BrandIcon, BRAND, L } from './icons';

export function MobileBar() {
  return (
    <nav className="mobile-bar" aria-label="Quick actions" data-mobile-bar>
      <Link href="/ask">
        <L.Sparkles className="i" strokeWidth={1.5} />
        <span>Ask</span>
      </Link>
      <Link href="/directory">
        <L.Building2 className="i" strokeWidth={1.5} />
        <span>Browse</span>
      </Link>
      <Link href={WA_GENERAL} rel="noopener" target="_blank">
        <BrandIcon path={BRAND.siWhatsapp.path} />
        <span>WhatsApp</span>
      </Link>
      <Link className="mb-vip" href={vipTalkUrl()}>
        VIP access
      </Link>
    </nav>
  );
}

export function MotionToggle() {
  return (
    <button className="motion-toggle" type="button" aria-pressed="false" data-motion-toggle aria-label="Pause motion">
      <span className="mt-icon" aria-hidden="true" />
      <span className="mt-label">Pause motion</span>
    </button>
  );
}
