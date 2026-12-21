// Slim book strip — final section immediately above the footer
// (Sam correction Dec 19, 2026: book at LAST, never mid-page).
export default function BookStrip() {
  return (
    <section aria-label="Free book — Are You For Real?" style={{ background: '#fff', padding: '28px 16px 28px' }}>
      <div
        style={{
          maxWidth: 1100, margin: '0 auto', display: 'flex', alignItems: 'center', gap: 14,
          border: '1px solid #DCE8EE', borderRadius: 16, padding: '12px 16px', background: '#F8FBFC',
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/book-cover-132.webp"
          alt="Are You For Real? book cover"
          width={44}
          height={66}
          loading="lazy"
          decoding="async"
          style={{ width: 44, height: 66, objectFit: 'cover', borderRadius: 6, flexShrink: 0 }}
        />
        <p style={{ margin: 0, flex: 1, minWidth: 0, color: '#0B1533', fontSize: 15, lineHeight: 1.45 }}>
          <strong>Before you sign, read this.</strong>{' '}
          <em>Are You For Real?</em> — free book by Sam Sharma, Founder of Findle.global
        </p>
        <a
          href="/book"
          aria-label="Start reading Are You For Real? free"
          style={{
            flexShrink: 0, background: '#0B1533', color: '#fff', textDecoration: 'none',
            fontWeight: 700, fontSize: 14, padding: '10px 16px', borderRadius: 999, whiteSpace: 'nowrap',
          }}
        >
          Start reading free
        </a>
      </div>
    </section>
  );
}
