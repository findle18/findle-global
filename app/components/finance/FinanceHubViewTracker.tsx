// app/components/finance/FinanceHubViewTracker.tsx — fires the
// finance_hub_view event once per hub visit (localStorage only, no
// network, no values). Kept separate so /finance stays a server page.

'use client';

import { useEffect, useRef } from 'react';
import { logFinanceEvent } from '../../../lib/finance-events';

export default function FinanceHubViewTracker() {
  const fired = useRef(false);
  useEffect(() => {
    if (fired.current) return;
    fired.current = true;
    logFinanceEvent('finance_hub_view', { surface: 'hub' });
  }, []);
  return null;
}
