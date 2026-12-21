// Brokerage / owner identity for RECO + PropTx IDX/VOW review.
// Findle is owned and operated by Sam Sharma Realty; brokerage services
// are provided by Sam Sharma, REALTOR®, under Century 21 Property Zone
// Realty Inc., Brokerage. Logo supplied by Sam (Dec 10, 2026), cropped
// only — not redrawn or distorted. Placement (Sam, Dec 10, 2026):
// footer Contact Us column + Contact page — NOT the homepage top.
export const BROKERAGE_LOGO_SRC = '/assets/century21-property-zone-brokerage-logo.jpg';
export const BROKERAGE_LOGO_ALT =
  'Century 21 Property Zone Realty Inc., Brokerage';

export default function BrokerageIdentity({
  variant = 'footer',
}: {
  variant?: 'footer' | 'contact';
}) {
  const isContact = variant === 'contact';
  return (
    <section
      aria-label="Findle owner and brokerage"
      style={{
        background: '#ffffff',
        border: '1px solid #e5e7eb',
        borderRadius: 16,
        padding: isContact ? '20px 22px' : '16px 18px',
        marginTop: isContact ? 20 : 16,
        maxWidth: isContact ? 560 : undefined,
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img decoding="async"
        src={BROKERAGE_LOGO_SRC}
        alt={BROKERAGE_LOGO_ALT}
        width={1065}
        height={237}
        style={{
          width: '100%',
          maxWidth: isContact ? 360 : 300,
          height: 'auto',
          display: 'block',
        }}
      />
      <div style={{ color: '#344054', marginTop: 12 }}>
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, fontWeight: 600, color: '#101828' }}>
          Findle is owned and operated by Sam Sharma Realty.
        </p>
        <p style={{ margin: '4px 0 0', fontSize: 13, lineHeight: 1.6 }}>
          Owner: Sam Sharma Realty
          <br />
          Sam Sharma, REALTOR®, Century 21 Property Zone Realty Inc., Brokerage
          <br />
          5 Montpelier Street, Unit 313, Brampton, ON L6Y 6H4
          <br />
          RECO licence 9628895
          <br />
          <a href="tel:+19058054955" style={{ color: '#0e7490' }}>
            905-805-4955
          </a>{' '}
          ·{' '}
          <a href="mailto:connect@findle.global" style={{ color: '#0e7490' }}>
            connect@findle.global
          </a>
        </p>
      </div>
    </section>
  );
}
