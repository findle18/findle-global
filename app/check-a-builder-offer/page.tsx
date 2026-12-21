import { Suspense } from 'react';
import FuturisticOfferCheck from '../futuristic-offer-check/FuturisticOfferCheck';

// Server-rendered intro (SEO index-everything, Dec 21): the client tool
// reads ?doc= / ?project= via useSearchParams, so without a fallback the
// server HTML is an empty shell with no H1. The fallback below carries
// the same H1/description as the tool itself and is replaced on
// hydration, so there is never a duplicate H1.
function OfferCheckIntro() {
  return (
    <main
      style={{
        margin: '0 auto',
        width: '100%',
        maxWidth: 768,
        padding: '32px 16px',
        color: '#0B1533',
      }}
    >
      <p style={{ fontSize: 13, color: '#6A7287', margin: 0 }}>Findle · Builder offer check</p>
      <h1 style={{ fontSize: 34, lineHeight: 1.1, margin: '8px 0 0' }}>Check a builder offer</h1>
      <p style={{ fontSize: 15, lineHeight: 1.6, color: '#39425A', marginTop: 12 }}>
        Upload the worksheet or price sheet your builder gave you. Findle reads what is actually on
        it — what is included, what you owe first, and what to get confirmed in writing — and shows
        you the exact wording behind every answer. Nothing here is builder-confirmed until Sales
        confirms it with the builder.
      </p>
      <p style={{ fontSize: 14, color: '#6A7287' }}>Loading the offer check…</p>
    </main>
  );
}

export default function CheckABuilderOfferPage() {
  return (
    <Suspense fallback={<OfferCheckIntro />}>
      <FuturisticOfferCheck />
    </Suspense>
  );
}
