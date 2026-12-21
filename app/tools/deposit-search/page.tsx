import { Suspense } from 'react';
import DepositSearchClient from './DepositSearchClient';

// Deposit-schedule search (2026-11-26) — cash as a timeline vs dated
// deposit instalments. Private inputs (noindex, no financial inputs in
// query strings beyond the search itself — this page is a tool, not a
// public hub page).
export const metadata = {
  title: 'Deposit search — what can I buy with my cash timeline? | Findle',
  description: 'Check deposit schedules against the cash you have now and the cash arriving later, payment by payment.',
  robots: { index: false, follow: true },
};

export default function DepositSearchPage() {
  return (
    <Suspense>
      <DepositSearchClient />
    </Suspense>
  );
}
