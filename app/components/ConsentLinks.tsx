// Shared Privacy + Terms link line, shown directly under every consent
// checkbox on the site (Phase 1 item 1.6 — /terms + CASL). Kept as one
// component so the wording and links stay identical everywhere. Rendered
// OUTSIDE the <label> wrapping a checkbox on purpose: a link nested
// inside a <label> would toggle the checkbox when tapped.
export default function ConsentLinks({ className = '' }: { className?: string }) {
  return (
    <p className={`text-[12px] text-[#475467] leading-relaxed ${className}`}>
      See our{' '}
      <a href="/privacy" className="text-[#0E7490] font-semibold underline underline-offset-2">
        Privacy Policy
      </a>{' '}
      and{' '}
      <a href="/terms" className="text-[#0E7490] font-semibold underline underline-offset-2">
        Terms of Use
      </a>
      .
    </p>
  );
}
