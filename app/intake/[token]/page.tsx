// app/intake/[token]/page.tsx — the shareable client intake sheet.
//
// Public page: no sign-in, no CRM shell. The token in the URL is the
// only credential — it opens exactly one client file, for 30 days, once.
// States: invalid link / expired link / already sent / the form.
// Never indexed (robots noindex). Details ONLY — no acknowledgment
// step anywhere (Sam, Nov 28, 2026).
import type { Metadata } from 'next';
import { getPublicIntake, intakeTokenState } from '../../../lib/mortgage-intake';
import IntakeForm from './intake-form';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Your mortgage details — Findle Mortgage',
  robots: { index: false, follow: false },
};

function moneyToDollars(cents: number | null): string {
  if (cents === null || cents === undefined) return '';
  return String(cents / 100);
}

function StateCard({ title, body }: { title: string; body: string }) {
  return (
    <div style={{ maxWidth: 560, margin: '0 auto', padding: '48px 20px' }}>
      <section className="nova-card" style={{ padding: 28, textAlign: 'center' }}>
        <h1 className="nova-page-title" style={{ margin: '0 0 8px' }}>
          {title}
        </h1>
        <p style={{ color: '#5b6b80', fontSize: 15, margin: 0 }}>{body}</p>
      </section>
    </div>
  );
}

export default async function IntakePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const resolved = await getPublicIntake(token);
  if (!resolved) {
    return (
      <StateCard
        title="This link isn't valid"
        body="Please ask your mortgage broker for a new link."
      />
    );
  }
  const state = intakeTokenState(resolved.tokenRow);
  if (state === 'expired') {
    return (
      <StateCard
        title="This link has expired"
        body="Please ask your mortgage broker for a new link."
      />
    );
  }
  if (state === 'submitted') {
    return (
      <StateCard
        title="Your details were already sent"
        body="If anything changed, please ask your mortgage broker for a new link."
      />
    );
  }

  const f = resolved.file;
  return (
    <div style={{ maxWidth: 560, margin: '0 auto', padding: '28px 20px 64px' }}>
      <h1 className="nova-page-title" style={{ margin: '0 0 6px' }}>
        Your mortgage details
      </h1>
      <p className="nova-page-sub" style={{ margin: '0 0 20px' }}>
        {f.brokerName} asked you to fill this in. Check what&apos;s already
        there, correct anything that&apos;s changed, then send it back — it
        goes straight into your file.
      </p>
      <IntakeForm
        token={token}
        brokerName={f.brokerName}
        initial={{
          firstName: f.firstName ?? '',
          lastName: f.lastName ?? '',
          email: f.email ?? '',
          phone: f.phone ?? '',
          address: f.addressText ?? '',
          city: f.city ?? '',
          dateOfBirth: f.dateOfBirth ?? '',
          employmentType: f.employmentType ?? '',
          employer: f.employer ?? '',
          jobTitle: f.jobTitle ?? '',
          propertyType: f.propertyType ?? '',
          propertyPrice: moneyToDollars(f.propertyPriceCents),
          downPayment: moneyToDollars(f.downPaymentCents),
          annualIncome: moneyToDollars(f.annualIncomeCents),
          monthlyDebts: moneyToDollars(f.monthlyDebtsCents),
          firstTimeBuyer: f.isFirstTimeBuyer ? 'yes' : 'no',
          closingDate: f.closingDate ?? '',
          renewalDate: f.renewalDate ?? '',
        }}
      />
    </div>
  );
}
