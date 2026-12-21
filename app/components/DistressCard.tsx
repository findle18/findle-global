// Power of Sale & Foreclosures card (Sam, Dec 18, 2026): same photo-card
// family as Top Projects / Findle Specials. Listing brokerage + MLS® on
// every card (PropTx IDX). No photo in feed -> honest navy panel, never a
// stock photo passed off as the home.
import type { DistressListing } from "../../lib/foreclosures";
import "./findle-specials.css";

export function DistressCard({ l }: { l: DistressListing }) {
  return (
    <a className="fs-card" href={l.href}>
      <span className="fs-photo">
        {l.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img decoding="async" src={l.imageUrl} alt={l.address} loading="lazy" width={640} height={400} />
        ) : (
          <span className="fs-nophoto">Photo on listing page</span>
        )}
        <span className="fs-badge">⚖️ {l.keyword}</span>
        {l.daysOnMarket != null ? (
          <span className="fs-countdown">{l.daysOnMarket} days on market</span>
        ) : null}
        <span className="fs-price">{l.price}</span>
      </span>
      <span className="fs-body">
        <strong>{l.address}</strong>
        <small>
          {[l.city, l.type, l.beds ? `${l.beds} bed` : null, l.baths ? `${l.baths} bath` : null]
            .filter(Boolean)
            .join(" · ")}
        </small>
        <span className="fs-terms">
          Listed as {l.keyword.toLowerCase()} in the MLS® remarks. Sold as-is
          terms may apply — ask Sales before you offer.
        </span>
        <small className="fs-source">
          Listed by {l.brokerage} · MLS® {l.mls}. Confirm status and terms
          with the listing brokerage.
        </small>
        <span className="fs-cta">View home →</span>
      </span>
    </a>
  );
}
