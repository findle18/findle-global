// Findle Specials cards (Sam, Dec 18, 2026): shown like Top Projects —
// large photo card, 🔥 offer badge + price on the photo, project /
// builder · city below, countdown badge only on verified expiry.
import type { ResolvedSpecial } from "../../lib/specials";
import "./findle-specials.css";

export function SpecialCard({ s }: { s: ResolvedSpecial }) {
  return (
    <a className="fs-card" href={s.href}>
      <span className="fs-photo">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img decoding="async" src={s.imageUrl} alt={`${s.projectName}, ${s.city}`} loading="lazy" width={640} height={400} />
        <span className="fs-badge">🔥 {s.badge}</span>
        {s.countdown ? <span className="fs-countdown">⏳ {s.countdown}</span> : null}
        {s.priceText ? <span className="fs-price">{s.priceText}</span> : null}
      </span>
      <span className="fs-body">
        <strong>{s.projectName}</strong>
        <small>{s.builder} · {s.city}</small>
        <span className="fs-headline">{s.headline}</span>
        <span className="fs-terms">{s.terms}</span>
        {!s.countdown ? (
          <span className="fs-limited">Limited time — confirm with builder</span>
        ) : null}
        {s.confirmBeforePublish ? (
          <span className="fs-confirm">Confirm with builder</span>
        ) : null}
        <small className="fs-source">
          Source: builder update {s.sourceDate}. Prices and incentives subject
          to change. Confirm with the builder.
        </small>
        <span className="fs-cta">{s.ctaLabel ?? "View project →"}</span>
      </span>
    </a>
  );
}
