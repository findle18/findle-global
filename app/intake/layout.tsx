// app/intake/layout.tsx — public intake sheet shell.
//
// No sign-in, no CRM sidebar: this is the page a client opens from a
// shared link on their phone. Nova kit CSS only (the kit's variables
// live on .nova-shell, so the shell wraps the page). Nothing here
// mentions the CRM internals.
import type { Metadata } from 'next';
import type { ReactNode } from 'react';

// Private/personal surface: noindex override of the root
// index,follow default (Dec 21, 2026).
export const metadata: Metadata = {
  title: 'Intake | Findle',
  robots: { index: false, follow: false },
};
import '../../app/components/nova-kit/nova-kit.css';
import '../fw-app.css';

export default function IntakeLayout({ children }: { children: ReactNode }) {
  return (
    <div className="nova-shell fw-app" style={{ display: 'block', minHeight: '100vh' }}>
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '14px 20px',
          background: '#ffffff',
          borderBottom: '1px solid #e2e8f0',
        }}
      >
        <span
          aria-hidden="true"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 32,
            height: 32,
            borderRadius: 8,
            background: '#42e5f7',
            color: '#0b1533',
            fontWeight: 800,
            fontSize: 17,
          }}
        >
          F
        </span>
        <span style={{ color: '#0b1533', fontWeight: 700, fontSize: 15 }}>Findle Mortgage</span>
      </header>
      <main>{children}</main>
    </div>
  );
}
