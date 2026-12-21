// Preview-local icons: Lucide line icons (1.5px stroke) + Simple Icons
// brand glyphs, per brief §10. LinkedIn is NOT in current simple-icons
// (removed upstream; the reference used the unavailable `si8` fork), so the
// LinkedIn social link uses the Lucide Linkedin line icon instead.
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  Calculator,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FileText,
  Globe,
  HardHat,
  Lock,
  Menu,
  MessageCircle,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import { siFacebook, siInstagram, siWhatsapp, siX, siYoutube } from 'simple-icons';
export const L = {
  ArrowRight,
  BadgeCheck,
  Building2,
  Calculator,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FileText,
  Globe,
  HardHat,
  Lock,
  Menu,
  MessageCircle,
  Sparkles,
  Wallet,
  X,
};

export function BrandIcon({ path, className }: { path: string; className?: string }) {
  return (
    <svg className={className ?? 'i'} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
      <path d={path} />
    </svg>
  );
}

export const BRAND = { siFacebook, siInstagram, siWhatsapp, siX, siYoutube };

// LinkedIn glyph, official Simple Icons path (simple-icons v13
// icons/linkedin.svg — LinkedIn was removed from the package in v14, and
// lucide-react no longer ships brand icons, so the path is inlined here
// rather than redrawn).
export const LINKEDIN_PATH =
  'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z';
